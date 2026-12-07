import { describe, it, expect } from 'vitest';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseWorkflowYaml } from '../shared/workflow-yaml';
import { validateForRun } from '../shared/workflow-validate';

const dir = path.join(__dirname, '../workflows');

describe('workflows d\'exemple', async () => {
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.yaml'));
  it('en propose au moins 7', () => { expect(files.length).toBeGreaterThanOrEqual(7); });
  for (const f of files) {
    it(`${f} est valide et prêt à lancer`, async () => {
      const r = parseWorkflowYaml(await fs.readFile(path.join(dir, f), 'utf8'));
      expect(r.ok, JSON.stringify(!r.ok && r.issues)).toBe(true);
      if (r.ok) expect(validateForRun(r.value).ok).toBe(true);
    });
  }
});
