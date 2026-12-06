import type { StepState } from '@shared/run-types';
import type { ReportStatus } from '@shared/report';

export const STATE_LABEL: Record<StepState, string> = {
  pending: 'en attente', running: 'en cours', success: 'réussie', failed: 'échouée', skipped: 'ignorée', stopped: 'arrêtée',
};

export const STATUS_LABEL: Record<ReportStatus, string> = {
  running: 'en cours', success: 'réussi', failed: 'échoué', stopped: 'arrêté', interrupted: 'interrompu',
};

export function formatDuration(ms: number | undefined): string {
  if (ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium' });
}
