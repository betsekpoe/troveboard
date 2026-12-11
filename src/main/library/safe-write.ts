import { randomBytes } from 'node:crypto'
import { open, rename, rm } from 'node:fs/promises'

/**
 * Every temp file and folder Troveboard makes starts with this, so leftovers
 * from a crash can be recognised and cleaned up without touching anything else.
 */
export const TEMP_PREFIX = '.tb-tmp-'

export function tempSuffix(): string {
  return randomBytes(6).toString('hex')
}

/**
 * Write a file so a crash can never leave it half-written: write a temp file
 * beside it, flush it to disk, then rename it over the old one. Until the
 * rename, the old file is untouched; after it, the new one is complete.
 */
export async function writeFileSafely(path: string, data: string): Promise<void> {
  const temp = `${path}${TEMP_PREFIX}${tempSuffix()}`
  try {
    const handle = await open(temp, 'w')
    try {
      await handle.writeFile(data, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    await renameWithRetry(temp, path)
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined)
    throw error
  }
}

/** Windows error codes that mean "something else has the file open briefly". */
const BUSY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES'])

/**
 * Rename, retrying for a moment when Windows reports the target as busy. Virus
 * scanners, search indexing and Explorer hold files open for a few
 * milliseconds, which makes a rename fail even though nothing is wrong.
 */
export async function renameWithRetry(from: string, to: string, attempts = 6): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(from, to)
      return
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (attempt >= attempts || code === undefined || !BUSY_CODES.has(code)) throw error
      await new Promise((resolve) => setTimeout(resolve, 25 * attempt))
    }
  }
}
