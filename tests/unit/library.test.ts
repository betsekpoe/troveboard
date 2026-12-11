import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PROJECT_FILE, PROJECT_FORMAT, type ProjectDocument } from '@shared/project'
import { Library, TRASH_DIR, TRASH_INFO_FILE } from '../../src/main/library/library'
import { TEMP_PREFIX, writeFileSafely } from '../../src/main/library/safe-write'

let base: string
let root: string
let library: Library
let clock: number
let ids: number

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'troveboard-test-'))
  root = join(base, 'Library')
  clock = Date.parse('2026-12-11T10:00:00.000Z')
  ids = 0
  library = new Library(root, {
    now: () => new Date((clock += 1000)),
    newId: () => `id-${++ids}`
  })
  await mkdir(root)
  await library.open()
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

async function readJson(path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>
}

describe('creating projects', () => {
  it('makes a readable folder with project.json and assets/', async () => {
    const project = await library.createProject('Moodboard')
    expect(project.folder).toBe('Moodboard')
    expect(existsSync(join(root, 'Moodboard', 'assets'))).toBe(true)
    const doc = await readJson(join(root, 'Moodboard', PROJECT_FILE))
    expect(doc).toMatchObject({ format: PROJECT_FORMAT, id: 'id-1', name: 'Moodboard', items: [] })
  })

  it('gives clashing names their own folder', async () => {
    await library.createProject('Moodboard')
    const second = await library.createProject('moodboard')
    expect(second.folder).toBe('moodboard 2')
    expect(second.name).toBe('moodboard')
  })

  it('makes Windows-safe folder names and never an empty name', async () => {
    expect((await library.createProject('a/b:c?')).folder).toBe('a-b-c-')
    expect((await library.createProject('CON')).folder).toBe('CON project')
    expect((await library.createProject('   ')).name).toBe('Untitled project')
    expect((await library.createProject('...hidden')).folder).toBe('hidden')
  })

  it('leaves no temp folders behind', async () => {
    await library.createProject('Moodboard')
    expect((await readdir(root)).sort()).toEqual([TRASH_DIR, 'Moodboard'])
  })
})

describe('listing projects', () => {
  it('lists projects newest first and skips folders that are not projects', async () => {
    await library.createProject('Old')
    await library.createProject('New')
    await mkdir(join(root, 'Some other folder'))
    const { projects, unreadable } = await library.listProjects()
    expect(projects.map((p) => p.name)).toEqual(['New', 'Old'])
    expect(unreadable).toEqual([])
  })

  it('lists a damaged project as unreadable instead of hiding it', async () => {
    await library.createProject('Broken')
    await writeFile(join(root, 'Broken', PROJECT_FILE), '{ not json')
    const { projects, unreadable } = await library.listProjects()
    expect(projects).toEqual([])
    expect(unreadable).toEqual([{ folder: 'Broken', problem: 'The project file is damaged.' }])
  })

  it('refuses to open a project saved by a newer Troveboard', async () => {
    await library.createProject('Future')
    const file = join(root, 'Future', PROJECT_FILE)
    await writeFile(file, JSON.stringify({ ...(await readJson(file)), format: PROJECT_FORMAT + 1 }))
    await expect(library.readProject('Future')).rejects.toThrow(/newer version/)
  })
})

describe('saving', () => {
  it('saves and reads back the board, keeping fields it does not know', async () => {
    const { folder } = await library.createProject('Board')
    const doc = await library.readProject(folder)
    const changed = {
      ...doc,
      items: [{ id: 'n1', type: 'note', text: 'hello' }],
      fromTheFuture: { keep: true }
    } as ProjectDocument
    const savedAt = await library.saveProject(folder, changed)
    const back = await library.readProject(folder)
    expect(back.items).toEqual([{ id: 'n1', type: 'note', text: 'hello' }])
    expect((back as unknown as Record<string, unknown>)['fromTheFuture']).toEqual({ keep: true })
    expect(back.updatedAt).toBe(savedAt)
    expect(savedAt > doc.updatedAt).toBe(true)
  })

  it('replaces a damaged project.json with the good copy that is open', async () => {
    const { folder } = await library.createProject('Board')
    const doc = await library.readProject(folder)
    await writeFile(join(root, folder, PROJECT_FILE), '{ half a fil')
    await library.saveProject(folder, doc)
    expect((await library.readProject(folder)).id).toBe(doc.id)
  })

  it('will not overwrite a different project in the same folder', async () => {
    const { folder } = await library.createProject('Board')
    const doc = await library.readProject(folder)
    await expect(library.saveProject(folder, { ...doc, id: 'someone-else' })).rejects.toThrow(
      /different project/
    )
  })

  it('will not overwrite a project saved by a newer Troveboard', async () => {
    const { folder } = await library.createProject('Board')
    const doc = await library.readProject(folder)
    const file = join(root, folder, PROJECT_FILE)
    await writeFile(file, JSON.stringify({ ...doc, format: PROJECT_FORMAT + 1 }))
    await expect(library.saveProject(folder, doc)).rejects.toThrow(/newer version/)
    expect((await readJson(file))['format']).toBe(PROJECT_FORMAT + 1)
  })

  it('reports a missing project folder instead of recreating it', async () => {
    const { folder } = await library.createProject('Board')
    const doc = await library.readProject(folder)
    await rm(join(root, folder), { recursive: true })
    await expect(library.saveProject(folder, doc)).rejects.toThrow(/missing/)
    expect(existsSync(join(root, folder))).toBe(false)
  })
})

describe('crash safety', () => {
  it('keeps the old file whole when a safe write fails, and cleans up its temp file', async () => {
    const target = join(base, 'target')
    await mkdir(target) // A folder can't be replaced by a file, so the final rename fails.
    await expect(writeFileSafely(target, 'new')).rejects.toThrow()
    expect(existsSync(target)).toBe(true)
    expect((await readdir(base)).filter((n) => n.includes(TEMP_PREFIX))).toEqual([])
  })

  it('ignores and clears what a crash mid-save or mid-create leaves behind', async () => {
    const { folder } = await library.createProject('Board')
    const before = await readFile(join(root, folder, PROJECT_FILE), 'utf8')
    // A crash before the rename leaves a temp file beside project.json...
    await writeFile(join(root, folder, `${PROJECT_FILE}${TEMP_PREFIX}abc123`), '{ "half": ')
    // ...and a crash mid-create leaves a hidden temp folder in the library.
    await mkdir(join(root, `${TEMP_PREFIX}def456`, 'assets'), { recursive: true })

    expect((await library.listProjects()).projects.map((p) => p.name)).toEqual(['Board'])
    await new Library(root).open()

    expect(await readFile(join(root, folder, PROJECT_FILE), 'utf8')).toBe(before)
    expect((await readdir(root)).sort()).toEqual([TRASH_DIR, 'Board'])
    expect(await readdir(join(root, folder))).toEqual(['assets', PROJECT_FILE])
  })

  it('runs overlapping saves one at a time, ending with the last one', async () => {
    const { folder } = await library.createProject('Board')
    const doc = await library.readProject(folder)
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        library.saveProject(folder, { ...doc, items: [{ id: `i${i}`, type: 'note' }] })
      )
    )
    expect((await library.readProject(folder)).items).toEqual([{ id: 'i19', type: 'note' }])
  })
})

describe('renaming and duplicating', () => {
  it('renames the project and its folder', async () => {
    const { folder } = await library.createProject('Board')
    const renamed = await library.renameProject(folder, 'Spring campaign')
    expect(renamed).toMatchObject({ folder: 'Spring campaign', name: 'Spring campaign' })
    expect(existsSync(join(root, 'Board'))).toBe(false)
    expect((await library.readProject('Spring campaign')).name).toBe('Spring campaign')
  })

  it('picks a free folder name when renaming onto a taken one', async () => {
    await library.createProject('Taken')
    const { folder } = await library.createProject('Board')
    const renamed = await library.renameProject(folder, 'Taken')
    expect(renamed).toMatchObject({ folder: 'Taken 2', name: 'Taken' })
  })

  it('duplicates assets and all, as a new project named "copy"', async () => {
    const { folder } = await library.createProject('Board')
    await writeFile(join(root, folder, 'assets', 'photo.jpg'), 'pixels')
    const first = await library.duplicateProject(folder)
    const second = await library.duplicateProject(folder)
    expect(first).toMatchObject({ folder: 'Board copy', name: 'Board copy' })
    expect(second).toMatchObject({ folder: 'Board copy 2', name: 'Board copy 2' })
    expect(first.id).not.toBe((await library.readProject(folder)).id)
    expect(await readFile(join(root, 'Board copy', 'assets', 'photo.jpg'), 'utf8')).toBe('pixels')
  })
})

describe('sizes', () => {
  it('counts every file in a project, and in Trash', async () => {
    const { folder } = await library.createProject('Board')
    await writeFile(join(root, folder, 'assets', 'photo.jpg'), 'x'.repeat(5000))
    const [listed] = (await library.listProjects()).projects
    const jsonSize = (await readFile(join(root, folder, PROJECT_FILE))).length
    expect(listed?.sizeBytes).toBe(5000 + jsonSize)

    const trashed = await library.moveToTrash(folder)
    expect(trashed.sizeBytes).toBeGreaterThanOrEqual(5000 + jsonSize)
    expect((await library.listTrash())[0]?.sizeBytes).toBe(trashed.sizeBytes)
  })
})

describe('Trash', () => {
  it('moves a project to Trash and lists it there', async () => {
    const { folder } = await library.createProject('Board')
    const entry = await library.moveToTrash(folder)
    expect(entry.name).toBe('Board')
    expect((await library.listProjects()).projects).toEqual([])
    expect(await library.listTrash()).toEqual([entry])
    expect(existsSync(join(root, TRASH_DIR, entry.entry, PROJECT_FILE))).toBe(true)
  })

  it('restores a project whole, under its old folder name', async () => {
    const { folder } = await library.createProject('Board')
    await writeFile(join(root, folder, 'assets', 'photo.jpg'), 'pixels')
    const { entry } = await library.moveToTrash(folder)
    const restored = await library.restoreFromTrash(entry)
    expect(restored).toMatchObject({ folder: 'Board', name: 'Board' })
    expect(await readFile(join(root, 'Board', 'assets', 'photo.jpg'), 'utf8')).toBe('pixels')
    expect(existsSync(join(root, 'Board', TRASH_INFO_FILE))).toBe(false)
    expect(await library.listTrash()).toEqual([])
  })

  it('restores beside a new project that took the old folder name', async () => {
    const { folder } = await library.createProject('Board')
    const { entry } = await library.moveToTrash(folder)
    await library.createProject('Board')
    expect(await library.restoreFromTrash(entry)).toMatchObject({
      folder: 'Board 2',
      name: 'Board'
    })
  })

  it('keeps two trashed projects with the same folder name apart', async () => {
    await library.moveToTrash((await library.createProject('Board')).folder)
    await library.moveToTrash((await library.createProject('Board')).folder)
    expect((await library.listTrash()).map((e) => e.entry).sort()).toEqual(['Board', 'Board 2'])
  })

  it('deletes one entry, or empties Trash, for good', async () => {
    await library.moveToTrash((await library.createProject('One')).folder)
    await library.moveToTrash((await library.createProject('Two')).folder)
    await library.deleteForever('One')
    expect((await library.listTrash()).map((e) => e.name)).toEqual(['Two'])
    await library.emptyTrash()
    expect(await library.listTrash()).toEqual([])
    expect(await readdir(join(root, TRASH_DIR))).toEqual([])
  })

  it('never touches a linked original outside the library', async () => {
    const original = join(base, 'my-photo.jpg')
    await writeFile(original, 'original pixels')
    const { folder } = await library.createProject('Board')
    const doc = await library.readProject(folder)
    await library.saveProject(folder, {
      ...doc,
      items: [{ id: 'img', type: 'image', link: original }]
    })
    await library.moveToTrash(folder)
    await library.emptyTrash()
    expect(await readFile(original, 'utf8')).toBe('original pixels')
  })
})

describe('folder names from the window', () => {
  it('refuses names that reach outside the library or into its hidden folders', async () => {
    await expect(library.readProject('..')).rejects.toThrow(/not a project folder/)
    await expect(library.readProject('../Library')).rejects.toThrow(/not a project folder/)
    await expect(library.readProject(TRASH_DIR)).rejects.toThrow(/not a project folder/)
    await expect(library.moveToTrash('C:\\Windows')).rejects.toThrow(/not a project folder/)
    await expect(library.deleteForever('..')).rejects.toThrow(/not a Trash entry/)
    await expect(library.deleteForever('../../important')).rejects.toThrow(/not a Trash entry/)
    expect(existsSync(base)).toBe(true)
  })
})
