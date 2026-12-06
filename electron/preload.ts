/** Pont sécurisé : n'expose que les canaux de la liste blanche. */
import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, type AppInfo } from '../shared/app-info';

contextBridge.exposeInMainWorld('claudios', {
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke(IPC_CHANNELS.appInfo),
});
