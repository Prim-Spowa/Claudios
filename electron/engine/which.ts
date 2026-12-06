/** Recherche d'un exécutable dans le PATH (sans rien lancer). */
import { promises as fs } from 'node:fs';
import path from 'node:path';

/** Extensions essayées sous Windows (ordre de PATHEXT simplifié). */
const WIN_EXTS = ['.exe', '.cmd', '.bat'];

export async function resolveOnPath(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  const sep = platform === 'win32' ? ';' : ':';
  const pathVar = env['PATH'] ?? env['Path'] ?? '';
  const exts = platform === 'win32' ? ['', ...WIN_EXTS] : [''];
  for (const dir of pathVar.split(sep).filter(Boolean)) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      try {
        const st = await fs.stat(candidate);
        if (!st.isFile()) continue;
        if (platform !== 'win32') await fs.access(candidate, fs.constants.X_OK);
        return candidate;
      } catch { /* suivant */ }
    }
  }
  return null;
}
