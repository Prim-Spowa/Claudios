/** Pont sécurisé : n'expose que les canaux de la liste blanche, avec le contrat typé `ClaudiosApi`. */
import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '../shared/app-info';
import type { ClaudiosApi } from '../shared/api-types';
import type { EngineEvent } from '../shared/run-types';

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke(channel, ...args) as Promise<T>;

const api: ClaudiosApi = {
  getAppInfo: () => invoke(IPC_CHANNELS.appInfo),
  listCatalogue: () => invoke(IPC_CHANNELS.catalogueList),
  getSettings: () => invoke(IPC_CHANNELS.settingsGet),
  setProjectsDir: (dir) => invoke(IPC_CHANNELS.settingsSetProjectsDir, dir),
  pickFolder: (title) => invoke(IPC_CHANNELS.pickFolder, title),
  listWorkflows: () => invoke(IPC_CHANNELS.workflowList),
  loadWorkflow: (fileId) => invoke(IPC_CHANNELS.workflowLoad, fileId),
  saveWorkflow: (wf, fileId) => invoke(IPC_CHANNELS.workflowSave, wf, fileId),
  renameWorkflow: (fileId, name) => invoke(IPC_CHANNELS.workflowRename, fileId, name),
  duplicateWorkflow: (fileId) => invoke(IPC_CHANNELS.workflowDuplicate, fileId),
  deleteWorkflow: (fileId) => invoke(IPC_CHANNELS.workflowDelete, fileId),
  revealWorkflow: (fileId) => invoke(IPC_CHANNELS.workflowReveal, fileId),
  generateWorkflow: (description) => invoke(IPC_CHANNELS.workflowGenerate, description),
  startRun: (wf, targetDir) => invoke(IPC_CHANNELS.runStart, wf, targetDir),
  stopRun: () => invoke(IPC_CHANNELS.runStop),
  onRunEvent: (cb) => {
    const handler = (_e: unknown, runId: string, event: EngineEvent): void => cb(runId, event);
    ipcRenderer.on(IPC_CHANNELS.runEvent, handler);
    return () => { ipcRenderer.removeListener(IPC_CHANNELS.runEvent, handler); };
  },
  listRuns: () => invoke(IPC_CHANNELS.runsList),
  getRunReport: (runId) => invoke(IPC_CHANNELS.runsReport, runId),
  listRunLogs: (runId) => invoke(IPC_CHANNELS.runsLogs, runId),
  readRunLog: (runId, file) => invoke(IPC_CHANNELS.runsLogRead, runId, file),
  revealRunLog: (runId, file) => invoke(IPC_CHANNELS.runsReveal, runId, file),
};

contextBridge.exposeInMainWorld('claudios', api);
