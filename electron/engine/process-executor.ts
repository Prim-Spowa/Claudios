/**
 * Exécuteur d'étapes réel : transforme une étape du catalogue en processus Node (sans shell).
 * `node <projet>/<point d'entrée> <arguments construits par le catalogue>`.
 */
import path from 'node:path';
import { buildArgs, getTool } from '../../shared/catalogue';
import type { ToolStep } from '../../shared/workflow';
import { checkTool } from '../catalogue-check';
import type { ExecContext, ExecOutcome, StepExecutor } from './engine';
import { runProcess } from './runner';
import { createClaudeExecutor, type ClaudeCommand } from './claude-executor';

export interface ProcessExecutorOptions {
  /** Dossier qui contient les projets Prim-Spowa (A2). */
  projectsDir: string | null;
  /** Dossier de travail des outils (le projet analysé). Par défaut : le dossier des projets. */
  cwd?: string;
  /** Exécutable Node (par défaut `node`, cherché dans le PATH). */
  nodePath?: string;
  /** Exécuteur des étapes Claude Code (ST13) ; par défaut, l'adaptateur réel. */
  claudeExecutor?: StepExecutor;
  /** Commande `claude` à utiliser à la place de celle du PATH (tests). */
  claudeCommand?: ClaudeCommand;
  killGraceMs?: number;
}

export function createProcessExecutor(opts: ProcessExecutorOptions): StepExecutor {
  return async (step: ToolStep, ctx: ExecContext): Promise<ExecOutcome> => {
    const tool = getTool(step.tool);
    if (!tool) return { exitCode: null, error: `Outil inconnu « ${step.tool} ».` };

    if (tool.kind === 'claude-code') {
      const exec = opts.claudeExecutor ?? createClaudeExecutor({
        ...(opts.cwd ?? opts.projectsDir ? { cwd: (opts.cwd ?? opts.projectsDir)! } : {}),
        ...(opts.claudeCommand ? { command: opts.claudeCommand } : {}),
        ...(opts.killGraceMs !== undefined ? { killGraceMs: opts.killGraceMs } : {}),
      });
      return exec(step, ctx);
    }

    const status = await checkTool(tool, opts.projectsDir);
    if (status.state !== 'ready' || !status.entryPath) {
      return { exitCode: null, error: 'message' in status ? status.message : 'Outil indisponible.' };
    }
    const built = buildArgs(tool, step.params);
    if (!built.ok) return { exitCode: null, error: built.errors.join(' ') };

    const result = await runProcess(
      { program: opts.nodePath ?? 'node', args: [status.entryPath, ...built.args], cwd: opts.cwd ?? path.dirname(status.entryPath) },
      { signal: ctx.signal, onOutput: ctx.onOutput, ...(opts.killGraceMs !== undefined ? { killGraceMs: opts.killGraceMs } : {}) },
    );
    return { exitCode: result.exitCode, ...(result.error ? { error: result.error } : {}) };
  };
}
