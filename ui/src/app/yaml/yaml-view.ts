import { Component, computed, inject, signal } from '@angular/core';
import { parseWorkflowYaml } from '@shared/workflow-yaml';
import type { Issue } from '@shared/workflow';
import { Workspace } from '../core/workspace';

/**
 * Vue « YAML » (US6) : le fichier du workflow en texte, modifiable à la main.
 * Un texte invalide n'est jamais appliqué : les erreurs s'affichent avec leur ligne et le workflow reste intact.
 */
@Component({
  selector: 'app-yaml-view',
  templateUrl: './yaml-view.html',
  styleUrl: './yaml-view.css',
})
export class YamlView {
  protected readonly ws = inject(Workspace);
  protected readonly text = signal(this.ws.yamlText());
  protected readonly applied = signal(false);

  protected readonly issues = computed<Issue[]>(() => {
    const r = parseWorkflowYaml(this.text());
    return r.ok ? [] : r.issues;
  });
  protected readonly changed = computed(() => this.text() !== this.ws.yamlText());

  protected edit(e: Event): void { this.text.set((e.target as HTMLTextAreaElement).value); this.applied.set(false); }

  protected apply(): void {
    if (this.issues().length > 0) return;
    this.ws.applyYaml(this.text());
    this.text.set(this.ws.yamlText()); // forme normalisée
    this.applied.set(true);
  }

  protected reset(): void { this.text.set(this.ws.yamlText()); this.applied.set(false); }

  protected where(i: Issue): string { return i.line ? `ligne ${i.line} : ` : i.path ? `${i.path} : ` : ''; }
}
