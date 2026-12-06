/** Limite le nombre de tâches simultanées (ST8). Les tâches en attente partent dans l'ordre d'arrivée. */
export class Limiter {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(readonly max: number) {
    if (!Number.isInteger(max) || max < 1) throw new Error('La limite de simultanéité doit être un entier ≥ 1.');
  }

  /** Attend une place libre ; l'appelant doit appeler `release()` ensuite. */
  acquire(): Promise<void> {
    if (this.active < this.max) { this.active++; return Promise.resolve(); }
    return new Promise((resolve) => { this.queue.push(() => { this.active++; resolve(); }); });
  }

  release(): void {
    this.active--;
    this.queue.shift()?.();
  }

  get running(): number { return this.active; }
}
