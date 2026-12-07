import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { API, createMemoryApi } from '../core/api';
import { Workspace } from '../core/workspace';
import { YamlView } from './yaml-view';

describe('YamlView (US6)', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: API, useValue: createMemoryApi() }] });
  });

  function edit(el: HTMLElement, value: string): void {
    const ta = el.querySelector('textarea')!;
    ta.value = value;
    ta.dispatchEvent(new Event('input'));
  }

  it('affiche les erreurs avec la ligne et désactive « Appliquer »', async () => {
    const f = TestBed.createComponent(YamlView);
    f.detectChanges();
    edit(f.nativeElement, 'version: 1\nname: x\nsteps:\n  - id: a\n   tool: [oops\n');
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('.issues')?.textContent).toMatch(/ligne \d+/);
    expect((el.querySelector('[data-action=apply]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('applique un YAML valide au workflow', () => {
    const f = TestBed.createComponent(YamlView);
    f.detectChanges();
    edit(f.nativeElement, 'version: 1\nname: Depuis YAML\nsteps: []\n');
    f.detectChanges();
    (f.nativeElement.querySelector('[data-action=apply]') as HTMLButtonElement).click();
    expect(TestBed.inject(Workspace).workflow().name).toBe('Depuis YAML');
  });
});
