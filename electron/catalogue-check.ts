/**
 * Vérifie, pour chaque outil du catalogue, qu'il est lançable depuis le dossier des projets (A2).
 * Un outil peut être : prêt, indisponible (pas de commande), dossier ou point d'entrée introuvable.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { CATALOGUE, type ToolDefinition } from '../shared/catalogue';

export type ToolStatus =
  | { id: string; state: 'ready'; entryPath?: string }
  | { id: string; state: 'unavailable'; message: string }
  | { id: string; state: 'no-projects-dir'; message: string }
  | { id: string; state: 'folder-missing'; message: string }
  | { id: string; state: 'entry-missing'; message: string };

async function isFile(p: string): Promise<boolean> {
  try { return (await fs.stat(p)).isFile(); } catch { return false; }
}
async function isDir(p: string): Promise<boolean> {
  try { return (await fs.stat(p)).isDirectory(); } catch { return false; }
}

/** Chemin absolu du point d'entrée d'un outil, ou `null` s'il n'a pas de projet local. */
export function resolveEntry(tool: ToolDefinition, projectsDir: string): string | null {
  if (!tool.folder || !tool.entry) return null;
  const base = path.resolve(projectsDir, tool.folder);
  const entry = path.resolve(base, tool.entry);
  // Garde-fou : le point d'entrée doit rester dans le dossier du projet.
  return entry.startsWith(base + path.sep) ? entry : null;
}

export async function checkTool(tool: ToolDefinition, projectsDir: string | null): Promise<ToolStatus> {
  if (!tool.available) {
    return { id: tool.id, state: 'unavailable', message: tool.unavailableReason ?? 'Outil indisponible.' };
  }
  if (tool.kind === 'claude-code') return { id: tool.id, state: 'ready' };
  if (!projectsDir) {
    return { id: tool.id, state: 'no-projects-dir', message: 'Le dossier des projets n\'est pas réglé.' };
  }
  if (!(await isDir(path.join(projectsDir, tool.folder ?? '')))) {
    return { id: tool.id, state: 'folder-missing', message: `Dossier « ${tool.folder} » introuvable dans ${projectsDir}.` };
  }
  const entry = resolveEntry(tool, projectsDir);
  if (!entry || !(await isFile(entry))) {
    return {
      id: tool.id, state: 'entry-missing',
      message: `« ${tool.entry} » introuvable : le projet ${tool.folder} n'est pas compilé (npm run build).`,
    };
  }
  return { id: tool.id, state: 'ready', entryPath: entry };
}

export function checkCatalogue(projectsDir: string | null): Promise<ToolStatus[]> {
  return Promise.all(CATALOGUE.map((t) => checkTool(t, projectsDir)));
}
