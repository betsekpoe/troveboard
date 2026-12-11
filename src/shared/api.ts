/**
 * The typed bridge between the window (renderer) and the main process.
 *
 * Ground rule: the window's code never touches the disk. Everything it needs
 * from the system goes through this small API, exposed by the preload script
 * as `window.troveboard`. Keep it minimal and add to it one milestone at a time.
 *
 * Projects are addressed by their folder name inside the library; the main
 * process checks every name so it can't reach outside the library.
 */
import type { ProjectDocument, ProjectSummary, TrashEntry, UnreadableProject } from './project'
import type { Settings, SettingsChange } from './settings'

/** IPC channel names, shared by main and preload so they can't drift apart. */
export const IpcChannel = {
  GetAppInfo: 'app:get-info',
  GetStartup: 'app:get-startup',
  UpdateSettings: 'settings:update',
  ChooseFolder: 'folder:choose',
  CheckFolder: 'folder:check',
  UseLibrary: 'library:use',
  ListProjects: 'library:list',
  CreateProject: 'project:create',
  ReadProject: 'project:read',
  SaveProject: 'project:save',
  RenameProject: 'project:rename',
  DuplicateProject: 'project:duplicate',
  ShowProjectInFolder: 'project:show-in-folder',
  MoveToTrash: 'project:trash',
  ListTrash: 'trash:list',
  RestoreFromTrash: 'trash:restore',
  DeleteForever: 'trash:delete',
  EmptyTrash: 'trash:empty',
  /** Main → window: the window is closing; save now. */
  BeforeClose: 'app:before-close',
  /** Window → main: answer to BeforeClose; true when everything is saved. */
  CloseReply: 'app:close-reply'
} as const

export interface AppInfo {
  name: string
  version: string
  platform: string
}

/** Where the app should start. */
export type LibraryState =
  | { state: 'first-run'; suggestedPath: string }
  | { state: 'missing'; path: string }
  | { state: 'ready'; path: string }

export interface Startup {
  settings: Settings
  library: LibraryState
  /** Set when settings.json couldn't be read; defaults are used meanwhile. */
  settingsProblem?: string
}

/** The result of checking a folder before it becomes the library (S1). */
export interface FolderCheck {
  path: string
  /** False when Troveboard can't save files there. */
  usable: boolean
  problem?: string
  /** True when the folder already holds a Troveboard library. */
  hasLibrary: boolean
  projectCount: number
}

export interface ProjectList {
  projects: ProjectSummary[]
  unreadable: UnreadableProject[]
}

/** What preload sends back for every call, so errors arrive with a clean message. */
export type IpcResult<T> = { ok: true; value: T } | { ok: false; message: string }

export interface TroveboardApi {
  getAppInfo(): Promise<AppInfo>
  getStartup(): Promise<Startup>
  updateSettings(change: SettingsChange): Promise<Settings>

  /** Open the system folder picker. Resolves to null if cancelled. */
  chooseFolder(startIn?: string): Promise<string | null>
  checkFolder(path: string): Promise<FolderCheck>
  /** Make `path` the library (creating it if needed) and remember it. */
  useLibrary(path: string): Promise<Startup>

  listProjects(): Promise<ProjectList>
  createProject(name: string): Promise<ProjectSummary>
  readProject(folder: string): Promise<ProjectDocument>
  /** Resolves to the save time. */
  saveProject(folder: string, doc: ProjectDocument): Promise<string>
  renameProject(folder: string, name: string): Promise<ProjectSummary>
  duplicateProject(folder: string): Promise<ProjectSummary>
  showProjectInFolder(folder: string): Promise<void>
  moveToTrash(folder: string): Promise<TrashEntry>

  listTrash(): Promise<TrashEntry[]>
  restoreFromTrash(entry: string): Promise<ProjectSummary | UnreadableProject>
  deleteForever(entry: string): Promise<void>
  emptyTrash(): Promise<void>

  /**
   * Register what to do when the window is about to close. The handler saves
   * any pending changes and resolves to true when everything is on disk.
   */
  onBeforeClose(handler: () => Promise<boolean>): void
}
