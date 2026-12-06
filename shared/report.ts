/**
 * Rapport d'exécution (ST15, A4) : étapes, résultats, durées, résultat global.
 * Fichier JSON lisible par l'interface, réécrit au fil de l'exécution puis finalisé.
 */
import type { RunResult, RunStatus, StepRun, StepState } from './run-types';
import type { Workflow } from './workflow';

export const REPORT_VERSION = 1;

/** `interrupted` : l'application s'est arrêtée pendant l'exécution (rapport resté « en cours »). */
export type ReportStatus = RunStatus | 'running' | 'interrupted';

export interface ReportExecution {
  iteration?: number;
  state: StepState;
  exitCode?: number | null;
  startedAt?: number;
  endedAt?: number;
  durationMs?: number;
  reason?: string;
  /** Nom du fichier de log (dans le dossier `logs` de l'exécution). */
  logFile?: string;
}

export interface ReportStep {
  id: string;
  /** Nom affiché du bloc. */
  name: string;
  kind: 'tool' | 'loop';
  tool?: string;
  /** Identifiant de la boucle qui contient l'étape. */
  parent?: string;
  /** État final (dernier tour). */
  state: StepState;
  durationMs?: number;
  reason?: string;
  executions: ReportExecution[];
}

export interface RunReport {
  version: typeof REPORT_VERSION;
  runId: string;
  workflowName: string;
  status: ReportStatus;
  startedAt: number;
  endedAt?: number;
  durationMs?: number;
  steps: ReportStep[];
}

export interface RunSummary {
  runId: string;
  workflowName: string;
  status: ReportStatus;
  startedAt: number;
  durationMs?: number;
}

/** Nom du fichier de log d'une étape (un fichier par tour de boucle). */
export function logFileName(stepId: string, iteration?: number): string {
  return iteration === undefined ? `${stepId}.log` : `${stepId}.t${iteration}.log`;
}

interface Flat { id: string; name: string; kind: 'tool' | 'loop'; tool?: string; parent?: string }

function flatten(wf: Workflow): Flat[] {
  const out: Flat[] = [];
  for (const s of wf.steps) {
    out.push({ id: s.id, name: s.name ?? s.id, kind: s.kind, ...(s.kind === 'tool' ? { tool: s.tool } : {}) });
    if (s.kind === 'loop') {
      for (const i of s.loop.steps) out.push({ id: i.id, name: i.name ?? i.id, kind: 'tool', tool: i.tool, parent: s.id });
    }
  }
  return out;
}

/**
 * Construit le rapport à partir du workflow, des exécutions terminées et de l'état courant de chaque étape.
 * Fonctionne pour une exécution en cours (rapport partiel) comme pour une exécution terminée.
 */
export function buildReport(args: {
  runId: string; wf: Workflow; startedAt: number;
  executions: readonly StepRun[]; current: ReadonlyMap<string, StepRun>;
  status: ReportStatus; endedAt?: number;
}): RunReport {
  const steps: ReportStep[] = flatten(args.wf).map((f) => {
    const execs = args.executions.filter((e) => e.stepId === f.id);
    const cur = args.current.get(f.id);
    const isLoopInner = f.parent !== undefined;
    const executions: ReportExecution[] = execs.map((e) => ({
      ...(e.iteration !== undefined ? { iteration: e.iteration } : {}),
      state: e.state,
      ...(e.exitCode !== undefined ? { exitCode: e.exitCode } : {}),
      ...(e.startedAt !== undefined ? { startedAt: e.startedAt } : {}),
      ...(e.endedAt !== undefined ? { endedAt: e.endedAt } : {}),
      ...(e.durationMs !== undefined ? { durationMs: e.durationMs } : {}),
      ...(e.reason ? { reason: e.reason } : {}),
      ...(f.kind === 'tool' && e.state !== 'skipped' ? { logFile: logFileName(f.id, isLoopInner ? e.iteration : undefined) } : {}),
    }));
    // `current` reflète le dernier état connu (en cours ou terminé), y compris pour une étape qui tourne.
    const last = execs.at(-1);
    const state: StepState = cur?.state ?? last?.state ?? 'pending';
    const total = execs.reduce((sum, e) => sum + (e.durationMs ?? 0), 0);
    return {
      id: f.id, name: f.name, kind: f.kind,
      ...(f.tool ? { tool: f.tool } : {}),
      ...(f.parent ? { parent: f.parent } : {}),
      state,
      ...(execs.some((e) => e.durationMs !== undefined) ? { durationMs: total } : {}),
      ...((last?.reason ?? cur?.reason) ? { reason: (last?.reason ?? cur?.reason) as string } : {}),
      executions,
    };
  });
  return {
    version: REPORT_VERSION, runId: args.runId, workflowName: args.wf.name, status: args.status,
    startedAt: args.startedAt,
    ...(args.endedAt !== undefined ? { endedAt: args.endedAt, durationMs: args.endedAt - args.startedAt } : {}),
    steps,
  };
}

/** Rapport final à partir du résultat du moteur. */
export function finalReport(runId: string, wf: Workflow, result: RunResult): RunReport {
  return buildReport({
    runId, wf, startedAt: result.startedAt, executions: result.executions,
    current: new Map(Object.entries(result.steps)), status: result.status, endedAt: result.endedAt,
  });
}

export function toSummary(r: RunReport): RunSummary {
  return {
    runId: r.runId, workflowName: r.workflowName, status: r.status, startedAt: r.startedAt,
    ...(r.durationMs !== undefined ? { durationMs: r.durationMs } : {}),
  };
}
