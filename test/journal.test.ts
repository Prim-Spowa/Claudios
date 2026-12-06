import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RunJournal, cleanOutput, MAX_LOG_BYTES } from '../electron/journal';
import { RunManager } from '../electron/run-manager';
import { OutputBatcher } from '../electron/output-batcher';
import { parseWorkflowYaml } from '../shared/workflow-yaml';
import { logFileName } from '../shared/report';
import type { StepExecutor } from '../electron/engine/engine';
import type { EngineEvent } from '../shared/run-types';

let root: string;
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-j-')); });
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

const wf = (y: string) => { const r = parseWorkflowYaml(y); if (!r.ok) throw new Error('fixture'); return r.value; };

/** Lance un workflow avec un faux exécuteur et le journal ; renvoie le journal et l'identifiant. */
async function runWith(y: string, executor: StepExecutor, j = new RunJournal(root)) {
  let id = '';
  const m = new RunManager({
    makeExecutor: () => executor,
    send: (runId, e) => { id = runId; j.handle(runId, e); },
    onBegin: (runId, w) => { void j.begin(runId, w); },
  });
  const start = await m.start(wf(y));
  if (!start.ok) throw new Error(JSON.stringify(start.issues));
  const result = await m.wait();
  await j.flush();
  return { j, id, result: result! };
}

const THREE = `version: 1
name: trois
steps:
  - { id: a, tool: pratlas }
  - { id: b, tool: pratlas, needs: [a] }
  - { id: c, tool: pratlas, needs: [a] }
  - { id: d, tool: pratlas, needs: [a] }
  - { id: e, tool: pratlas, needs: [b, c, d] }
`;
const talk: StepExecutor = async (step, ctx) => {
  ctx.onOutput('stdout', `ligne 1 de ${step.id}\n`);
  await new Promise((r) => setTimeout(r, 10));
  ctx.onOutput('stdout', `ligne 2 de ${step.id}\n`);
  return { exitCode: step.id === 'd' ? 1 : 0 };
};

describe('cleanOutput', () => {
  it('retire les codes de couleur et normalise les fins de ligne', () => {
    expect(cleanOutput('\u001b[31mrouge\u001b[0m\r\nfin\rprogrès')).toBe('rouge\nfin\nprogrès');
    expect(cleanOutput('\u001b]0;titre\u0007texte')).toBe('texte');
  });
});

describe('journal : logs séparés par étape (ST14)', () => {
  it('écrit un fichier de log par étape, sans mélange, avec trois étapes parallèles', async () => {
    const { j, id } = await runWith(THREE, talk);
    const logs = (await j.listLogs(id)).map((l) => l.file);
    expect(logs).toEqual(['a.log', 'b.log', 'c.log', 'd.log']);
    for (const s of ['b', 'c', 'd']) {
      const c = await j.readLog(id, `${s}.log`);
      expect(c!.text).toBe(`ligne 1 de ${s}\nligne 2 de ${s}\n`);
    }
  });
  it('préfixe la sortie d\'erreur, y compris une dernière ligne sans saut de ligne', async () => {
    const { j, id } = await runWith('version: 1\nname: e\nsteps:\n  - { id: a, tool: pratlas }', async (_s, ctx) => {
      ctx.onOutput('stdout', 'ok\n');
      ctx.onOutput('stderr', 'err un\nerr de');
      ctx.onOutput('stderr', 'ux');
      return { exitCode: 0 };
    });
    expect((await j.readLog(id, 'a.log'))!.text).toBe('ok\n[err] err un\n[err] err deux\n');
  });
  it('sépare les logs par tour de boucle', async () => {
    let n = 0;
    const { j, id } = await runWith(`version: 1
name: b
steps:
  - id: l
    loop: { max: 3, steps: [ { id: t, tool: pratlas } ] }
`, async (_s, ctx) => { n++; ctx.onOutput('stdout', `tour ${n}\n`); return { exitCode: n < 2 ? 1 : 0 }; });
    expect((await j.listLogs(id)).map((l) => l.file)).toEqual(['t.t1.log', 't.t2.log']);
    expect((await j.readLog(id, 't.t2.log'))!.text).toBe('tour 2\n');
  });
  it('limite la taille d\'un log et le signale', async () => {
    const big = 'x'.repeat(1024 * 1024) + '\n';
    const { j, id } = await runWith('version: 1\nname: g\nsteps:\n  - { id: a, tool: pratlas }', async (_s, ctx) => {
      for (let i = 0; i < 7; i++) ctx.onOutput('stdout', big);
      return { exitCode: 0 };
    });
    const info = (await j.listLogs(id))[0]!;
    expect(info.size).toBeLessThan(MAX_LOG_BYTES + 200);
    const tail = await j.readLog(id, 'a.log', 300);
    expect(tail!.text).toMatch(/journal tronqué/);
    expect(tail!.truncated).toBe(true);
    expect(tail!.text.length).toBeLessThanOrEqual(300);
  }, 20_000);
  it('refuse un identifiant ou un nom de log qui sort du dossier', async () => {
    const j = new RunJournal(root);
    expect(await j.readReport('../x')).toBeNull();
    expect(await j.readLog('run-1', '../../etc/passwd')).toBeNull();
    expect(await j.listLogs('../x')).toEqual([]);
  });
});

describe('rapport (ST15)', () => {
  it('liste chaque étape avec résultat et durée, et le résultat global', async () => {
    const { j, id, result } = await runWith(THREE, talk);
    const r = (await j.readReport(id))!;
    expect(r.status).toBe('failed');
    expect(r.workflowName).toBe('trois');
    expect(r.durationMs).toBe(result.endedAt - result.startedAt);
    const by = Object.fromEntries(r.steps.map((s) => [s.id, s]));
    expect(by['a']).toMatchObject({ state: 'success', kind: 'tool', tool: 'pratlas' });
    expect(by['d']).toMatchObject({ state: 'failed', reason: 'code de sortie 1' });
    expect(by['e']).toMatchObject({ state: 'skipped' });
    expect(by['b']!.durationMs).toBeGreaterThanOrEqual(0);
    expect(by['a']!.executions[0]!.logFile).toBe('a.log');
    expect(by['e']!.executions[0]!.logFile).toBeUndefined();
  });
  it('le rapport d\'une exécution arrêtée est écrit avec le statut « stopped »', async () => {
    const j = new RunJournal(root);
    let id = '';
    const m = new RunManager({
      makeExecutor: () => (_s, ctx) => new Promise((res) => ctx.signal.addEventListener('abort', () => res({ exitCode: null }))),
      send: (runId, e) => { id = runId; j.handle(runId, e); },
      onBegin: (runId, w) => { void j.begin(runId, w); },
    });
    await m.start(wf('version: 1\nname: s\nsteps:\n  - { id: a, tool: pratlas }\n  - { id: b, tool: pratlas, needs: [a] }'));
    await new Promise((r) => setTimeout(r, 30));
    m.stop(); await m.wait(); await j.flush();
    const r = (await j.readReport(id))!;
    expect(r.status).toBe('stopped');
    expect(r.steps.map((s) => s.state)).toEqual(['stopped', 'skipped']);
  });
  it('écrit un rapport progressif pendant l\'exécution (survit à un plantage) puis le marque « interrompu »', async () => {
    const j = new RunJournal(root);
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    let id = '';
    const m = new RunManager({
      makeExecutor: () => async (step) => { if (step.id === 'b') await gate; return { exitCode: 0 }; },
      send: (runId, e) => { id = runId; j.handle(runId, e); },
      onBegin: (runId, w) => { void j.begin(runId, w); },
    });
    await m.start(wf('version: 1\nname: p\nsteps:\n  - { id: a, tool: pratlas }\n  - { id: b, tool: pratlas, needs: [a] }'));
    await new Promise((r) => setTimeout(r, 50));
    await j.flush();
    // Un autre journal (application relancée après un plantage) lit le même dossier.
    const after = new RunJournal(root);
    const r = (await after.readReport(id))!;
    expect(r.status).toBe('interrupted');
    expect(r.steps.find((s) => s.id === 'a')!.state).toBe('success');
    expect(r.steps.find((s) => s.id === 'b')!.state).toBe('running');
    // Le journal actif, lui, le voit « en cours ».
    expect((await j.readReport(id))!.status).toBe('running');
    release(); await m.wait(); await j.flush();
    expect((await after.readReport(id))!.status).toBe('success');
  });
  it('logFileName', () => {
    expect(logFileName('a')).toBe('a.log');
    expect(logFileName('a', 2)).toBe('a.t2.log');
  });
});

describe('historique (ST16)', () => {
  it('liste les exécutions, la plus récente d\'abord, avec workflow, date et résultat', async () => {
    const j = new RunJournal(root);
    const one = await runWith(THREE, talk, j);
    await new Promise((r) => setTimeout(r, 5));
    const two = await runWith('version: 1\nname: simple\nsteps:\n  - { id: a, tool: pratlas }', async () => ({ exitCode: 0 }), j);
    const list = await j.listRuns();
    expect(list.map((r) => r.runId)).toEqual([two.id, one.id]);
    expect(list[0]).toMatchObject({ workflowName: 'simple', status: 'success' });
    expect(list[1]).toMatchObject({ workflowName: 'trois', status: 'failed' });
    expect(typeof list[0]!.startedAt).toBe('number');
  });
  it('ouvre une ancienne exécution : rapport et logs', async () => {
    const { j, id } = await runWith(THREE, talk);
    const fresh = new RunJournal(root); // comme après un redémarrage
    expect((await fresh.readReport(id))!.workflowName).toBe('trois');
    expect((await fresh.readLog(id, 'b.log'))!.text).toContain('ligne 1 de b');
    expect(j.lastError).toBeNull();
  });
  it('liste vide si aucun historique, ignore les dossiers étrangers', async () => {
    const j = new RunJournal(path.join(root, 'rien'));
    expect(await j.listRuns()).toEqual([]);
    await fs.mkdir(path.join(root, 'dossier-quelconque'));
    expect(await new RunJournal(root).listRuns()).toEqual([]);
  });
  it('supprime les plus anciennes exécutions au-delà de la limite', async () => {
    const j = new RunJournal(root);
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      ids.push((await runWith('version: 1\nname: n\nsteps:\n  - { id: a, tool: pratlas }', async () => ({ exitCode: 0 }), j)).id);
      await new Promise((r) => setTimeout(r, 3));
    }
    const removed = await j.prune(2);
    expect(removed.sort()).toEqual([ids[0]!, ids[1]!].sort());
    expect((await j.listRuns()).map((r) => r.runId)).toEqual([ids[3], ids[2]]);
    await expect(fs.access(path.join(root, ids[0]!))).rejects.toThrow();
  });
});

describe('OutputBatcher (regroupement)', () => {
  it('fusionne les petits morceaux d\'une même étape, par étape, et envoie après le délai', () => {
    vi.useFakeTimers();
    const sent: EngineEvent[] = [];
    const b = new OutputBatcher((_id, e) => sent.push(e), 50);
    const out = (stepId: string, text: string): EngineEvent => ({ type: 'step-output', at: 1, stepId, stream: 'stdout', text });
    b.push('r', out('a', '1')); b.push('r', out('b', 'x')); b.push('r', out('a', '2')); b.push('r', out('a', '3'));
    expect(sent).toEqual([]);
    vi.advanceTimersByTime(60);
    expect(sent.map((e) => (e as { stepId: string; text: string }).stepId + ':' + (e as { text: string }).text)).toEqual(['a:123', 'b:x']);
    vi.useRealTimers();
  });
  it('envoie les sorties en attente avant un autre événement (ordre conservé) et au-delà de la taille maximale', () => {
    const sent: string[] = [];
    const b = new OutputBatcher((_id, e) => sent.push(e.type), 1000, 10);
    b.push('r', { type: 'step-output', at: 1, stepId: 'a', stream: 'stdout', text: 'abc' });
    b.push('r', { type: 'run-end', at: 2, result: { status: 'success', startedAt: 0, endedAt: 1, steps: {}, executions: [] } });
    expect(sent).toEqual(['step-output', 'run-end']);
    b.push('r', { type: 'step-output', at: 3, stepId: 'a', stream: 'stderr', text: '0123456789ab' });
    expect(sent).toHaveLength(3);
  });
});
