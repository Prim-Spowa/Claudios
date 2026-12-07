import { Component, computed, inject, signal } from '@angular/core';
import { API } from '../core/api';
import { toolLogoPath } from '@shared/catalogue';
import { Workspace } from '../core/workspace';

/** Réglage du dossier des projets (A2) et état de chaque outil du catalogue. */
@Component({
  selector: 'app-settings',
  templateUrl: './settings.html',
  styleUrl: './settings.css',
})
export class Settings {
  private readonly api = inject(API);
  protected readonly ws = inject(Workspace);
  readonly projectsDir = signal<string>('');
  readonly saved = signal(false);

  protected readonly rows = computed(() => this.ws.catalogue().tools.map((t) => ({
    tool: t, status: this.ws.catalogue().statuses.find((s) => s.id === t.id),
  })));

  protected logo(tool: Parameters<typeof toolLogoPath>[0]): string | null { return toolLogoPath(tool); }

  constructor() { void this.load(); }

  private async load(): Promise<void> { this.projectsDir.set((await this.api.getSettings()).projectsDir ?? ''); }

  protected async pick(): Promise<void> {
    const dir = await this.api.pickFolder('Dossier qui contient les projets Prim-Spowa');
    if (dir) await this.save(dir);
  }

  protected async save(dir: string): Promise<void> {
    if (dir.trim() === '') return;
    const s = await this.api.setProjectsDir(dir.trim());
    this.projectsDir.set(s.projectsDir ?? '');
    this.saved.set(true);
    await this.ws.refreshCatalogue();
  }

  protected stateText(s: { state: string; message?: string } | undefined): string {
    switch (s?.state) {
      case 'ready': return 'prêt';
      case 'no-projects-dir': return 'dossier des projets non réglé';
      case 'folder-missing': return 'projet introuvable';
      case 'entry-missing': return 'projet non compilé';
      case 'unavailable': return 'indisponible';
      default: return '—';
    }
  }
}
