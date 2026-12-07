import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildGeneratePrompt, extractYaml, generateWorkflow } from '../electron/generate';

let dir: string;
let fake: string;

/** Faux claude : la réponse dépend de la description reçue sur l'entrée standard. */
const FAKE = `
let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  const out = (o) => console.log(JSON.stringify(o));
  const reply = (text, extra = {}) => { out({ type: 'result', is_error: false, result: text, permission_denials: [], ...extra }); process.exit(0); };
  const desc = input.split('Description du workflow voulu :')[1] || '';
  if (desc.includes('SLEEP')) { setInterval(() => {}, 1000); return; }
  if (desc.includes('AUTH')) { out({ type: 'result', is_error: true, result: "Authentication error · isn't signed in" }); process.exit(1); }
  if (desc.includes('PROSE')) reply('Voici mon idée, sans YAML.');
  if (desc.includes('INCONNU')) reply('\`\`\`yaml\\nversion: 1\\nname: test\\nsteps:\\n  - id: a\\n    tool: inconnu-zorglub\\n\`\`\`');
  reply('Voici :\\n\`\`\`yaml\\nversion: 1\\nname: brouillon\\nsteps:\\n  - id: lint\\n    tool: specreview-lint\\n  - id: pr\\n    tool: pratlas\\n    needs: [lint]\\n\`\`\`');
});
`;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-gen-test-'));
  fake = path.join(dir, 'fake.js');
  await fs.writeFile(fake, FAKE);
});
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });
const cmd = () => ({ program: process.execPath, prefixArgs: [fake] });

describe('US16 génération par description', () => {
  it('la consigne liste le catalogue fermé et la règle des outils inconnus', () => {
    const p = buildGeneratePrompt('mon workflow');
    expect(p).toContain('specreview-lint');
    expect(p).toContain('inconnu-<nom>');
    expect(p.endsWith('mon workflow')).toBe(true);
  });

  it('extrait le bloc yaml', () => {
    expect(extractYaml('x\n```yaml\na: 1\n```\ny')).toBe('a: 1');
    expect(extractYaml('a: 1')).toBe('a: 1');
  });

  it('renvoie un workflow valide, non enregistré', async () => {
    const r = await generateWorkflow('specreview puis pratlas', { command: cmd() });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.steps.map((s) => s.id)).toEqual(['lint', 'pr']);
  });

  it('signale un outil inexistant au lieu de l\'inventer', async () => {
    const r = await generateWorkflow('INCONNU', { command: cmd() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.some((i) => /inconnu/i.test(i.message) && /zorglub/.test(i.message))).toBe(true);
  });

  it('réponse sans YAML, description vide, trop longue, non connecté, délai', async () => {
    expect((await generateWorkflow('PROSE', { command: cmd() })).ok).toBe(false);
    expect((await generateWorkflow('  ', { command: cmd() })).ok).toBe(false);
    expect((await generateWorkflow('x'.repeat(3000), { command: cmd() })).ok).toBe(false);
    const auth = await generateWorkflow('AUTH', { command: cmd() });
    expect(!auth.ok && auth.issues[0]?.message).toMatch(/connecté/);
    const slow = await generateWorkflow('SLEEP', { command: cmd(), timeoutMs: 300 });
    expect(!slow.ok && slow.issues[0]?.message).toMatch(/délai/);
  });
});
