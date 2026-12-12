import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { DEFAULT_SETTINGS, parseSettings, type Settings } from '@shared/settings'
import { writeFileSafely } from './library/safe-write'

/**
 * Preferences on this PC, in `settings.json` in the app's data folder. Saved
 * with the same safe write as projects. A damaged file falls back to defaults
 * and is reported, never silently replaced until the user changes something.
 */
export class SettingsStore {
  private current: Settings = { ...DEFAULT_SETTINGS }
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly file: string) {}

  /** Load settings. Resolves to a problem message if the file was damaged. */
  async load(): Promise<string | undefined> {
    let text: string
    try {
      text = await readFile(this.file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      return 'Your preferences couldn’t be read, so the defaults are in use.'
    }
    try {
      this.current = parseSettings(JSON.parse(text))
      return undefined
    } catch {
      return 'Your preferences file was damaged, so the defaults are in use.'
    }
  }

  get(): Settings {
    return { ...this.current }
  }

  /** Resolves once every save asked for so far has finished (or failed). */
  settled(): Promise<void> {
    return this.queue.then(() => undefined)
  }

  /** Change and save settings, one save at a time. */
  update(change: Partial<Settings>): Promise<Settings> {
    const task = async (): Promise<Settings> => {
      const next = { ...this.current, ...change }
      await mkdir(dirname(this.file), { recursive: true })
      await writeFileSafely(this.file, `${JSON.stringify(next, null, 2)}\n`)
      this.current = next
      return this.get()
    }
    const result = this.queue.then(task, task)
    this.queue = result.catch(() => undefined)
    return result
  }
}
