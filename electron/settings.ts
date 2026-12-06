/**
 * Réglages de Claudios (A2) : dossier où se trouvent les projets Prim-Spowa.
 * Fichier JSON dans le dossier de données de l'application ; chargement tolérant
 * (fichier absent ou corrompu → réglages par défaut).
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';

export interface Settings {
  /** Dossier qui contient les dossiers des projets (ex. C:\Users\ali\Projets). */
  projectsDir: string | null;
}

export const DEFAULT_SETTINGS: Settings = { projectsDir: null };

export async function loadSettings(file: string): Promise<Settings> {
  try {
    const raw = JSON.parse(await fs.readFile(file, 'utf8')) as Partial<Settings>;
    const dir = raw.projectsDir;
    return { projectsDir: typeof dir === 'string' && dir.trim() !== '' ? dir : null };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(file: string, settings: Settings): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(settings, null, 2), 'utf8');
}
