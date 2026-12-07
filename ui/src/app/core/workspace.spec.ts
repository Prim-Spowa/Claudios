import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { API, createMemoryApi } from './api';
import { Workspace } from './workspace';
import { emptyWorkflow, type Workflow } from '@shared/workflow';

function setup(): Workspace {
  TestBed.configureTestingModule({ providers: [{ provide: API, useValue: createMemoryApi() }] });
  return TestBed.inject(Workspace);
}

describe('Workspace', () => {
  let ws: Workspace;
  beforeEach(() => { TestBed.resetTestingModule(); ws = setup(); });

  it('ajoute des blocs, les relie, puis annule', () => {
    ws.add('specreview-lint', { x: 40, y: 40 });
    ws.add('pratlas', { x: 300, y: 40 });
    const [a, b] = ws.workflow().steps.map((s) => s.id);
    expect(ws.link(a!, b!)).toBe(true);
    expect(ws.workflow().steps[1]!.needs).toEqual([a]);
    ws.undo();
    expect(ws.workflow().steps[1]!.needs).toEqual([]);
    expect(ws.dirty()).toBe(true);
  });

  it('refuse un cycle avec un message', () => {
    ws.add('pratlas', { x: 0, y: 0 }); ws.add('flakeradar', { x: 200, y: 0 });
    const [a, b] = ws.workflow().steps.map((s) => s.id);
    ws.link(a!, b!);
    expect(ws.link(b!, a!)).toBe(false);
    expect(ws.message()).toBeTruthy();
  });

  it('enregistre, liste, rouvre', async () => {
    ws.rename('Mon flux'); ws.add('pratlas', { x: 0, y: 0 });
    expect(await ws.save()).toBe(true);
    expect(ws.files().map((f) => f.name)).toEqual(['Mon flux']);
    const id = ws.fileId()!;
    ws.newWorkflow();
    await ws.open(id);
    expect(ws.workflow().name).toBe('Mon flux');
    expect(ws.dirty()).toBe(false);
  });

  it('US7 : renomme, duplique, supprime', async () => {
    ws.rename('Base'); await ws.save();
    const id = ws.fileId()!;
    expect(await ws.renameFile(id, 'Renommé')).toBe(true);
    expect(ws.workflow().name).toBe('Renommé');
    expect(await ws.duplicateFile(id)).toBe(true);
    expect(ws.files().map((f) => f.name).sort()).toEqual(['Renommé', 'Renommé (copie)']);
    expect(await ws.deleteFile(id)).toBe(true);
    expect(ws.files().map((f) => f.name)).toEqual(['Renommé (copie)']);
    expect(ws.fileId()).toBeNull();
  });

  it('US6 : un YAML invalide n\'est pas appliqué, et indique la ligne', () => {
    ws.add('pratlas', { x: 0, y: 0 });
    const before = ws.workflow();
    const issues = ws.applyYaml('version: 1\nname: x\nsteps:\n  - id: a\n   tool: [oops\n');
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]!.line).toBeGreaterThan(0);
    expect(ws.workflow()).toBe(before);
  });

  it('US6 : un YAML modifié à la main est appliqué (annulable)', () => {
    ws.add('pratlas', { x: 0, y: 0 });
    const text = ws.yamlText().replace('name: nouveau-workflow', 'name: Écrit à la main');
    expect(ws.applyYaml(text)).toEqual([]);
    expect(ws.workflow().name).toBe('Écrit à la main');
    ws.undo();
    expect(ws.workflow().name).toBe('nouveau-workflow');
  });

  it('US16 : un brouillon s\'ouvre non enregistré', () => {
    const draft: Workflow = { ...emptyWorkflow('brouillon'), steps: [{ kind: 'tool', id: 'a', tool: 'pratlas', params: {}, needs: [], when: 'success' }] };
    ws.openDraft(draft);
    expect(ws.workflow().name).toBe('brouillon');
    expect(ws.fileId()).toBeNull();
    expect(ws.dirty()).toBe(true);
    expect(ws.workflow().steps[0]!.position).toBeTruthy();
  });
});
