/**
 * Regroupe les sorties d'étapes avant de les envoyer à l'interface (ST14) : les petits morceaux d'une même
 * étape sont fusionnés et envoyés au plus toutes les `intervalMs`, pour ne pas saturer l'interface.
 * L'ordre est conservé : tout autre événement envoie d'abord les sorties en attente.
 */
import type { EngineEvent } from '../shared/run-types';

type OutputEvent = Extract<EngineEvent, { type: 'step-output' }>;

export class OutputBatcher {
  private pending: { runId: string; event: OutputEvent }[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly emit: (runId: string, event: EngineEvent) => void,
    private readonly intervalMs = 50,
    /** Taille maximale d'un morceau envoyé ; au-delà, l'envoi part tout de suite. */
    private readonly maxChars = 64 * 1024,
  ) {}

  push(runId: string, event: EngineEvent): void {
    if (event.type !== 'step-output') { this.flush(); this.emit(runId, event); return; }
    // Fusion avec une sortie en attente de la même étape (l'ordre propre à chaque étape est conservé).
    const same = this.pending.find((p) => p.runId === runId && p.event.stepId === event.stepId
      && p.event.iteration === event.iteration && p.event.stream === event.stream);
    if (same) {
      same.event = { ...same.event, text: same.event.text + event.text, at: event.at };
    } else {
      this.pending.push({ runId, event });
    }
    const size = this.pending.reduce((n, p) => n + p.event.text.length, 0);
    if (size >= this.maxChars) { this.flush(); return; }
    if (!this.timer) this.timer = setTimeout(() => this.flush(), this.intervalMs);
  }

  flush(): void {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const items = this.pending;
    this.pending = [];
    for (const p of items) this.emit(p.runId, p.event);
  }
}
