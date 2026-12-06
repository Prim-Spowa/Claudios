/**
 * Vérification des prérequis avant un lancement (ST12, US14) : sans exécuter aucun outil, on vérifie la
 * présence de chaque projet utilisé (dossier, point d'entrée compilé), de Node et de Claude Code.
 * On distingue « absent » (dossier introuvable) de « présent mais non compilé » (`dist` manquant).
 */
import { promises as fs } from 'node:fs';
import { getTool } from '../shared/catalogue';
import type { Issue, Workflow } from '../shared/workflow';
import { checkTool } from './catalogue-check';
import { INSTALL_HINT, type ClaudeCommand } from './engine/claude-executor';
import { resolveOnPath } from './engine/which';

export interface Missing {
  /** Outil concerné (`node` et `claude-code` pour les prérequis généraux). */
  toolId: string;
  /** Étapes du workflow qui en ont besoin. */
  stepIds: string[];
  kind: 'target-dir' | 'projects-dir' | 'folder-missing' | 'not-built' | 'unavailable' | 'node' | 'claude';
  message: string;
}

export interface PrerequisiteOptions {
  projectsDir: string | null;
  claudeCommand?: ClaudeCommand;
  /** Dossier cible choisi pour le lancement : doit exister. */
  targetDir?: string;
  /** Variables d'environnement utilisées pour chercher `node` et `claude` (tests). */
  env?: NodeJS.ProcessEnv;
}

/** Outils utilisés par le workflow, avec les étapes concernées (boucles comprises). */
function usedTools(wf: Workflow): Map<string, string[]> {
  const used = new Map<string, string[]>();
  const add = (tool: string, id: string): void => { used.set(tool, [...(used.get(tool) ?? []), id]); };
  for (const s of wf.steps) {
    if (s.kind === 'tool') add(s.tool, s.id);
    else for (const i of s.loop.steps) add(i.tool, i.id);
  }
  return used;
}

export async function checkPrerequisites(wf: Workflow, opts: PrerequisiteOptions): Promise<Missing[]> {
  const missing: Missing[] = [];
  const used = usedTools(wf);

  if (opts.targetDir !== undefined) {
    const isDir = await fs.stat(opts.targetDir).then((st) => st.isDirectory(), () => false);
    if (!isDir) {
      missing.push({ toolId: 'dossier-cible', stepIds: [], kind: 'target-dir', message: `Le dossier cible est introuvable : ${opts.targetDir}` });
    }
  }

  for (const [toolId, stepIds] of used) {
    const tool = getTool(toolId);
    if (!tool || tool.kind === 'claude-code') continue;
    const st = await checkTool(tool, opts.projectsDir);
    if (st.state === 'ready') continue;
    const kind: Missing['kind'] =
      st.state === 'no-projects-dir' ? 'projects-dir'
      : st.state === 'folder-missing' ? 'folder-missing'
      : st.state === 'entry-missing' ? 'not-built'
      : 'unavailable';
    missing.push({ toolId, stepIds, kind, message: 'message' in st ? st.message : 'Indisponible.' });
  }

  const cliUsed = [...used.keys()].filter((t) => getTool(t)?.kind === 'cli');
  if (cliUsed.length > 0 && !(await resolveOnPath('node', opts.env ?? process.env))) {
    missing.push({
      toolId: 'node', kind: 'node',
      stepIds: cliUsed.flatMap((t) => used.get(t) ?? []),
      message: 'Node.js est introuvable dans le PATH : il est nécessaire pour lancer les outils.',
    });
  }

  if (used.has('claude-code')) {
    const stepIds = used.get('claude-code') ?? [];
    if (opts.claudeCommand) {
      const ok = await fs.stat(opts.claudeCommand.program).then((s) => s.isFile(), () => false);
      if (!ok) missing.push({ toolId: 'claude-code', stepIds, kind: 'claude', message: `Claude Code est introuvable (${opts.claudeCommand.program}). ${INSTALL_HINT}` });
    } else if (!(await resolveOnPath('claude', opts.env ?? process.env))) {
      missing.push({ toolId: 'claude-code', stepIds, kind: 'claude', message: `Claude Code est introuvable. ${INSTALL_HINT}` });
    }
  }
  return missing;
}

/** Convertit la liste des éléments manquants en problèmes affichables. */
export function missingToIssues(missing: readonly Missing[]): Issue[] {
  return missing.map((m) => ({
    path: m.stepIds.length > 0 ? `étapes : ${m.stepIds.join(', ')}` : '',
    message: m.message,
  }));
}
