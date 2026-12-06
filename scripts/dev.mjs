// Mode développement : compile le processus principal puis lance Electron.
// L'interface est servie par `ng serve` (voir ui/) quand CLAUDIOS_UI_URL est défini.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;

const built = spawnSync(node, [path.join(root, 'scripts/build-electron.mjs')], { stdio: 'inherit' });
if (built.status !== 0) process.exit(built.status ?? 1);

const electronBin = (await import('electron')).default;
const child = spawn(electronBin, ['.'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, CLAUDIOS_DEV: '1' },
});
child.on('exit', (code) => process.exit(code ?? 0));
