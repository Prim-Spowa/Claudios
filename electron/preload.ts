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
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke(IPC_CHANNELS.appInfo),
});
