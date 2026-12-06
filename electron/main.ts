/**
 * Processus principal de Claudios.
 * Crée la fenêtre, applique l'isolation du renderer (pas d'accès Node) et expose l'IPC.
 */
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'node:path';
import { APP_NAME, IPC_CHANNELS, type AppInfo } from '../shared/app-info';

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: APP_NAME,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Les liens externes s'ouvrent dans le navigateur, jamais dans l'app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  const devUrl = process.env.CLAUDIOS_UI_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../../ui/dist/ui/browser/index.html'));
  }
  return win;
}

ipcMain.handle(IPC_CHANNELS.appInfo, (): AppInfo => ({
  name: APP_NAME,
  version: app.getVersion(),
  platform: process.platform,
}));

void app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
