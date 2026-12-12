/**
 * The project file format: what lives in each project's `project.json`.
 *
 * A project is a readable folder (D-012): `project.json` plus `assets/`. The
 * file carries a format number from day one, so a later Troveboard can read
 * older files, and an older Troveboard refuses to overwrite newer ones.
 */

/** The `project.json` format this build reads and writes. */
export const PROJECT_FORMAT = 1

export const PROJECT_FILE = 'project.json'
export const ASSETS_DIR = 'assets'

/**
 * One thing on the board. Item types arrive with the canvas (M2); until then
 * items are kept exactly as found, so nothing is dropped on save.
 */
export interface ProjectItem {
  id: string
  type: string
  [key: string]: unknown
}

export interface ProjectDocument {
  format: typeof PROJECT_FORMAT
  id: string
  name: string
  /** ISO 8601 times. */
  createdAt: string
  updatedAt: string
  items: ProjectItem[]
  /** Colours saved from a swatch or note in this project, newest first (D-054). */
  savedColors?: string[]
}

/** What Home needs to show a project card, without loading the whole board. */
export interface ProjectSummary {
  /** The project's folder name inside the library: its handle for every action. */
  folder: string
  id: string
  name: string
  updatedAt: string
  itemCount: number
  /** Space the project folder takes on disk, assets included. */
  sizeBytes: number
}

/** A project folder that couldn't be read. Listed, never hidden or deleted. */
export interface UnreadableProject {
  folder: string
  problem: string
}

export interface TrashEntry {
  /** The entry's folder name inside `.trash`. */
  entry: string
  name: string
  /** ISO 8601 time it was moved to Trash. */
  trashedAt: string
  /** Items on the board, or null if its project.json can't be read. */
  itemCount: number | null
  sizeBytes: number
}

/** Thrown when a project.json can't be used. The message is shown to the user. */
export class ProjectFormatError extends Error {
  override name = 'ProjectFormatError'
}

export function newProjectDocument(id: string, name: string, now: Date): ProjectDocument {
  const time = now.toISOString()
  return { format: PROJECT_FORMAT, id, name, createdAt: time, updatedAt: time, items: [] }
}

/**
 * Check a parsed project.json and return it as a ProjectDocument. Fields this
 * build doesn't know about are kept, so saving never drops data.
 */
export function parseProjectDocument(raw: unknown): ProjectDocument {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new ProjectFormatError('The project file is not a Troveboard project.')
  }
  const doc = raw as Record<string, unknown>
  if (typeof doc['format'] !== 'number') {
    throw new ProjectFormatError('The project file has no format number.')
  }
  if (doc['format'] > PROJECT_FORMAT) {
    throw new ProjectFormatError(
      'This project was saved by a newer version of Troveboard. Update Troveboard to open it.'
    )
  }
  for (const key of ['id', 'name', 'createdAt', 'updatedAt'] as const) {
    if (typeof doc[key] !== 'string') {
      throw new ProjectFormatError(`The project file is missing its "${key}".`)
    }
  }
  const items = doc['items']
  if (!Array.isArray(items) || !items.every(isItem)) {
    throw new ProjectFormatError('The project file has a damaged item list.')
  }
  return doc as unknown as ProjectDocument
}

function isItem(value: unknown): value is ProjectItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return typeof item['id'] === 'string' && typeof item['type'] === 'string'
}
