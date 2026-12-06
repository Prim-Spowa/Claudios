/** Types partagés de l'exécution d'un workflow (moteur, journal, rapport, interface). */

/** États d'une étape. `stopped` : interrompue pendant son exécution ; `skipped` : jamais lancée. */
export type StepState = 'pending' | 'running' | 'success' | 'failed' | 'skipped' | 'stopped';
export type RunStatus = 'success' | 'failed' | 'stopped';

export const TERMINAL_STATES: readonly StepState[] = ['success', 'failed', 'skipped', 'stopped'];
export const isTerminal = (s: StepState): boolean => TERMINAL_STATES.includes(s);

/** Une exécution d'une étape (une par tour de boucle). */
export interface StepRun {
  stepId: string;
  /** Numéro du tour de boucle (à partir de 1) ; absent hors boucle. */
  iteration?: number;
  state: StepState;
  exitCode?: number | null;
  startedAt?: number;
  endedAt?: number;
  durationMs?: number;
  /** Explication lisible : pourquoi ignorée, limite de boucle atteinte, erreur de lancement… */
  reason?: string;
}

export interface RunResult {
  status: RunStatus;
  startedAt: number;
  endedAt: number;
  /** État final de chaque étape (dernier tour pour les étapes de boucle). */
  steps: Record<string, StepRun>;
  /** Toutes les exécutions, dans l'ordre chronologique de fin. */
  executions: StepRun[];
}

export type EngineEvent =
  | { type: 'run-start'; at: number; stepIds: string[] }
  | { type: 'step-state'; at: number; stepId: string; state: StepState; iteration?: number; reason?: string; run: StepRun }
  | { type: 'step-output'; at: number; stepId: string; iteration?: number; stream: 'stdout' | 'stderr'; text: string }
  | { type: 'run-end'; at: number; result: RunResult };
