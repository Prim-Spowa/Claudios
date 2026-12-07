/**
 * Stockage des workflows : un fichier `.yaml` par workflow dans le dossier de données (ST5).
 * - Écriture atomique (fichier temporaire puis renommage) : un échec ne détruit jamais l'ancien fichier.
 * - Un fichier invalide n'est jamais modifié : l'ouverture renvoie des erreurs précises.
 * - Le nom de fichier est contrôlé (pas de chemin) pour éviter toute sortie du dossier.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseWorkflowYaml, workflowToYaml } from '../shared/workflow-yaml';
import { normalizeWorkflow } from '../shared/workflow-validate';
import type { Issue, Result, Workflow } from '../shared/workflow';
import type { WorkflowEntry } from '../shared/api-types';

const FILE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const EXT = '.yaml';

export type { WorkflowEntry };

/** Transforme un nom libre en identifiant de fichier (« Mon pipeline PR » → « mon-pipeline-pr »). */
export function slugify(name: string): string {
  const s = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/g, '');
  return s === '' ? 'workflow' : s;
}

function fileOf(dir: string, fileId: string): string | null {
  return FILE_ID.test(fileId) ? path.join(dir, fileId + EXT) : null;
}

const bad = (message: string): { ok: false; issues: Issue[] } => ({ ok: false, issues: [{ path: '', message }] });

/** Enregistre un workflow. Refuse un workflow dont la structure est invalide (il ne pourrait pas être rouvert). */
export async function saveWorkflow(dir: string, fileId: string, wf: Workflow): Promise<Result<{ fileId: string }>> {
  const file = fileOf(dir, fileId);
  if (!file) return bad(`Nom de fichier invalide « ${fileId} ».`);
  const check = normalizeWorkflow(wf);
  if (!check.ok) return check;
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(tmp, workflowToYaml(check.value), 'utf8');
    await fs.rename(tmp, file);
  } catch (e) {
    await fs.rm(tmp, { force: true });
    return bad(`Écriture impossible : ${e instanceof Error ? e.message : String(e)}`);
  }
  return { ok: true, value: { fileId } };
}

/** Ouvre un workflow. Un fichier absent ou invalide donne une erreur claire et reste intact. */
export async function loadWorkflow(dir: string, fileId: string): Promise<Result<Workflow>> {
  const file = fileOf(dir, fileId);
  if (!file) return bad(`Nom de fichier invalide « ${fileId} ».`);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch {
    return bad(`Fichier introuvable : ${fileId}${EXT}.`);
  }
  return parseWorkflowYaml(text);
}

/** Liste les workflows du dossier ; un fichier invalide apparaît avec son erreur au lieu de disparaître. */
export async function listWorkflows(dir: string): Promise<WorkflowEntry[]> {
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const entries: WorkflowEntry[] = [];
  for (const n of names.filter((x) => x.endsWith(EXT)).sort()) {
    const fileId = n.slice(0, -EXT.length);
    if (!FILE_ID.test(fileId)) continue;
    const r = await loadWorkflow(dir, fileId);
    entries.push(r.ok ? { fileId, name: r.value.name } : { fileId, error: r.issues[0]?.message ?? 'Fichier invalide.' });
  }
  return entries;
}

/** Identifiant libre pour un nouveau workflow : `nom`, puis `nom-2`, `nom-3`… */
export async function freeFileId(dir: string, name: string): Promise<string> {
  const base = slugify(name);
  for (let i = 1; i < 1000; i++) {
    const id = i === 1 ? base : `${base}-${i}`.slice(0, 64);
    try { await fs.access(path.join(dir, id + EXT)); } catch { return id; }
  }
  throw new Error('Trop de workflows portant le même nom.');
}

/** Renomme un workflow (le nom affiché ; le fichier garde son identifiant). */
export async function renameWorkflowFile(dir: string, fileId: string, newName: string): Promise<Result<{ fileId: string }>> {
  const name = newName.trim();
  if (name === '') return bad('Le nom ne peut pas être vide.');
  const r = await loadWorkflow(dir, fileId);
  if (!r.ok) return r;
  return saveWorkflow(dir, fileId, { ...r.value, name });
}

/** Duplique un workflow : copie « <nom> (copie) » dans un nouveau fichier. */
export async function duplicateWorkflow(dir: string, fileId: string): Promise<Result<{ fileId: string; name: string }>> {
  const r = await loadWorkflow(dir, fileId);
  if (!r.ok) return r;
  const name = `${r.value.name} (copie)`;
  const newId = await freeFileId(dir, name);
  const s = await saveWorkflow(dir, newId, { ...r.value, name });
  return s.ok ? { ok: true, value: { fileId: newId, name } } : s;
}

/** Supprime un workflow. La confirmation est demandée par l'interface avant l'appel. */
export async function deleteWorkflow(dir: string, fileId: string): Promise<Result<{ fileId: string }>> {
  const file = fileOf(dir, fileId);
  if (!file) return bad(`Nom de fichier invalide « ${fileId} ».`);
  try {
    await fs.unlink(file);
  } catch {
    return bad(`Fichier introuvable : ${fileId}${EXT}.`);
  }
  return { ok: true, value: { fileId } };
}

/** Chemin du fichier (pour l'afficher dans le dossier), ou null si l'identifiant est invalide. */
export function workflowPath(dir: string, fileId: string): string | null { return fileOf(dir, fileId); }
