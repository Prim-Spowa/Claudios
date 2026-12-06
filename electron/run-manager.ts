/**
 * Gestionnaire d'exécution : une seule exécution à la fois (usage personnel).
 * Valide le workflow, lance le moteur, relaie les événements et permet l'arrêt (US8, US11).
 * Indépendant d'Electron : l'envoi des événements vers la fenêtre est fourni par l'appelant.
 */
import { validateForRun } from '../shared/workflow-validate';
import type { Issue, Workflow } from '../shared/workflow';
import type { EngineEvent, RunResult } from '../shared/run-types';
import { runWorkflow, type StepExecutor } from './engine/engine';

export type StartResult =
  | { ok: true; runId: string }
  | { ok: false; issues: Issue[] };

export class RunManager {
  private controller: AbortController | null = null;
  private current: Promise<RunResult> | null = null;
  private seq = 0;

  constructor(
    private readonly makeExecutor: () => StepExecutor,
    private readonly send: (runId: string, event: EngineEvent) => void,
    private readonly maxParallel?: number,
  ) {}

  get running(): boolean { return this.controller !== null; }

  /** Lance un workflow. Refuse si une exécution est déjà en cours ou si le workflow est incomplet. */
  start(wf: Workflow): StartResult {
    if (this.controller) return { ok: false, issues: [{ path: '', message: 'Une exécution est déjà en cours.' }] };
    const check = validateForRun(wf);
    if (!check.ok) return check;

    const runId = `run-${Date.now()}-${++this.seq}`;
    const controller = new AbortController();
    this.controller = controller;
    this.current = runWorkflow(check.value, {
      executor: this.makeExecutor(),
      signal: controller.signal,
      ...(this.maxParallel !== undefined ? { maxParallel: this.maxParallel } : {}),
      onEvent: (e) => this.send(runId, e),
    }).finally(() => { this.controller = null; });
    return { ok: true, runId };
  }

  /** Demande l'arrêt ; renvoie faux s'il n'y a rien à arrêter. */
  stop(): boolean {
    if (!this.controller) return false;
    this.controller.abort();
    return true;
  }

  /** Attend la fin de l'exécution en cours (tests, fermeture de l'application). */
  async wait(): Promise<RunResult | null> {
    return this.current ? this.current : null;
  }
}
