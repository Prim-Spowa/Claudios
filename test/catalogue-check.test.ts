import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCatalogue, checkTool, resolveEntry } from '../electron/catalogue-check';
import { loadSettings, saveSettings } from '../electron/settings';
import { getTool } from '../shared/catalogue';

let dir: string;
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-')); });
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

const tool = (id: string) => getTool(id)!;

describe('catalogue-check', () => {
  it('signale que le dossier des projets n\'est pas réglé', async () => {
    expect((await checkTool(tool('pratlas'), null)).state).toBe('no-projects-dir');
  });
  it('signale un dossier de projet absent', async () => {
    expect((await checkTool(tool('pratlas'), dir)).state).toBe('folder-missing');
  });
  it('signale un projet non compilé', async () => {
    await fs.mkdir(path.join(dir, 'PRAtlas'));
    expect((await checkTool(tool('pratlas'), dir)).state).toBe('entry-missing');
  });
  it('signale un outil prêt avec le chemin du point d\'entrée', async () => {
    await fs.mkdir(path.join(dir, 'PRAtlas', 'dist'), { recursive: true });
    await fs.writeFile(path.join(dir, 'PRAtlas', 'dist', 'cli.js'), '');
    const s = await checkTool(tool('pratlas'), dir);
    expect(s).toMatchObject({ state: 'ready' });
    expect((s as { entryPath: string }).entryPath).toBe(path.join(dir, 'PRAtlas', 'dist', 'cli.js'));
  });
  it('agentgate est prêt quand dist/cli.cjs existe, « non compilé » sinon', async () => {
    await fs.mkdir(path.join(dir, 'AgentGate'));
    expect((await checkTool(tool('agentgate'), dir)).state).toBe('entry-missing');
    await fs.mkdir(path.join(dir, 'AgentGate', 'dist'));
    await fs.writeFile(path.join(dir, 'AgentGate', 'dist', 'cli.cjs'), '');
    expect((await checkTool(tool('agentgate'), dir)).state).toBe('ready');
  });
  it('Claude Code ne dépend pas du dossier des projets', async () => {
    expect((await checkTool(tool('claude-code'), null)).state).toBe('ready');
  });
  it('refuse un point d\'entrée qui sort du dossier du projet', () => {
    const evil = { ...tool('pratlas'), entry: '../../etc/passwd' };
    expect(resolveEntry(evil, dir)).toBeNull();
  });
  it('vérifie tout le catalogue', async () => {
    const all = await checkCatalogue(dir);
    expect(all.length).toBeGreaterThan(5);
  });
});

describe('settings', () => {
  it('retourne les valeurs par défaut si le fichier est absent ou corrompu', async () => {
    expect(await loadSettings(path.join(dir, 'absent.json'))).toEqual({ projectsDir: null });
    await fs.writeFile(path.join(dir, 'bad.json'), '{pas du json');
    expect(await loadSettings(path.join(dir, 'bad.json'))).toEqual({ projectsDir: null });
  });
  it('enregistre puis relit le dossier des projets', async () => {
    const f = path.join(dir, 'sub', 'settings.json');
    await saveSettings(f, { projectsDir: 'C:\\Projets' });
    expect(await loadSettings(f)).toEqual({ projectsDir: 'C:\\Projets' });
  });
  it('ignore un dossier vide ou d\'un mauvais type', async () => {
    const f = path.join(dir, 's.json');
    await fs.writeFile(f, JSON.stringify({ projectsDir: 42 }));
    expect(await loadSettings(f)).toEqual({ projectsDir: null });
  });
});
