/**
 * Runner : lance un processus SANS shell, diffuse sa sortie, renvoie son code de sortie et l'arrête
 * (avec ses processus enfants) sur demande (ST7, ST9).
 */
import { spawn } from 'node:child_process';
import treeKill from 'tree-kill';

export interface ProcessSpec {
  program: string;
  args: readonly string[];
  cwd?: string;
  /** Variables ajoutées à l'environnement du processus (une valeur `undefined` retire la variable). */
  env?: Record<string, string | undefined>;
  /** Texte envoyé sur l'entrée standard (ex. consigne de Claude Code) ; sinon l'entrée est fermée. */
  stdin?: string;
}

export interface ProcessHandlers {
  signal?: AbortSignal;
  onOutput?: (stream: 'stdout' | 'stderr', text: string) => void;
  /** Délai avant arrêt forcé après la demande d'arrêt (ms). */
  killGraceMs?: number;
}

export interface ProcessResult {
  exitCode: number | null;
  error?: string;
  /** Vrai si le processus a été arrêté à la demande. */
  killed: boolean;
}

/** Variables imposées pour une sortie lisible et non interactive. */
export const BASE_ENV: Record<string, string> = { CI: 'true', FORCE_COLOR: '0', NO_COLOR: '1' };

/** Caractères qui auraient un sens pour `cmd.exe` : refusés dans les arguments d'un fichier .cmd/.bat. */
const CMD_UNSAFE = /[\r\n\0&|<>^%"!]/;

export interface SpawnPlan { command: string; args: string[]; windowsVerbatimArguments: boolean }

/**
 * Prépare le lancement selon la plateforme. Sous Windows, un fichier `.cmd`/`.bat` ne peut pas être lancé
 * directement (Node refuse sans shell) : on passe par `cmd.exe /d /s /c` avec des arguments contrôlés.
 * Lève une erreur si un argument contient un caractère spécial de `cmd.exe`.
 */
export function prepareSpawn(program: string, args: readonly string[], platform: NodeJS.Platform = process.platform, comspec = 'cmd.exe'): SpawnPlan {
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(program)) {
    for (const a of [program, ...args]) {
      if (CMD_UNSAFE.test(a)) throw new Error('Caractère interdit dans une commande .cmd (& | < > ^ % " !, saut de ligne).');
    }
    const quote = (s: string): string => (/[\s]/.test(s) || s === '' ? `"${s}"` : s);
    return {
      command: comspec,
      args: ['/d', '/s', '/c', `"${[program, ...args].map(quote).join(' ')}"`],
      windowsVerbatimArguments: true,
    };
  }
  return { command: program, args: [...args], windowsVerbatimArguments: false };
}

function killTree(pid: number, signal: 'SIGTERM' | 'SIGKILL'): Promise<void> {
  return new Promise((resolve) => { treeKill(pid, signal, () => resolve()); });
}

export function runProcess(spec: ProcessSpec, h: ProcessHandlers = {}): Promise<ProcessResult> {
  return new Promise<ProcessResult>((resolve) => {
    if (h.signal?.aborted) { resolve({ exitCode: null, killed: true }); return; }

    let plan: SpawnPlan;
    try {
      plan = prepareSpawn(spec.program, spec.args);
    } catch (e) {
      resolve({ exitCode: null, killed: false, error: e instanceof Error ? e.message : String(e) });
      return;
    }

    const env: NodeJS.ProcessEnv = { ...process.env, ...BASE_ENV, ...spec.env };
    for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];

    let child;
    try {
      child = spawn(plan.command, plan.args, {
        cwd: spec.cwd, env, shell: false, windowsHide: true,
        windowsVerbatimArguments: plan.windowsVerbatimArguments,
        stdio: [spec.stdin !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      resolve({ exitCode: null, killed: false, error: e instanceof Error ? e.message : String(e) });
      return;
    }

    let killed = false;
    let spawnError: string | undefined;
    let forceTimer: NodeJS.Timeout | undefined;

    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (t: string) => h.onOutput?.('stdout', t));
    child.stderr?.on('data', (t: string) => h.onOutput?.('stderr', t));
    child.on('error', (e) => { spawnError = e.message; });

    if (spec.stdin !== undefined && child.stdin) {
      child.stdin.on('error', () => { /* le processus a pu se terminer avant de tout lire */ });
      child.stdin.end(spec.stdin);
    }

    const stop = (): void => {
      if (killed || child.pid === undefined) return;
      killed = true;
      const pid = child.pid;
      void killTree(pid, 'SIGTERM');
      // Arrêt forcé si le processus ignore la demande.
      forceTimer = setTimeout(() => { void killTree(pid, 'SIGKILL'); }, h.killGraceMs ?? 3000);
    };
    h.signal?.addEventListener('abort', stop, { once: true });

    child.on('close', (code) => {
      if (forceTimer) clearTimeout(forceTimer);
      h.signal?.removeEventListener('abort', stop);
      resolve({
        // Un échec de lancement (ENOENT…) n'a pas de vrai code de sortie.
        exitCode: killed || spawnError ? null : code,
        killed,
        ...(spawnError ? { error: spawnError } : {}),
      });
    });
  });
}
