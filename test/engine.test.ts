import { describe, it, expect } from 'vitest';
import { runWorkflow, decideRun, type ExecContext, type StepExecutor } from '../electron/engine/engine';
import { Limiter } from '../electron/engine/limiter';
import { parseWorkflowYaml } from '../shared/workflow-yaml';
import type { EngineEvent, StepRun } from '../shared/run-types';
import type { Workflow } from '../shared/workflow';

type Behaviour = { exit?: number | null; ms?: number; error?: string; throws?: string };
type Spec = Record<string, Behaviour | ((call: number) => Behaviour)>;

/** Faux outils : réussissent, échouent ou durent, selon la table donnée. */
function fake(spec: Spec) {
  const calls: Record<string, number> = {};
  const log: string[] = [];
  const intervals: Record<string, Array<[number, number]>> = {};
  let active = 0;
  let peak = 0;
  const executor: StepExecutor = async (step, ctx: ExecContext) => {
    calls[step.id] = (calls[step.id] ?? 0) + 1;
    const raw = spec[step.id] ?? {};
    const b = typeof raw === 'function' ? raw(calls[step.id]!) : raw;
    const t0 = Date.now();
    log.push(`start:${step.id}${ctx.iteration ? `#${ctx.iteration}` : ''}`);
    active++; peak = Math.max(peak, active);
    ctx.onOutput('stdout', `sortie de ${step.id}\n`);
    try {
      if (b.throws) throw new Error(b.throws);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, b.ms ?? 1);
        ctx.signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
      if (ctx.signal.aborted) return { exitCode: null };
      return { exitCode: b.exit ?? 0, ...(b.error ? { error: b.error } : {}) };
    } finally {
      active--;
      (intervals[step.id] ??= []).push([t0, Date.now()]);
      log.push(`end:${step.id}${ctx.iteration ? `#${ctx.iteration}` : ''}`);
    }
  };
  return { executor, calls, log, intervals, peak: () => peak };
}

function wf(yaml: string): Workflow {
  const r = parseWorkflowYaml(yaml);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}
const states = (r: { steps: Record<string, StepRun> }) =>
  Object.fromEntries(Object.entries(r.steps).map(([k, v]) => [k, v.state]));

const SEQ = wf(`version: 1
name: seq
steps:
  - { id: a, tool: pratlas }
  - { id: b, tool: pratlas, needs: [a] }
  - { id: c, tool: pratlas, needs: [b] }
`);

describe('séquence (ST7)', () => {
  it('exécute trois étapes dans l\'ordre et réussit', async () => {
    const f = fake({});
    const r = await runWorkflow(SEQ, { executor: f.executor });
    expect(r.status).toBe('success');
    expect(f.log).toEqual(['start:a', 'end:a', 'start:b', 'end:b', 'start:c', 'end:c']);
    expect(states(r)).toEqual({ a: 'success', b: 'success', c: 'success' });
    expect(r.executions.map((e) => e.stepId)).toEqual(['a', 'b', 'c']);
  });
  it('mesure les durées avec l\'horloge fournie', async () => {
    let t = 1000;
    const r = await runWorkflow(SEQ, { executor: fake({}).executor, now: () => (t += 10) });
    for (const id of ['a', 'b', 'c']) {
      expect(r.steps[id]!.durationMs).toBeGreaterThan(0);
      expect(r.steps[id]!.endedAt! - r.steps[id]!.startedAt!).toBe(r.steps[id]!.durationMs);
    }
    expect(r.endedAt).toBeGreaterThan(r.startedAt);
  });
  it('arrête le workflow à la première étape en échec sans suite prévue', async () => {
    const f = fake({ b: { exit: 2 } });
    const r = await runWorkflow(SEQ, { executor: f.executor });
    expect(r.status).toBe('failed');
    expect(states(r)).toEqual({ a: 'success', b: 'failed', c: 'skipped' });
    expect(r.steps['b']!.exitCode).toBe(2);
    expect(r.steps['b']!.reason).toMatch(/code de sortie 2/);
    expect(r.steps['c']!.reason).toMatch(/réussite|interrompu/);
    expect(f.calls['c']).toBeUndefined();
  });
  it('traite une erreur de lancement ou une exception comme un échec', async () => {
    const r1 = await runWorkflow(SEQ, { executor: fake({ a: { exit: null, error: 'introuvable' } }).executor });
    expect(r1.steps['a']).toMatchObject({ state: 'failed', reason: 'introuvable' });
    const r2 = await runWorkflow(SEQ, { executor: fake({ a: { throws: 'boum' } }).executor });
    expect(r2.steps['a']).toMatchObject({ state: 'failed', reason: 'boum' });
  });
  it('accepte un workflow vide', async () => {
    const r = await runWorkflow(wf('version: 1\nname: v\nsteps: []'), { executor: fake({}).executor });
    expect(r.status).toBe('success');
  });
  it('émet les événements dans l\'ordre et transmet la sortie des étapes', async () => {
    const events: EngineEvent[] = [];
    await runWorkflow(SEQ, { executor: fake({}).executor, onEvent: (e) => events.push(e) });
    expect(events[0]!.type).toBe('run-start');
    expect(events.at(-1)!.type).toBe('run-end');
    const a = events.filter((e) => e.type === 'step-state' && e.stepId === 'a').map((e) => (e as { state: string }).state);
    expect(a).toEqual(['pending', 'running', 'success'].slice(1));
    expect(events.some((e) => e.type === 'step-output' && e.stepId === 'b' && e.text === 'sortie de b\n')).toBe(true);
  });
  it('survit à un écouteur d\'événements qui lève une exception', async () => {
    const r = await runWorkflow(SEQ, { executor: fake({}).executor, onEvent: () => { throw new Error('x'); } });
    expect(r.status).toBe('success');
  });
});

const PAR = wf(`version: 1
name: par
steps:
  - { id: a, tool: pratlas }
  - { id: b, tool: pratlas, needs: [a] }
  - { id: c, tool: pratlas, needs: [a] }
  - { id: d, tool: pratlas, needs: [a] }
  - { id: e, tool: pratlas, needs: [b, c, d] }
`);

describe('parallèle (ST8)', () => {
  it('lance b, c, d ensemble puis e seulement à la jonction', async () => {
    const f = fake({ b: { ms: 60 }, c: { ms: 40 }, d: { ms: 50 } });
    const r = await runWorkflow(PAR, { executor: f.executor });
    expect(r.status).toBe('success');
    expect(f.peak()).toBe(3);
    const [bs] = f.intervals['b']![0]!, [, ce] = f.intervals['c']![0]!, [cs] = f.intervals['c']![0]!, [ds] = f.intervals['d']![0]!;
    expect(Math.abs(bs - cs)).toBeLessThan(30);
    expect(Math.abs(bs - ds)).toBeLessThan(30);
    expect(ce).toBeGreaterThan(cs);
    const eStart = f.intervals['e']![0]![0];
    for (const id of ['b', 'c', 'd']) expect(eStart).toBeGreaterThanOrEqual(f.intervals[id]![0]![1]);
  });
  it('respecte la limite de simultanéité', async () => {
    const f = fake({ b: { ms: 30 }, c: { ms: 30 }, d: { ms: 30 } });
    await runWorkflow(PAR, { executor: f.executor, maxParallel: 2 });
    expect(f.peak()).toBe(2);
    const f1 = fake({ b: { ms: 10 }, c: { ms: 10 }, d: { ms: 10 } });
    await runWorkflow(PAR, { executor: f1.executor, maxParallel: 1 });
    expect(f1.peak()).toBe(1);
  });
  it('un échec d\'une branche empêche la jonction et ignore la suite', async () => {
    const r = await runWorkflow(PAR, { executor: fake({ c: { exit: 1, ms: 5 }, b: { ms: 30 }, d: { ms: 30 } }).executor });
    expect(r.status).toBe('failed');
    expect(states(r)).toEqual({ a: 'success', b: 'success', c: 'failed', d: 'success', e: 'skipped' });
  });
  it('Limiter refuse une limite invalide et libère dans l\'ordre', async () => {
    expect(() => new Limiter(0)).toThrow();
    const l = new Limiter(1);
    await l.acquire();
    const order: number[] = [];
    const p1 = l.acquire().then(() => order.push(1));
    const p2 = l.acquire().then(() => order.push(2));
    l.release(); await p1; l.release(); await p2;
    expect(order).toEqual([1, 2]);
  });
});

describe('conditions (ST10)', () => {
  const COND = wf(`version: 1
name: cond
steps:
  - { id: tests, tool: pratlas }
  - { id: ok, tool: pratlas, needs: [tests] }
  - { id: fix, tool: pratlas, needs: [tests], when: failure }
  - { id: bilan, tool: pratlas, needs: [ok, fix], when: always }
`);
  it('étape « échec » ignorée quand tout va bien, « toujours » exécutée', async () => {
    const r = await runWorkflow(COND, { executor: fake({}).executor });
    expect(states(r)).toEqual({ tests: 'success', ok: 'success', fix: 'skipped', bilan: 'success' });
    expect(r.status).toBe('success');
    expect(r.steps['fix']!.reason).toMatch(/échec/);
  });
  it('étape « échec » exécutée quand les tests échouent, « réussite » ignorée, workflow réussi', async () => {
    const r = await runWorkflow(COND, { executor: fake({ tests: { exit: 1 } }).executor });
    expect(states(r)).toEqual({ tests: 'failed', ok: 'skipped', fix: 'success', bilan: 'success' });
    expect(r.status).toBe('success');
  });
  it('un échec de l\'étape de secours elle-même interrompt le workflow', async () => {
    const r = await runWorkflow(COND, { executor: fake({ tests: { exit: 1 }, fix: { exit: 1 } }).executor });
    expect(r.status).toBe('failed');
    expect(r.steps['fix']!.state).toBe('failed');
    expect(r.steps['bilan']!.state).toBe('success'); // « toujours » s'exécute même après l'interruption
  });
  it('« toujours » ne gère pas un échec : le workflow est échoué mais le nettoyage a lieu', async () => {
    const w = wf(`version: 1
name: n
steps:
  - { id: a, tool: pratlas }
  - { id: b, tool: pratlas, needs: [a] }
  - { id: clean, tool: pratlas, needs: [a], when: always }
`);
    const r = await runWorkflow(w, { executor: fake({ a: { exit: 1 } }).executor });
    expect(states(r)).toEqual({ a: 'failed', b: 'skipped', clean: 'success' });
    expect(r.status).toBe('failed');
  });
  it('jonction à résultats différents : « réussite » exige que toutes les dépendances aient réussi', async () => {
    const w = wf(`version: 1
name: j
steps:
  - { id: x, tool: pratlas }
  - { id: y, tool: pratlas }
  - { id: z, tool: pratlas, needs: [x, y] }
  - { id: t, tool: pratlas, needs: [x, y], when: failure }
`);
    const r = await runWorkflow(w, { executor: fake({ y: { exit: 1 } }).executor });
    expect(states(r)).toMatchObject({ x: 'success', y: 'failed', z: 'skipped', t: 'success' });
  });
  it('decideRun : sans dépendance, toujours exécutée', () => {
    expect(decideRun({ kind: 'tool', id: 'a', tool: 'pratlas', params: {}, needs: [], when: 'failure' }, [])).toEqual({ run: true });
  });
  it('une étape « réussite » dont la dépendance est ignorée est ignorée aussi', async () => {
    const w = wf(`version: 1
name: s
steps:
  - { id: a, tool: pratlas }
  - { id: b, tool: pratlas, needs: [a], when: failure }
  - { id: c, tool: pratlas, needs: [b] }
`);
    const r = await runWorkflow(w, { executor: fake({}).executor });
    expect(states(r)).toEqual({ a: 'success', b: 'skipped', c: 'skipped' });
    expect(r.status).toBe('success');
  });
});

const LOOP = (until = 'success', max = 3) => wf(`version: 1
name: loop
steps:
  - id: reparer
    loop:
      max: ${max}
      until: ${until}
      steps:
        - { id: tests, tool: pratlas }
        - { id: fix, tool: pratlas, needs: [tests], when: failure }
  - { id: apres, tool: pratlas, needs: [reparer] }
`);

describe('boucles (ST11)', () => {
  it('réussit au 2e tour : tests échouent puis passent', async () => {
    const f = fake({ tests: (n) => ({ exit: n === 1 ? 1 : 0 }) });
    const r = await runWorkflow(LOOP(), { executor: f.executor });
    expect(r.status).toBe('success');
    expect(r.steps['reparer']).toMatchObject({ state: 'success' });
    expect(r.steps['reparer']!.reason).toMatch(/tour 2\/3/);
    expect(f.log.filter((l) => l.startsWith('start:tests'))).toEqual(['start:tests#1', 'start:tests#2']);
    expect(f.log).toContain('start:fix#1');
    expect(f.log).not.toContain('start:fix#2');
    expect(r.steps['apres']!.state).toBe('success');
    const iters = r.executions.filter((e) => e.stepId === 'tests').map((e) => `${e.iteration}:${e.state}`);
    expect(iters).toEqual(['1:failed', '2:success']);
  });
  it('un seul tour quand tout réussit du premier coup', async () => {
    const f = fake({});
    const r = await runWorkflow(LOOP(), { executor: f.executor });
    expect(f.calls['tests']).toBe(1);
    expect(r.steps['reparer']!.reason).toMatch(/tour 1\/3/);
  });
  it('échoue quand la limite est atteinte et ignore la suite', async () => {
    const f = fake({ tests: { exit: 1 } });
    const r = await runWorkflow(LOOP('success', 3), { executor: f.executor });
    expect(f.calls['tests']).toBe(3);
    expect(r.steps['reparer']).toMatchObject({ state: 'failed' });
    expect(r.steps['reparer']!.reason).toMatch(/limite de 3 tours/);
    expect(r.steps['apres']!.state).toBe('skipped');
    expect(r.status).toBe('failed');
  });
  it('respecte une limite de 1 tour', async () => {
    const f = fake({ tests: { exit: 1 } });
    const r = await runWorkflow(LOOP('success', 1), { executor: f.executor });
    expect(f.calls['tests']).toBe(1);
    expect(r.steps['reparer']!.reason).toMatch(/limite de 1 tour /);
  });
  it('until: failure s\'arrête au premier échec', async () => {
    const f = fake({ tests: (n) => ({ exit: n === 2 ? 1 : 0 }) });
    const r = await runWorkflow(LOOP('failure', 5), { executor: f.executor });
    expect(f.calls['tests']).toBe(2);
    expect(r.steps['reparer']!.state).toBe('success');
  });
  it('until: failure sans jamais échouer atteint la limite', async () => {
    const r = await runWorkflow(LOOP('failure', 2), { executor: fake({}).executor });
    expect(r.steps['reparer']!.state).toBe('failed');
  });
  it('remet à zéro l\'état des étapes à chaque tour (fix ignoré au tour qui réussit)', async () => {
    const f = fake({ tests: (n) => ({ exit: n === 1 ? 1 : 0 }) });
    const r = await runWorkflow(LOOP(), { executor: f.executor });
    const fixRuns = r.executions.filter((e) => e.stepId === 'fix').map((e) => `${e.iteration}:${e.state}`);
    expect(fixRuns).toEqual(['1:success', '2:skipped']);
  });
  it('transmet le numéro de tour aux sorties', async () => {
    const events: EngineEvent[] = [];
    await runWorkflow(LOOP(), { executor: fake({ tests: (n) => ({ exit: n === 1 ? 1 : 0 }) }).executor, onEvent: (e) => events.push(e) });
    const outs = events.filter((e) => e.type === 'step-output' && e.stepId === 'tests') as Array<{ iteration?: number }>;
    expect(outs.map((o) => o.iteration)).toEqual([1, 2]);
  });
});

describe('arrêt (ST9)', () => {
  const LONG = wf(`version: 1
name: long
steps:
  - { id: a, tool: pratlas }
  - { id: b, tool: pratlas, needs: [a] }
  - { id: c, tool: pratlas }
`);
  it('arrête les étapes en cours, ignore les suivantes, statut « arrêté »', async () => {
    const ctl = new AbortController();
    const f = fake({ a: { ms: 5000 }, c: { ms: 5000 } });
    const p = runWorkflow(LONG, { executor: f.executor, signal: ctl.signal });
    await new Promise((r) => setTimeout(r, 40));
    ctl.abort();
    const r = await p;
    expect(r.status).toBe('stopped');
    expect(states(r)).toEqual({ a: 'stopped', b: 'skipped', c: 'stopped' });
    expect(r.steps['b']!.reason).toBe('workflow arrêté');
    expect(r.endedAt - r.startedAt).toBeLessThan(1000);
  });
  it('un signal déjà annulé n\'exécute rien', async () => {
    const ctl = new AbortController(); ctl.abort();
    const f = fake({});
    const r = await runWorkflow(LONG, { executor: f.executor, signal: ctl.signal });
    expect(r.status).toBe('stopped');
    expect(f.log).toEqual([]);
    expect(Object.values(r.steps).every((s) => s.state === 'skipped')).toBe(true);
  });
  it('arrête une boucle en cours sans lancer d\'autre tour', async () => {
    const ctl = new AbortController();
    const f = fake({ tests: { ms: 5000 } });
    const p = runWorkflow(LOOP('success', 5), { executor: f.executor, signal: ctl.signal });
    await new Promise((r) => setTimeout(r, 40));
    ctl.abort();
    const r = await p;
    expect(r.status).toBe('stopped');
    expect(r.steps['reparer']!.state).toBe('stopped');
    expect(f.calls['tests']).toBe(1);
    expect(r.steps['apres']!.state).toBe('skipped');
  });
  it('les étapes en attente de place (limite) sont ignorées à l\'arrêt', async () => {
    const ctl = new AbortController();
    const f = fake({ a: { ms: 5000 }, c: { ms: 5000 } });
    const p = runWorkflow(LONG, { executor: f.executor, signal: ctl.signal, maxParallel: 1 });
    await new Promise((r) => setTimeout(r, 40));
    ctl.abort();
    const r = await p;
    expect(r.status).toBe('stopped');
    expect(Object.values(r.steps).map((s) => s.state).sort()).toEqual(['skipped', 'skipped', 'stopped']);
  });
});
