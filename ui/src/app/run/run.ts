import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import type { EngineEvent, StepState } from '@shared/run-types';
import type { RunReport } from '@shared/report';
import { logFileName } from '@shared/report';
import { API } from '../core/api';
import { Workspace } from '../core/workspace';
import { STATE_LABEL, formatDuration } from '../core/labels';
import { ReportView } from './report-view';

interface Entry { key: string; stepId: string; iteration?: number; label: string; state: StepState; reason?: string; durationMs?: number }

/** Fenêtre de log gardée en mémoire par étape : le fichier complet reste sur le disque. */
export const LOG_WINDOW_CHARS = 100_000;

/** Lancement d'un workflow, état de chaque étape et journaux en direct. */
@Component({
  selector: 'app-run',
  imports: [ReportView],
  templateUrl: './run.html',
  styleUrl: './run.css',
})
export class Run {
  private readonly api = inject(API);
  protected readonly ws = inject(Workspace);

  readonly targetDir = signal<string>('');
  readonly running = signal(false);
  readonly runId = signal<string | null>(null);
  readonly issues = signal<string[]>([]);
  readonly entries = signal<Entry[]>([]);
  readonly logs = signal<Record<string, string>>({});
  readonly truncated = signal<Record<string, boolean>>({});
  readonly selectedKey = signal<string | null>(null);
  readonly report = signal<RunReport | null>(null);

  protected readonly stateLabel = STATE_LABEL;
  protected duration = formatDuration;
  protected readonly selectedLog = computed(() => this.logs()[this.selectedKey() ?? ''] ?? '');
  protected readonly selectedEntry = computed(() => this.entries().find((e) => e.key === this.selectedKey()) ?? null);
  protected readonly canLaunch = computed(() => !this.running() && this.ws.workflow().steps.length > 0);

  constructor() {
    const off = this.api.onRunEvent((runId, e) => this.onEvent(runId, e));
    inject(DestroyRef).onDestroy(off);
  }

  protected async pickTarget(): Promise<void> {
    const dir = await this.api.pickFolder('Dossier cible du workflow');
    if (dir) this.targetDir.set(dir);
  }

  protected setTarget(v: string): void { this.targetDir.set(v); }

  protected async launch(): Promise<void> {
    this.issues.set([]);
    const names = this.ws.incomplete().map((id) => this.ws.statuses()[id]?.errors[0] ? `${id} : ${this.ws.statuses()[id]!.errors[0]}` : id);
    if (names.length > 0) {
      this.issues.set(['Des blocs sont incomplets, le lancement est refusé :', ...names]);
      return;
    }
    this.report.set(null);
    const r = await this.api.startRun(this.ws.workflow(), this.targetDir() || undefined);
    if (!r.ok) { this.issues.set(r.issues.map((i) => (i.path ? `${i.path} — ` : '') + i.message)); return; }
    this.runId.set(r.runId);
    this.running.set(true);
    this.entries.set([]);
    this.logs.set({});
    this.truncated.set({});
    this.selectedKey.set(null);
  }

  protected async stop(): Promise<void> { await this.api.stopRun(); }
  protected select(key: string): void { this.selectedKey.set(key); }

  /** Ouvre le fichier de log complet dans l'explorateur de fichiers. */
  protected async reveal(): Promise<void> {
    const e = this.selectedEntry();
    const id = this.runId();
    if (e && id) await this.api.revealRunLog(id, logFileName(e.stepId, e.iteration));
  }

  /** Traite un événement du moteur (public pour les tests). */
  onEvent(runId: string, e: EngineEvent): void {
    if (this.runId() !== null && runId !== this.runId()) return;
    if (this.runId() === null) this.runId.set(runId);
    switch (e.type) {
      case 'run-start': {
        this.running.set(true);
        this.entries.set(this.entriesFromIds(e.stepIds));
        break;
      }
      case 'step-state': {
        const key = e.iteration !== undefined && this.isInnerKey(e.stepId) ? `${e.stepId}#${e.iteration}` : e.stepId;
        this.entries.update((list) => {
          let next = list;
          if (key !== e.stepId) next = next.filter((x) => x.key !== e.stepId); // le tour remplace l'entrée générique
          const i = next.findIndex((x) => x.key === key);
          const entry: Entry = {
            key, stepId: e.stepId, label: key !== e.stepId ? `${this.labelOf(e.stepId)} (tour ${e.iteration})` : this.labelOf(e.stepId),
            ...(e.iteration !== undefined && key !== e.stepId ? { iteration: e.iteration } : {}),
            state: e.state, ...(e.run.reason ? { reason: e.run.reason } : {}),
            ...(e.run.durationMs !== undefined ? { durationMs: e.run.durationMs } : {}),
          };
          if (i === -1) return [...next, entry];
          return next.map((x, n) => (n === i ? entry : x));
        });
        break;
      }
      case 'step-output': {
        const key = e.iteration !== undefined && this.isInnerKey(e.stepId) ? `${e.stepId}#${e.iteration}` : e.stepId;
        const prefix = e.stream === 'stderr' ? e.text.split('\n').map((l, i, a) => (l === '' && i === a.length - 1 ? '' : `[err] ${l}`)).join('\n') : e.text;
        this.logs.update((m) => {
          const merged = (m[key] ?? '') + prefix;
          if (merged.length <= LOG_WINDOW_CHARS) return { ...m, [key]: merged };
          this.truncated.update((t) => ({ ...t, [key]: true }));
          return { ...m, [key]: merged.slice(merged.length - LOG_WINDOW_CHARS) };
        });
        if (this.selectedKey() === null) this.selectedKey.set(key);
        break;
      }
      case 'run-end': {
        this.running.set(false);
        void this.loadReport(runId);
        break;
      }
    }
  }

  private async loadReport(runId: string): Promise<void> { this.report.set(await this.api.getRunReport(runId)); }

  private labelOf(stepId: string): string {
    for (const s of this.ws.workflow().steps) {
      if (s.id === stepId) return s.name ?? s.id;
      if (s.kind === 'loop') { const i = s.loop.steps.find((x) => x.id === stepId); if (i) return i.name ?? i.id; }
    }
    return stepId;
  }
  private isInnerKey(stepId: string): boolean {
    return this.ws.workflow().steps.some((s) => s.kind === 'loop' && s.loop.steps.some((i) => i.id === stepId));
  }
  private entriesFromIds(ids: string[]): Entry[] {
    return ids.map((id) => ({ key: id, stepId: id, label: this.labelOf(id), state: 'pending' as StepState }));
  }
}
