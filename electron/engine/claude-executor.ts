/**
 * Adaptateur Claude Code (ST13, décision A3).
 *
 * Lance `claude -p` en mode non interactif, consigne envoyée sur l'entrée standard (jamais dans les arguments),
 * avec les permissions les plus strictes : mode `dontAsk` + liste d'outils autorisés explicite ; tout le reste
 * est refusé automatiquement. Jamais de `bypassPermissions`. Sortie en `stream-json`, convertie en texte lisible.
 */
import type { ToolStep } from '../../shared/workflow';
import type { ExecContext, ExecOutcome, StepExecutor } from './engine';
import { runProcess } from './runner';
import { findClaude } from './which';

export interface ClaudeCommand { program: string; prefixArgs?: string[] }

export interface ClaudeExecutorOptions {
  /** Dossier de travail par défaut (le projet cible). */
  cwd?: string;
  /** Remplace la commande `claude` (tests, ou chemin choisi par l'utilisateur). */
  command?: ClaudeCommand;
  killGraceMs?: number;
}

export const READ_ONLY_TOOLS = ['Read', 'Grep', 'Glob'] as const;
export const EDIT_TOOLS = ['Edit', 'Write'] as const;
export const DEFAULT_TIMEOUT_MIN = 15;
export const DEFAULT_BUDGET_USD = 2;

export const INSTALL_HINT = 'Installez Claude Code (npm install -g @anthropic-ai/claude-code) puis connectez-vous en lançant « claude ». Si Claude Code est déjà installé, indiquez son chemin dans la variable d\'environnement CLAUDIOS_CLAUDE.';

/** Construit les arguments de `claude` à partir des paramètres du bloc. */
export function buildClaudeArgs(params: Readonly<Record<string, unknown>>): string[] {
  const mode = params['mode'] === 'edition' ? 'edition' : 'lecture-seule';
  const extra = Array.isArray(params['allowedTools']) ? (params['allowedTools'] as unknown[]).filter((t): t is string => typeof t === 'string' && t !== '') : [];
  const allowed = [...READ_ONLY_TOOLS, ...(mode === 'edition' ? EDIT_TOOLS : []), ...extra];
  const budget = typeof params['maxBudgetUsd'] === 'number' ? params['maxBudgetUsd'] : DEFAULT_BUDGET_USD;
  return [
    '-p',
    '--output-format', 'stream-json', '--verbose',
    '--permission-mode', 'dontAsk',
    '--permission-prompts', 'none',
    '--no-session-persistence',
    '--max-budget-usd', String(budget),
    '--allowedTools', ...allowed,
  ];
}

export interface ClaudeResult {
  isError: boolean;
  text: string;
  costUsd?: number;
  denials: string[];
}

/** Lit les lignes JSON de `stream-json` (même coupées entre deux morceaux) et en tire du texte et le résultat final. */
export class StreamParser {
  private buffer = '';
  result: ClaudeResult | null = null;

  /** Retourne le texte lisible à afficher pour ce morceau de sortie. */
  push(chunk: string): string {
    this.buffer += chunk;
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() ?? '';
    return lines.map((l) => this.line(l)).filter(Boolean).join('');
  }

  /** À appeler à la fin pour traiter une dernière ligne sans saut de ligne. */
  flush(): string {
    const rest = this.buffer; this.buffer = '';
    return rest.trim() ? this.line(rest) : '';
  }

  private line(raw: string): string {
    const l = raw.trim();
    if (l === '') return '';
    let d: unknown;
    try { d = JSON.parse(l); } catch { return `${l}\n`; } // ligne non JSON : affichée telle quelle
    if (typeof d !== 'object' || d === null) return '';
    const o = d as Record<string, unknown>;
    if (o['type'] === 'assistant') {
      const content = (o['message'] as { content?: unknown } | undefined)?.content;
      if (!Array.isArray(content)) return '';
      let out = '';
      for (const b of content as Array<Record<string, unknown>>) {
        if (b['type'] === 'text' && typeof b['text'] === 'string') out += `${b['text']}\n`;
        else if (b['type'] === 'tool_use') out += `[outil] ${String(b['name'])}\n`;
      }
      return out;
    }
    if (o['type'] === 'result') {
      const denials = Array.isArray(o['permission_denials'])
        ? (o['permission_denials'] as Array<Record<string, unknown>>).map((x) => String(x['tool_name'] ?? 'outil'))
        : [];
      this.result = {
        isError: o['is_error'] === true,
        text: typeof o['result'] === 'string' ? o['result'] : '',
        ...(typeof o['total_cost_usd'] === 'number' ? { costUsd: o['total_cost_usd'] } : {}),
        denials,
      };
      const cost = this.result.costUsd !== undefined ? ` — coût ${this.result.costUsd.toFixed(4)} USD` : '';
      const den = denials.length ? `\n[refusé] ${[...new Set(denials)].join(', ')} : non autorisé pour ce bloc` : '';
      return `[claude] terminé${cost}${den}\n`;
    }
    return '';
  }
}

/** Transforme un message d'erreur de Claude Code en explication utile. */
export function explainClaudeError(text: string): string {
  if (/not signed in|authentication|login|unauthori[sz]ed|api key/i.test(text)) {
    return `Claude Code n'est pas connecté. Lancez « claude » dans un terminal et connectez-vous, puis relancez. (${text.slice(0, 120)})`;
  }
  if (/budget/i.test(text)) return `Budget maximal atteint : ${text.slice(0, 160)}`;
  return text.slice(0, 300) || 'Claude Code a signalé une erreur.';
}

export function createClaudeExecutor(opts: ClaudeExecutorOptions = {}): StepExecutor {
  return async (step: ToolStep, ctx: ExecContext): Promise<ExecOutcome> => {
    const prompt = step.params['prompt'];
    if (typeof prompt !== 'string' || prompt.trim() === '') return { exitCode: null, error: 'La consigne Claude Code est vide.' };

    let command = opts.command;
    if (!command) {
      const found = await findClaude();
      if (!found) return { exitCode: null, error: `Claude Code est introuvable. ${INSTALL_HINT}` };
      command = { program: found };
    }

    const timeoutMin = typeof step.params['timeoutMinutes'] === 'number' ? step.params['timeoutMinutes'] : DEFAULT_TIMEOUT_MIN;
    const dir = typeof step.params['dir'] === 'string' && step.params['dir'] !== '' ? step.params['dir'] : opts.cwd;

    // Délai maximal : même mécanisme que l'arrêt, avec un motif distinct.
    const local = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; local.abort(); }, timeoutMin * 60_000);
    const onOuter = (): void => local.abort();
    if (ctx.signal.aborted) local.abort(); else ctx.signal.addEventListener('abort', onOuter, { once: true });

    const parser = new StreamParser();
    const stderrTail: string[] = [];
    try {
      const r = await runProcess(
        {
          program: command.program,
          args: [...(command.prefixArgs ?? []), ...buildClaudeArgs(step.params)],
          ...(dir ? { cwd: dir } : {}),
          stdin: prompt,
        },
        {
          signal: local.signal,
          ...(opts.killGraceMs !== undefined ? { killGraceMs: opts.killGraceMs } : {}),
          onOutput: (stream, text) => {
            if (stream === 'stderr') { stderrTail.push(text); ctx.onOutput('stderr', text); return; }
            const readable = parser.push(text);
            if (readable) ctx.onOutput('stdout', readable);
          },
        },
      );
      const tail = parser.flush();
      if (tail) ctx.onOutput('stdout', tail);

      if (timedOut) return { exitCode: null, error: `Délai dépassé : l'étape a été arrêtée après ${timeoutMin} min.` };
      if (r.killed) return { exitCode: null };
      if (r.error) {
        return { exitCode: null, error: /ENOENT/.test(r.error) ? `Claude Code est introuvable. ${INSTALL_HINT}` : r.error };
      }
      const res = parser.result;
      if (res?.isError) return { exitCode: r.exitCode === 0 ? 1 : r.exitCode, error: explainClaudeError(res.text) };
      if (r.exitCode !== 0) {
        const msg = res?.text || stderrTail.join('').trim();
        return { exitCode: r.exitCode, error: explainClaudeError(msg || `code de sortie ${r.exitCode}`) };
      }
      return { exitCode: 0 };
    } finally {
      clearTimeout(timer);
      ctx.signal.removeEventListener('abort', onOuter);
    }
  };
}
