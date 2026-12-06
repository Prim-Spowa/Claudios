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
    const m = new RunManager(() => async () => ({ exitCode: 0 }), (_id, e) => events.push(e));
    const r = m.start(W);
    expect(r.ok).toBe(true);
    const res = await m.wait();
    expect(res!.status).toBe('success');
    expect(events.at(-1)!.type).toBe('run-end');
    expect(m.running).toBe(false);
  });
  it('refuse un workflow incomplet (paramètre obligatoire manquant) sans rien lancer', () => {
    const m = new RunManager(() => async () => ({ exitCode: 0 }), () => {});
    const r = m.start(wf('version: 1\nname: t\nsteps:\n  - { id: s, tool: specreview-lint }'));
    expect(r.ok).toBe(false);
    expect(m.running).toBe(false);
  });
  it('refuse une seconde exécution simultanée', async () => {
    const m = new RunManager(() => slow, () => {});
    expect(m.start(W).ok).toBe(true);
    const second = m.start(W);
    expect(second).toMatchObject({ ok: false });
    m.stop(); await m.wait();
  });
  it('arrête l\'exécution en cours ; stop sans exécution renvoie faux', async () => {
    const m = new RunManager(() => slow, () => {});
    expect(m.stop()).toBe(false);
    m.start(W);
    await new Promise((r) => setTimeout(r, 20));
    expect(m.stop()).toBe(true);
    expect((await m.wait())!.status).toBe('stopped');
    expect(m.running).toBe(false);
    expect(m.start(W).ok).toBe(true);
    m.stop(); await m.wait();
  });
});
