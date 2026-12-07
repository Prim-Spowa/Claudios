/** Informations d'application partagées entre le processus principal et l'interface. */
export const APP_NAME = 'Claudios';

/** Version du format des fichiers workflow (champ `version` du YAML). */
export const WORKFLOW_FORMAT_VERSION = 1;

/** Canaux IPC autorisés (liste blanche) entre l'interface et le processus principal. */
export const IPC_CHANNELS = {
  appInfo: 'app:info',
  catalogueList: 'catalogue:list',
  settingsGet: 'settings:get',
  settingsSetProjectsDir: 'settings:set-projects-dir',
  workflowList: 'workflow:list',
  workflowLoad: 'workflow:load',
  workflowSave: 'workflow:save',
  workflowRename: 'workflow:rename',
  workflowDuplicate: 'workflow:duplicate',
  workflowDelete: 'workflow:delete',
  workflowReveal: 'workflow:reveal',
  workflowGenerate: 'workflow:generate',
  runStart: 'run:start',
  runStop: 'run:stop',
  pickFolder: 'dialog:pick-folder',
  runEvent: 'run:event',
  runsList: 'runs:list',
  runsReport: 'runs:report',
  runsLogs: 'runs:logs',
  runsLogRead: 'runs:log-read',
  runsReveal: 'runs:reveal',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
}
