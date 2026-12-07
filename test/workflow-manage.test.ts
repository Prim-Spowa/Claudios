import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deleteWorkflow, duplicateWorkflow, listWorkflows, loadWorkflow, renameWorkflowFile, saveWorkflow } from '../electron/workflow-store';
import { emptyWorkflow, type Workflow } from '../shared/workflow';

let dir: string;
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-wm-')); });
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

const wf = (name: string): Workflow => ({ ...emptyWorkflow(name), steps: [{ kind: 'tool', id: 'a', tool: 'pratlas', params: {}, needs: [], when: 'success' }] });

describe('US7 gérer les workflows', () => {
  it('duplique avec un nouveau nom visible dans la liste', async () => {
    await saveWorkflow(dir, 'pr', wf('Contrôles PR'));
    const r = await duplicateWorkflow(dir, 'pr');
    expect(r.ok && r.value.name).toBe('Contrôles PR (copie)');
    const list = await listWorkflows(dir);
    expect(list.map((e) => e.name).sort()).toEqual(['Contrôles PR', 'Contrôles PR (copie)']);
    const second = await duplicateWorkflow(dir, 'pr');
    expect(second.ok && second.value.fileId).not.toBe(r.ok && r.value.fileId);
  });

  it('renomme sans toucher au contenu ni au fichier', async () => {
    await saveWorkflow(dir, 'pr', wf('Ancien'));
    expect((await renameWorkflowFile(dir, 'pr', '  Nouveau  ')).ok).toBe(true);
    const r = await loadWorkflow(dir, 'pr');
    expect(r.ok && r.value.name).toBe('Nouveau');
    expect(r.ok && r.value.steps).toHaveLength(1);
    expect((await renameWorkflowFile(dir, 'pr', '  ')).ok).toBe(false);
  });

  it('supprime le fichier, et refuse un identifiant hors dossier', async () => {
    await saveWorkflow(dir, 'pr', wf('X'));
    expect((await deleteWorkflow(dir, 'pr')).ok).toBe(true);
    expect(await listWorkflows(dir)).toEqual([]);
    expect((await deleteWorkflow(dir, 'pr')).ok).toBe(false);
    expect((await deleteWorkflow(dir, '../secret')).ok).toBe(false);
  });
});

describe('US6 modification à la main', () => {
  it('une modification du nom dans le fichier est relue', async () => {
    await saveWorkflow(dir, 'pr', wf('Avant'));
    const file = path.join(dir, 'pr.yaml');
    await fs.writeFile(file, (await fs.readFile(file, 'utf8')).replace('name: Avant', 'name: Après'));
    const r = await loadWorkflow(dir, 'pr');
    expect(r.ok && r.value.name).toBe('Après');
  });

  it('un fichier invalide indique la ligne et n\'est pas modifié', async () => {
    const file = path.join(dir, 'bad.yaml');
    const text = 'version: 1\nname: x\nsteps:\n  - id: a\n   tool: [oops\n';
    await fs.writeFile(file, text);
    const r = await loadWorkflow(dir, 'bad');
    expect(!r.ok && r.issues[0]?.line).toBeGreaterThan(0);
    expect(await fs.readFile(file, 'utf8')).toBe(text);
    const list = await listWorkflows(dir);
    expect(list[0]?.error).toBeTruthy();
  });
});
