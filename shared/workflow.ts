/**
 * Modèle d'un workflow Claudios (format de fichier version 1).
 * Un workflow est une liste d'étapes reliées par `needs` ; une étape est soit un outil du
 * catalogue, soit une boucle qui répète un petit groupe d'étapes (ST11).
 */
import { WORKFLOW_FORMAT_VERSION } from './app-info';

/** Quand une étape s'exécute par rapport aux étapes dont elle dépend. */
export type When = 'success' | 'failure' | 'always';
export const WHEN_VALUES: readonly When[] = ['success', 'failure', 'always'];

/** Condition d'arrêt d'une boucle : répéter jusqu'à la réussite ou jusqu'à l'échec du groupe. */
export type Until = 'success' | 'failure';
export const UNTIL_VALUES: readonly Until[] = ['success', 'failure'];

export const DEFAULT_LOOP_MAX = 3;
export const MAX_LOOP_MAX = 20;

export interface Position { x: number; y: number }

interface StepBase {
  /** Identifiant unique dans tout le workflow (lettres, chiffres, `-` et `_`). */
  id: string;
  /** Nom affiché sur le bloc (par défaut : l'identifiant). */
  name?: string;
  /** Identifiants des étapes à attendre (au même niveau). */
  needs: string[];
  when: When;
  /** Position du bloc sur le canevas. */
  position?: Position;
}

export interface ToolStep extends StepBase {
  kind: 'tool';
  /** Identifiant d'un outil du catalogue. */
  tool: string;
  params: Record<string, unknown>;
}

export interface LoopStep extends StepBase {
  kind: 'loop';
  loop: {
    max: number;
    until: Until;
    steps: ToolStep[];
  };
}

export type Step = ToolStep | LoopStep;

export interface Workflow {
  version: typeof WORKFLOW_FORMAT_VERSION;
  name: string;
  description?: string;
  steps: Step[];
}

/** Problème trouvé lors de la lecture ou de la validation, avec son emplacement. */
export interface Issue {
  /** Chemin dans le fichier, ex. `steps[2].needs` ; vide pour le document entier. */
  path: string;
  message: string;
  /** Ligne du fichier YAML quand elle est connue (à partir de 1). */
  line?: number;
}

export type Result<T> = { ok: true; value: T } | { ok: false; issues: Issue[] };

export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** Workflow vide, point de départ d'un nouveau fichier. */
export function emptyWorkflow(name = 'nouveau-workflow'): Workflow {
  return { version: WORKFLOW_FORMAT_VERSION, name, steps: [] };
}
