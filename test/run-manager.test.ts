import { describe, it, expect } from 'vitest';
import { RunManager } from '../electron/run-manager';
import { parseWorkflowYaml } from '../shared/workflow-yaml';
import type { StepExecutor } from '../electron/engine/engine';
import type { EngineEvent } from '../shared/run-types';

const wf = (y: string) => { const r = parseWorkflowYaml(y); if (!r.ok) throw new Error('fixture'); return r.value; };
const slow: StepExecutor = (_s, ctx) => new Promise((resolve) => {
  const t = setTimeout(() => resolve({ exitCode: 0 }), 5000);
  ctx.signal.addEventListener('abort', () => { clearTimeout(t); resolve({ exitCode: null }); }, { once: true });
});
const W = wf('version: 1\nname: t\nsteps:\n  - { id: a, tool: pratlas }');

describe('RunManager', () => {
  it('lance, relaie les événements et se libère à la fin', async () => {
    const events: EngineEvent[] = [];
    const m = new RunManager({ makeExecutor: () => async () => ({ exitCode: 0 }), send: (_id, e) => events.push(e) });
    const r = await m.start(W);
    expect(r.ok).toBe(true);
    const res = await m.wait();
    expect(res!.status).toBe('success');
    expect(events.at(-1)!.type).toBe('run-end');
    expect(m.running).toBe(false);
  });
  it('refuse un workflow incomplet (paramètre obligatoire manquant) sans rien lancer', async () => {
    const m = new RunManager({ makeExecutor: () => async () => ({ exitCode: 0 }), send: () => {} });
    const r = await m.start(wf('version: 1\nname: t\nsteps:\n  - { id: s, tool: specreview-lint }'));
    expect(r.ok).toBe(false);
    expect(m.running).toBe(false);
  });
  it('refuse une seconde exécution simultanée', async () => {
    const m = new RunManager({ makeExecutor: () => slow, send: () => {} });
    expect((await m.start(W)).ok).toBe(true);
    const second = await m.start(W);
    expect(second).toMatchObject({ ok: false });
    m.stop(); await m.wait();
  });
  it('arrête l\'exécution en cours ; stop sans exécution renvoie faux', async () => {
    const m = new RunManager({ makeExecutor: () => slow, send: () => {} });
    expect(m.stop()).toBe(false);
    await m.start(W);
    await new Promise((r) => setTimeout(r, 20));
    expect(m.stop()).toBe(true);
    expect((await m.wait())!.status).toBe('stopped');
    expect(m.running).toBe(false);
    expect((await m.start(W)).ok).toBe(true);
    m.stop(); await m.wait();
  });
  it('refuse le lancement quand des prérequis manquent, sans exécuter aucune étape', async () => {
    let executed = false;
    const m = new RunManager({ makeExecutor: () => async () => { executed = true; return { exitCode: 0 }; }, send: () => {},
      checkPrerequisites: async () => [{ path: 'étapes : a', message: 'PRAtlas introuvable' }] });
    const r = await m.start(W);
    expect(r).toEqual({ ok: false, issues: [{ path: 'étapes : a', message: 'PRAtlas introuvable' }] });
    expect(executed).toBe(false);
    expect(m.running).toBe(false);
  });
  it('lance quand les prérequis sont satisfaits', async () => {
    const m = new RunManager({ makeExecutor: () => async () => ({ exitCode: 0 }), send: () => {}, checkPrerequisites: async () => [] });
    expect((await m.start(W)).ok).toBe(true);
    await m.wait();
  });
  it('appelle onBegin avant le moteur et onEnd après le dernier événement', async () => {
    const order: string[] = [];
    const m = new RunManager({
      makeExecutor: () => async () => ({ exitCode: 0 }),
      send: (_id, e) => { if (e.type === 'run-start' || e.type === 'run-end') order.push(e.type); },
      onBegin: () => order.push('begin'),
      onEnd: () => order.push('end'),
    });
    await m.start(W); await m.wait();
    expect(order).toEqual(['begin', 'run-start', 'run-end', 'end']);
  });
});
