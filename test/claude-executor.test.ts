import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StreamParser, buildClaudeArgs, createClaudeExecutor, explainClaudeError } from '../electron/engine/claude-executor';
import { runWorkflow } from '../electron/engine/engine';
import { createProcessExecutor } from '../electron/engine/process-executor';
import { resolveOnPath } from '../electron/engine/which';
import { parseWorkflowYaml } from '../shared/workflow-yaml';
import { validateForRun } from '../shared/workflow-validate';
import type { ToolStep } from '../shared/workflow';

let dir: string;
let fakeClaude: string;

/** Faux « claude » : le comportement dépend de la consigne reçue sur l'entrée standard. */
const FAKE = `
let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  const out = (o) => console.log(JSON.stringify(o));
  const say = (text) => out({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  const result = (o) => out({ type: 'result', is_error: false, result: 'fini', total_cost_usd: 0.0123, permission_denials: [], ...o });
  out({ type: 'system', subtype: 'init' });
  if (input.startsWith('OK')) { say('bonjour'); out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read' }] } }); result({}); process.exit(0); }
  if (input.startsWith('ARGS')) { say(JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), input })); result({}); process.exit(0); }
  if (input.startsWith('AUTH')) { say('x'); result({ is_error: true, result: "Authentication error · Claude Code isn't signed in" }); process.exit(1); }
  if (input.startsWith('DENY')) { result({ permission_denials: [{ tool_name: 'Bash' }, { tool_name: 'Bash' }] }); process.exit(0); }
  if (input.startsWith('GARBAGE')) { console.error('plantage interne'); process.exit(2); }
  if (input.startsWith('SLEEP')) { setInterval(() => {}, 1000); return; }
  result({}); process.exit(0);
});
`;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-cc-'));
  fakeClaude = path.join(dir, 'fake-claude.js');
  await fs.writeFile(fakeClaude, FAKE);
});
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

const cmd = () => ({ program: process.execPath, prefixArgs: [fakeClaude] });
const step = (params: Record<string, unknown>): ToolStep => ({ kind: 'tool', id: 'c', tool: 'claude-code', params, needs: [], when: 'success' });
const run = async (params: Record<string, unknown>, extra: { signal?: AbortSignal; cwd?: string; killGraceMs?: number } = {}) => {
  const out: string[] = [];
  const outcome = await createClaudeExecutor({ command: cmd(), ...extra })(step(params), {
    signal: extra.signal ?? new AbortController().signal,
    onOutput: (_s, t) => out.push(t),
  });
  return { outcome, out: out.join('') };
};

describe('buildClaudeArgs (permissions strictes, A3)', () => {
  it('lecture seule par défaut : outils de lecture uniquement, dontAsk, sans invite', () => {
    const a = buildClaudeArgs({ prompt: 'x' });
    expect(a).toEqual(expect.arrayContaining(['-p', '--permission-mode', 'dontAsk', '--permission-prompts', 'none', '--no-session-persistence']));
    expect(a.slice(a.indexOf('--allowedTools') + 1)).toEqual(['Read', 'Grep', 'Glob']);
    expect(a[a.indexOf('--max-budget-usd') + 1]).toBe('2');
  });
  it('« edition » ajoute Edit et Write ; les outils supplémentaires sont ajoutés tels quels', () => {
    const a = buildClaudeArgs({ mode: 'edition', allowedTools: ['Bash(npm test:*)'], maxBudgetUsd: 0.5 });
    expect(a.slice(a.indexOf('--allowedTools') + 1)).toEqual(['Read', 'Grep', 'Glob', 'Edit', 'Write', 'Bash(npm test:*)']);
    expect(a[a.indexOf('--max-budget-usd') + 1]).toBe('0.5');
  });
  it('n\'utilise jamais bypassPermissions ni --dangerously-skip-permissions et ne met pas la consigne dans les arguments', () => {
    const all = buildClaudeArgs({ prompt: 'secret ; rm -rf /', mode: 'edition' }).join(' ');
    expect(all).not.toMatch(/bypass|dangerously|rm -rf/);
  });
});

describe('StreamParser', () => {
  it('reconstitue les lignes coupées entre deux morceaux et extrait le résultat', () => {
    const p = new StreamParser();
    const line = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'salut' }] } });
    expect(p.push(line.slice(0, 20))).toBe('');
    expect(p.push(line.slice(20) + '\n')).toBe('salut\n');
    const res = JSON.stringify({ type: 'result', is_error: false, result: 'ok', total_cost_usd: 0.5, permission_denials: [{ tool_name: 'Bash' }] });
    expect(p.push(res)).toBe('');
    expect(p.flush()).toContain('terminé');
    expect(p.result).toMatchObject({ isError: false, costUsd: 0.5, denials: ['Bash'] });
  });
  it('affiche telle quelle une ligne qui n\'est pas du JSON et ignore les messages inconnus', () => {
    const p = new StreamParser();
    expect(p.push('texte brut\n{"type":"system"}\n')).toBe('texte brut\n');
  });
});

describe('explainClaudeError', () => {
  it('explique l\'absence de connexion et le budget', () => {
    expect(explainClaudeError("Authentication error · isn't signed in")).toMatch(/pas connecté.*claude/);
    expect(explainClaudeError('Exceeded budget')).toMatch(/Budget/);
    expect(explainClaudeError('')).toMatch(/erreur/);
  });
});

describe('createClaudeExecutor (faux claude)', () => {
  it('réussit et affiche le texte lisible, les outils utilisés et le coût', async () => {
    const { outcome, out } = await run({ prompt: 'OK fais ça' });
    expect(outcome).toEqual({ exitCode: 0 });
    expect(out).toContain('bonjour');
    expect(out).toContain('[outil] Read');
    expect(out).toMatch(/coût 0\.0123 USD/);
  });
  it('envoie la consigne sur l\'entrée standard, applique les options et le dossier cible', async () => {
    const target = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-target-'));
    try {
      const { out } = await run({ prompt: 'ARGS demande', mode: 'edition', dir: target });
      const info = JSON.parse(out.split('\n')[0]!) as { argv: string[]; cwd: string; input: string };
      expect(info.input).toBe('ARGS demande');
      expect(info.argv).not.toContain('ARGS demande');
      expect(info.argv).toContain('Edit');
      expect(info.cwd).toBe(await fs.realpath(target));
    } finally { await fs.rm(target, { recursive: true, force: true }); }
  });
  it('utilise le dossier par défaut de l\'exécuteur quand le bloc n\'en donne pas', async () => {
    const { out } = await run({ prompt: 'ARGS' }, { cwd: dir });
    expect((JSON.parse(out.split('\n')[0]!) as { cwd: string }).cwd).toBe(await fs.realpath(dir));
  });
  it('signale Claude Code non connecté avec une explication claire', async () => {
    const { outcome } = await run({ prompt: 'AUTH' });
    expect(outcome.exitCode).toBe(1);
    expect(outcome.error).toMatch(/pas connecté/);
  });
  it('signale les outils refusés sans échouer', async () => {
    const { outcome, out } = await run({ prompt: 'DENY' });
    expect(outcome.exitCode).toBe(0);
    expect(out).toMatch(/\[refusé\] Bash/);
  });
  it('échoue avec la sortie d\'erreur quand Claude plante sans résultat', async () => {
    const { outcome } = await run({ prompt: 'GARBAGE' });
    expect(outcome.exitCode).toBe(2);
    expect(outcome.error).toMatch(/plantage interne/);
  });
  it('refuse une consigne vide', async () => {
    expect((await run({ prompt: '  ' })).outcome.error).toMatch(/vide/);
  });
  it('arrête l\'étape au délai maximal avec un message clair', async () => {
    const out = await createClaudeExecutor({ command: cmd(), killGraceMs: 100 })(
      step({ prompt: 'SLEEP', timeoutMinutes: 0.005 }),
      { signal: new AbortController().signal, onOutput: () => {} },
    );
    expect(out.exitCode).toBeNull();
    expect(out.error).toMatch(/Délai dépassé/);
  }, 10_000);
  it('s\'arrête à la demande de l\'utilisateur', async () => {
    const c = new AbortController();
    const p = run({ prompt: 'SLEEP' }, { signal: c.signal, killGraceMs: 100 });
    await new Promise((r) => setTimeout(r, 300));
    c.abort();
    const { outcome } = await p;
    expect(outcome).toEqual({ exitCode: null });
  }, 10_000);
  it('signale Claude Code introuvable avec la marche à suivre', async () => {
    const out = await createClaudeExecutor({ command: { program: path.join(dir, 'absent') } })(step({ prompt: 'OK' }), { signal: new AbortController().signal, onOutput: () => {} });
    expect(out.error).toMatch(/introuvable.*npm install/);
  });
});

describe('intégration moteur + Claude Code', () => {
  it('une boucle « tests puis Claude corrige » avec un faux claude', async () => {
    const w = parseWorkflowYaml('version: 1\nname: t\nsteps:\n  - { id: c, tool: claude-code, prompt: "OK corrige", params: { mode: edition } }');
    if (!w.ok) throw new Error('fixture');
    expect(validateForRun(w.value).ok).toBe(true);
    const r = await runWorkflow(w.value, { executor: createProcessExecutor({ projectsDir: dir, claudeCommand: cmd() }) });
    expect(r.status).toBe('success');
  });
  it('valide les paramètres Claude Code (mode inconnu, délai hors limites)', () => {
    const w = parseWorkflowYaml('version: 1\nname: t\nsteps:\n  - { id: c, tool: claude-code, prompt: x, params: { mode: tout, timeoutMinutes: 999 } }');
    if (!w.ok) throw new Error('fixture');
    expect(validateForRun(w.value).ok).toBe(false);
  });
});

describe('resolveOnPath', () => {
  it('trouve un exécutable du PATH et renvoie null sinon', async () => {
    const bin = path.join(dir, 'monoutil');
    await fs.writeFile(bin, '#!/bin/sh\n', { mode: 0o755 });
    expect(await resolveOnPath('monoutil', { PATH: `/nexiste/pas:${dir}` }, 'linux')).toBe(bin);
    expect(await resolveOnPath('absent', { PATH: dir }, 'linux')).toBeNull();
  });
  it('sous Windows, essaie les extensions .exe et .cmd', async () => {
    await fs.writeFile(path.join(dir, 'claude.cmd'), '');
    expect(await resolveOnPath('claude', { PATH: dir }, 'win32')).toBe(path.join(dir, 'claude.cmd'));
  });
});
