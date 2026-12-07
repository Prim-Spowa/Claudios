/**
 * Génération d'un brouillon de workflow à partir d'une description (US16).
 * Claude Code est lancé en non interactif, dans un dossier temporaire vide, avec les permissions les plus
 * strictes ; sa réponse est du YAML qui est ensuite validé comme n'importe quel fichier. Rien n'est
 * enregistré : le brouillon s'ouvre dans l'éditeur et n'est sauvegardé que si l'utilisateur le valide.
 */
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGUE } from '../shared/catalogue';
import { parseWorkflowYaml } from '../shared/workflow-yaml';
import type { GenerateResult } from '../shared/api-types';
import { INSTALL_HINT, StreamParser, buildClaudeArgs, explainClaudeError, type ClaudeCommand } from './engine/claude-executor';
import { runProcess } from './engine/runner';
import { resolveOnPath } from './engine/which';

export const GENERATE_TIMEOUT_MS = 120_000;
export const MAX_DESCRIPTION = 2000;

/** Consigne envoyée à Claude Code : format, catalogue fermé, règle pour les outils inconnus. */
export function buildGeneratePrompt(description: string): string {
  const tools = CATALOGUE.map((t) => {
    const params = t.params.map((p) => `${p.key}${p.required ? '*' : ''}`).join(', ');
    return `- ${t.id} : ${t.description}${params ? ` (paramètres : ${params})` : ''}${t.available ? '' : ' [indisponible]'}`;
  }).join('\n');
  return [
    'Tu produis un workflow Claudios au format YAML, rien d\'autre : une seule réponse, un seul bloc ```yaml.',
    'Format : version: 1, name, steps[] ; chaque étape a id (lettres, chiffres, - _), tool, params (objet), needs (liste d\'id),',
    'when (success | failure | always). Une boucle : id + loop: { max: 1 à 20, until: success | failure, steps: [étapes outil] }.',
    'Pour claude-code, la consigne va dans le champ `prompt`. Étapes en parallèle = mêmes needs ; en séquence = needs vers la précédente.',
    'Utilise UNIQUEMENT les outils de ce catalogue. Si la description cite un outil absent, écris quand même une étape avec',
    '`tool: inconnu-<nom>` pour que le problème soit signalé : n\'invente jamais un outil et ne le remplace pas.',
    'N\'ajoute pas de position.',
    '',
    'Catalogue :',
    tools,
    '',
    'Description du workflow voulu :',
    description,
  ].join('\n');
}

/** Extrait le YAML d'une réponse : bloc ```yaml si présent, sinon tout le texte. */
export function extractYaml(text: string): string {
  const m = /```(?:ya?ml)?\s*\n([\s\S]*?)```/i.exec(text);
  return (m ? m[1]! : text).trim();
}

export interface GenerateOptions {
  command?: ClaudeCommand;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type { GenerateResult };

/** Génère un brouillon. Toute erreur (Claude Code absent, non connecté, réponse invalide) revient en `issues`. */
export async function generateWorkflow(description: string, opts: GenerateOptions = {}): Promise<GenerateResult> {
  const desc = description.trim();
  const fail = (message: string, raw?: string): GenerateResult => ({ ok: false, issues: [{ path: '', message }], ...(raw !== undefined ? { raw } : {}) });
  if (desc === '') return fail('Décrivez le workflow voulu en quelques phrases.');
  if (desc.length > MAX_DESCRIPTION) return fail(`Description trop longue (${MAX_DESCRIPTION} caractères au plus).`);

  let command = opts.command;
  if (!command) {
    const found = await resolveOnPath('claude');
    if (!found) return fail(`Claude Code est introuvable. ${INSTALL_HINT}`);
    command = { program: found };
  }

  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'claudios-gen-'));
  const local = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; local.abort(); }, opts.timeoutMs ?? GENERATE_TIMEOUT_MS);
  const onOuter = (): void => local.abort();
  if (opts.signal?.aborted) local.abort(); else opts.signal?.addEventListener('abort', onOuter, { once: true });

  const parser = new StreamParser();
  const answers: string[] = [];
  const err: string[] = [];
  try {
    const r = await runProcess(
      { program: command.program, args: [...(command.prefixArgs ?? []), ...buildClaudeArgs({ maxBudgetUsd: 0.5 })], cwd, stdin: buildGeneratePrompt(desc) },
      { signal: local.signal, onOutput: (stream, text) => {
        if (stream === 'stderr') { err.push(text); return; }
        const readable = parser.push(text);
        if (readable) answers.push(readable);
      } },
    );
    const tail = parser.flush();
    if (tail) answers.push(tail);
    if (timedOut) return fail('La génération a dépassé le délai (2 min).');
    if (r.killed) return fail('Génération annulée.');
    if (r.error) return fail(/ENOENT/.test(r.error) ? `Claude Code est introuvable. ${INSTALL_HINT}` : r.error);
    const res = parser.result;
    if (res?.isError || r.exitCode !== 0) return fail(explainClaudeError(res?.text || err.join('').trim() || `code de sortie ${r.exitCode}`));
    const raw = res?.text || answers.join('');
    const parsed = parseWorkflowYaml(extractYaml(raw));
    return parsed.ok ? parsed : { ok: false, issues: parsed.issues, raw };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onOuter);
    await fs.rm(cwd, { recursive: true, force: true });
  }
}
