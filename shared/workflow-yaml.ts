/**
 * Lecture et écriture YAML d'un workflow.
 * Lecture sûre : schéma « core » (pas de types personnalisés), pas d'alias, clés en double refusées.
 * Écriture : ordre des clés stable et valeurs par défaut omises pour un fichier lisible.
 */
import { LineCounter, parseDocument, stringify } from 'yaml';
import { getTool } from './catalogue';
import { normalizeWorkflow, type NormalizeOptions } from './workflow-validate';
import type { Issue, Result, Step, Workflow } from './workflow';

/** Lit un texte YAML et renvoie un workflow validé, ou la liste des problèmes (avec la ligne si connue). */
export function parseWorkflowYaml(text: string, opts: NormalizeOptions = {}): Result<Workflow> {
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { schema: 'core', uniqueKeys: true, lineCounter });
  if (doc.errors.length > 0) {
    const issues: Issue[] = doc.errors.map((e) => ({
      path: '',
      message: `YAML invalide : ${e.message.split('\n')[0]}`,
      ...(e.linePos?.[0] ? { line: e.linePos[0].line } : {}),
    }));
    return { ok: false, issues };
  }
  let data: unknown;
  try {
    // maxAliasCount: 0 → tout alias YAML est refusé (évite les expansions abusives).
    data = doc.toJS({ maxAliasCount: 0 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, issues: [{ path: '', message: `YAML invalide : ${msg.split('\n')[0]}` }] };
  }
  return normalizeWorkflow(data, opts);
}

/** Convertit une étape en objet simple, clés dans l'ordre de lecture voulu. */
function stepToPlain(step: Step): Record<string, unknown> {
  const out: Record<string, unknown> = { id: step.id };
  if (step.name !== undefined) out['name'] = step.name;
  if (step.kind === 'tool') {
    out['tool'] = step.tool;
    const params = { ...step.params };
    if (getTool(step.tool)?.kind === 'claude-code' && typeof params['prompt'] === 'string') {
      out['prompt'] = params['prompt'];
      delete params['prompt'];
    }
    if (Object.keys(params).length > 0) out['params'] = params;
  } else {
    out['loop'] = {
      max: step.loop.max,
      until: step.loop.until,
      steps: step.loop.steps.map(stepToPlain),
    };
  }
  if (step.needs.length > 0) out['needs'] = step.needs;
  if (step.when !== 'success') out['when'] = step.when;
  if (step.position) out['position'] = { x: step.position.x, y: step.position.y };
  return out;
}

export function workflowToYaml(wf: Workflow): string {
  const plain: Record<string, unknown> = { version: wf.version, name: wf.name };
  if (wf.description) plain['description'] = wf.description;
  plain['steps'] = wf.steps.map(stepToPlain);
  return stringify(plain, { indent: 2, lineWidth: 0 });
}
