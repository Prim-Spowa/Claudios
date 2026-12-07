import { Component, inject, signal } from '@angular/core';
import { Editor } from './editor/editor';
import { Run } from './run/run';
import { HistoryView } from './history/history';
import { Settings } from './settings/settings';
import { Workflows } from './workflows/workflows';
import { YamlView } from './yaml/yaml-view';
import { Workspace } from './core/workspace';

type Tab = 'editor' | 'yaml' | 'workflows' | 'run' | 'history' | 'settings';

/** Coque de l'application : barre de fichier et onglets. */
@Component({
  imports: [Editor, Run, HistoryView, Settings, Workflows, YamlView],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly ws = inject(Workspace);
  protected readonly tab = signal<Tab>('editor');
  protected readonly tabs: ReadonlyArray<{ id: Tab; label: string }> = [
    { id: 'editor', label: 'Éditeur' }, { id: 'yaml', label: 'YAML' }, { id: 'workflows', label: 'Workflows' }, { id: 'run', label: 'Exécution' },
    { id: 'history', label: 'Historique' }, { id: 'settings', label: 'Réglages' },
  ];

  constructor() { void this.ws.init(); }

  protected async open(fileId: string): Promise<void> {
    if (fileId === '') return;
    if (this.ws.dirty() && !confirm('Des modifications ne sont pas enregistrées. Ouvrir quand même ?')) return;
    await this.ws.open(fileId);
    this.tab.set('editor');
  }

  protected create(): void {
    if (this.ws.dirty() && !confirm('Des modifications ne sont pas enregistrées. Créer un nouveau workflow ?')) return;
    this.ws.newWorkflow();
    this.tab.set('editor');
  }

  protected value(e: Event): string { return (e.target as HTMLSelectElement).value; }
}
