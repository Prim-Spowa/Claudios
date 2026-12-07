import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkPrerequisites, missingToIssues } from '../electron/prerequisites';
import { parseWorkflowYaml } from '../shared/workflow-yaml';

let dir: string;
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-pre-')); });
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

const wf = (y: string) => { const r = parseWorkflowYaml(y); if (!r.ok) throw new Error('fixture'); return r.value; };
const W = wf(`version: 1
name: p
steps:
  - { id: a, tool: pratlas }
  - { id: b, tool: claude-code, prompt: x, needs: [a] }
  - id: l
    loop: { steps: [ { id: z, tool: flakeradar, params: { cmd: x, reports: [r] } } ] }
`);
/** PATH ne contenant que `node` (un lien) : ni `claude` ni autre chose. */
async function nodeOnly(): Promise<NodeJS.ProcessEnv> {
  const bin = path.join(dir, 'bin-node');
  await fs.mkdir(bin, { recursive: true });
  await fs.symlink(process.execPath, path.join(bin, 'node')).catch(() => { /* déjà créé */ });
  return { PATH: bin };
}
const emptyPath = (): NodeJS.ProcessEnv => ({ PATH: path.join(dir, 'vide') });

async function build(project: string, entry: string): Promise<void> {
  const f = path.join(dir, project, entry);
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, '');
}

describe('checkPrerequisites (ST12)', () => {
  it('tout présent : aucune alerte', async () => {
    await build('PRAtlas', 'dist/cli.js'); await build('FlakeRadar', 'dist/cli.js');
    const fakeClaude = path.join(dir, 'claude'); await fs.writeFile(fakeClaude, '');
    expect(await checkPrerequisites(W, { projectsDir: dir, claudeCommand: { program: fakeClaude }, env: await nodeOnly() })).toEqual([]);
  });
  it('distingue un projet absent d\'un projet présent mais non compilé, boucles comprises', async () => {
    await fs.mkdir(path.join(dir, 'PRAtlas')); // présent, pas de dist
    const m = await checkPrerequisites(W, { projectsDir: dir, claudeCommand: { program: process.execPath }, env: await nodeOnly() });
    expect(m.find((x) => x.toolId === 'pratlas')).toMatchObject({ kind: 'not-built', stepIds: ['a'] });
    expect(m.find((x) => x.toolId === 'flakeradar')).toMatchObject({ kind: 'folder-missing', stepIds: ['z'] });
    expect(m.find((x) => x.toolId === 'pratlas')!.message).toMatch(/npm run build/);
  });
  it('signale le dossier des projets non réglé pour chaque outil utilisé', async () => {
    const m = await checkPrerequisites(W, { projectsDir: null, claudeCommand: { program: process.execPath }, env: await nodeOnly() });
    expect(m.filter((x) => x.kind === 'projects-dir').map((x) => x.toolId).sort()).toEqual(['flakeradar', 'pratlas']);
  });
  it('signale Claude Code absent avec la marche à suivre, seulement s\'il est utilisé', async () => {
    await build('PRAtlas', 'dist/cli.js'); await build('FlakeRadar', 'dist/cli.js');
    const m = await checkPrerequisites(W, { projectsDir: dir, env: await nodeOnly() });
    expect(m.find((x) => x.kind === 'claude')!.message).toMatch(/npm install/);
    const solo = wf('version: 1\nname: p\nsteps:\n  - { id: a, tool: pratlas }');
    expect((await checkPrerequisites(solo, { projectsDir: dir, env: await nodeOnly() })).some((x) => x.kind === 'claude')).toBe(false);
  });
  it('signale Node absent du PATH', async () => {
    await build('PRAtlas', 'dist/cli.js');
    const solo = wf('version: 1\nname: p\nsteps:\n  - { id: a, tool: pratlas }');
    const m = await checkPrerequisites(solo, { projectsDir: dir, env: emptyPath() });
    expect(m).toEqual([expect.objectContaining({ kind: 'node', toolId: 'node', stepIds: ['a'] })]);
  });
  it('signale agentgate non compilé tant que dist/cli.cjs manque', async () => {
    await fs.mkdir(path.join(dir, 'AgentGate'), { recursive: true });
    const m = await checkPrerequisites(wf('version: 1\nname: p\nsteps:\n  - { id: g, tool: agentgate }'), { projectsDir: dir, env: await nodeOnly() });
    expect(m[0]).toMatchObject({ kind: 'not-built' });
  });
  it('un workflow vide n\'a aucun prérequis', async () => {
    expect(await checkPrerequisites(wf('version: 1\nname: v\nsteps: []'), { projectsDir: null, env: emptyPath() })).toEqual([]);
  });
  it('missingToIssues liste les étapes concernées', async () => {
    const m = await checkPrerequisites(W, { projectsDir: null, claudeCommand: { program: process.execPath }, env: await nodeOnly() });
    const issues = missingToIssues(m);
    expect(issues[0]!.path).toMatch(/^étapes : /);
  });
  it('signale un dossier cible introuvable et accepte un dossier existant', async () => {
    const solo = wf('version: 1\nname: v\nsteps: []');
    const bad = await checkPrerequisites(solo, { projectsDir: dir, targetDir: path.join(dir, 'nexiste-pas'), env: emptyPath() });
    expect(bad).toEqual([expect.objectContaining({ kind: 'target-dir' })]);
    expect(await checkPrerequisites(solo, { projectsDir: dir, targetDir: dir, env: emptyPath() })).toEqual([]);
  });
});
