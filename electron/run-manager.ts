/**
 * Gestionnaire d'exécution : une seule exécution à la fois (usage personnel).
 * Valide le workflow, lance le moteur, relaie les événements et permet l'arrêt (US8, US11).
 * Indépendant d'Electron : l'envoi des événements vers la fenêtre est fourni par l'appelant.
 */
import { validateForRun } from '../shared/workflow-validate';
import type { Issue, Workflow } from '../shared/workflow';
import type { StartResult } from '../shared/api-types';
import type { EngineEvent, RunResult } from '../shared/run-types';
import { runWorkflow, type StepExecutor } from './engine/engine';

export type { StartResult };

export interface RunManagerOptions {
  /** Crée l'exécuteur ; `targetDir` est le dossier de travail de toutes les étapes (ST6). */
  makeExecutor: (ctx: { targetDir?: string }) => StepExecutor;
  /** Reçoit chaque événement du moteur (vers l'interface et le journal). */
  send: (runId: string, event: EngineEvent) => void;
  maxParallel?: number;
  /** Vérification des prérequis avant lancement : renvoie la liste des problèmes (vide si tout est prêt). */
  checkPrerequisites?: (wf: Workflow, ctx: { targetDir?: string }) => Promise<Issue[]>;
  /** Appelé juste avant le démarrage du moteur (création du dossier d'exécution). */
  onBegin?: (runId: string, wf: Workflow) => void;
  /** Appelé à la fin de l'exécution, après le dernier événement. */
  onEnd?: (runId: string, result: RunResult) => void;
}

export class RunManager {
  private controller: AbortController | null = null;
  private current: Promise<RunResult> | null = null;
  private seq = 0;
  private starting = false;

  constructor(private readonly o: RunManagerOptions) {}

  get running(): boolean { return this.controller !== null || this.starting; }

  /** Lance un workflow. Refuse si une exécution est déjà en cours, si le workflow est incomplet ou si un prérequis manque. */
  async start(wf: Workflow, ctx: { targetDir?: string } = {}): Promise<StartResult> {
    if (this.running) return { ok: false, issues: [{ path: '', message: 'Une exécution est déjà en cours.' }] };
    const check = validateForRun(wf);
    if (!check.ok) return check;
    this.starting = true;
    try {
      const missing = (await this.o.checkPrerequisites?.(check.value, ctx)) ?? [];
      if (missing.length > 0) return { ok: false, issues: missing };
      const runId = `run-${Date.now()}-${++this.seq}`;
      const controller = new AbortController();
      this.controller = controller;
      this.o.onBegin?.(runId, check.value);
      this.current = runWorkflow(check.value, {
        executor: this.o.makeExecutor(ctx),
        signal: controller.signal,
        ...(this.o.maxParallel !== undefined ? { maxParallel: this.o.maxParallel } : {}),
        onEvent: (e) => this.o.send(runId, e),
      }).then((result) => { this.o.onEnd?.(runId, result); return result; })
        .finally(() => { this.controller = null; });
      return { ok: true, runId };
    } finally {
      this.starting = false;
    }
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
