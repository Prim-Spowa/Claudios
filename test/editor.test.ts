import { describe, it, expect } from 'vitest';
import {
  History, addLink, addStep, allIds, deleteStep, linksOf, locate, moveStep, removeLink, renameStep,
  setLoop, setParam, setWhen, stepStatuses, uniqueId, withLayout, wrapInLoop, type EditResult,
} from '../shared/editor';
import { emptyWorkflow, type Workflow } from '../shared/workflow';
import { normalizeWorkflow } from '../shared/workflow-validate';
import { workflowToYaml, parseWorkflowYaml } from '../shared/workflow-yaml';

const ok = (r: EditResult): { wf: Workflow; id?: string } => { if (!r.ok) throw new Error(r.error); return r; };
const valid = (wf: Workflow): void => { const r = normalizeWorkflow(wf); if (!r.ok) throw new Error(JSON.stringify(r.issues)); };

function three(): Workflow {
  let wf = emptyWorkflow('t');
  wf = ok(addStep(wf, 'pratlas', { x: 0, y: 0 })).wf;
  wf = ok(addStep(wf, 'pratlas', { x: 200, y: 0 })).wf;
  wf = ok(addStep(wf, 'pratlas', { x: 400, y: 0 })).wf;
  return wf; // pratlas, pratlas-2, pratlas-3
}

describe('blocs (ST1)', () => {
  it('ajoute un bloc à l\'endroit choisi avec un nom modifiable et un identifiant unique', () => {
    const { wf, id } = ok(addStep(emptyWorkflow(), 'pratlas', { x: 120, y: 80 }));
    expect(id).toBe('pratlas');
    expect(wf.steps[0]).toMatchObject({ kind: 'tool', tool: 'pratlas', position: { x: 120, y: 80 } });
    expect(uniqueId(wf, 'pratlas')).toBe('pratlas-2');
    const renamed = renameStep(wf, 'pratlas', 'Analyse de la PR');
    expect(renamed.steps[0]!.name).toBe('Analyse de la PR');
    expect(renameStep(renamed, 'pratlas', '  ').steps[0]!.name).toBeUndefined();
    valid(renamed);
  });
  it('refuse un outil inconnu ou indisponible', () => {
    expect(addStep(emptyWorkflow(), 'rm', { x: 0, y: 0 })).toMatchObject({ ok: false });
    const r = addStep(emptyWorkflow(), 'agentgate', { x: 0, y: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/A1/);
  });
  it('déplace un bloc sans toucher aux autres ni modifier l\'original', () => {
    const wf = three();
    const moved = moveStep(wf, 'pratlas-2', { x: 210.4, y: 55.6 });
    expect(locate(moved, 'pratlas-2')!.step.position).toEqual({ x: 210, y: 56 });
    expect(locate(wf, 'pratlas-2')!.step.position).toEqual({ x: 200, y: 0 });
    expect(locate(moved, 'pratlas')!.step.position).toEqual({ x: 0, y: 0 });
    expect(moveStep(wf, 'absent', { x: 1, y: 1 })).toBe(wf);
  });
  it('supprime un bloc avec ses flèches', () => {
    let wf = three();
    wf = ok(addLink(wf, 'pratlas', 'pratlas-2')).wf;
    wf = ok(addLink(wf, 'pratlas-2', 'pratlas-3')).wf;
    const after = deleteStep(wf, 'pratlas-2');
    expect(allIds(after)).toEqual(['pratlas', 'pratlas-3']);
    expect(linksOf(after.steps)).toEqual([]);
    valid(after);
    expect(deleteStep(wf, 'absent')).toBe(wf);
  });
  it('ajoute plusieurs blocs identiques avec des identifiants distincts', () => {
    expect(allIds(three())).toEqual(['pratlas', 'pratlas-2', 'pratlas-3']);
  });
});

describe('liens (ST2)', () => {
  it('relie deux blocs (dépendance), plusieurs sorties pour le parallèle', () => {
    let wf = three();
    wf = ok(addLink(wf, 'pratlas', 'pratlas-2')).wf;
    wf = ok(addLink(wf, 'pratlas', 'pratlas-3')).wf;
    expect(linksOf(wf.steps)).toEqual([{ from: 'pratlas', to: 'pratlas-2' }, { from: 'pratlas', to: 'pratlas-3' }]);
    expect(locate(wf, 'pratlas-3')!.step.needs).toEqual(['pratlas']);
    valid(wf);
  });
  it('refuse un lien vers soi-même, un doublon, un cycle, un bloc inconnu', () => {
    let wf = three();
    expect(addLink(wf, 'pratlas', 'pratlas')).toMatchObject({ ok: false });
    wf = ok(addLink(wf, 'pratlas', 'pratlas-2')).wf;
    expect(addLink(wf, 'pratlas', 'pratlas-2')).toMatchObject({ ok: false });
    wf = ok(addLink(wf, 'pratlas-2', 'pratlas-3')).wf;
    const cycle = addLink(wf, 'pratlas-3', 'pratlas');
    expect(cycle.ok).toBe(false);
    if (!cycle.ok) expect(cycle.error).toMatch(/cycle.*boucle/);
    expect(addLink(wf, 'pratlas', 'zzz')).toMatchObject({ ok: false });
  });
  it('supprime un lien sans supprimer les blocs', () => {
    let wf = ok(addLink(three(), 'pratlas', 'pratlas-2')).wf;
    wf = removeLink(wf, 'pratlas', 'pratlas-2');
    expect(linksOf(wf.steps)).toEqual([]);
    expect(allIds(wf)).toHaveLength(3);
    expect(removeLink(wf, 'pratlas', 'pratlas-2')).toBe(wf);
  });
});

describe('paramètres et conditions (ST4, ST10)', () => {
  it('marque un bloc incomplet tant qu\'un paramètre obligatoire manque, puis complet', () => {
    let wf = ok(addStep(emptyWorkflow(), 'specreview-lint', { x: 0, y: 0 })).wf;
    expect(stepStatuses(wf)['specreview-lint']).toMatchObject({ complete: false });
    wf = setParam(wf, 'specreview-lint', 'spec', 'spec.md');
    expect(stepStatuses(wf)['specreview-lint']).toEqual({ complete: true, errors: [] });
  });
  it('signale une valeur hors limites avec un message précis et retire un paramètre vidé', () => {
    let wf = ok(addStep(emptyWorkflow(), 'flakeradar', { x: 0, y: 0 })).wf;
    wf = setParam(setParam(setParam(wf, 'flakeradar', 'cmd', 'mvn test'), 'flakeradar', 'reports', ['r']), 'flakeradar', 'runs', 99);
    const st = stepStatuses(wf)['flakeradar']!;
    expect(st.complete).toBe(false);
    expect(st.errors.join(' ')).toMatch(/runs/);
    wf = setParam(wf, 'flakeradar', 'runs', undefined);
    expect(stepStatuses(wf)['flakeradar']!.complete).toBe(true);
    expect('runs' in (locate(wf, 'flakeradar')!.step as { params: object }).params).toBe(false);
  });
  it('Claude Code : la consigne est obligatoire', () => {
    let wf = ok(addStep(emptyWorkflow(), 'claude-code', { x: 0, y: 0 })).wf;
    expect(stepStatuses(wf)['claude-code']!.complete).toBe(false);
    wf = setParam(wf, 'claude-code', 'prompt', 'Corrige');
    expect(stepStatuses(wf)['claude-code']!.complete).toBe(true);
  });
  it('règle la condition d\'un bloc', () => {
    const wf = setWhen(three(), 'pratlas-2', 'failure');
    expect(locate(wf, 'pratlas-2')!.step.when).toBe('failure');
    expect(setWhen(wf, 'pratlas-2', 'jamais' as never)).toBe(wf);
  });
});

describe('boucles (ST11)', () => {
  it('enveloppe un bloc dans une boucle en gardant les liens', () => {
    let wf = three();
    wf = ok(addLink(wf, 'pratlas', 'pratlas-2')).wf;
    wf = ok(addLink(wf, 'pratlas-2', 'pratlas-3')).wf;
    const r = ok(wrapInLoop(wf, 'pratlas-2'));
    const loop = locate(r.wf, r.id!)!.step;
    expect(loop).toMatchObject({ kind: 'loop', needs: ['pratlas'], loop: { max: 3, until: 'success' } });
    expect(locate(r.wf, 'pratlas-3')!.step.needs).toEqual([r.id]);
    expect(locate(r.wf, 'pratlas-2')!.parent!.id).toBe(r.id);
    valid(r.wf);
  });
  it('ajoute un bloc dans une boucle, refuse les liens entre niveaux et les boucles imbriquées', () => {
    let wf = ok(wrapInLoop(three(), 'pratlas')).wf;
    const loopId = wf.steps[0]!.id;
    const added = ok(addStep(wf, 'pratlas', { x: 0, y: 0 }, loopId));
    wf = added.wf;
    expect(locate(wf, added.id!)!.parent!.id).toBe(loopId);
    expect(addLink(wf, 'pratlas-2', added.id!)).toMatchObject({ ok: false });
    expect(addLink(wf, 'pratlas', added.id!)).toMatchObject({ ok: true });
    expect(wrapInLoop(wf, 'pratlas')).toMatchObject({ ok: false });
    expect(wrapInLoop(wf, loopId)).toMatchObject({ ok: false });
    valid(wf);
  });
  it('déplacer la boucle déplace son contenu ; supprimer le dernier bloc supprime la boucle', () => {
    let wf = ok(addStep(emptyWorkflow(), 'pratlas', { x: 100, y: 100 })).wf;
    const r = ok(wrapInLoop(wf, 'pratlas'));
    wf = moveStep(r.wf, r.id!, { x: 150, y: 120 });
    expect(locate(wf, 'pratlas')!.step.position).toEqual({ x: 150, y: 120 });
    const gone = deleteStep(wf, 'pratlas');
    expect(gone.steps).toEqual([]);
  });
  it('règle le maximum de tours (1 à 20) et la condition d\'arrêt', () => {
    const r = ok(wrapInLoop(three(), 'pratlas'));
    expect(setLoop(r.wf, r.id!, { max: 0 })).toMatchObject({ ok: false });
    expect(setLoop(r.wf, r.id!, { max: 21 })).toMatchObject({ ok: false });
    expect(setLoop(r.wf, r.id!, { max: 2.5 })).toMatchObject({ ok: false });
    const w = ok(setLoop(r.wf, r.id!, { max: 5, until: 'failure' })).wf;
    expect(locate(w, r.id!)!.step).toMatchObject({ loop: { max: 5, until: 'failure' } });
    expect(setLoop(w, 'pratlas-2', { max: 2 })).toMatchObject({ ok: false });
  });
});

describe('mise en page et historique', () => {
  it('place les blocs sans position en colonnes selon les dépendances, sans écraser les autres', () => {
    const r = parseWorkflowYaml(`version: 1
name: l
steps:
  - { id: a, tool: pratlas }
  - { id: b, tool: pratlas, needs: [a] }
  - { id: c, tool: pratlas, needs: [a] }
  - { id: d, tool: pratlas, needs: [b, c], position: { x: 9, y: 9 } }
`);
    if (!r.ok) throw new Error('fixture');
    const wf = withLayout(r.value);
    const pos = (id: string) => locate(wf, id)!.step.position!;
    expect(pos('a').x).toBeLessThan(pos('b').x);
    expect(pos('b').x).toBe(pos('c').x);
    expect(pos('b').y).not.toBe(pos('c').y);
    expect(pos('d')).toEqual({ x: 9, y: 9 });
  });
  it('un workflow édité survit à un aller-retour YAML avec positions', () => {
    let wf = three();
    wf = ok(addLink(wf, 'pratlas', 'pratlas-2')).wf;
    wf = setParam(wf, 'pratlas', 'base', 'origin/dev');
    const back = parseWorkflowYaml(workflowToYaml(wf));
    expect(back).toEqual({ ok: true, value: wf });
  });
  it('annuler / rétablir', () => {
    const h = new History(1);
    h.push(2); h.push(3);
    expect(h.undo()).toBe(2); expect(h.undo()).toBe(1);
    expect(h.canUndo).toBe(false);
    expect(h.redo()).toBe(2);
    h.push(9);
    expect(h.canRedo).toBe(false);
    expect(h.undo()).toBe(2);
    h.reset(0);
    expect(h.value).toBe(0); expect(h.canUndo).toBe(false);
    const small = new History(0, 2); small.push(1); small.push(2); small.push(3);
    small.undo(); small.undo();
    expect(small.canUndo).toBe(false);
  });
});
