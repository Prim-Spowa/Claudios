/** Pont sécurisé : n'expose que les canaux de la liste blanche. */
import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, type AppInfo } from '../shared/app-info';

contextBridge.exposeInMainWorld('claudios', {
  listCatalogue: (): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.catalogueList),
  getSettings: (): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.settingsGet),
  setProjectsDir: (dir: string): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.settingsSetProjectsDir, dir),
  listWorkflows: (): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.workflowList),
  loadWorkflow: (fileId: string): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.workflowLoad, fileId),
  saveWorkflow: (wf: unknown, fileId?: string): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.workflowSave, wf, fileId),
  startRun: (wf: unknown): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.runStart, wf),
  stopRun: (): Promise<boolean> => ipcRenderer.invoke(IPC_CHANNELS.runStop),
  onRunEvent: (cb: (runId: string, event: unknown) => void): (() => void) => {
    const h = (_e: unknown, runId: string, event: unknown): void => cb(runId, event);
    ipcRenderer.on(IPC_CHANNELS.runEvent, h);
    return () => { ipcRenderer.removeListener(IPC_CHANNELS.runEvent, h); };
  },
  listRuns: (): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.runsList),
  getRunReport: (runId: string): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.runsReport, runId),
  listRunLogs: (runId: string): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.runsLogs, runId),
  readRunLog: (runId: string, file: string): Promise<unknown> => ipcRenderer.invoke(IPC_CHANNELS.runsLogRead, runId, file),
  revealRunLog: (runId: string, file: string): Promise<boolean> => ipcRenderer.invoke(IPC_CHANNELS.runsReveal, runId, file),
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke(IPC_CHANNELS.appInfo),
});
