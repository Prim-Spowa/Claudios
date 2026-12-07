import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { boxOf, canvasSize, hitTest, linkMid, linkPath, nextFreePosition, stepBox, type Box } from '@shared/geometry';
import { linksOf, locate } from '@shared/editor';
import { toolLogoPath, type ParamDef, type ToolDefinition } from '@shared/catalogue';
import { WHEN_VALUES, UNTIL_VALUES, type LoopStep, type Step, type ToolStep } from '@shared/workflow';
import { Workspace } from '../core/workspace';

interface Drag { id: string; dx: number; dy: number; before: ReturnType<Workspace['moveStart']> }
interface LinkDrag { from: string; x: number; y: number }

/** Éditeur visuel : palette, canevas SVG, panneau de réglages du bloc sélectionné. */
@Component({
  selector: 'app-editor',
  templateUrl: './editor.html',
  styleUrl: './editor.css',
})
export class Editor {
  protected readonly ws = inject(Workspace);
  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('svg');

  protected readonly whenValues = WHEN_VALUES;
  protected readonly untilValues = UNTIL_VALUES;
  protected readonly drag = signal<Drag | null>(null);
  protected readonly linking = signal<LinkDrag | null>(null);

  protected readonly size = computed(() => canvasSize(this.ws.workflow()));
  protected readonly tools = computed(() => this.ws.catalogue().tools);

  /** Blocs à dessiner : boucles d'abord (arrière-plan), puis tous les blocs d'outil. */
  protected readonly loops = computed(() => this.ws.workflow().steps.filter((s): s is LoopStep => s.kind === 'loop'));
  protected readonly blocks = computed<ToolStep[]>(() =>
    this.ws.workflow().steps.flatMap((s) => (s.kind === 'loop' ? s.loop.steps : [s])));

  /** Flèches avec leur tracé, au niveau principal et à l'intérieur des boucles. */
  protected readonly links = computed(() => {
    const wf = this.ws.workflow();
    const out: Array<{ from: string; to: string; d: string; mid: { x: number; y: number } }> = [];
    const add = (steps: readonly Step[]): void => {
      for (const l of linksOf(steps)) {
        const a = steps.find((s) => s.id === l.from);
        const b = steps.find((s) => s.id === l.to);
        if (a && b) out.push({ ...l, d: linkPath(boxOf(a), boxOf(b)), mid: linkMid(boxOf(a), boxOf(b)) });
      }
    };
    add(wf.steps);
    for (const s of wf.steps) if (s.kind === 'loop') add(s.loop.steps);
    return out;
  });

  protected readonly tempLink = computed(() => {
    const l = this.linking();
    if (!l) return null;
    const found = locate(this.ws.workflow(), l.from);
    if (!found) return null;
    const a = boxOf(found.step);
    const b: Box = { x: l.x, y: l.y, w: 0, h: 0 };
    return linkPath(a, b);
  });

  protected box(s: Step): Box { return boxOf(s); }
  protected name(s: Step): string { return s.name ?? s.id; }
  protected logo(id: string): string | null { const t = this.tool(id); return t ? toolLogoPath(t) : null; }
  protected toolName(id: string): string { return this.tools().find((t) => t.id === id)?.name ?? id; }
  protected isIncomplete(id: string): boolean { return this.ws.statuses()[id]?.complete === false; }
  protected tool(id: string): ToolDefinition | undefined { return this.tools().find((t) => t.id === id); }
  protected asTool(s: Step | undefined): ToolStep | null { return s && s.kind === 'tool' ? s : null; }
  protected asLoop(s: Step | undefined): LoopStep | null { return s && s.kind === 'loop' ? s : null; }
  protected errorsOf(id: string): string[] { return this.ws.statuses()[id]?.errors ?? []; }

  protected toolState(id: string): { usable: boolean; hint: string } {
    const t = this.tool(id);
    if (!t?.available) return { usable: false, hint: t?.unavailableReason ?? 'Indisponible' };
    const st = this.ws.catalogue().statuses.find((s) => s.id === id);
    return st && st.state !== 'ready' ? { usable: true, hint: 'message' in st ? st.message : '' } : { usable: true, hint: '' };
  }

  // --- Palette ---
  protected addFromPalette(toolId: string): void {
    if (!this.toolState(toolId).usable) { this.ws.message.set(this.toolState(toolId).hint); return; }
    this.ws.add(toolId, nextFreePosition(this.ws.workflow()));
  }
  protected paletteDragStart(e: DragEvent, toolId: string): void { e.dataTransfer?.setData('text/plain', toolId); }
  protected allowDrop(e: DragEvent): void { e.preventDefault(); }
  protected drop(e: DragEvent): void {
    e.preventDefault();
    const toolId = e.dataTransfer?.getData('text/plain');
    if (!toolId || !this.toolState(toolId).usable) return;
    const p = this.point(e);
    this.ws.add(toolId, { x: Math.max(0, p.x - 90), y: Math.max(0, p.y - 28) });
  }

  // --- Coordonnées ---
  private point(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.svg()?.nativeElement.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  }

  // --- Déplacement d'un bloc ---
  protected startDrag(e: PointerEvent, s: Step): void {
    if ((e.target as Element).closest('.port')) return;
    e.stopPropagation();
    this.ws.select(s.id);
    const p = this.point(e);
    const b = boxOf(s);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    this.drag.set({ id: s.id, dx: p.x - (s.position?.x ?? b.x), dy: p.y - (s.position?.y ?? b.y), before: this.ws.moveStart() });
  }
  protected onMove(e: PointerEvent): void {
    const d = this.drag();
    const p = this.point(e);
    if (d) { this.ws.movePreview(d.id, { x: Math.max(0, p.x - d.dx), y: Math.max(0, p.y - d.dy) }); return; }
    if (this.linking()) this.linking.update((l) => (l ? { ...l, x: p.x, y: p.y } : l));
  }
  protected onUp(e: PointerEvent): void {
    const d = this.drag();
    if (d) { this.ws.moveEnd(d.before); this.drag.set(null); return; }
    const l = this.linking();
    if (l) {
      const p = this.point(e);
      const target = hitTest(this.ws.workflow(), p.x, p.y);
      if (target && target !== l.from) this.ws.link(l.from, target);
      this.linking.set(null);
    }
  }

  // --- Création d'un lien : glisser de la sortie d'un bloc vers un autre bloc ---
  protected startLink(e: PointerEvent, s: Step): void {
    e.stopPropagation();
    const b = boxOf(s);
    const p = this.point(e);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    this.linking.set({ from: s.id, x: p.x || b.x + b.w, y: p.y || b.y + b.h / 2 });
  }

  protected selectLink(l: { from: string; to: string }): void {
    this.ws.selectedStep.set(null);
    this.ws.selectedLink.set({ from: l.from, to: l.to });
  }
  protected isLinkSelected(l: { from: string; to: string }): boolean {
    const s = this.ws.selectedLink();
    return !!s && s.from === l.from && s.to === l.to;
  }
  protected clearSelection(): void { this.ws.select(null); }

  // --- Clavier ---
  protected onKey(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? this.ws.redo() : this.ws.undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); this.ws.redo(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      const l = this.ws.selectedLink();
      const id = this.ws.selectedStep();
      if (l) this.ws.unlink(l.from, l.to);
      else if (id) this.ws.remove(id);
    }
  }
  protected onBlockKey(e: KeyboardEvent, s: Step): void {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.ws.select(s.id); }
  }

  // --- Panneau de réglages ---
  protected value(step: ToolStep, p: ParamDef): unknown { return step.params[p.key] ?? p.default; }
  protected text(step: ToolStep, p: ParamDef): string { const v = this.value(step, p); return typeof v === 'string' || typeof v === 'number' ? String(v) : ''; }
  protected listText(step: ToolStep, p: ParamDef): string { const v = step.params[p.key]; return Array.isArray(v) ? v.join('\n') : ''; }
  protected bool(step: ToolStep, p: ParamDef): boolean { return this.value(step, p) === true; }

  protected setText(step: ToolStep, p: ParamDef, raw: string): void {
    if (p.type === 'number') this.ws.param(step.id, p.key, raw.trim() === '' ? undefined : Number(raw));
    else this.ws.param(step.id, p.key, raw);
  }
  protected setList(step: ToolStep, p: ParamDef, raw: string): void {
    this.ws.param(step.id, p.key, raw.split('\n').map((l) => l.trim()).filter(Boolean));
  }
  protected setBool(step: ToolStep, p: ParamDef, checked: boolean): void { this.ws.param(step.id, p.key, checked ? true : undefined); }

  protected num(raw: string): number { return Number(raw); }
  protected inputValue(e: Event): string { return (e.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value; }
  protected checked(e: Event): boolean { return (e.target as HTMLInputElement).checked; }

  protected async pickDir(step: ToolStep, p: ParamDef): Promise<void> {
    const dir = await (window.claudios?.pickFolder?.(p.label) ?? Promise.resolve(null));
    if (dir) this.ws.param(step.id, p.key, dir);
  }
  protected readonly hasPicker = typeof window !== 'undefined' && !!window.claudios;
}
