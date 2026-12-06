import { describe, it, expect } from 'vitest';
import { boxOf, canvasSize, hitTest, linkPath, loopBox, nextFreePosition, LOOP_HEADER, LOOP_PAD } from '../shared/geometry';
import { BLOCK_H, BLOCK_W, addStep, wrapInLoop, type EditResult } from '../shared/editor';
import { emptyWorkflow } from '../shared/workflow';

const ok = (r: EditResult) => { if (!r.ok) throw new Error(r.error); return r; };

describe('geometry', () => {
  it('boîte d\'un bloc et position libre suivante', () => {
    let wf = emptyWorkflow();
    expect(nextFreePosition(wf)).toEqual({ x: 40, y: 40 });
    wf = ok(addStep(wf, 'pratlas', { x: 40, y: 40 })).wf;
    expect(boxOf(wf.steps[0]!)).toEqual({ x: 40, y: 40, w: BLOCK_W, h: BLOCK_H });
    expect(nextFreePosition(wf)).toEqual({ x: 40 + BLOCK_W + 60, y: 40 });
  });
  it('la boîte d\'une boucle enveloppe son contenu avec marge et bandeau', () => {
    let wf = ok(addStep(emptyWorkflow(), 'pratlas', { x: 100, y: 100 })).wf;
    wf = ok(wrapInLoop(wf, 'pratlas')).wf;
    const b = loopBox(wf.steps[0] as never);
    expect(b).toEqual({ x: 100 - LOOP_PAD, y: 100 - LOOP_HEADER, w: BLOCK_W + 2 * LOOP_PAD, h: BLOCK_H + LOOP_HEADER + LOOP_PAD });
  });
  it('hitTest : un bloc dans une boucle prime sur la boucle ; dehors renvoie null', () => {
    let wf = ok(addStep(emptyWorkflow(), 'pratlas', { x: 100, y: 100 })).wf;
    const loopId = ok(wrapInLoop(wf, 'pratlas')).id!;
    wf = ok(wrapInLoop(wf, 'pratlas')).wf;
    expect(hitTest(wf, 150, 120)).toBe('pratlas');
    expect(hitTest(wf, 105, 75)).toBe(loopId); // bandeau de la boucle
    expect(hitTest(wf, 5, 5)).toBeNull();
  });
  it('linkPath relie le bord droit au bord gauche', () => {
    const p = linkPath({ x: 0, y: 0, w: 180, h: 56 }, { x: 300, y: 100, w: 180, h: 56 });
    expect(p.startsWith('M 180 28 C')).toBe(true);
    expect(p.endsWith('300 128')).toBe(true);
  });
  it('la taille du canevas grandit avec les blocs', () => {
    let wf = emptyWorkflow();
    expect(canvasSize(wf)).toEqual({ w: 1200, h: 600 });
    wf = ok(addStep(wf, 'pratlas', { x: 3000, y: 900 })).wf;
    expect(canvasSize(wf).w).toBeGreaterThan(3000);
    expect(canvasSize(wf).h).toBeGreaterThan(900);
  });
});
