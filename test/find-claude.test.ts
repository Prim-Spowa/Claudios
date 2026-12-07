import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findClaude } from '../electron/engine/which';

let home: string;
beforeEach(async () => { home = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-home-')); });
afterEach(async () => { await fs.rm(home, { recursive: true, force: true }); });

describe('findClaude', () => {
  it('trouve claude.exe dans .local\\bin même hors du PATH (Windows)', async () => {
    const bin = path.join(home, '.local', 'bin');
    await fs.mkdir(bin, { recursive: true });
    await fs.writeFile(path.join(bin, 'claude.exe'), '');
    expect(await findClaude({ USERPROFILE: home, PATH: '' }, 'win32')).toBe(path.join(bin, 'claude.exe'));
  });
  it('trouve claude.cmd installé par npm dans %APPDATA%\\npm (Windows)', async () => {
    const npm = path.join(home, 'AppData', 'Roaming', 'npm');
    await fs.mkdir(npm, { recursive: true });
    await fs.writeFile(path.join(npm, 'claude.cmd'), '');
    expect(await findClaude({ APPDATA: path.join(home, 'AppData', 'Roaming'), PATH: '' }, 'win32')).toBe(path.join(npm, 'claude.cmd'));
  });
  it('respecte CLAUDIOS_CLAUDE puis le PATH, et renvoie null sinon', async () => {
    const f = path.join(home, 'mon-claude');
    await fs.writeFile(f, '');
    expect(await findClaude({ CLAUDIOS_CLAUDE: f, PATH: '' }, 'linux')).toBe(f);
    expect(await findClaude({ PATH: '', HOME: home }, 'linux')).toBeNull();
  });
});
