import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { checkFolder } from '../../src/main/library/folder-check'
import { Library } from '../../src/main/library/library'
import { SettingsStore } from '../../src/main/settings-store'

let base: string

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'troveboard-test-'))
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('checking a folder for the library (S1)', () => {
  it('accepts a folder that does not exist yet, without creating it', async () => {
    const path = join(base, 'Pictures', 'Troveboard')
    expect(await checkFolder(path)).toEqual({
      path,
      usable: true,
      hasLibrary: false,
      projectCount: 0
    })
    expect(existsSync(join(base, 'Pictures'))).toBe(false)
  })

  it('accepts an empty folder and leaves nothing behind', async () => {
    const path = join(base, 'Empty')
    await mkdir(path)
    expect((await checkFolder(path)).usable).toBe(true)
    expect(await readdir(path)).toEqual([])
  })

  it('finds an existing library and counts its projects', async () => {
    const path = join(base, 'Library')
    await mkdir(path)
    const library = new Library(path)
    await library.open()
    await library.createProject('One')
    await library.createProject('Two')
    expect(await checkFolder(path)).toMatchObject({
      usable: true,
      hasLibrary: true,
      projectCount: 2
    })
  })

  it('does not mistake an ordinary folder for a library', async () => {
    const path = join(base, 'Photos')
    await mkdir(join(path, 'Holiday'), { recursive: true })
    expect(await checkFolder(path)).toMatchObject({ usable: true, hasLibrary: false })
  })

  it('refuses a file, or a path that is not a full path', async () => {
    const file = join(base, 'notes.txt')
    await writeFile(file, 'hi')
    expect(await checkFolder(file)).toMatchObject({
      usable: false,
      problem: 'That’s a file, not a folder.'
    })
    expect(await checkFolder(join(file, 'inside'))).toMatchObject({ usable: false })
    expect((await checkFolder('Troveboard')).usable).toBe(false)
  })
})

describe('settings on this PC', () => {
  it('starts from defaults and saves changes', async () => {
    const file = join(base, 'data', 'settings.json')
    const store = new SettingsStore(file)
    expect(await store.load()).toBeUndefined()
    expect(store.get()).toEqual(DEFAULT_SETTINGS)

    await store.update({ theme: 'dark', libraryPath: 'D:\\Troveboard' })
    const again = new SettingsStore(file)
    await again.load()
    expect(again.get()).toMatchObject({
      theme: 'dark',
      libraryPath: 'D:\\Troveboard',
      snapping: true
    })
  })

  it('falls back to defaults on a damaged file and says so', async () => {
    const file = join(base, 'settings.json')
    await writeFile(file, '{ "theme": ')
    const store = new SettingsStore(file)
    expect(await store.load()).toMatch(/damaged/)
    expect(store.get()).toEqual(DEFAULT_SETTINGS)
    // Nothing is overwritten just by reading.
    expect(await readFile(file, 'utf8')).toBe('{ "theme": ')
  })

  it('ignores invalid values', async () => {
    const file = join(base, 'settings.json')
    await writeFile(file, JSON.stringify({ theme: 'purple', addFiles: 'link', snapping: 'yes' }))
    const store = new SettingsStore(file)
    await store.load()
    expect(store.get()).toEqual({ ...DEFAULT_SETTINGS, addFiles: 'link' })
  })
})
