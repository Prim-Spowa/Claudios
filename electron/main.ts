/**
 * Processus principal de Claudios.
 * Crée la fenêtre, applique l'isolation du renderer (pas d'accès Node) et expose l'IPC.
 */
import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CATALOGUE } from '../shared/catalogue';
import { checkCatalogue } from './catalogue-check';
import { loadSettings, saveSettings } from './settings';
import { deleteWorkflow, duplicateWorkflow, freeFileId, listWorkflows, loadWorkflow, renameWorkflowFile, saveWorkflow, workflowPath } from './workflow-store';
import { generateWorkflow } from './generate';
import type { Workflow } from '../shared/workflow';
import { RunManager } from './run-manager';
import { createProcessExecutor } from './engine/process-executor';
import { checkPrerequisites, missingToIssues } from './prerequisites';
import { RunJournal } from './journal';
import { OutputBatcher } from './output-batcher';
import { APP_NAME, IPC_CHANNELS, type AppInfo } from '../shared/app-info';

/**
 * L'interface est servie par un protocole interne (`claudios://app/`) et non par `file://` :
 * Chromium refuse de charger les scripts `type="module"` d'Angular depuis `file://` (fenêtre blanche).
 */
const UI_SCHEME = 'claudios';
const uiRoot = (): string => path.join(__dirname, '../../ui/dist/ui/browser');
protocol.registerSchemesAsPrivileged([
  { scheme: UI_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function registerUiProtocol(): void {
  protocol.handle(UI_SCHEME, (request) => {
    const root = path.resolve(uiRoot());
    const rel = decodeURIComponent(new URL(request.url).pathname);
    const file = path.resolve(root, '.' + (rel === '/' ? '/index.html' : rel));
    // Jamais de fichier hors du dossier de l'interface.
    if (file !== root && !file.startsWith(root + path.sep)) return new Response('Interdit', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: APP_NAME,
    icon: path.join(__dirname, 'icon.png'),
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
    void win.loadURL(`${UI_SCHEME}://app/index.html`);
  }
  // Un échec de chargement doit se voir (au lieu d'une fenêtre blanche) et se lire dans la console.
  win.webContents.on('did-fail-load', (_e, code, description, url) => {
    console.error(`Chargement impossible (${code}) : ${description} — ${url}`);
    void win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
      `<body style="font-family:sans-serif;padding:24px"><h2>Claudios : l'interface n'a pas pu se charger</h2><p>${description} (${code})</p><p>Lancez <code>npm run build</code> puis relancez.</p></body>`));
  });
  return win;
}

ipcMain.handle(IPC_CHANNELS.appInfo, (): AppInfo => ({
  name: APP_NAME,
  version: app.getVersion(),
  platform: process.platform,
}));

const settingsFile = (): string => path.join(app.getPath('userData'), 'settings.json');

ipcMain.handle(IPC_CHANNELS.settingsGet, () => loadSettings(settingsFile()));

ipcMain.handle(IPC_CHANNELS.settingsSetProjectsDir, async (_e, dir: unknown) => {
  if (typeof dir !== 'string' || dir.trim() === '') throw new Error('Dossier invalide.');
  await saveSettings(settingsFile(), { projectsDir: dir });
  return loadSettings(settingsFile());
});

/** Catalogue (définitions) + état de chaque outil selon le dossier des projets. */
ipcMain.handle(IPC_CHANNELS.catalogueList, async () => {
  const { projectsDir } = await loadSettings(settingsFile());
  return { tools: CATALOGUE, statuses: await checkCatalogue(projectsDir) };
});

/** Dossier des workflows dans le dossier de données de l'application. */
const workflowsDir = (): string => path.join(app.getPath('userData'), 'workflows');

ipcMain.handle(IPC_CHANNELS.workflowList, () => listWorkflows(workflowsDir()));

ipcMain.handle(IPC_CHANNELS.workflowLoad, (_e, fileId: unknown) =>
  loadWorkflow(workflowsDir(), String(fileId)));

/** Enregistre un workflow ; sans `fileId`, un nouveau fichier est créé d'après le nom. */
ipcMain.handle(IPC_CHANNELS.workflowSave, async (_e, wf: Workflow, fileId?: string) => {
  const id = typeof fileId === 'string' && fileId !== '' ? fileId : await freeFileId(workflowsDir(), String(wf?.name ?? ''));
  return saveWorkflow(workflowsDir(), id, wf);
});

ipcMain.handle(IPC_CHANNELS.workflowRename, (_e, fileId: unknown, name: unknown) =>
  renameWorkflowFile(workflowsDir(), String(fileId), String(name ?? '')));
ipcMain.handle(IPC_CHANNELS.workflowDuplicate, (_e, fileId: unknown) => duplicateWorkflow(workflowsDir(), String(fileId)));
ipcMain.handle(IPC_CHANNELS.workflowDelete, (_e, fileId: unknown) => deleteWorkflow(workflowsDir(), String(fileId)));
ipcMain.handle(IPC_CHANNELS.workflowReveal, (_e, fileId: unknown) => {
  const p = workflowPath(workflowsDir(), String(fileId));
  if (p) shell.showItemInFolder(p);
  return p !== null;
});
/** Brouillon par description : une génération à la fois, annulée si l'application se ferme. */
const genAbort = new AbortController();
app.on('before-quit', () => genAbort.abort());
ipcMain.handle(IPC_CHANNELS.workflowGenerate, (_e, description: unknown) =>
  generateWorkflow(String(description ?? ''), { signal: genAbort.signal }));

/** Journal des exécutions (logs, rapports, historique) dans le dossier de données. */
const journal = new RunJournal(path.join(app.getPath('userData'), 'runs'));
const batcher = new OutputBatcher((runId, event) => {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(IPC_CHANNELS.runEvent, runId, event);
});

/** Exécution : le moteur tourne ici, l'interface reçoit les événements (canal `run:event`). */
const runManager = new RunManager({
  makeExecutor: ({ targetDir }) => createProcessExecutor({ projectsDir: currentProjectsDir, ...(targetDir ? { cwd: targetDir } : {}) }),
  send: (runId, event) => { journal.handle(runId, event); batcher.push(runId, event); },
  checkPrerequisites: async (wf, { targetDir }) =>
    missingToIssues(await checkPrerequisites(wf, { projectsDir: currentProjectsDir, ...(targetDir ? { targetDir } : {}) })),
  onBegin: (runId, wf) => { void journal.begin(runId, wf); },
  onEnd: () => { batcher.flush(); void journal.flush().then(() => journal.prune()); },
});
let currentProjectsDir: string | null = null;

ipcMain.handle(IPC_CHANNELS.runStart, async (_e, wf: Workflow, targetDir?: unknown) => {
  currentProjectsDir = (await loadSettings(settingsFile())).projectsDir;
  return runManager.start(wf, typeof targetDir === 'string' && targetDir !== '' ? { targetDir } : {});
});

/** Sélecteur de dossier natif (dossier cible, dossier des projets). */
ipcMain.handle(IPC_CHANNELS.pickFolder, async (e, title?: unknown) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const options = { properties: ['openDirectory' as const], ...(typeof title === 'string' ? { title } : {}) };
  const r = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  return r.canceled || r.filePaths.length === 0 ? null : r.filePaths[0];
});
ipcMain.handle(IPC_CHANNELS.runStop, () => runManager.stop());

// Historique : rapports et logs lus depuis le disque (source de vérité).
ipcMain.handle(IPC_CHANNELS.runsList, () => journal.listRuns());
ipcMain.handle(IPC_CHANNELS.runsReport, (_e, runId: unknown) => journal.readReport(String(runId)));
ipcMain.handle(IPC_CHANNELS.runsLogs, (_e, runId: unknown) => journal.listLogs(String(runId)));
ipcMain.handle(IPC_CHANNELS.runsLogRead, (_e, runId: unknown, file: unknown) => journal.readLog(String(runId), String(file)));
/** Ouvre le dossier contenant le fichier de log complet. */
ipcMain.handle(IPC_CHANNELS.runsReveal, async (_e, runId: unknown, file: unknown) => {
  const log = await journal.readLog(String(runId), String(file), 1);
  if (log) shell.showItemInFolder(log.path);
  return log !== null;
});

void app.whenReady().then(() => {
  registerUiProtocol();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => { runManager.stop(); });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
