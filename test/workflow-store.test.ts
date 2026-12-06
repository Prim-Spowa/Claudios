import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freeFileId, listWorkflows, loadWorkflow, saveWorkflow, slugify } from '../electron/workflow-store';
import { parseWorkflowYaml } from '../shared/workflow-yaml';
import type { Workflow } from '../shared/workflow';

let dir: string;
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-wf-')); });
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

const FIVE = `version: 1
name: cinq-blocs
steps:
  - { id: a, tool: specreview-lint, params: { spec: s.md }, position: { x: 0, y: 0 } }
  - { id: b, tool: claude-code, prompt: "fais", needs: [a], position: { x: 200, y: 0 } }
  - { id: c, tool: pratlas, needs: [b], position: { x: 400, y: 0 } }
  - { id: d, tool: secu-echo, needs: [b], position: { x: 400, y: 100 } }
  - { id: e, tool: claude-code, prompt: "corrige", needs: [c, d], when: failure, position: { x: 600, y: 50 } }
`;
const five = (): Workflow => {
  const r = parseWorkflowYaml(FIVE);
  if (!r.ok) throw new Error('fixture invalide');
  return r.value;
};

describe('workflow-store', () => {
  it('enregistre puis rouvre un workflow de cinq blocs identique', async () => {
    const wf = five();
    expect((await saveWorkflow(dir, 'cinq-blocs', wf)).ok).toBe(true);
    const back = await loadWorkflow(dir, 'cinq-blocs');
    expect(back).toEqual({ ok: true, value: wf });
  });
  it('produit un fichier lisible dans un éditeur de texte', async () => {
    await saveWorkflow(dir, 'cinq-blocs', five());
    const text = await fs.readFile(path.join(dir, 'cinq-blocs.yaml'), 'utf8');
    expect(text).toMatch(/- id: a\n/);
    expect(text).toContain('needs:');
  });
  it('n\'écrase pas un fichier valide quand le workflow à enregistrer est invalide', async () => {
    await saveWorkflow(dir, 'x', five());
    const before = await fs.readFile(path.join(dir, 'x.yaml'), 'utf8');
    const broken = { ...five(), name: '' };
    expect((await saveWorkflow(dir, 'x', broken)).ok).toBe(false);
    expect(await fs.readFile(path.join(dir, 'x.yaml'), 'utf8')).toBe(before);
    expect((await fs.readdir(dir)).filter((n) => n.endsWith('.tmp'))).toEqual([]);
  });
  it('ouvre un fichier invalide avec une erreur claire sans le modifier', async () => {
    const content = 'version: 1\nname: a\nsteps:\n  - { id: a, tool: inconnu }\n';
    await fs.writeFile(path.join(dir, 'casse.yaml'), content);
    const r = await loadWorkflow(dir, 'casse');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]!.message).toMatch(/Outil inconnu/);
    expect(await fs.readFile(path.join(dir, 'casse.yaml'), 'utf8')).toBe(content);
  });
  it('signale un fichier absent', async () => {
    const r = await loadWorkflow(dir, 'rien');
    expect(r.ok).toBe(false);
  });
  it('refuse un nom de fichier qui sort du dossier', async () => {
    expect((await loadWorkflow(dir, '../secret')).ok).toBe(false);
    expect((await saveWorkflow(dir, '../evil', five())).ok).toBe(false);
    expect((await saveWorkflow(dir, 'a/b', five())).ok).toBe(false);
  });
  it('liste les workflows, y compris les fichiers invalides avec leur erreur', async () => {
    await saveWorkflow(dir, 'bon', five());
    await fs.writeFile(path.join(dir, 'mauvais.yaml'), 'ceci: [pas un workflow');
    await fs.writeFile(path.join(dir, 'note.txt'), 'ignoré');
    const list = await listWorkflows(dir);
    expect(list).toHaveLength(2);
    expect(list.find((e) => e.fileId === 'bon')).toMatchObject({ name: 'cinq-blocs' });
    expect(list.find((e) => e.fileId === 'mauvais')?.error).toBeTruthy();
  });
  it('liste vide si le dossier n\'existe pas', async () => {
    expect(await listWorkflows(path.join(dir, 'absent'))).toEqual([]);
  });
  it('slugify et identifiant libre', async () => {
    expect(slugify('Mon pipeline PR é!')).toBe('mon-pipeline-pr-e');
    expect(slugify('***')).toBe('workflow');
    await saveWorkflow(dir, 'test', five());
    expect(await freeFileId(dir, 'Test')).toBe('test-2');
    expect(await freeFileId(dir, 'Autre')).toBe('autre');
  });
});
