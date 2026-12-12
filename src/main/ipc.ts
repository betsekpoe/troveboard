import { mkdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { IpcChannel, type IpcResult, type Startup } from '@shared/api'
import { parseProjectDocument } from '@shared/project'
import { cleanSettingsChange, type ThemeSetting } from '@shared/settings'
import { checkFolder } from './library/folder-check'
import { Library, LibraryError } from './library/library'
import { SettingsStore } from './settings-store'

let settings: SettingsStore
let settingsProblem: string | undefined
let library: Library | null = null

/** Finish any settings save still under way; called before the app quits. */
export function settingsSaved(): Promise<void> {
  return settings ? settings.settled() : Promise.resolve()
}

export async function loadSettings(): Promise<void> {
  settings = new SettingsStore(join(app.getPath('userData'), 'settings.json'))
  settingsProblem = await settings.load()
  applyTheme(settings.get().theme)
}

/** Follow the chosen theme; 'system' follows Windows (D-008). The page follows via prefers-color-scheme. */
function applyTheme(theme: ThemeSetting): void {
  nativeTheme.themeSource = theme
}

function suggestedLibraryPath(): string {
  return process.env['TROVEBOARD_DEFAULT_LIBRARY'] ?? join(app.getPath('pictures'), 'Troveboard')
}

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/**
 * Where to start. A saved library that can't be found (a disconnected drive,
 * a moved folder) is reported as missing and never silently recreated.
 */
async function startup(): Promise<Startup> {
  const current = settings.get()
  const base = settingsProblem ? { settingsProblem } : {}
  if (!current.libraryPath) {
    return {
      settings: current,
      library: { state: 'first-run', suggestedPath: suggestedLibraryPath() },
      ...base
    }
  }
  if (!(await isFolder(current.libraryPath))) {
    library = null
    return { settings: current, library: { state: 'missing', path: current.libraryPath }, ...base }
  }
  if (library?.root !== current.libraryPath) {
    library = new Library(current.libraryPath)
  }
  await library.open()
  return { settings: current, library: { state: 'ready', path: current.libraryPath }, ...base }
}

async function useLibrary(path: string): Promise<Startup> {
  const check = await checkFolder(path)
  if (!check.usable) throw new LibraryError(check.problem ?? 'That folder can’t be used.')
  await mkdir(path, { recursive: true })
  await settings.update({ libraryPath: path })
  settingsProblem = undefined
  library = null
  return startup()
}

function requireLibrary(): Library {
  if (!library) throw new LibraryError('No library is open.')
  return library
}

function text(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new LibraryError(`Missing ${what}.`)
  return value
}

/** Register a handler whose errors reach the window as a plain message. */
function handle(channel: string, run: (...args: unknown[]) => Promise<unknown> | unknown): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<IpcResult<unknown>> => {
    try {
      return { ok: true, value: await run(...args) }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })
}

export function registerIpc(): void {
  handle(IpcChannel.GetAppInfo, () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform
  }))
  handle(IpcChannel.GetStartup, startup)
  handle(IpcChannel.UpdateSettings, async (change) => {
    const updated = await settings.update(cleanSettingsChange(change))
    applyTheme(updated.theme)
    return updated
  })

  handle(IpcChannel.ChooseFolder, async (startIn) => {
    const win = BrowserWindow.getFocusedWindow()
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a folder for your projects',
      properties: ['openDirectory', 'createDirectory'],
      ...(typeof startIn === 'string' ? { defaultPath: startIn } : {})
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
  handle(IpcChannel.CheckFolder, (path) => checkFolder(text(path, 'folder')))
  handle(IpcChannel.UseLibrary, (path) => useLibrary(text(path, 'folder')))

  handle(IpcChannel.ListProjects, () => requireLibrary().listProjects())
  handle(IpcChannel.CreateProject, (name) => requireLibrary().createProject(text(name, 'name')))
  handle(IpcChannel.ReadProject, (folder) => requireLibrary().readProject(text(folder, 'project')))
  handle(IpcChannel.SaveProject, (folder, doc) =>
    requireLibrary().saveProject(text(folder, 'project'), parseProjectDocument(doc))
  )
  handle(IpcChannel.RenameProject, (folder, name) =>
    requireLibrary().renameProject(text(folder, 'project'), text(name, 'name'))
  )
  handle(IpcChannel.DuplicateProject, (folder) =>
    requireLibrary().duplicateProject(text(folder, 'project'))
  )
  handle(IpcChannel.ShowProjectInFolder, (folder) => {
    shell.showItemInFolder(requireLibrary().folderPath(text(folder, 'project')))
  })
  handle(IpcChannel.MoveToTrash, (folder) => requireLibrary().moveToTrash(text(folder, 'project')))

  handle(IpcChannel.ListTrash, () => requireLibrary().listTrash())
  handle(IpcChannel.RestoreFromTrash, (entry) =>
    requireLibrary().restoreFromTrash(text(entry, 'Trash entry'))
  )
  handle(IpcChannel.DeleteForever, (entry) =>
    requireLibrary().deleteForever(text(entry, 'Trash entry'))
  )
  handle(IpcChannel.EmptyTrash, () => requireLibrary().emptyTrash())
}
