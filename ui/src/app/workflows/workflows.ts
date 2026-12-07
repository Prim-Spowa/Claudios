import { Component, inject, output, signal } from '@angular/core';
import { API } from '../core/api';
import { Workspace } from '../core/workspace';
import type { Issue } from '@shared/workflow';

/** Gestion des workflows (US7) et génération d'un brouillon par description (US16). */
@Component({
  selector: 'app-workflows',
  templateUrl: './workflows.html',
  styleUrl: './workflows.css',
})
export class Workflows {
  private readonly api = inject(API);
  protected readonly ws = inject(Workspace);
  /** Émis quand un workflow ou un brouillon doit s'afficher dans l'éditeur. */
  readonly opened = output<void>();

  protected readonly renaming = signal<string | null>(null);
  protected readonly description = signal('');
  protected readonly generating = signal(false);
  protected readonly issues = signal<Issue[]>([]);
  protected readonly info = signal<string | null>(null);

  protected async open(fileId: string): Promise<void> {
    if (this.ws.dirty() && !confirm('Des modifications ne sont pas enregistrées. Ouvrir quand même ?')) return;
    await this.ws.open(fileId);
    this.opened.emit();
  }

  protected async commitRename(fileId: string, name: string): Promise<void> {
    if (await this.ws.renameFile(fileId, name)) this.renaming.set(null);
  }

  protected async remove(fileId: string, label: string): Promise<void> {
    if (!confirm(`Supprimer « ${label} » ? Cette action est définitive.`)) return;
    await this.ws.deleteFile(fileId);
  }

  protected async generate(): Promise<void> {
    if (this.generating()) return;
    if (this.ws.dirty() && !confirm('Le brouillon remplacera le workflow en cours, dont des modifications ne sont pas enregistrées. Continuer ?')) return;
    this.generating.set(true); this.issues.set([]); this.info.set(null);
    try {
      const r = await this.api.generateWorkflow(this.description());
      if (r.ok) {
        this.ws.openDraft(r.value);
        this.info.set('Brouillon ouvert dans l\'éditeur. Il n\'est pas enregistré : relisez-le puis cliquez sur « Enregistrer ».');
        this.opened.emit();
      } else {
        this.issues.set(r.issues);
      }
    } finally {
      this.generating.set(false);
    }
  }

  protected where(i: Issue): string { return i.line ? `ligne ${i.line} : ` : i.path ? `${i.path} : ` : ''; }
  protected value(e: Event): string { return (e.target as HTMLInputElement).value; }
}
