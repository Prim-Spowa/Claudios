import { Component, inject, signal } from '@angular/core';
import type { RunReport, RunSummary } from '@shared/report';
import type { LogContent } from '@shared/api-types';
import { API } from '../core/api';
import { STATUS_LABEL, formatDate, formatDuration } from '../core/labels';
import { ReportView } from '../run/report-view';

/** Historique des exécutions passées : rapport et journaux de chacune. */
@Component({
  selector: 'app-history',
  imports: [ReportView],
  templateUrl: './history.html',
  styleUrl: './history.css',
})
export class HistoryView {
  private readonly api = inject(API);
  readonly runs = signal<RunSummary[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly report = signal<RunReport | null>(null);
  readonly log = signal<(LogContent & { file: string }) | null>(null);
  protected readonly statusLabel = STATUS_LABEL;
  protected date = formatDate;
  protected duration = formatDuration;

  constructor() { void this.refresh(); }

  async refresh(): Promise<void> { this.runs.set(await this.api.listRuns()); }

  protected async open(runId: string): Promise<void> {
    this.selectedId.set(runId);
    this.log.set(null);
    this.report.set(await this.api.getRunReport(runId));
  }

  protected async openLog(file: string): Promise<void> {
    const id = this.selectedId();
    if (!id) return;
    const c = await this.api.readRunLog(id, file);
    this.log.set(c ? { ...c, file } : null);
  }

  protected async reveal(): Promise<void> {
    const id = this.selectedId();
    const l = this.log();
    if (id && l) await this.api.revealRunLog(id, l.file);
  }
}
