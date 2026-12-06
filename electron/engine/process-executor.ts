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

export interface ProcessExecutorOptions {
  /** Dossier qui contient les projets Prim-Spowa (A2). */
  projectsDir: string | null;
  /** Dossier de travail des outils (le projet analysé). Par défaut : le dossier des projets. */
  cwd?: string;
  /** Exécutable Node (par défaut `node`, cherché dans le PATH). */
  nodePath?: string;
  /** Exécuteur des étapes Claude Code (ST13). */
  claudeExecutor?: StepExecutor;
  killGraceMs?: number;
}

export function createProcessExecutor(opts: ProcessExecutorOptions): StepExecutor {
  return async (step: ToolStep, ctx: ExecContext): Promise<ExecOutcome> => {
    const tool = getTool(step.tool);
    if (!tool) return { exitCode: null, error: `Outil inconnu « ${step.tool} ».` };

    if (tool.kind === 'claude-code') {
      return opts.claudeExecutor
        ? opts.claudeExecutor(step, ctx)
        : { exitCode: null, error: 'Les étapes Claude Code ne sont pas encore disponibles.' };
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
