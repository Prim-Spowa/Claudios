/**
 * Opérations d'édition d'un workflow (ST1, ST2, ST4) : fonctions pures qui renvoient un nouveau workflow.
 * L'interface ne fait que les appeler et dessiner le résultat ; toute la logique se teste sans interface.
 * Les liens sont stockés comme dépendances (`needs`), jamais comme dessin.
 */
import { buildArgs, getTool } from './catalogue';
import type { LoopStep, Position, Step, ToolStep, Until, When, Workflow } from './workflow';
import { DEFAULT_LOOP_MAX, MAX_LOOP_MAX, UNTIL_VALUES, WHEN_VALUES } from './workflow';
import { findCycle } from './workflow-validate';

export type EditResult = { ok: true; wf: Workflow; id?: string } | { ok: false; error: string };

const clone = (wf: Workflow): Workflow => structuredClone(wf);
const fail = (error: string): EditResult => ({ ok: false, error });

/** Étape trouvée avec la liste qui la contient et la boucle parente éventuelle. */
export interface Located { step: Step; level: Step[]; parent?: LoopStep }

export function locate(wf: Workflow, id: string): Located | null {
  for (const s of wf.steps) {
    if (s.id === id) return { step: s, level: wf.steps };
    if (s.kind === 'loop') {
      const inner = s.loop.steps.find((i) => i.id === id);
      if (inner) return { step: inner, level: s.loop.steps, parent: s };
    }
  }
  return null;
}

export function allIds(wf: Workflow): string[] {
  return wf.steps.flatMap((s) => (s.kind === 'loop' ? [s.id, ...s.loop.steps.map((i) => i.id)] : [s.id]));
}

/** Identifiant libre dérivé d'un nom (`pratlas`, `pratlas-2`, …). */
export function uniqueId(wf: Workflow, base: string): string {
  const used = new Set(allIds(wf));
  const clean = base.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+/, '') || 'bloc';
  if (!used.has(clean)) return clean;
  for (let i = 2; ; i++) if (!used.has(`${clean}-${i}`)) return `${clean}-${i}`;
}

/** Ajoute un bloc d'outil (au niveau principal ou dans une boucle). */
export function addStep(wf: Workflow, toolId: string, position: Position, inLoop?: string): EditResult {
  const tool = getTool(toolId);
  if (!tool) return fail(`Outil inconnu « ${toolId} ».`);
  if (!tool.available) return fail(tool.unavailableReason ?? `L'outil « ${tool.name} » est indisponible.`);
  const next = clone(wf);
  const id = uniqueId(next, toolId);
  const step: ToolStep = { kind: 'tool', id, tool: toolId, params: {}, needs: [], when: 'success', position };
  if (inLoop) {
    const loop = next.steps.find((s): s is LoopStep => s.id === inLoop && s.kind === 'loop');
    if (!loop) return fail(`Boucle introuvable : ${inLoop}.`);
    loop.loop.steps.push(step);
  } else {
    next.steps.push(step);
  }
  return { ok: true, wf: next, id };
}

/** Met un bloc du niveau principal dans une nouvelle boucle (les liens entrants et sortants sont conservés). */
export function wrapInLoop(wf: Workflow, stepId: string): EditResult {
  const loc = locate(wf, stepId);
  if (!loc) return fail(`Bloc introuvable : ${stepId}.`);
  if (loc.parent) return fail('Ce bloc est déjà dans une boucle.');
  if (loc.step.kind === 'loop') return fail('Une boucle ne peut pas contenir une autre boucle.');
  const next = clone(wf);
  const idx = next.steps.findIndex((s) => s.id === stepId);
  const inner = next.steps[idx] as ToolStep;
  const loopId = uniqueId(next, 'boucle');
  const loop: LoopStep = {
    kind: 'loop', id: loopId, needs: inner.needs, when: inner.when,
    ...(inner.position ? { position: { ...inner.position } } : {}),
    loop: { max: DEFAULT_LOOP_MAX, until: 'success', steps: [{ ...inner, needs: [], when: 'success' }] },
  };
  next.steps[idx] = loop;
  // Les blocs qui attendaient ce bloc attendent maintenant la boucle.
  for (const s of next.steps) s.needs = s.needs.map((n) => (n === stepId ? loopId : n));
  return { ok: true, wf: next, id: loopId };
}

export function moveStep(wf: Workflow, id: string, position: Position): Workflow {
  const loc = locate(wf, id);
  if (!loc) return wf;
  const next = clone(wf);
  const target = locate(next, id)!.step;
  const from = target.position;
  target.position = { x: Math.round(position.x), y: Math.round(position.y) };
  // Déplacer une boucle déplace aussi les blocs qu'elle contient.
  if (target.kind === 'loop' && from) {
    const dx = target.position.x - from.x;
    const dy = target.position.y - from.y;
    for (const i of target.loop.steps) if (i.position) i.position = { x: i.position.x + dx, y: i.position.y + dy };
  }
  return next;
}

export function renameStep(wf: Workflow, id: string, name: string): Workflow {
  if (!locate(wf, id)) return wf;
  const next = clone(wf);
  const s = locate(next, id)!.step;
  if (name.trim() === '') delete s.name; else s.name = name;
  return next;
}

export function renameWorkflow(wf: Workflow, name: string): Workflow {
  return { ...clone(wf), name };
}

/** Supprime un bloc et tous les liens qui le touchent. Supprimer le dernier bloc d'une boucle supprime la boucle. */
export function deleteStep(wf: Workflow, id: string): Workflow {
  const loc = locate(wf, id);
  if (!loc) return wf;
  const next = clone(wf);
  const removed = new Set<string>([id]);
  if (loc.step.kind === 'loop') for (const i of loc.step.loop.steps) removed.add(i.id);
  const inLoop = loc.parent ? next.steps.find((s): s is LoopStep => s.id === loc.parent!.id) : undefined;
  if (inLoop) {
    inLoop.loop.steps = inLoop.loop.steps.filter((s) => s.id !== id);
    if (inLoop.loop.steps.length === 0) return deleteStep(next, inLoop.id);
  } else {
    next.steps = next.steps.filter((s) => s.id !== id);
  }
  const strip = (steps: Step[]): void => { for (const s of steps) s.needs = s.needs.filter((n) => !removed.has(n)); };
  strip(next.steps);
  for (const s of next.steps) if (s.kind === 'loop') strip(s.loop.steps);
  return next;
}

/** Crée un lien `from → to` (to dépend de from). Refuse soi-même, doublon, cycle et liens entre niveaux différents. */
export function addLink(wf: Workflow, from: string, to: string): EditResult {
  if (from === to) return fail('Un bloc ne peut pas être relié à lui-même.');
  const a = locate(wf, from);
  const b = locate(wf, to);
  if (!a || !b) return fail('Bloc introuvable.');
  if (a.level !== b.level) return fail('Un lien ne peut relier que des blocs du même niveau (dans ou hors d\'une boucle).');
  if (b.step.needs.includes(from)) return fail('Ces deux blocs sont déjà reliés.');
  const next = clone(wf);
  const tl = locate(next, to)!;
  tl.step.needs = [...tl.step.needs, from];
  const cycle = findCycle(tl.level);
  if (cycle) return fail(`Ce lien créerait un cycle (${cycle.join(' → ')}). Pour répéter des étapes, utilisez une boucle.`);
  return { ok: true, wf: next };
}

export function removeLink(wf: Workflow, from: string, to: string): Workflow {
  const loc = locate(wf, to);
  if (!loc || !loc.step.needs.includes(from)) return wf;
  const next = clone(wf);
  const s = locate(next, to)!.step;
  s.needs = s.needs.filter((n) => n !== from);
  return next;
}

/** Liste des liens (from → to) d'un niveau d'étapes, pour le dessin. */
export function linksOf(steps: readonly Step[]): Array<{ from: string; to: string }> {
  return steps.flatMap((s) => s.needs.map((n) => ({ from: n, to: s.id })));
}

/** Modifie un paramètre d'un bloc ; `undefined` ou texte vide le retire. */
export function setParam(wf: Workflow, id: string, key: string, value: unknown): Workflow {
  const loc = locate(wf, id);
  if (!loc || loc.step.kind !== 'tool') return wf;
  const next = clone(wf);
  const s = locate(next, id)!.step as ToolStep;
  if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) delete s.params[key];
  else s.params[key] = value;
  return next;
}

export function setWhen(wf: Workflow, id: string, when: When): Workflow {
  if (!WHEN_VALUES.includes(when) || !locate(wf, id)) return wf;
  const next = clone(wf);
  locate(next, id)!.step.when = when;
  return next;
}

export function setLoop(wf: Workflow, id: string, patch: { max?: number; until?: Until }): EditResult {
  const loc = locate(wf, id);
  if (!loc || loc.step.kind !== 'loop') return fail('Ce bloc n\'est pas une boucle.');
  if (patch.max !== undefined && (!Number.isInteger(patch.max) || patch.max < 1 || patch.max > MAX_LOOP_MAX)) {
    return fail(`Le nombre maximal de tours doit être un entier de 1 à ${MAX_LOOP_MAX}.`);
  }
  if (patch.until !== undefined && !UNTIL_VALUES.includes(patch.until)) return fail('Condition d\'arrêt inconnue.');
  const next = clone(wf);
  const l = (locate(next, id)!.step as LoopStep).loop;
  if (patch.max !== undefined) l.max = patch.max;
  if (patch.until !== undefined) l.until = patch.until;
  return { ok: true, wf: next };
}

export interface StepStatus { complete: boolean; errors: string[] }

/** Un bloc est « incomplet » si ses paramètres ne passent pas la validation de son outil (US4). */
export function stepStatuses(wf: Workflow): Record<string, StepStatus> {
  const out: Record<string, StepStatus> = {};
  const check = (s: Step): void => {
    if (s.kind === 'loop') { out[s.id] = { complete: s.loop.steps.length > 0, errors: [] }; s.loop.steps.forEach(check); return; }
    const tool = getTool(s.tool);
    if (!tool) { out[s.id] = { complete: false, errors: [`Outil inconnu « ${s.tool} ».`] }; return; }
    if (!tool.available) { out[s.id] = { complete: false, errors: [tool.unavailableReason ?? 'Outil indisponible.'] }; return; }
    const r = buildArgs(tool, s.params);
    out[s.id] = r.ok ? { complete: true, errors: [] } : { complete: false, errors: r.errors };
  };
  wf.steps.forEach(check);
  return out;
}

export const BLOCK_W = 180;
export const BLOCK_H = 56;
export const COL_GAP = 80;
export const ROW_GAP = 30;

/** Donne une position aux blocs qui n'en ont pas : colonnes par profondeur de dépendance. */
export function withLayout(wf: Workflow): Workflow {
  const next = clone(wf);
  const place = (steps: Step[], originX: number, originY: number): void => {
    const depth = new Map<string, number>();
    const depthOf = (s: Step, seen = new Set<string>()): number => {
      if (depth.has(s.id)) return depth.get(s.id)!;
      if (seen.has(s.id)) return 0;
      seen.add(s.id);
      const d = s.needs.length === 0 ? 0 : 1 + Math.max(...s.needs.map((n) => { const p = steps.find((x) => x.id === n); return p ? depthOf(p, seen) : 0; }));
      depth.set(s.id, d);
      return d;
    };
    const rows = new Map<number, number>();
    for (const s of steps) {
      const d = depthOf(s);
      const row = rows.get(d) ?? 0;
      rows.set(d, row + 1);
      if (!s.position) s.position = { x: originX + d * (BLOCK_W + COL_GAP), y: originY + row * (BLOCK_H + ROW_GAP) };
    }
  };
  place(next.steps, 40, 40);
  for (const s of next.steps) if (s.kind === 'loop') place(s.loop.steps, (s.position?.x ?? 40) + 20, (s.position?.y ?? 40) + 40);
  return next;
}

/** Historique annuler / rétablir : pile d'états du workflow. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(private present: T, private readonly limit = 100) {}
  get value(): T { return this.present; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  /** Enregistre un nouvel état ; les états « rétablissables » sont perdus. */
  push(value: T): void {
    if (value === this.present) return;
    this.past.push(this.present);
    if (this.past.length > this.limit) this.past.shift();
    this.present = value;
    this.future = [];
  }
  /** Remplace l'état courant sans créer d'étape d'historique (ex. pendant un glisser). */
  replace(value: T): void { this.present = value; }
  undo(): T { const p = this.past.pop(); if (p !== undefined) { this.future.push(this.present); this.present = p; } return this.present; }
  redo(): T { const f = this.future.pop(); if (f !== undefined) { this.past.push(this.present); this.present = f; } return this.present; }
  reset(value: T): void { this.past = []; this.future = []; this.present = value; }
}
