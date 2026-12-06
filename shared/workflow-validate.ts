/**
 * Validation d'un workflow : structure (toujours) et paramètres des outils (avant un lancement).
 * Les messages citent l'emplacement exact du problème.
 */
import { buildArgs, getTool } from './catalogue';
import {
  DEFAULT_LOOP_MAX, ID_PATTERN, MAX_LOOP_MAX, UNTIL_VALUES, WHEN_VALUES,
  type Issue, type LoopStep, type Result, type Step, type ToolStep, type Until, type When, type Workflow,
} from './workflow';
import { WORKFLOW_FORMAT_VERSION } from './app-info';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export interface NormalizeOptions {
  /** Vérifie aussi les paramètres de chaque outil (obligatoires, bornes…) : à utiliser avant un lancement. */
  checkParams?: boolean;
}

/**
 * Transforme une donnée brute (issue du YAML) en `Workflow` normalisé (valeurs par défaut appliquées),
 * ou renvoie la liste complète des problèmes.
 */
export function normalizeWorkflow(input: unknown, opts: NormalizeOptions = {}): Result<Workflow> {
  const issues: Issue[] = [];
  const add = (path: string, message: string): void => { issues.push({ path, message }); };

  if (!isRecord(input)) {
    return { ok: false, issues: [{ path: '', message: 'Le fichier doit contenir un workflow (un objet YAML).' }] };
  }
  if (input['version'] !== WORKFLOW_FORMAT_VERSION) {
    add('version', `Version de format non prise en charge : ${String(input['version'])} (attendu : ${WORKFLOW_FORMAT_VERSION}).`);
  }
  const name = input['name'];
  if (typeof name !== 'string' || name.trim() === '') add('name', 'Le nom du workflow est obligatoire.');
  const description = input['description'];
  if (description !== undefined && typeof description !== 'string') add('description', 'La description doit être un texte.');

  const rawSteps = input['steps'];
  const steps: Step[] = [];
  if (!Array.isArray(rawSteps)) {
    add('steps', 'La liste « steps » est obligatoire (elle peut être vide).');
  } else {
    rawSteps.forEach((s, i) => {
      const step = normalizeStep(s, `steps[${i}]`, true, add, opts);
      if (step) steps.push(step);
    });
  }

  if (Array.isArray(rawSteps)) {
    // Contrôles de graphe faits sur les données brutes : ils restent utiles même si une étape a d'autres erreurs.
    const nodes = skeleton(rawSteps);
    checkGraph(nodes, 'steps', add);
    nodes.forEach((n, i) => { if (n.inner) checkGraph(n.inner, `steps[${i}].loop.steps`, add); });
    checkGlobalIds(nodes, add);
  }

  if (issues.length > 0) return { ok: false, issues };
  const wf: Workflow = { version: WORKFLOW_FORMAT_VERSION, name: (name as string).trim(), steps };
  if (typeof description === 'string' && description !== '') wf.description = description;
  return { ok: true, value: wf };
}

/** Résultat de lecture d'une étape ; `null` si elle est inutilisable (l'erreur est déjà notée). */
function normalizeStep(
  raw: unknown, path: string, allowLoop: boolean,
  add: (path: string, message: string) => void, opts: NormalizeOptions,
): Step | null {
  if (!isRecord(raw)) { add(path, 'Une étape doit être un objet.'); return null; }
  const before = { count: 0 };
  const err = (p: string, m: string): void => { before.count++; add(p, m); };

  const id = raw['id'];
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    err(`${path}.id`, 'L\'identifiant est obligatoire (lettres, chiffres, « - » et « _ », sans espace).');
  }
  const name = raw['name'];
  if (name !== undefined && (typeof name !== 'string' || name === '')) err(`${path}.name`, 'Le nom doit être un texte non vide.');

  let needs: string[] = [];
  const rawNeeds = raw['needs'];
  if (rawNeeds !== undefined) {
    if (!Array.isArray(rawNeeds) || rawNeeds.some((n) => typeof n !== 'string')) err(`${path}.needs`, '« needs » doit être une liste d\'identifiants.');
    else needs = rawNeeds as string[];
  }
  let when: When = 'success';
  if (raw['when'] !== undefined) {
    if (!WHEN_VALUES.includes(raw['when'] as When)) err(`${path}.when`, `« when » doit valoir : ${WHEN_VALUES.join(', ')}.`);
    else when = raw['when'] as When;
  }
  let position: { x: number; y: number } | undefined;
  const rawPos = raw['position'];
  if (rawPos !== undefined) {
    if (isRecord(rawPos) && Number.isFinite(rawPos['x']) && Number.isFinite(rawPos['y'])) {
      position = { x: rawPos['x'] as number, y: rawPos['y'] as number };
    } else err(`${path}.position`, '« position » doit contenir x et y (nombres).');
  }

  const common = { id: id as string, needs, when, ...(name !== undefined ? { name: name as string } : {}), ...(position ? { position } : {}) };

  if ('loop' in raw) {
    if (!allowLoop) { err(`${path}.loop`, 'Une boucle ne peut pas contenir une autre boucle.'); return null; }
    if ('tool' in raw) err(`${path}`, 'Une étape est soit un outil (« tool »), soit une boucle (« loop »), pas les deux.');
    const loop = raw['loop'];
    if (!isRecord(loop)) { err(`${path}.loop`, '« loop » doit contenir max, until et steps.'); return null; }
    let max = DEFAULT_LOOP_MAX;
    if (loop['max'] !== undefined) {
      const m = loop['max'];
      if (typeof m !== 'number' || !Number.isInteger(m) || m < 1 || m > MAX_LOOP_MAX) err(`${path}.loop.max`, `« max » doit être un entier de 1 à ${MAX_LOOP_MAX}.`);
      else max = m;
    }
    let until: Until = 'success';
    if (loop['until'] !== undefined) {
      if (!UNTIL_VALUES.includes(loop['until'] as Until)) err(`${path}.loop.until`, `« until » doit valoir : ${UNTIL_VALUES.join(', ')}.`);
      else until = loop['until'] as Until;
    }
    const inner: ToolStep[] = [];
    if (!Array.isArray(loop['steps']) || loop['steps'].length === 0) {
      err(`${path}.loop.steps`, 'Une boucle doit contenir au moins une étape.');
    } else {
      loop['steps'].forEach((s, i) => {
        const st = normalizeStep(s, `${path}.loop.steps[${i}]`, false, add, opts);
        if (st && st.kind === 'tool') inner.push(st);
      });
    }
    if (before.count > 0) return null;
    const step: LoopStep = { kind: 'loop', ...common, loop: { max, until, steps: inner } };
    return step;
  }

  const tool = raw['tool'];
  const def = typeof tool === 'string' ? getTool(tool) : undefined;
  if (typeof tool !== 'string' || tool === '') err(`${path}.tool`, 'L\'outil est obligatoire.');
  else if (!def) err(`${path}.tool`, `Outil inconnu « ${tool} ». Seuls les outils du catalogue sont permis.`);

  let params: Record<string, unknown> = {};
  if (raw['params'] !== undefined) {
    if (!isRecord(raw['params'])) err(`${path}.params`, '« params » doit être un objet.');
    else params = { ...raw['params'] };
  }
  // Pour Claude Code, la consigne s'écrit directement dans `prompt`.
  if (raw['prompt'] !== undefined) {
    if (typeof raw['prompt'] !== 'string') err(`${path}.prompt`, '« prompt » doit être un texte.');
    else if (def && def.kind !== 'claude-code') err(`${path}.prompt`, '« prompt » n\'existe que pour Claude Code.');
    else params['prompt'] = raw['prompt'];
  }
  if (def && opts.checkParams) {
    const r = buildArgs(def, params);
    if (!r.ok) for (const m of r.errors) err(`${path}.params`, m);
  } else if (def) {
    // Même sans vérification complète, on refuse les clés inconnues pour détecter les fautes de frappe.
    const known = new Set(def.params.map((p) => p.key));
    for (const k of Object.keys(params)) if (!known.has(k)) err(`${path}.params.${k}`, `Paramètre inconnu « ${k} » pour ${def.id}.`);
  }
  if (before.count > 0) return null;
  const step: ToolStep = { kind: 'tool', ...common, tool: tool as string, params };
  return step;
}

/** Vue minimale d'une étape pour les contrôles de graphe. */
interface GraphNode { id: string; needs: string[]; inner?: GraphNode[] }

/** Extrait id, needs et étapes de boucle des données brutes, en ignorant ce qui est mal formé. */
function skeleton(raw: unknown[]): GraphNode[] {
  const out: GraphNode[] = [];
  for (const r of raw) {
    if (!isRecord(r) || typeof r['id'] !== 'string' || r['id'] === '') continue;
    const needs = Array.isArray(r['needs']) ? (r['needs'] as unknown[]).filter((n): n is string => typeof n === 'string') : [];
    const node: GraphNode = { id: r['id'], needs };
    const loop = r['loop'];
    if (isRecord(loop) && Array.isArray(loop['steps'])) node.inner = skeleton(loop['steps']);
    out.push(node);
  }
  return out;
}

/** Vérifie l'unicité des identifiants, les dépendances et l'absence de cycle pour un niveau d'étapes. */
function checkGraph(nodes: GraphNode[], path: string, add: (path: string, message: string) => void): void {
  const ids = new Set<string>();
  nodes.forEach((s, i) => {
    if (ids.has(s.id)) add(`${path}[${i}].id`, `Identifiant en double « ${s.id} ».`);
    ids.add(s.id);
  });
  nodes.forEach((s, i) => {
    s.needs.forEach((n) => {
      if (n === s.id) add(`${path}[${i}].needs`, `L'étape « ${s.id} » ne peut pas dépendre d'elle-même.`);
      else if (!ids.has(n)) add(`${path}[${i}].needs`, `Dépendance inconnue « ${n} » (étape introuvable au même niveau).`);
    });
  });
  const cycle = findCycle(nodes);
  if (cycle) add(path, `Cycle de dépendances : ${cycle.join(' → ')}.`);
}

/** Les identifiants doivent être uniques dans tout le workflow, boucles comprises. */
function checkGlobalIds(nodes: GraphNode[], add: (path: string, message: string) => void): void {
  const seen = new Set<string>(nodes.map((s) => s.id));
  nodes.forEach((s, i) => {
    s.inner?.forEach((inner, j) => {
      if (seen.has(inner.id)) add(`steps[${i}].loop.steps[${j}].id`, `Identifiant en double « ${inner.id} » (déjà utilisé hors de la boucle).`);
      seen.add(inner.id);
    });
  });
}

/** Retourne un cycle (liste d'identifiants) s'il en existe un, sinon `null`. */
export function findCycle(steps: readonly { id: string; needs: readonly string[] }[]): string[] | null {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const state = new Map<string, 1 | 2>(); // 1 = en cours, 2 = terminé
  const stack: string[] = [];
  const visit = (id: string): string[] | null => {
    const st = state.get(id);
    if (st === 2) return null;
    if (st === 1) return [...stack.slice(stack.indexOf(id)), id];
    state.set(id, 1);
    stack.push(id);
    for (const n of byId.get(id)?.needs ?? []) {
      if (!byId.has(n) || n === id) continue; // déjà signalé ailleurs
      const c = visit(n);
      if (c) return c;
    }
    stack.pop();
    state.set(id, 2);
    return null;
  };
  for (const s of steps) { const c = visit(s.id); if (c) return c; }
  return null;
}

/** Vérification complète avant un lancement (structure + paramètres des outils). */
export function validateForRun(wf: Workflow): Result<Workflow> {
  return normalizeWorkflow(wf, { checkParams: true });
}
