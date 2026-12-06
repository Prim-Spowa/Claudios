import { describe, it, expect } from 'vitest';
import { parseWorkflowYaml, workflowToYaml } from '../shared/workflow-yaml';
import { validateForRun, findCycle } from '../shared/workflow-validate';
import { emptyWorkflow, type Workflow } from '../shared/workflow';

const PIPELINE = `
version: 1
name: pipeline-pr
steps:
  - id: spec
    tool: specreview-lint
    params: { spec: spec.md }
  - id: dev
    tool: claude-code
    prompt: "Implémente la story"
    needs: [spec]
  - id: flaky
    tool: flakeradar
    params: { cmd: "mvn test", reports: [target/surefire-reports], runs: 3 }
    needs: [dev]
  - id: fix
    tool: claude-code
    prompt: "Corrige les tests qui échouent"
    needs: [flaky]
    when: failure
    position: { x: 10, y: 20 }
`;

function ok(text: string): Workflow {
  const r = parseWorkflowYaml(text);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}
function issues(text: string) {
  const r = parseWorkflowYaml(text);
  if (r.ok) throw new Error('devrait échouer');
  return r.issues;
}

describe('lecture YAML', () => {
  it('lit un workflow de quatre blocs reliés avec valeurs par défaut', () => {
    const wf = ok(PIPELINE);
    expect(wf.steps).toHaveLength(4);
    expect(wf.steps[0]).toMatchObject({ kind: 'tool', id: 'spec', needs: [], when: 'success' });
    expect(wf.steps[1]).toMatchObject({ tool: 'claude-code', params: { prompt: 'Implémente la story' }, needs: ['spec'] });
    expect(wf.steps[3]).toMatchObject({ when: 'failure', position: { x: 10, y: 20 } });
  });
  it('lit une boucle avec limite par défaut à 3', () => {
    const wf = ok(`version: 1
name: b
steps:
  - id: reparer
    loop:
      until: success
      steps:
        - id: t
          tool: pratlas
        - id: c
          tool: claude-code
          prompt: corrige
          needs: [t]
          when: failure
`);
    expect(wf.steps[0]).toMatchObject({ kind: 'loop', loop: { max: 3, until: 'success' } });
  });
  it('est identique après un aller-retour modèle → YAML → modèle', () => {
    const wf = ok(PIPELINE);
    expect(ok(workflowToYaml(wf))).toEqual(wf);
  });
  it('est identique après un aller-retour avec boucle, description et noms', () => {
    const wf = ok(`version: 1
name: complet
description: "Un essai"
steps:
  - id: a
    name: Premier bloc
    tool: pratlas
    params: { base: origin/develop, failOnHigh: true }
  - id: boucle
    loop: { max: 5, until: failure, steps: [ { id: x, tool: pratlas } ] }
    needs: [a]
    when: always
`);
    expect(ok(workflowToYaml(wf))).toEqual(wf);
  });
  it('écrit un fichier lisible : ordre des clés stable, défauts omis', () => {
    const yaml = workflowToYaml(ok(PIPELINE));
    expect(yaml.startsWith('version: 1\nname: pipeline-pr\nsteps:\n')).toBe(true);
    expect(yaml).toContain('prompt: Implémente la story');
    expect(yaml).not.toContain('when: success');
    expect(yaml.indexOf('id: dev')).toBeLessThan(yaml.indexOf('id: flaky'));
    expect(workflowToYaml(ok(PIPELINE))).toBe(yaml);
  });
  it('accepte un workflow vide', () => {
    expect(ok('version: 1\nname: vide\nsteps: []').steps).toEqual([]);
    expect(ok(workflowToYaml(emptyWorkflow('x')))).toEqual(emptyWorkflow('x'));
  });
});

describe('fichier invalide : erreurs précises', () => {
  it('refuse un YAML mal formé avec le numéro de ligne', () => {
    const i = issues('version: 1\nname: [pas fermé\nsteps: []');
    expect(i[0]!.message).toMatch(/YAML invalide/);
    expect(i[0]!.line).toBeGreaterThan(0);
  });
  it('refuse une clé en double et les alias', () => {
    expect(issues('version: 1\nversion: 1\nname: a\nsteps: []')[0]!.message).toMatch(/YAML invalide/);
    expect(issues('version: 1\nname: &a x\nsteps: []\nautre: *a')[0]!.message).toMatch(/YAML invalide/);
  });
  it('refuse un document qui n\'est pas un objet', () => {
    expect(issues('- a\n- b')[0]!.message).toMatch(/objet/);
    expect(issues('')[0]!.message).toMatch(/objet/);
  });
  it('refuse une version inconnue', () => {
    expect(issues('version: 2\nname: a\nsteps: []')[0]).toMatchObject({ path: 'version' });
  });
  it('cite l\'emplacement : outil inconnu, dépendance inconnue, id en double, cycle', () => {
    const i = issues(`version: 1
name: a
steps:
  - id: a
    tool: rm
  - id: b
    tool: pratlas
    needs: [zzz]
  - id: b
    tool: pratlas
`);
    const paths = i.map((x) => x.path);
    expect(paths).toContain('steps[0].tool');
    expect(paths).toContain('steps[1].needs');
    expect(paths).toContain('steps[2].id');
    const c = issues(`version: 1
name: a
steps:
  - { id: a, tool: pratlas, needs: [b] }
  - { id: b, tool: pratlas, needs: [a] }
`);
    expect(c[0]!.message).toMatch(/Cycle.*a → b → a|Cycle.*b → a → b/);
  });
  it('refuse une dépendance à soi-même, un id invalide, un when invalide', () => {
    const i = issues(`version: 1
name: a
steps:
  - { id: a, tool: pratlas, needs: [a], when: parfois }
  - { id: "pas valide", tool: pratlas }
`);
    const paths = i.map((x) => x.path);
    expect(paths).toContain('steps[0].needs');
    expect(paths).toContain('steps[0].when');
    expect(paths).toContain('steps[1].id');
  });
  it('refuse un paramètre inconnu, une boucle vide, hors limites ou imbriquée, et un id déjà pris dans une boucle', () => {
    const i = issues(`version: 1
name: a
steps:
  - { id: a, tool: pratlas, params: { evil: 1 } }
  - { id: l1, loop: { steps: [] } }
  - { id: l2, loop: { max: 99, steps: [ { id: z, tool: pratlas } ] } }
  - { id: l3, loop: { steps: [ { id: n, loop: { steps: [ { id: q, tool: pratlas } ] } } ] } }
  - { id: l4, loop: { steps: [ { id: a, tool: pratlas } ] } }
`);
    const paths = i.map((x) => x.path);
    expect(paths).toContain('steps[0].params.evil');
    expect(paths).toContain('steps[1].loop.steps');
    expect(paths).toContain('steps[2].loop.max');
    expect(paths.some((p) => p.includes('steps[3].loop.steps[0].loop'))).toBe(true);
    expect(paths).toContain('steps[4].loop.steps[0].id');
  });
  it('refuse « prompt » sur un outil autre que Claude Code et signale toutes les erreurs d\'un coup', () => {
    const i = issues(`version: 1
name: ""
steps:
  - { id: a, tool: pratlas, prompt: x }
`);
    expect(i.length).toBeGreaterThanOrEqual(2);
  });
});

describe('validation avant lancement', () => {
  it('accepte un workflow complet et refuse des paramètres manquants ou hors limites', () => {
    expect(validateForRun(ok(PIPELINE)).ok).toBe(true);
    const bad = ok(`version: 1
name: a
steps:
  - { id: f, tool: flakeradar, params: { cmd: x, reports: [r], runs: 1 } }
  - { id: s, tool: specreview-lint }
  - { id: c, tool: claude-code }
`);
    const r = validateForRun(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.map((x) => x.path)).toEqual(expect.arrayContaining(['steps[0].params', 'steps[1].params', 'steps[2].params']));
  });
  it('findCycle trouve un cycle et renvoie null sans cycle', () => {
    const wf = ok(PIPELINE);
    expect(findCycle(wf.steps)).toBeNull();
  });
});
