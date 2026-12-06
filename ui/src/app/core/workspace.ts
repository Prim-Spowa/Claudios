import { Injectable, computed, inject, signal } from '@angular/core';
import { History, addLink, addStep, deleteStep, locate, moveStep, removeLink, renameStep, renameWorkflow, setLoop,
  setParam, setWhen, stepStatuses, withLayout, wrapInLoop, type EditResult } from '@shared/editor';
import { emptyWorkflow, type Position, type Until, type When, type Workflow } from '@shared/workflow';
import type { CatalogueInfo, WorkflowEntry } from '@shared/api-types';
import { API } from './api';

/**
 * État partagé de l'application : workflow en cours d'édition, sélection, catalogue, fichiers.
 * Toute modification passe par les fonctions pures de `@shared/editor` ; ce service garde l'historique
 * (annuler / rétablir) et le message d'erreur à afficher.
 */
@Injectable({ providedIn: 'root' })
export class Workspace {
  private readonly api = inject(API);
  private readonly history = new History<Workflow>(emptyWorkflow());

  readonly workflow = signal<Workflow>(this.history.value);
  readonly fileId = signal<string | null>(null);
  readonly dirty = signal(false);
  readonly selectedStep = signal<string | null>(null);
  readonly selectedLink = signal<{ from: string; to: string } | null>(null);
  readonly message = signal<string | null>(null);
  readonly catalogue = signal<CatalogueInfo>({ tools: [], statuses: [] });
  readonly files = signal<WorkflowEntry[]>([]);
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);

  readonly statuses = computed(() => stepStatuses(this.workflow()));
  readonly incomplete = computed(() => Object.entries(this.statuses()).filter(([, s]) => !s.complete).map(([id]) => id));
  readonly selected = computed(() => { const id = this.selectedStep(); return id ? locate(this.workflow(), id) : null; });

  async init(): Promise<void> {
    this.catalogue.set(await this.api.listCatalogue());
    await this.refreshFiles();
  }

  async refreshCatalogue(): Promise<void> { this.catalogue.set(await this.api.listCatalogue()); }
  async refreshFiles(): Promise<void> { this.files.set(await this.api.listWorkflows()); }

  private sync(): void {
    this.workflow.set(this.history.value);
    this.canUndo.set(this.history.canUndo);
    this.canRedo.set(this.history.canRedo);
    const sel = this.selectedStep();
    if (sel && !locate(this.history.value, sel)) this.selectedStep.set(null);
  }

  private commit(wf: Workflow): void { this.history.push(wf); this.dirty.set(true); this.sync(); }

  private apply(r: EditResult, select = false): boolean {
    if (!r.ok) { this.message.set(r.error); return false; }
    this.message.set(null);
    this.commit(r.wf);
    if (select && r.id) { this.selectedStep.set(r.id); this.selectedLink.set(null); }
    return true;
  }

  // --- Fichier ---
  newWorkflow(): void {
    this.history.reset(emptyWorkflow());
    this.fileId.set(null); this.dirty.set(false);
    this.selectedStep.set(null); this.selectedLink.set(null); this.message.set(null);
    this.sync();
  }

  async open(fileId: string): Promise<void> {
    const r = await this.api.loadWorkflow(fileId);
    if (!r.ok) { this.message.set(r.issues.map((i) => (i.line ? `ligne ${i.line} : ` : i.path ? `${i.path} : ` : '') + i.message).join(' — ')); return; }
    this.history.reset(withLayout(r.value));
    this.fileId.set(fileId); this.dirty.set(false);
    this.selectedStep.set(null); this.selectedLink.set(null); this.message.set(null);
    this.sync();
  }

  async save(): Promise<boolean> {
    const r = await this.api.saveWorkflow(this.workflow(), this.fileId() ?? undefined);
    if (!r.ok) { this.message.set(r.issues.map((i) => (i.path ? `${i.path} : ` : '') + i.message).join(' — ')); return false; }
    this.fileId.set(r.value.fileId); this.dirty.set(false); this.message.set(null);
    await this.refreshFiles();
    return true;
  }

  // --- Édition ---
  rename(name: string): void { this.commit(renameWorkflow(this.workflow(), name)); }
  add(toolId: string, position: Position): void { this.apply(addStep(this.workflow(), toolId, position), true); }
  addInLoop(toolId: string, loopId: string): void {
    const loop = locate(this.workflow(), loopId)?.step;
    const base = loop?.position ?? { x: 60, y: 60 };
    this.apply(addStep(this.workflow(), toolId, { x: base.x + 20, y: base.y + 60 }, loopId), true);
  }
  wrap(stepId: string): void { this.apply(wrapInLoop(this.workflow(), stepId), true); }
  remove(id: string): void { this.commit(deleteStep(this.workflow(), id)); this.selectedStep.set(null); }
  renameStepTo(id: string, name: string): void { this.commit(renameStep(this.workflow(), id, name)); }
  param(id: string, key: string, value: unknown): void { this.commit(setParam(this.workflow(), id, key, value)); }
  when(id: string, when: When): void { this.commit(setWhen(this.workflow(), id, when)); }
  loop(id: string, patch: { max?: number; until?: Until }): void { this.apply(setLoop(this.workflow(), id, patch)); }
  link(from: string, to: string): boolean { return this.apply(addLink(this.workflow(), from, to)); }
  unlink(from: string, to: string): void { this.commit(removeLink(this.workflow(), from, to)); this.selectedLink.set(null); }

  /** Déplacement en cours : mise à jour sans entrée d'historique. */
  movePreview(id: string, pos: Position): void { this.history.replace(moveStep(this.history.value, id, pos)); this.workflow.set(this.history.value); }
  /** Début d'un déplacement : l'état d'avant est conservé pour pouvoir annuler. */
  moveStart(): Workflow { return this.history.value; }
  moveEnd(before: Workflow): void {
    const after = this.history.value;
    if (after === before) return;
    this.history.replace(before); this.commit(after);
  }

  undo(): void { this.history.undo(); this.dirty.set(true); this.sync(); }
  redo(): void { this.history.redo(); this.dirty.set(true); this.sync(); }
  select(id: string | null): void { this.selectedStep.set(id); this.selectedLink.set(null); }
}
