// Lance une commande npm dans le dossier ui/ (interface Angular).
// Ignore silencieusement si ui/ n'a pas encore de package.json.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const uiDir = path.join(root, 'ui');

if (!existsSync(path.join(uiDir, 'package.json'))) {
  console.log('[npm-ui] ui/package.json absent : étape ignorée.');
  process.exit(0);
}

const args = process.argv.slice(2);
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, args, { cwd: uiDir, stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
