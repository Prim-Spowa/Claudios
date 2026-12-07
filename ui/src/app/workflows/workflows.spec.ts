import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { API, createMemoryApi } from '../core/api';
import { Workspace } from '../core/workspace';
import { Workflows } from './workflows';
import type { ClaudiosApi } from '@shared/api-types';

describe('Workflows (US7, US16)', () => {
  let api: ClaudiosApi;
  beforeEach(() => {
    TestBed.resetTestingModule();
    api = createMemoryApi();
    TestBed.configureTestingModule({ providers: [{ provide: API, useValue: api }] });
  });

  it('demande confirmation avant de supprimer', async () => {
    const ws = TestBed.inject(Workspace);
    ws.rename('A'); await ws.save();
    const f = TestBed.createComponent(Workflows);
    f.detectChanges();
    const del = () => f.nativeElement.querySelector('[data-action=delete]') as HTMLButtonElement;

    const no = vi.spyOn(globalThis, 'confirm').mockReturnValue(false);
    del().click(); await f.whenStable();
    expect(no).toHaveBeenCalled();
    expect(ws.files()).toHaveLength(1);

    no.mockReturnValue(true);
    del().click(); await f.whenStable();
    expect(ws.files()).toHaveLength(0);
    no.mockRestore();
  });

  it('génération impossible : affiche le problème et n\'ouvre rien', async () => {
    const ws = TestBed.inject(Workspace);
    vi.spyOn(api, 'generateWorkflow').mockResolvedValue({ ok: false, issues: [{ path: 'steps[0].tool', message: 'Outil inconnu « zorglub ».' }] });
    const f = TestBed.createComponent(Workflows);
    f.detectChanges();
    const ta = f.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    ta.value = 'zorglub puis pratlas'; ta.dispatchEvent(new Event('input')); f.detectChanges();
    (f.nativeElement.querySelector('[data-action=generate]') as HTMLButtonElement).click();
    await f.whenStable(); f.detectChanges();
    expect(f.nativeElement.querySelector('.issues')?.textContent).toContain('zorglub');
    expect(ws.dirty()).toBe(false);
  });

  it('génération réussie : brouillon non enregistré dans l\'éditeur', async () => {
    const ws = TestBed.inject(Workspace);
    vi.spyOn(api, 'generateWorkflow').mockResolvedValue({ ok: true, value: { version: 1, name: 'brouillon', steps: [] } });
    const f = TestBed.createComponent(Workflows);
    let opened = 0; f.componentInstance.opened.subscribe(() => opened++);
    f.detectChanges();
    const ta = f.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    ta.value = 'rien'; ta.dispatchEvent(new Event('input')); f.detectChanges();
    (f.nativeElement.querySelector('[data-action=generate]') as HTMLButtonElement).click();
    await f.whenStable();
    expect(ws.workflow().name).toBe('brouillon');
    expect(ws.fileId()).toBeNull();
    expect(ws.dirty()).toBe(true);
    expect(opened).toBe(1);
  });
});
