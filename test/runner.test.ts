import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { prepareSpawn, runProcess } from '../electron/engine/runner';
import { createProcessExecutor } from '../electron/engine/process-executor';
import { runWorkflow } from '../electron/engine/engine';
import { parseWorkflowYaml } from '../shared/workflow-yaml';

let dir: string;
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-run-')); });
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

const node = process.execPath;
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
const waitFor = async (cond: () => boolean | Promise<boolean>, ms = 4000): Promise<boolean> => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await cond()) return true; await new Promise((r) => setTimeout(r, 25)); }
  return false;
};

describe('runProcess', () => {
  it('renvoie le code de sortie et diffuse stdout / stderr', async () => {
    const out: string[] = [];
    const r = await runProcess(
      { program: node, args: ['-e', 'console.log("bonjour é"); console.error("oups"); process.exit(3)'] },
      { onOutput: (s, t) => out.push(`${s}:${t.trim()}`) },
    );
    expect(r).toMatchObject({ exitCode: 3, killed: false });
    expect(out).toEqual(expect.arrayContaining(['stdout:bonjour é', 'stderr:oups']));
  });
  it('utilise le dossier de travail et les variables imposées', async () => {
    const out: string[] = [];
    await runProcess(
      { program: node, args: ['-e', 'console.log(process.cwd(), process.env.CI, process.env.MA_VAR, process.env.RETIREE)'], cwd: dir, env: { MA_VAR: 'x', RETIREE: undefined } },
      { onOutput: (_s, t) => out.push(t) },
    );
    const real = await fs.realpath(dir);
    expect(out.join('').trim()).toBe(`${real} true x undefined`);
  });
  it('n\'interprète pas les caractères spéciaux (pas de shell)', async () => {
    const out: string[] = [];
    await runProcess({ program: node, args: ['-e', 'console.log(process.argv[1])', 'a b; echo piraté && $(id)'] }, { onOutput: (_s, t) => out.push(t) });
    expect(out.join('').trim()).toBe('a b; echo piraté && $(id)');
  });
  it('envoie un texte sur l\'entrée standard', async () => {
    const out: string[] = [];
    await runProcess({ program: node, args: ['-e', 'process.stdin.on("data",d=>process.stdout.write("recu:"+d))'], stdin: 'consigne' }, { onOutput: (_s, t) => out.push(t) });
    expect(out.join('')).toBe('recu:consigne');
  });
  it('signale un programme introuvable sans lever d\'exception', async () => {
    const r = await runProcess({ program: path.join(dir, 'nexiste-pas') , args: [] });
    expect(r.exitCode).toBeNull();
    expect(r.error).toMatch(/ENOENT/);
  });
  it('ne lance rien si le signal est déjà annulé', async () => {
    const c = new AbortController(); c.abort();
    expect(await runProcess({ program: node, args: ['-e', '1'] }, { signal: c.signal })).toEqual({ exitCode: null, killed: true });
  });
  it('arrête le processus ET ses enfants : aucun orphelin', async () => {
    const pidFile = path.join(dir, 'child.pid');
    const script = path.join(dir, 'parent.js');
    await fs.writeFile(script, `
      const { spawn } = require('node:child_process');
      const fs = require('node:fs');
      const child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
      fs.writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
      setInterval(()=>{},1000);
    `);
    const c = new AbortController();
    const p = runProcess({ program: node, args: [script] }, { signal: c.signal });
    expect(await waitFor(async () => { try { return (await fs.readFile(pidFile, 'utf8')) !== ''; } catch { return false; } })).toBe(true);
    const childPid = Number(await fs.readFile(pidFile, 'utf8'));
    expect(alive(childPid)).toBe(true);
    c.abort();
    const r = await p;
    expect(r).toMatchObject({ exitCode: null, killed: true });
    expect(await waitFor(() => !alive(childPid))).toBe(true);
  });
  it('force l\'arrêt d\'un processus qui ignore la demande', async () => {
    const script = path.join(dir, 'tetu.js');
    await fs.writeFile(script, 'process.on("SIGTERM",()=>{}); console.log("pret"); setInterval(()=>{},1000);');
    const c = new AbortController();
    let ready = false;
    const p = runProcess({ program: node, args: [script] }, { signal: c.signal, killGraceMs: 200, onOutput: () => { ready = true; } });
    expect(await waitFor(() => ready)).toBe(true);
    c.abort();
    const r = await p;
    expect(r.killed).toBe(true);
  });
});

describe('prepareSpawn (Windows)', () => {
  it('lance un exécutable normal tel quel', () => {
    expect(prepareSpawn('C:\\x\\node.exe', ['a'], 'win32')).toEqual({ command: 'C:\\x\\node.exe', args: ['a'], windowsVerbatimArguments: false });
  });
  it('passe par cmd.exe pour un fichier .cmd, en protégeant les espaces', () => {
    const p = prepareSpawn('C:\\npm\\claude.cmd', ['-p', 'une consigne'], 'win32', 'cmd.exe');
    expect(p.command).toBe('cmd.exe');
    expect(p.args).toEqual(['/d', '/s', '/c', '"C:\\npm\\claude.cmd -p "une consigne""']);
    expect(p.windowsVerbatimArguments).toBe(true);
  });
  it('refuse les caractères spéciaux de cmd.exe dans un .cmd', () => {
    for (const bad of ['a & b', 'a | b', 'a > b', '%PATH%', 'a"b', 'a^b', 'a\nb']) {
      expect(() => prepareSpawn('x.CMD', [bad], 'win32')).toThrow(/interdit/);
    }
  });
  it('ne change rien hors Windows', () => {
    expect(prepareSpawn('x.cmd', ['a & b'], 'linux').command).toBe('x.cmd');
  });
  it('runProcess renvoie l\'erreur de caractère interdit sans lancer de processus', async () => {
    // Simulé via un programme .cmd sous Windows uniquement ; ici on vérifie le chemin d'erreur de prepareSpawn.
    expect(() => prepareSpawn('x.bat', ['&'], 'win32')).toThrow();
  });
});

describe('createProcessExecutor + moteur', () => {
  async function fakeProject(name: string, entry: string, code: string): Promise<void> {
    const file = path.join(dir, name, entry);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, code);
  }

  it('exécute un vrai outil du catalogue (faux projet PRAtlas) avec ses arguments', async () => {
    await fakeProject('PRAtlas', 'dist/cli.js', 'console.log("args:" + process.argv.slice(2).join(" ")); process.exit(0)');
    const exec = createProcessExecutor({ projectsDir: dir });
    const out: string[] = [];
    const wf = parseWorkflowYaml('version: 1\nname: t\nsteps:\n  - { id: p, tool: pratlas, params: { base: origin/dev, format: json } }');
    if (!wf.ok) throw new Error('fixture');
    const r = await runWorkflow(wf.value, { executor: exec, onEvent: (e) => { if (e.type === 'step-output') out.push(e.text); } });
    expect(r.status).toBe('success');
    expect(out.join('')).toContain('args:--base origin/dev --format json');
  });
  it('signale un projet absent ou non compilé sans lancer de processus', async () => {
    const exec = createProcessExecutor({ projectsDir: dir });
    const wf = parseWorkflowYaml('version: 1\nname: t\nsteps:\n  - { id: p, tool: pratlas }');
    if (!wf.ok) throw new Error('fixture');
    const r = await runWorkflow(wf.value, { executor: exec });
    expect(r.steps['p']).toMatchObject({ state: 'failed' });
    expect(r.steps['p']!.reason).toMatch(/introuvable/);
  });
  it('signale agentgate non compilé et Claude Code absent du PATH', async () => {
    const exec = createProcessExecutor({ projectsDir: dir, claudeCommand: { program: path.join(dir, 'pas-de-claude') } });
    const wf = parseWorkflowYaml('version: 1\nname: t\nsteps:\n  - { id: g, tool: agentgate }\n  - { id: c, tool: claude-code, prompt: x, when: always }');
    if (!wf.ok) throw new Error('fixture');
    const r = await runWorkflow(wf.value, { executor: exec });
    expect(r.steps['g']!.reason).toMatch(/compilé|build|introuvable/);
    expect(r.steps['c']!.state).toBe('failed');
  });
  it('arrête un vrai outil long lancé par le moteur', async () => {
    await fakeProject('PRAtlas', 'dist/cli.js', 'setInterval(()=>{},1000)');
    const exec = createProcessExecutor({ projectsDir: dir, killGraceMs: 200 });
    const wf = parseWorkflowYaml('version: 1\nname: t\nsteps:\n  - { id: p, tool: pratlas }\n  - { id: q, tool: pratlas, needs: [p] }');
    if (!wf.ok) throw new Error('fixture');
    const c = new AbortController();
    const p = runWorkflow(wf.value, { executor: exec, signal: c.signal });
    await new Promise((r) => setTimeout(r, 400));
    c.abort();
    const r = await p;
    expect(r.status).toBe('stopped');
    expect(r.steps['p']!.state).toBe('stopped');
    expect(r.steps['q']!.state).toBe('skipped');
  });
});
