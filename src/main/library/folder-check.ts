import { readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import type { FolderCheck } from '@shared/api'
import { PROJECT_FILE } from '@shared/project'
import { TRASH_DIR } from './library'
import { TEMP_PREFIX, tempSuffix } from './safe-write'

export const CANT_USE_FOLDER =
  'Troveboard can’t save files in this folder. Pick one in your user folder or another drive.'

/**
 * Check a folder before it becomes the library (S1): can Troveboard save
 * there, and does it already hold a library? Nothing is created; a folder that
 * doesn't exist yet is fine if its nearest existing parent can be written to.
 */
export async function checkFolder(path: string): Promise<FolderCheck> {
  const result: FolderCheck = { path, usable: false, hasLibrary: false, projectCount: 0 }
  if (!isAbsolute(path)) return { ...result, problem: 'Choose a full folder path.' }
  const target = resolve(path)

  const existing = await nearestExisting(target)
  if (!existing) return { ...result, problem: 'That drive can’t be found.' }
  if (!existing.isDirectory) return { ...result, problem: 'That’s a file, not a folder.' }

  if (!(await canWriteIn(existing.path))) return { ...result, problem: CANT_USE_FOLDER }

  if (existing.path === target) {
    const { hasLibrary, projectCount } = await inspectLibrary(target)
    return { path, usable: true, hasLibrary, projectCount }
  }
  return { ...result, usable: true }
}

/** Does this folder hold a Troveboard library, and how many projects? */
export async function inspectLibrary(
  folder: string
): Promise<{ hasLibrary: boolean; projectCount: number }> {
  let entries
  try {
    entries = await readdir(folder, { withFileTypes: true })
  } catch {
    return { hasLibrary: false, projectCount: 0 }
  }
  let projectCount = 0
  let hasTrash = false
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (entry.name === TRASH_DIR) {
      hasTrash = true
      continue
    }
    if (entry.name.startsWith('.')) continue
    if (await exists(join(folder, entry.name, PROJECT_FILE))) projectCount++
  }
  return { hasLibrary: hasTrash || projectCount > 0, projectCount }
}

async function nearestExisting(
  path: string
): Promise<{ path: string; isDirectory: boolean } | undefined> {
  for (let current = path; ; current = dirname(current)) {
    try {
      const info = await stat(current)
      return { path: current, isDirectory: info.isDirectory() }
    } catch {
      if (dirname(current) === current) return undefined
    }
  }
}

/** Try writing (and removing) a tiny temp file: the only sure test on Windows. */
async function canWriteIn(folder: string): Promise<boolean> {
  const probe = join(folder, `${TEMP_PREFIX}check-${tempSuffix()}`)
  try {
    await writeFile(probe, '')
    await rm(probe, { force: true })
    return true
  } catch {
    return false
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}
