import { randomUUID } from 'node:crypto'
import { cp, lstat, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import {
  ASSETS_DIR,
  PROJECT_FILE,
  PROJECT_FORMAT,
  ProjectFormatError,
  newProjectDocument,
  parseProjectDocument,
  type ProjectDocument,
  type ProjectSummary,
  type TrashEntry,
  type UnreadableProject
} from '@shared/project'
import type { ProjectList } from '@shared/api'
import { cleanProjectName, folderNameFor, isPlainFolderName, uniqueName } from './names'
import { TEMP_PREFIX, renameWithRetry, tempSuffix, writeFileSafely } from './safe-write'

/** Trash lives inside the library as a hidden folder (D-038). */
export const TRASH_DIR = '.trash'
/** Written inside a project folder while it is in Trash; removed on restore. */
export const TRASH_INFO_FILE = '.trashed.json'

interface TrashInfo {
  name: string
  originalFolder: string
  trashedAt: string
}

export interface LibraryOptions {
  now?: () => Date
  newId?: () => string
}

/** Thrown for problems the user should see, such as a project that's gone. */
export class LibraryError extends Error {
  override name = 'LibraryError'
}

/**
 * The library folder: one folder per project (`project.json` + `assets/`) and
 * a hidden `.trash` folder (D-012, D-038). Plain files, no database (D-044).
 *
 * Safety rules, all enforced here:
 * - project.json is only ever replaced whole, through writeFileSafely.
 * - New and duplicated projects are built in a hidden temp folder and renamed
 *   into place, so a crash never leaves a half-made project on Home.
 * - Folder names from outside are checked so they can't reach outside the library.
 * - Only Empty Trash and delete-forever delete anything, and only inside `.trash`.
 *   Linked originals live outside the library and are never touched.
 *
 * Every operation runs one at a time, so two actions can't race for the same
 * folder name or write the same file at once.
 */
export class Library {
  readonly root: string
  private readonly now: () => Date
  private readonly newId: () => string
  private queue: Promise<unknown> = Promise.resolve()

  constructor(root: string, options: LibraryOptions = {}) {
    this.root = resolve(root)
    this.now = options.now ?? (() => new Date())
    this.newId = options.newId ?? randomUUID
  }

  /** Make sure the library and its Trash exist, and clear leftovers from a crash. */
  open(): Promise<void> {
    return this.run(async () => {
      await mkdir(join(this.root, TRASH_DIR), { recursive: true })
      await this.removeTempLeftovers()
    })
  }

  listProjects(): Promise<ProjectList> {
    return this.run(async () => {
      const projects: ProjectSummary[] = []
      const unreadable: UnreadableProject[] = []
      for (const folder of await this.projectFolders()) {
        let text: string
        try {
          text = await readFile(join(this.root, folder, PROJECT_FILE), 'utf8')
        } catch (error) {
          // A folder without project.json isn't a project; leave it alone.
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
          unreadable.push({ folder, problem: describe(error) })
          continue
        }
        try {
          const doc = parseProjectDocument(JSON.parse(text))
          projects.push(await summarise(join(this.root, folder), folder, doc))
        } catch (error) {
          unreadable.push({ folder, problem: describe(error) })
        }
      }
      projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      return { projects, unreadable }
    })
  }

  createProject(name: string): Promise<ProjectSummary> {
    return this.run(async () => {
      const doc = newProjectDocument(this.newId(), cleanProjectName(name), this.now())
      const folder = await this.buildInTemp(folderNameFor(doc.name), async (temp) => {
        await mkdir(join(temp, ASSETS_DIR), { recursive: true })
        await writeFileSafely(join(temp, PROJECT_FILE), serialise(doc))
      })
      return summarise(this.projectPath(folder), folder, doc)
    })
  }

  readProject(folder: string): Promise<ProjectDocument> {
    return this.run(() => this.read(folder))
  }

  /** The full path of a project folder, for "Show in folder". Checked like every other name. */
  folderPath(folder: string): string {
    return this.projectPath(folder)
  }

  /**
   * Save a project's board. Refuses to write if the folder now holds a
   * different project, or one saved by a newer Troveboard. Returns the save time.
   */
  saveProject(folder: string, doc: ProjectDocument): Promise<string> {
    return this.run(async () => {
      const file = join(this.projectPath(folder), PROJECT_FILE)
      let existing: Record<string, unknown> | undefined
      try {
        existing = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new LibraryError(
            'The project folder is missing. It may have been moved or deleted.'
          )
        }
        // A damaged file is replaced by the good copy that's open in the app.
      }
      if (
        existing &&
        typeof existing['format'] === 'number' &&
        existing['format'] > PROJECT_FORMAT
      ) {
        throw new ProjectFormatError(
          'This project was saved by a newer version of Troveboard, so this version won’t overwrite it.'
        )
      }
      if (existing && typeof existing['id'] === 'string' && existing['id'] !== doc.id) {
        throw new LibraryError(
          'This folder now holds a different project, so it wasn’t overwritten.'
        )
      }
      const updatedAt = this.now().toISOString()
      await writeFileSafely(file, serialise({ ...doc, updatedAt }))
      return updatedAt
    })
  }

  /**
   * Rename a project. The new name is saved first; the folder is then renamed
   * to match when it can be. If Windows won't rename the folder (for example,
   * it's open in Explorer), the project keeps its old folder name, which is fine.
   */
  renameProject(folder: string, newName: string): Promise<ProjectSummary> {
    return this.run(async () => {
      const doc = await this.read(folder)
      const name = cleanProjectName(newName)
      const renamed: ProjectDocument = { ...doc, name, updatedAt: this.now().toISOString() }
      await writeFileSafely(join(this.projectPath(folder), PROJECT_FILE), serialise(renamed))

      let finalFolder = folder
      const others = (await this.allFolderNames()).filter(
        (f) => f.toLowerCase() !== folder.toLowerCase()
      )
      const wanted = uniqueName(folderNameFor(name), others)
      if (wanted !== folder) {
        try {
          await renameWithRetry(this.projectPath(folder), this.projectPath(wanted))
          finalFolder = wanted
        } catch {
          // Keep the old folder name; the project itself is renamed.
        }
      }
      return summarise(this.projectPath(finalFolder), finalFolder, renamed)
    })
  }

  /** Copy a project, assets and all, as "<name> copy". */
  duplicateProject(folder: string): Promise<ProjectSummary> {
    return this.run(async () => {
      const source = await this.read(folder)
      const names = await this.projectNames()
      const name = uniqueName(`${source.name} copy`, names)
      const time = this.now().toISOString()
      const copy: ProjectDocument = {
        ...source,
        id: this.newId(),
        name,
        createdAt: time,
        updatedAt: time
      }
      const newFolder = await this.buildInTemp(folderNameFor(name), async (temp) => {
        await cp(this.projectPath(folder), temp, {
          recursive: true,
          filter: (path) => !path.includes(TEMP_PREFIX)
        })
        await writeFileSafely(join(temp, PROJECT_FILE), serialise(copy))
      })
      return summarise(this.projectPath(newFolder), newFolder, copy)
    })
  }

  /** Move a project to Trash (D-038): one rename on the same drive, nothing deleted. */
  moveToTrash(folder: string): Promise<TrashEntry> {
    return this.run(async () => {
      const from = this.projectPath(folder)
      await stat(from).catch(() => {
        throw new LibraryError('That project is no longer in the library.')
      })
      let name = folder
      let itemCount: number | null = null
      try {
        const doc = await this.read(folder)
        name = doc.name
        itemCount = doc.items.length
      } catch {
        // An unreadable project can still go to Trash, under its folder name.
      }
      const trash = join(this.root, TRASH_DIR)
      await mkdir(trash, { recursive: true })
      const entry = uniqueName(folder, await this.trashEntryNames())
      await renameWithRetry(from, join(trash, entry))

      const info: TrashInfo = { name, originalFolder: folder, trashedAt: this.now().toISOString() }
      try {
        await writeFileSafely(join(trash, entry, TRASH_INFO_FILE), JSON.stringify(info, null, 2))
      } catch {
        // The project is safely in Trash; it just lists with its folder's date.
      }
      const sizeBytes = await folderSize(join(trash, entry))
      return { entry, name, trashedAt: info.trashedAt, itemCount, sizeBytes }
    })
  }

  /** Everything in Trash, most recently deleted first. */
  listTrash(): Promise<TrashEntry[]> {
    return this.run(async () => {
      const entries: TrashEntry[] = []
      for (const entry of await this.trashEntryNames()) {
        entries.push(await this.trashEntry(entry))
      }
      entries.sort((a, b) => b.trashedAt.localeCompare(a.trashedAt))
      return entries
    })
  }

  /** Put a project back in the library, under its old folder name if it's free. */
  restoreFromTrash(entry: string): Promise<ProjectSummary | UnreadableProject> {
    return this.run(async () => {
      const from = this.trashPath(entry)
      const info = await readTrashInfo(from)
      const base =
        info?.originalFolder && isPlainFolderName(info.originalFolder) ? info.originalFolder : entry
      const folder = uniqueName(base, await this.allFolderNames())
      await renameWithRetry(from, this.projectPath(folder))
      await rm(join(this.projectPath(folder), TRASH_INFO_FILE), { force: true })
      try {
        return await summarise(this.projectPath(folder), folder, await this.read(folder))
      } catch (error) {
        return { folder, problem: describe(error) }
      }
    })
  }

  /** Delete one Trash entry for good. The only way, with emptyTrash, to delete a project. */
  deleteForever(entry: string): Promise<void> {
    return this.run(() => rm(this.trashPath(entry), { recursive: true, force: true }))
  }

  emptyTrash(): Promise<void> {
    return this.run(async () => {
      for (const entry of await this.trashEntryNames()) {
        await rm(this.trashPath(entry), { recursive: true, force: true })
      }
    })
  }

  // --- internals -----------------------------------------------------------

  private run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task)
    this.queue = result.catch(() => undefined)
    return result
  }

  private async read(folder: string): Promise<ProjectDocument> {
    let text: string
    try {
      text = await readFile(join(this.projectPath(folder), PROJECT_FILE), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new LibraryError('That project is no longer in the library.')
      }
      throw error
    }
    try {
      return parseProjectDocument(JSON.parse(text))
    } catch (error) {
      if (error instanceof SyntaxError) throw new ProjectFormatError('The project file is damaged.')
      throw error
    }
  }

  /** The path of a project folder, refusing anything that isn't a plain, visible folder name. */
  private projectPath(folder: string): string {
    if (!isPlainFolderName(folder) || folder.startsWith('.')) {
      throw new LibraryError(`"${folder}" is not a project folder name.`)
    }
    return this.inside(this.root, folder)
  }

  private trashPath(entry: string): string {
    if (!isPlainFolderName(entry) || entry.startsWith(TEMP_PREFIX)) {
      throw new LibraryError(`"${entry}" is not a Trash entry.`)
    }
    return this.inside(join(this.root, TRASH_DIR), entry)
  }

  private inside(parent: string, name: string): string {
    const path = resolve(parent, name)
    if (!path.startsWith(parent + sep)) throw new LibraryError(`"${name}" is outside the library.`)
    return path
  }

  /** Build a folder under a hidden temp name, then rename it into place. */
  private async buildInTemp(
    wanted: string,
    build: (temp: string) => Promise<void>
  ): Promise<string> {
    const temp = join(this.root, `${TEMP_PREFIX}${tempSuffix()}`)
    try {
      await mkdir(temp, { recursive: false })
      await build(temp)
      const folder = uniqueName(wanted, await this.allFolderNames())
      await renameWithRetry(temp, this.projectPath(folder))
      return folder
    } catch (error) {
      await rm(temp, { recursive: true, force: true }).catch(() => undefined)
      throw error
    }
  }

  /** Visible subfolders of the library: the candidates for projects. */
  private async projectFolders(): Promise<string[]> {
    const entries = await readdir(this.root, { withFileTypes: true })
    return entries.filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name)
  }

  /** Every name in the library root, so a new folder never collides with a file either. */
  private async allFolderNames(): Promise<string[]> {
    return readdir(this.root)
  }

  private async projectNames(): Promise<string[]> {
    const names: string[] = []
    for (const folder of await this.projectFolders()) {
      try {
        names.push((await this.read(folder)).name)
      } catch {
        // Unreadable projects don't block a name.
      }
    }
    return names
  }

  private async trashEntryNames(): Promise<string[]> {
    try {
      const entries = await readdir(join(this.root, TRASH_DIR), { withFileTypes: true })
      return entries
        .filter((e) => e.isDirectory() && !e.name.startsWith(TEMP_PREFIX))
        .map((e) => e.name)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
  }

  private async trashEntry(entry: string): Promise<TrashEntry> {
    const path = this.trashPath(entry)
    const info = await readTrashInfo(path)
    let doc: ProjectDocument | undefined
    try {
      doc = parseProjectDocument(JSON.parse(await readFile(join(path, PROJECT_FILE), 'utf8')))
    } catch {
      // Unreadable: list it under the name we have.
    }
    return {
      entry,
      name: info?.name ?? doc?.name ?? entry,
      trashedAt: info?.trashedAt ?? (await stat(path)).mtime.toISOString(),
      itemCount: doc ? doc.items.length : null,
      sizeBytes: await folderSize(path)
    }
  }

  /**
   * Remove temp files and folders left by a crash mid-save or mid-create. Only
   * names with Troveboard's temp prefix are touched. A leftover temp
   * project.json is never newer than a save that finished, so dropping it is safe.
   */
  private async removeTempLeftovers(): Promise<void> {
    const places = [
      this.root,
      join(this.root, TRASH_DIR),
      ...(await this.projectFolders()).map((f) => join(this.root, f))
    ]
    for (const place of places) {
      let names: string[]
      try {
        names = await readdir(place)
      } catch {
        continue
      }
      for (const name of names) {
        if (name.includes(TEMP_PREFIX)) {
          await rm(join(place, name), { recursive: true, force: true }).catch(() => undefined)
        }
      }
    }
  }
}

async function summarise(
  path: string,
  folder: string,
  doc: ProjectDocument
): Promise<ProjectSummary> {
  return {
    folder,
    id: doc.id,
    name: doc.name,
    updatedAt: doc.updatedAt,
    itemCount: doc.items.length,
    sizeBytes: await folderSize(path)
  }
}

function serialise(doc: ProjectDocument): string {
  return `${JSON.stringify(doc, null, 2)}\n`
}

async function readTrashInfo(entryPath: string): Promise<TrashInfo | undefined> {
  try {
    const info = JSON.parse(
      await readFile(join(entryPath, TRASH_INFO_FILE), 'utf8')
    ) as Partial<TrashInfo>
    if (typeof info.name === 'string' && typeof info.trashedAt === 'string') {
      return {
        name: info.name,
        trashedAt: info.trashedAt,
        originalFolder: String(info.originalFolder ?? '')
      }
    }
  } catch {
    // Missing or damaged: the caller falls back.
  }
  return undefined
}

function describe(error: unknown): string {
  if (error instanceof ProjectFormatError || error instanceof LibraryError) return error.message
  if (error instanceof SyntaxError) return 'The project file is damaged.'
  const code = (error as NodeJS.ErrnoException).code
  if (code === 'EACCES' || code === 'EPERM') return 'Troveboard isn’t allowed to read this folder.'
  return error instanceof Error ? error.message : String(error)
}

/**
 * Space a folder takes on disk, counting every file inside it. Links are not
 * followed, so linked originals elsewhere on the PC never count.
 */
export async function folderSize(path: string): Promise<number> {
  let total = 0
  let entries
  try {
    entries = await readdir(path, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    const child = join(path, entry.name)
    if (entry.isDirectory()) {
      total += await folderSize(child)
    } else if (entry.isFile()) {
      total += await lstat(child).then(
        (info) => info.size,
        () => 0
      )
    }
  }
  return total
}
