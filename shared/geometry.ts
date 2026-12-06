/** Géométrie du canevas : positions des blocs, boîtes des boucles, tracé des flèches. */
import { BLOCK_H, BLOCK_W } from './editor';
import type { LoopStep, Step, Workflow } from './workflow';

export interface Box { x: number; y: number; w: number; h: number }

export const LOOP_PAD = 16;
export const LOOP_HEADER = 34;

/** Boîte d'un bloc d'outil. */
export function stepBox(s: Step): Box {
  const p = s.position ?? { x: 0, y: 0 };
  return { x: p.x, y: p.y, w: BLOCK_W, h: BLOCK_H };
}

/** Boîte d'une boucle : enveloppe de ses blocs, avec marge et bandeau de titre. */
export function loopBox(l: LoopStep): Box {
  if (l.loop.steps.length === 0) {
    const p = l.position ?? { x: 0, y: 0 };
    return { x: p.x - LOOP_PAD, y: p.y - LOOP_HEADER, w: BLOCK_W + 2 * LOOP_PAD, h: BLOCK_H + LOOP_HEADER + LOOP_PAD };
  }
  const boxes = l.loop.steps.map(stepBox);
  const x1 = Math.min(...boxes.map((b) => b.x));
  const y1 = Math.min(...boxes.map((b) => b.y));
  const x2 = Math.max(...boxes.map((b) => b.x + b.w));
  const y2 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x1 - LOOP_PAD, y: y1 - LOOP_HEADER, w: x2 - x1 + 2 * LOOP_PAD, h: y2 - y1 + LOOP_HEADER + LOOP_PAD };
}

export const boxOf = (s: Step): Box => (s.kind === 'loop' ? loopBox(s) : stepBox(s));

/** Chemin SVG d'une flèche du bord droit de `a` au bord gauche de `b`. */
export function linkPath(a: Box, b: Box): string {
  const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2;
  const dx = Math.max(40, Math.abs(x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

/** Milieu approximatif d'une flèche (pour la zone de clic). */
export function linkMid(a: Box, b: Box): { x: number; y: number } {
  return { x: (a.x + a.w + b.x) / 2, y: (a.y + a.h / 2 + b.y + b.h / 2) / 2 };
}

/** Premier bloc (le plus au premier plan) situé sous un point, ou `null`. Les blocs d'une boucle priment sur la boucle. */
export function hitTest(wf: Workflow, x: number, y: number): string | null {
  const inside = (b: Box): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  for (const s of wf.steps) {
    if (s.kind === 'loop') for (const i of s.loop.steps) if (inside(stepBox(i))) return i.id;
  }
  for (const s of wf.steps) if (inside(boxOf(s))) return s.id;
  return null;
}

/** Position libre pour un nouveau bloc : à droite du dernier bloc, ou en haut à gauche. */
export function nextFreePosition(wf: Workflow): { x: number; y: number } {
  const boxes = wf.steps.map(boxOf);
  if (boxes.length === 0) return { x: 40, y: 40 };
  const last = boxes.reduce((m, b) => (b.x + b.w > m.x + m.w ? b : m));
  return { x: last.x + last.w + 60, y: last.y < 40 ? 40 : last.y };
}

/** Taille du canevas nécessaire pour contenir tous les blocs. */
export function canvasSize(wf: Workflow): { w: number; h: number } {
  const boxes = wf.steps.map(boxOf);
  return {
    w: Math.max(1200, ...boxes.map((b) => b.x + b.w + 200)),
    h: Math.max(600, ...boxes.map((b) => b.y + b.h + 200)),
  };
}
