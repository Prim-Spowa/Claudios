import { Component, input, output } from '@angular/core';
import type { ReportExecution, RunReport } from '@shared/report';
import { STATE_LABEL, STATUS_LABEL, formatDate, formatDuration } from '../core/labels';

/** Rapport d'une exécution : une ligne par étape (et par tour de boucle), avec résultat et durée. */
@Component({
  selector: 'app-report-view',
  template: `
    <section class="report" [attr.data-status]="report().status">
      <h3>
        {{ report().workflowName }}
        <span class="badge" [class]="report().status">{{ statusLabel[report().status] }}</span>
      </h3>
      <p class="meta">Démarrée le {{ date(report().startedAt) }} · durée totale {{ duration(report().durationMs) }}</p>
      <table>
        <thead><tr><th>Étape</th><th>Résultat</th><th>Durée</th><th>Détail</th><th>Journal</th></tr></thead>
        <tbody>
          @for (s of report().steps; track s.id) {
            <tr [class]="'row ' + s.state" [attr.data-step]="s.id">
              <td [class.inner]="!!s.parent">{{ s.name }}</td>
              <td><span class="badge" [class]="s.state">{{ stateLabel[s.state] }}</span></td>
              <td>{{ duration(s.durationMs) }}</td>
              <td>{{ s.reason ?? '' }}</td>
              <td>
                @for (e of logged(s.executions); track e.logFile) {
                  <button type="button" class="link" (click)="openLog.emit(e.logFile!)">{{ e.iteration ? 'tour ' + e.iteration : 'voir' }}</button>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </section>
  `,
  styles: [`
    .meta { color: #6b7280; font-size: 12px; margin: 2px 0 10px; }
    table { border-collapse: collapse; width: 100%; font-size: 13px; }
    th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid #e5e7eb; }
    td.inner { padding-left: 24px; color: #4b5563; }
    .badge { font-size: 11px; padding: 1px 8px; border-radius: 10px; background: #e5e7eb; color: #374151; }
    .badge.success { background: #dcfce7; color: #166534; }
    .badge.failed { background: #fee2e2; color: #991b1b; }
    .badge.running { background: #dbeafe; color: #1e40af; }
    .badge.stopped, .badge.interrupted { background: #fef3c7; color: #92400e; }
    .badge.skipped { background: #f3f4f6; color: #6b7280; }
    button.link { border: 0; background: none; color: #2563eb; cursor: pointer; text-decoration: underline; padding: 0 6px 0 0; font: inherit; }
  `],
})
export class ReportView {
  readonly report = input.required<RunReport>();
  readonly openLog = output<string>();
  protected readonly stateLabel = STATE_LABEL;
  protected readonly statusLabel = STATUS_LABEL;
  protected duration = formatDuration;
  protected date = formatDate;
  protected logged(execs: ReportExecution[]): ReportExecution[] { return execs.filter((e) => e.logFile); }
}
