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

/**
 * Cherche Claude Code : d'abord dans le PATH, puis aux emplacements d'installation habituels.
 * Une application lancée depuis un autre programme (ex. repolaunch) n'hérite pas toujours du PATH
 * du terminal. `CLAUDIOS_CLAUDE` permet d'indiquer le chemin à la main.
 */
export async function findClaude(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  const forced = env['CLAUDIOS_CLAUDE'];
  if (forced && (await isFile(forced))) return forced;
  const onPath = await resolveOnPath('claude', env, platform);
  if (onPath) return onPath;
  const home = env['USERPROFILE'] ?? env['HOME'];
  const dirs: string[] = [];
  if (platform === 'win32') {
    if (home) dirs.push(path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), path.join(home, 'AppData', 'Roaming', 'npm'));
    if (env['APPDATA']) dirs.push(path.join(env['APPDATA'], 'npm'));
    if (env['LOCALAPPDATA']) dirs.push(path.join(env['LOCALAPPDATA'], 'Programs', 'claude'), path.join(env['LOCALAPPDATA'], 'AnthropicClaude'));
  } else if (home) {
    dirs.push(path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), path.join(home, '.npm-global', 'bin'));
  }
  for (const dir of dirs) {
    for (const ext of platform === 'win32' ? WIN_EXTS : ['']) {
      const candidate = path.join(dir, 'claude' + ext);
      if (await isFile(candidate)) return candidate;
    }
  }
  return null;
}

async function isFile(p: string): Promise<boolean> {
  return fs.stat(p).then((s) => s.isFile(), () => false);
}
