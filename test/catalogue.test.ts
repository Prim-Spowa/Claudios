import { describe, it, expect } from 'vitest';
import { CATALOGUE, buildArgs, getTool } from '../shared/catalogue';

const tool = (id: string) => {
  const t = getTool(id);
  if (!t) throw new Error(`outil absent : ${id}`);
  return t;
};

describe('catalogue', () => {
  it('a des identifiants uniques et des clés de paramètres uniques par outil', () => {
    expect(new Set(CATALOGUE.map((t) => t.id)).size).toBe(CATALOGUE.length);
    for (const t of CATALOGUE) expect(new Set(t.params.map((p) => p.key)).size).toBe(t.params.length);
  });
  it('contient les outils attendus', () => {
    for (const id of ['specreview-lint', 'tokenscope-measure', 'testpilot-local', 'flakeradar', 'pratlas', 'secu-echo', 'agentgate', 'skillbench-validate', 'skillbench-run', 'skillbench-diff', 'mcp-gen-new', 'mcp-gen-openapi', 'claude-code']) {
      expect(getTool(id)).toBeDefined();
    }
  });
  it('refuse un outil inconnu', () => {
    expect(getTool('rm-rf')).toBeUndefined();
  });
  it('SkillBench et mcp-gen construisent leurs arguments', () => {
    expect(buildArgs(tool('skillbench-diff'), { suite: 'skillbench.yaml', base: 'HEAD~1', report: 'r.md' })).toEqual({
      ok: true, args: ['diff', '--base', 'HEAD~1', '--report', 'r.md', 'skillbench.yaml'],
    });
    expect(buildArgs(tool('skillbench-run'), {}).ok).toBe(false);
    const gen = buildArgs(tool('mcp-gen-new'), { need: '--force un MCP météo', name: 'meteo', transport: 'stdio' });
    expect(gen).toEqual({ ok: true, args: ['new', '--yes', '--name', 'meteo', '--transport', 'stdio', '--force un MCP météo'] });
    expect(buildArgs(tool('mcp-gen-new'), { need: 'ok', name: '--force' }).ok).toBe(false);
  });
  it('agentgate est disponible avec sa commande locale (A1)', () => {
    const t = tool('agentgate');
    expect(t.available).toBe(true);
    expect(t.entry).toBe('dist/cli.cjs');
    expect(buildArgs(t, { mode: 'report', minDiffCoverage: 70, noRequireTests: true })).toEqual({
      ok: true, args: ['--min-diff-coverage', '70', '--mode', 'report', '--no-require-tests'],
    });
  });
  it('les outils en ligne de commande ont un dossier et un point d\'entrée quand ils sont disponibles', () => {
    for (const t of CATALOGUE.filter((x) => x.kind === 'cli' && x.available)) {
      expect(t.folder).toBeTruthy();
      expect(t.entry).toMatch(/\.c?js$/);
    }
  });
});

describe('buildArgs', () => {
  it('construit les arguments de FlakeRadar avec option répétée et valeur par défaut', () => {
    const r = buildArgs(tool('flakeradar'), { cmd: 'mvn test', reports: ['a', 'b'] });
    expect(r).toEqual({
      ok: true,
      args: ['run', '--cmd', 'mvn test', '--reports', 'a', '--reports', 'b', '--runs', '3'],
    });
  });
  it('place les positionnels après les options', () => {
    const r = buildArgs(tool('specreview-lint'), { spec: 'spec.md', json: true });
    expect(r).toEqual({ ok: true, args: ['lint', '--json', 'spec.md'] });
  });
  it('refuse un paramètre obligatoire manquant', () => {
    const r = buildArgs(tool('specreview-lint'), {});
    expect(r.ok).toBe(false);
  });
  it('refuse un paramètre inconnu', () => {
    const r = buildArgs(tool('pratlas'), { evil: 'x' });
    expect(r).toMatchObject({ ok: false });
  });
  it('refuse un nombre hors limites (FlakeRadar : 2 à 50)', () => {
    expect(buildArgs(tool('flakeradar'), { cmd: 'x', reports: ['r'], runs: 1 }).ok).toBe(false);
    expect(buildArgs(tool('flakeradar'), { cmd: 'x', reports: ['r'], runs: 51 }).ok).toBe(false);
    expect(buildArgs(tool('flakeradar'), { cmd: 'x', reports: ['r'], runs: 50 }).ok).toBe(true);
  });
  it('refuse une valeur enum invalide', () => {
    expect(buildArgs(tool('pratlas'), { format: 'html' }).ok).toBe(false);
    expect(buildArgs(tool('pratlas'), { format: 'json' })).toMatchObject({ ok: true });
  });
  it('refuse une valeur qui ressemble à une option, sauf texte libre', () => {
    expect(buildArgs(tool('specreview-lint'), { spec: '--json' }).ok).toBe(false);
    expect(buildArgs(tool('flakeradar'), { cmd: '-x', reports: ['r'] }).ok).toBe(true);
    expect(buildArgs(tool('flakeradar'), { cmd: 'x', reports: ['--runs'] }).ok).toBe(false);
  });
  it('refuse un octet nul et ne passe jamais par un shell (aucune concaténation)', () => {
    expect(buildArgs(tool('specreview-lint'), { spec: 'a\0b' }).ok).toBe(false);
    const r = buildArgs(tool('specreview-lint'), { spec: 'a b; rm -rf /' });
    expect(r).toEqual({ ok: true, args: ['lint', 'a b; rm -rf /'] });
  });
  it('ignore un booléen faux et applique le défaut de Secu-Echo (simulation)', () => {
    expect(buildArgs(tool('secu-echo'), {})).toEqual({ ok: true, args: ['setup', '--dry-run'] });
    expect(buildArgs(tool('secu-echo'), { dryRun: false })).toEqual({ ok: true, args: ['setup'] });
  });
  it('refuse un mauvais type', () => {
    expect(buildArgs(tool('flakeradar'), { cmd: 5, reports: ['r'] }).ok).toBe(false);
    expect(buildArgs(tool('flakeradar'), { cmd: 'x', reports: 'r' }).ok).toBe(false);
  });
});
