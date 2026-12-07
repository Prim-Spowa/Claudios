import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGUE, toolLogoPath } from '../shared/catalogue';

describe('toolLogoPath', () => {
  it('donne le logo du projet de chaque outil à dossier', () => {
    expect(toolLogoPath({ folder: 'SpecReview' })).toBe('logos/specreview.svg');
    expect(toolLogoPath({ folder: 'TestPilot-Local' })).toBe('logos/testpilot-local.svg');
  });

  it("n'a pas de logo pour Claude Code (pas de dossier de projet)", () => {
    expect(toolLogoPath({})).toBeNull();
  });

  it('chaque logo référencé par le catalogue existe dans ui/public/logos', () => {
    for (const t of CATALOGUE) {
      const logo = toolLogoPath(t);
      if (logo) expect(existsSync(`ui/public/${logo}`), t.id).toBe(true);
    }
  });
});
