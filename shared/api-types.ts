/** Contrat entre l'interface et le processus principal (pont `window.claudios`). */
import type { ToolDefinition } from './catalogue';
import type { EngineEvent } from './run-types';
import type { RunReport, RunSummary } from './report';
import type { Issue, Result, Workflow } from './workflow';
import type { AppInfo } from './app-info';

export type ToolStatus =
  | { id: string; state: 'ready'; entryPath?: string }
  | { id: string; state: 'unavailable'; message: string }
  | { id: string; state: 'no-projects-dir'; message: string }
  | { id: string; state: 'folder-missing'; message: string }
  | { id: string; state: 'entry-missing'; message: string };

export interface Settings { projectsDir: string | null }

export interface WorkflowEntry { fileId: string; name?: string; error?: string }

export interface LogInfo { file: string; size: number }
export interface LogContent { text: string; size: number; truncated: boolean; path: string }

export type StartResult = { ok: true; runId: string } | { ok: false; issues: Issue[] };

export interface CatalogueInfo { tools: readonly ToolDefinition[]; statuses: ToolStatus[] }

export interface ClaudiosApi {
  getAppInfo(): Promise<AppInfo>;
  listCatalogue(): Promise<CatalogueInfo>;
  getSettings(): Promise<Settings>;
  setProjectsDir(dir: string): Promise<Settings>;
  pickFolder(title?: string): Promise<string | null>;
  listWorkflows(): Promise<WorkflowEntry[]>;
  loadWorkflow(fileId: string): Promise<Result<Workflow>>;
  /** Sans `fileId`, un nouveau fichier est créé d'après le nom du workflow. */
  saveWorkflow(wf: Workflow, fileId?: string): Promise<Result<{ fileId: string }>>;
  startRun(wf: Workflow, targetDir?: string): Promise<StartResult>;
  stopRun(): Promise<boolean>;
  /** Renvoie une fonction de désabonnement. */
  onRunEvent(cb: (runId: string, event: EngineEvent) => void): () => void;
  listRuns(): Promise<RunSummary[]>;
  getRunReport(runId: string): Promise<RunReport | null>;
  listRunLogs(runId: string): Promise<LogInfo[]>;
  readRunLog(runId: string, file: string): Promise<LogContent | null>;
  revealRunLog(runId: string, file: string): Promise<boolean>;
}
