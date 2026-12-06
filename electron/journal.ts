/**
 * Journal des exécutions (ST14 à ST16) : un dossier par exécution dans le dossier de données.
 *
 *   runs/<runId>/report.json        rapport, réécrit à chaque étape terminée puis finalisé
 *   runs/<runId>/logs/<étape>.log   sortie de chaque étape (un fichier par tour de boucle)
 *
 * Le disque est la source de vérité. Toutes les écritures passent par une file unique : l'ordre est conservé
 * et une erreur d'écriture ne fait jamais échouer l'exécution.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { EngineEvent, StepRun } from '../shared/run-types';
import { isTerminal } from '../shared/run-types';
import { buildReport, finalReport, logFileName, toSummary, type RunReport, type RunSummary } from '../shared/report';
import type { Workflow } from '../shared/workflow';

export const MAX_LOG_BYTES = 5 * 1024 * 1024;
export const DEFAULT_KEEP_RUNS = 50;
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/;
const LOG_FILE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}\.log$/;
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;

/** Nettoie un morceau de sortie : couleurs de console retirées, fins de ligne normalisées. */
export function cleanOutput(text: string): string {
  return text.replace(ANSI, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

interface RunState {
  wf: Workflow;
  startedAt: number;
  executions: StepRun[];
  current: Map<string, StepRun>;
  /** Octets déjà écrits par fichier de log, pour appliquer la limite. */
  written: Map<string, number>;
  /** Fin de ligne partielle de stderr en attente, par fichier. */
  errPending: Map<string, string>;
}

export interface LogInfo { file: string; size: number }
export interface LogContent { text: string; size: number; truncated: boolean; path: string }

export class RunJournal {
  private chain: Promise<void> = Promise.resolve();
  private readonly runs = new Map<string, RunState>();
  lastError: string | null = null;

  constructor(private readonly root: string, private readonly now: () => number = Date.now) {}

  private enqueue(op: () => Promise<void>): Promise<void> {
    this.chain = this.chain.then(op).catch((e: unknown) => { this.lastError = e instanceof Error ? e.message : String(e); });
    return this.chain;
  }

  /** Attend que toutes les écritures en file soient faites. */
  flush(): Promise<void> { return this.enqueue(async () => {}); }

  private dir(runId: string): string | null { return RUN_ID.test(runId) ? path.join(this.root, runId) : null; }

  /** Crée le dossier de l'exécution et un premier rapport « en cours ». */
  begin(runId: string, wf: Workflow): Promise<void> {
    const startedAt = this.now();
    const st: RunState = { wf, startedAt, executions: [], current: new Map(), written: new Map(), errPending: new Map() };
    this.runs.set(runId, st);
    return this.enqueue(async () => {
      const d = this.dir(runId);
      if (!d) throw new Error(`Identifiant d'exécution invalide : ${runId}`);
      await fs.mkdir(path.join(d, 'logs'), { recursive: true });
      await this.writeReport(runId, st, 'running');
    });
  }

  /** Reçoit un événement du moteur (synchrone ; les écritures partent en file). */
  handle(runId: string, event: EngineEvent): void {
    const st = this.runs.get(runId);
    if (!st) return;
    if (event.type === 'step-state') {
      st.current.set(event.stepId, event.run);
      if (isTerminal(event.state)) {
        st.executions.push(event.run);
        // Rapport progressif : réécrit à chaque étape terminée, pour survivre à un plantage.
        void this.enqueue(() => this.writeReport(runId, st, 'running'));
      }
    } else if (event.type === 'step-output') {
      void this.append(runId, st, event.stepId, event.iteration, event.stream, event.text);
    } else if (event.type === 'run-end') {
      const result = event.result;
      void this.enqueue(async () => {
        const d = this.dir(runId);
        if (!d) return;
        await this.flushPending(runId, st);
        await this.write(path.join(d, 'report.json'), JSON.stringify(finalReport(runId, st.wf, result), null, 2));
      }).then(() => { this.runs.delete(runId); });
    }
  }

  private async writeReport(runId: string, st: RunState, status: 'running'): Promise<void> {
    const d = this.dir(runId);
    if (!d) return;
    const report = buildReport({ runId, wf: st.wf, startedAt: st.startedAt, executions: st.executions, current: st.current, status });
    await this.write(path.join(d, 'report.json'), JSON.stringify(report, null, 2));
  }

  /** Écriture atomique (fichier temporaire puis renommage). */
  private async write(file: string, content: string): Promise<void> {
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, content, 'utf8');
    await fs.rename(tmp, file);
  }

  private append(runId: string, st: RunState, stepId: string, iteration: number | undefined, stream: 'stdout' | 'stderr', raw: string): Promise<void> {
    const inLoop = st.wf.steps.some((s) => s.kind === 'loop' && s.loop.steps.some((i) => i.id === stepId));
    const file = logFileName(stepId, inLoop ? iteration : undefined);
    return this.enqueue(async () => {
      const d = this.dir(runId);
      if (!d) return;
      let text = cleanOutput(raw);
      if (stream === 'stderr') {
        const buf = (st.errPending.get(file) ?? '') + text;
        const lines = buf.split('\n');
        st.errPending.set(file, lines.pop() ?? '');
        text = lines.map((l) => `[err] ${l}\n`).join('');
      } else {
        const pending = st.errPending.get(file);
        if (pending) { text = `[err] ${pending}\n${text}`; st.errPending.set(file, ''); }
      }
      if (text === '') return;
      const done = st.written.get(file) ?? 0;
      if (done >= MAX_LOG_BYTES) return;
      let chunk = text;
      const room = MAX_LOG_BYTES - done;
      if (Buffer.byteLength(chunk) > room) {
        chunk = `${Buffer.from(chunk).subarray(0, room).toString('utf8')}\n[journal tronqué : limite de ${MAX_LOG_BYTES / 1024 / 1024} Mo atteinte]\n`;
        st.written.set(file, MAX_LOG_BYTES);
      } else {
        st.written.set(file, done + Buffer.byteLength(chunk));
      }
      await fs.appendFile(path.join(d, 'logs', file), chunk, 'utf8');
    });
  }

  /** Écrit les fins de ligne stderr restées en attente (sortie sans saut de ligne final). */
  private async flushPending(runId: string, st: RunState): Promise<void> {
    const d = this.dir(runId);
    if (!d) return;
    for (const [file, rest] of st.errPending) {
      if (rest) await fs.appendFile(path.join(d, 'logs', file), `[err] ${rest}\n`, 'utf8');
      st.errPending.set(file, '');
    }
  }

  // --- Lecture (historique, ST16) ---

  async readReport(runId: string): Promise<RunReport | null> {
    const d = this.dir(runId);
    if (!d) return null;
    try {
      const r = JSON.parse(await fs.readFile(path.join(d, 'report.json'), 'utf8')) as RunReport;
      // Un rapport resté « en cours » sans exécution active : l'application s'est arrêtée en cours de route.
      return r.status === 'running' && !this.runs.has(runId) ? { ...r, status: 'interrupted' } : r;
    } catch { return null; }
  }

  async listRuns(): Promise<RunSummary[]> {
    let names: string[];
    try { names = await fs.readdir(this.root); } catch { return []; }
    const out: RunSummary[] = [];
    for (const n of names) {
      const r = await this.readReport(n);
      if (r) out.push(toSummary(r));
    }
    return out.sort((a, b) => b.startedAt - a.startedAt);
  }

  async listLogs(runId: string): Promise<LogInfo[]> {
    const d = this.dir(runId);
    if (!d) return [];
    try {
      const files = (await fs.readdir(path.join(d, 'logs'))).filter((f) => LOG_FILE.test(f)).sort();
      return await Promise.all(files.map(async (file) => ({ file, size: (await fs.stat(path.join(d, 'logs', file))).size })));
    } catch { return []; }
  }

  /** Lit la fin d'un log (fenêtre de `maxBytes`), avec l'indication de troncature et le chemin du fichier complet. */
  async readLog(runId: string, file: string, maxBytes = 200 * 1024): Promise<LogContent | null> {
    const d = this.dir(runId);
    if (!d || !LOG_FILE.test(file)) return null;
    const full = path.join(d, 'logs', file);
    try {
      const size = (await fs.stat(full)).size;
      const fh = await fs.open(full, 'r');
      try {
        const len = Math.min(size, maxBytes);
        const buf = Buffer.alloc(len);
        await fh.read(buf, 0, len, size - len);
        return { text: buf.toString('utf8'), size, truncated: size > maxBytes, path: full };
      } finally { await fh.close(); }
    } catch { return null; }
  }

  /** Supprime les exécutions les plus anciennes au-delà de `keep` (jamais une exécution en cours). */
  async prune(keep = DEFAULT_KEEP_RUNS): Promise<string[]> {
    const all = await this.listRuns();
    const removed: string[] = [];
    for (const r of all.slice(keep)) {
      if (this.runs.has(r.runId)) continue;
      const d = this.dir(r.runId);
      if (!d) continue;
      await fs.rm(d, { recursive: true, force: true });
      removed.push(r.runId);
    }
    return removed;
  }
}
