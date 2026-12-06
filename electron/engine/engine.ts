/**
 * Moteur d'exécution d'un workflow (ST7 à ST11), indépendant de l'interface et d'Electron.
 *
 * Règles (à documenter pour l'utilisateur) :
 *  - Une étape démarre quand TOUTES ses dépendances (`needs`) sont terminées ; les étapes prêtes
 *    démarrent ensemble, dans la limite de `maxParallel` (ST7, ST8).
 *  - `when` (ST10), évalué sur les dépendances terminées :
 *      success (défaut) : l'étape s'exécute si toutes ses dépendances ont réussi ;
 *      failure          : si au moins une dépendance a échoué ;
 *      always           : toujours.
 *    Sinon l'étape est « ignorée ». Une étape sans dépendance s'exécute toujours.
 *  - Un échec « non géré » (aucune étape suivante en `when: failure`) interrompt le workflow :
 *    plus aucune nouvelle étape ne démarre, les étapes en cours se terminent, les autres sont ignorées,
 *    sauf les étapes `when: always` (nettoyage, bilan) qui s'exécutent quand même. Le workflow est alors « échoué ».
 *    Un échec géré (corrigé par une étape `failure` qui réussit) ne fait pas échouer le workflow.
 *  - Boucle (ST11) : le groupe est relancé jusqu'à la condition `until`, au plus `max` tours.
 *    Un tour est « en échec » si au moins une étape du groupe a échoué (même corrigée ensuite par une
 *    étape `when: failure`) ; `until: success` s'arrête au premier tour sans échec, `until: failure` au
 *    premier tour avec échec. Atteindre la limite sans satisfaire la condition fait échouer la boucle.
 *  - Arrêt (ST9) : le signal d'annulation est transmis aux exécuteurs, qui doivent tuer leurs processus.
 */
import type { Step, ToolStep, LoopStep, Workflow } from '../../shared/workflow';
import type { EngineEvent, RunResult, RunStatus, StepRun, StepState } from '../../shared/run-types';
import { isTerminal } from '../../shared/run-types';
import { Limiter } from './limiter';

export const DEFAULT_MAX_PARALLEL = 3;

export interface ExecContext {
  signal: AbortSignal;
  /** Tour de boucle (à partir de 1) quand l'étape est dans une boucle. */
  iteration?: number;
  onOutput: (stream: 'stdout' | 'stderr', text: string) => void;
}

export interface ExecOutcome {
  /** Code de sortie ; `null` si le processus a été tué ou n'a pas pu démarrer. */
  exitCode: number | null;
  /** Message d'erreur de lancement (outil introuvable…). */
  error?: string;
}

/** Fonction qui exécute réellement une étape. Elle doit se terminer rapidement quand `signal` est annulé. */
export type StepExecutor = (step: ToolStep, ctx: ExecContext) => Promise<ExecOutcome>;

export interface EngineOptions {
  executor: StepExecutor;
  maxParallel?: number;
  signal?: AbortSignal;
  onEvent?: (event: EngineEvent) => void;
  /** Horloge, remplaçable dans les tests. */
  now?: () => number;
}

interface Shared {
  executor: StepExecutor;
  limiter: Limiter;
  signal: AbortSignal;
  emit: (e: EngineEvent) => void;
  now: () => number;
  /** Dernier état connu de chaque étape (par identifiant). */
  states: Map<string, StepRun>;
  executions: StepRun[];
}

/** Une étape dont l'échec est « géré » : une étape suivante en `when: failure` prévoit de la corriger. */
const isHandled = (steps: readonly Step[], id: string): boolean =>
  steps.some((s) => s.needs.includes(id) && s.when === 'failure');

function setState(sh: Shared, run: StepRun): void {
  sh.states.set(run.stepId, run);
}

function record(sh: Shared, run: StepRun, emitState = true): void {
  setState(sh, run);
  if (isTerminal(run.state)) sh.executions.push(run);
  if (emitState) {
    sh.emit({
      type: 'step-state', at: sh.now(), stepId: run.stepId, state: run.state,
      ...(run.iteration !== undefined ? { iteration: run.iteration } : {}),
      ...(run.reason ? { reason: run.reason } : {}),
      run,
    });
  }
}

/** Décide si une étape doit s'exécuter d'après le résultat de ses dépendances. */
export function decideRun(step: Step, deps: readonly StepRun[]): { run: boolean; reason?: string } {
  if (deps.length === 0 || step.when === 'always') return { run: true };
  if (step.when === 'failure') {
    return deps.some((d) => d.state === 'failed')
      ? { run: true }
      : { run: false, reason: 'condition « échec » non remplie : aucune dépendance n\'a échoué' };
  }
  const notOk = deps.filter((d) => d.state !== 'success');
  return notOk.length === 0
    ? { run: true }
    : { run: false, reason: `condition « réussite » non remplie : ${notOk.map((d) => `${d.stepId} (${d.state})`).join(', ')}` };
}

interface GraphResult {
  /** Vrai si aucun échec non géré et pas d'arrêt demandé. */
  ok: boolean;
  /** Identifiant de la première étape en échec non géré. */
  failedStep?: string;
}

/** Exécute un niveau d'étapes (le workflow, ou le contenu d'une boucle). */
function runGraph(steps: readonly Step[], sh: Shared, iteration?: number): Promise<GraphResult> {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const pending = steps.map((s) => s.id);
  let inFlight = 0;
  let failedStep: string | undefined;

  for (const s of steps) {
    setState(sh, { stepId: s.id, state: 'pending', ...(iteration !== undefined ? { iteration } : {}) });
  }

  return new Promise<GraphResult>((resolve) => {
    const finish = (): void => {
      if (pending.length === 0 && inFlight === 0) {
        resolve({ ok: failedStep === undefined && !sh.signal.aborted, ...(failedStep ? { failedStep } : {}) });
      }
    };

    const skip = (step: Step, reason: string): void => {
      record(sh, { stepId: step.id, state: 'skipped', reason, ...(iteration !== undefined ? { iteration } : {}) });
    };

    const schedule = (): void => {
      let progressed = true;
      while (progressed) {
        progressed = false;
        for (let i = 0; i < pending.length; i++) {
          const step = byId.get(pending[i]!)!;
          const deps = step.needs.map((n) => sh.states.get(n)!);
          if (!deps.every((d) => isTerminal(d.state))) continue;
          pending.splice(i, 1);
          progressed = true;
          if (sh.signal.aborted) skip(step, 'workflow arrêté');
          else if (failedStep !== undefined && step.when !== 'always') {
            skip(step, `workflow interrompu par l'échec de « ${failedStep} »`);
          } else {
            const d = decideRun(step, deps);
            if (!d.run) skip(step, d.reason!);
            else launch(step);
          }
          break; // l'état a changé : on repart du début de la liste
        }
      }
      finish();
    };

    const launch = (step: Step): void => {
      inFlight++;
      const work = step.kind === 'loop' ? runLoop(step, sh, iteration) : runTool(step, sh, iteration);
      void work.then((run) => {
        inFlight--;
        if (run.state === 'failed' && failedStep === undefined && !isHandled(steps, step.id)) failedStep = step.id;
        schedule();
      });
    };

    schedule();
  });
}

/** Exécute une étape-outil et enregistre ses états. Ne rejette jamais. */
async function runTool(step: ToolStep, sh: Shared, iteration?: number): Promise<StepRun> {
  const base = { stepId: step.id, ...(iteration !== undefined ? { iteration } : {}) };
  await sh.limiter.acquire();
  try {
    if (sh.signal.aborted) {
      const r: StepRun = { ...base, state: 'skipped', reason: 'workflow arrêté' };
      record(sh, r);
      return r;
    }
    const startedAt = sh.now();
    record(sh, { ...base, state: 'running', startedAt });
    let outcome: { exitCode: number | null; error?: string };
    try {
      outcome = await sh.executor(step, {
        signal: sh.signal,
        ...(iteration !== undefined ? { iteration } : {}),
        onOutput: (stream, text) => sh.emit({
          type: 'step-output', at: sh.now(), stepId: step.id, stream, text,
          ...(iteration !== undefined ? { iteration } : {}),
        }),
      });
    } catch (e) {
      outcome = { exitCode: null, error: e instanceof Error ? e.message : String(e) };
    }
    const endedAt = sh.now();
    const ok = outcome.exitCode === 0 && !outcome.error;
    const state: StepState = ok ? 'success' : sh.signal.aborted ? 'stopped' : 'failed';
    const reason = outcome.error ?? (state === 'failed' ? `code de sortie ${outcome.exitCode}` : state === 'stopped' ? 'arrêtée par l\'utilisateur' : undefined);
    const r: StepRun = {
      ...base, state, exitCode: outcome.exitCode, startedAt, endedAt, durationMs: endedAt - startedAt,
      ...(reason ? { reason } : {}),
    };
    record(sh, r);
    return r;
  } finally {
    sh.limiter.release();
  }
}

/** Exécute une boucle : relance le groupe jusqu'à la condition ou jusqu'à la limite. */
async function runLoop(step: LoopStep, sh: Shared, outerIteration?: number): Promise<StepRun> {
  const base = { stepId: step.id, ...(outerIteration !== undefined ? { iteration: outerIteration } : {}) };
  const startedAt = sh.now();
  record(sh, { ...base, state: 'running', startedAt });
  const { max, until, steps } = step.loop;
  let state: StepState = 'failed';
  let reason = '';

  for (let turn = 1; turn <= max; turn++) {
    if (sh.signal.aborted) { state = 'stopped'; reason = 'arrêtée par l\'utilisateur'; break; }
    const turnRun: StepRun = { stepId: step.id, state: 'running', iteration: turn, startedAt, reason: `tour ${turn}/${max}` };
    setState(sh, turnRun);
    sh.emit({ type: 'step-state', at: sh.now(), stepId: step.id, state: 'running', iteration: turn, reason: turnRun.reason!, run: turnRun });
    await runGraph(steps, sh, turn);
    if (sh.signal.aborted) { state = 'stopped'; reason = `arrêtée au tour ${turn}/${max}`; break; }
    // Un tour « réussit » si aucune étape du groupe n'a échoué, même si une étape de secours
    // (`when: failure`) a ensuite corrigé le problème : le tour suivant le vérifiera.
    const turnFailed = steps.some((x) => sh.states.get(x.id)?.state === 'failed');
    const conditionMet = until === 'success' ? !turnFailed : turnFailed;
    if (conditionMet) { state = 'success'; reason = `condition atteinte au tour ${turn}/${max}`; break; }
    if (turn === max) {
      state = 'failed';
      reason = `limite de ${max} tour${max > 1 ? 's' : ''} atteinte sans ${until === 'success' ? 'réussite' : 'échec'}`;
    }
  }
  const endedAt = sh.now();
  const r: StepRun = { ...base, state, startedAt, endedAt, durationMs: endedAt - startedAt, reason };
  record(sh, r);
  return r;
}

/** Exécute un workflow complet et renvoie le résultat. Ne rejette jamais. */
export async function runWorkflow(wf: Workflow, opts: EngineOptions): Promise<RunResult> {
  const now = opts.now ?? Date.now;
  const controller = new AbortController();
  const onAbort = (): void => controller.abort();
  if (opts.signal?.aborted) controller.abort();
  else opts.signal?.addEventListener('abort', onAbort, { once: true });

  const emit = (e: EngineEvent): void => {
    try { opts.onEvent?.(e); } catch { /* un écouteur défaillant ne doit pas casser le moteur */ }
  };
  const sh: Shared = {
    executor: opts.executor,
    limiter: new Limiter(opts.maxParallel ?? DEFAULT_MAX_PARALLEL),
    signal: controller.signal,
    emit, now, states: new Map(), executions: [],
  };

  const startedAt = now();
  const allIds = wf.steps.flatMap((s) => (s.kind === 'loop' ? [s.id, ...s.loop.steps.map((x) => x.id)] : [s.id]));
  emit({ type: 'run-start', at: startedAt, stepIds: allIds });

  const g = await runGraph(wf.steps, sh);
  opts.signal?.removeEventListener('abort', onAbort);

  const endedAt = now();
  const status: RunStatus = controller.signal.aborted ? 'stopped' : g.ok ? 'success' : 'failed';
  const steps: Record<string, StepRun> = {};
  for (const id of allIds) {
    const st = sh.states.get(id);
    // Une étape de boucle qui n'a jamais tourné (boucle ignorée) est « ignorée ».
    steps[id] = st && st.state !== 'pending' ? st : { stepId: id, state: 'skipped', reason: 'jamais atteinte' };
  }
  const result: RunResult = { status, startedAt, endedAt, steps, executions: sh.executions };
  emit({ type: 'run-end', at: endedAt, result });
  return result;
}
