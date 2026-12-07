import { InjectionToken } from '@angular/core';
import { CATALOGUE } from '@shared/catalogue';
import type { ClaudiosApi, ToolStatus } from '@shared/api-types';
import type { Workflow } from '@shared/workflow';
import { normalizeWorkflow } from '@shared/workflow-validate';

declare global {
  interface Window { claudios?: ClaudiosApi }
}

/**
 * Pont vers le processus principal. Hors Electron (navigateur de développement, tests), une version en
 * mémoire est utilisée : elle permet de développer l'interface sans lancer l'application complète.
 */
export const API = new InjectionToken<ClaudiosApi>('claudios-api', {
  providedIn: 'root',
  factory: () => (typeof window !== 'undefined' && window.claudios ? window.claudios : createMemoryApi()),
});

export function createMemoryApi(): ClaudiosApi {
  const files = new Map<string, Workflow>();
  let projectsDir: string | null = null;
  const statuses = (): ToolStatus[] => CATALOGUE.map((t) => (t.available
    ? { id: t.id, state: 'ready' as const }
    : { id: t.id, state: 'unavailable' as const, message: t.unavailableReason ?? 'Indisponible' }));
  return {
    getAppInfo: async () => ({ name: 'Claudios', version: 'dev', platform: 'web' }),
    listCatalogue: async () => ({ tools: CATALOGUE, statuses: statuses() }),
    getSettings: async () => ({ projectsDir }),
    setProjectsDir: async (dir) => { projectsDir = dir; return { projectsDir }; },
    pickFolder: async () => null,
    listWorkflows: async () => [...files].map(([fileId, wf]) => ({ fileId, name: wf.name })),
    loadWorkflow: async (id) => { const wf = files.get(id); return wf ? { ok: true, value: structuredClone(wf) } : { ok: false, issues: [{ path: '', message: 'Fichier introuvable.' }] }; },
    saveWorkflow: async (wf, id) => {
      const check = normalizeWorkflow(wf);
      if (!check.ok) return check;
      const fileId = id ?? (wf.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workflow');
      files.set(fileId, structuredClone(wf));
      return { ok: true, value: { fileId } };
    },
    renameWorkflow: async (id, name) => { const wf = files.get(id); if (!wf) return { ok: false, issues: [{ path: '', message: 'Fichier introuvable.' }] }; files.set(id, { ...wf, name }); return { ok: true, value: { fileId: id } }; },
    duplicateWorkflow: async (id) => { const wf = files.get(id); if (!wf) return { ok: false, issues: [{ path: '', message: 'Fichier introuvable.' }] }; const name = `${wf.name} (copie)`; const fileId = `${id}-copie`; files.set(fileId, { ...structuredClone(wf), name }); return { ok: true, value: { fileId, name } }; },
    deleteWorkflow: async (id) => (files.delete(id) ? { ok: true, value: { fileId: id } } : { ok: false, issues: [{ path: '', message: 'Fichier introuvable.' }] }),
    revealWorkflow: async () => false,
    generateWorkflow: async () => ({ ok: false, issues: [{ path: '', message: 'La génération nécessite l\'application Claudios (Electron).' }] }),
    startRun: async () => ({ ok: false, issues: [{ path: '', message: 'Le lancement nécessite l\'application Claudios (Electron).' }] }),
    stopRun: async () => false,
    onRunEvent: () => () => {},
    listRuns: async () => [],
    getRunReport: async () => null,
    listRunLogs: async () => [],
    readRunLog: async () => null,
    revealRunLog: async () => false,
  };
}
