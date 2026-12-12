import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'

/**
 * Every test runs the real app against its own throwaway data folder and
 * library, so nothing touches the real ones on this PC.
 */
let base: string
let userData: string
let libraryPath: string

test.beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'troveboard-e2e-'))
  userData = join(base, 'userData')
  libraryPath = join(base, 'Library')
})

test.afterEach(async () => {
  // Close anything a failed test left running, so its folders can be removed.
  for (const app of running) await app.close().catch(() => undefined)
  running.clear()
  await rm(base, { recursive: true, force: true, maxRetries: 5 })
})

const running = new Set<ElectronApplication>()

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      TROVEBOARD_USER_DATA: userData,
      TROVEBOARD_DEFAULT_LIBRARY: libraryPath
    }
  })
  running.add(app)
  app.on('close', () => running.delete(app))
  const page = await app.firstWindow()
  // Playwright pretends the system is light unless told not to; let the app decide.
  await page.emulateMedia({ colorScheme: null })
  return { app, page }
}

/** Skip first run: the library is already chosen. */
async function withLibrary(settings: Record<string, unknown> = {}): Promise<void> {
  await mkdir(userData, { recursive: true })
  await mkdir(libraryPath, { recursive: true })
  await writeFile(join(userData, 'settings.json'), JSON.stringify({ libraryPath, ...settings }))
}

/**
 * Kill every Troveboard process at once, as a crash or power cut would. (Killing
 * only the main process leaves its helpers holding the single-instance lock.)
 */
async function crash(app: ElectronApplication): Promise<void> {
  const exited = new Promise((resolve) => app.process().once('exit', resolve))
  execFileSync('taskkill', ['/PID', String(app.process().pid), '/T', '/F'])
  await exited
  running.delete(app)
}

async function cardMenu(page: Page, name: string, item: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${name}`, exact: true }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

for (const theme of ['dark', 'light'] as const) {
  test(`first run sets up the library, in the ${theme} theme`, async () => {
    const { app, page } = await launch()
    try {
      await page.emulateMedia({ colorScheme: theme })
      await expect(page).toHaveTitle('Troveboard')
      await expect(
        page.getByRole('heading', { name: 'Where should your projects live?' })
      ).toBeVisible()
      await expect(page.getByTestId('library-path')).toHaveText(libraryPath)

      const bg = await page.locator('main').evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(bg).toBe(theme === 'dark' ? 'rgb(14, 15, 17)' : 'rgb(237, 237, 237)')

      // The bridge works and the window can't reach Node directly.
      const info = await page.evaluate(() => window.troveboard.getAppInfo())
      expect(info.name).toBe('Troveboard')
      expect(await page.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe(
        'undefined'
      )

      await page.getByRole('button', { name: 'Get started' }).click()
      await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible()
      await expect(page.getByText(libraryPath)).toBeVisible()
      expect(existsSync(join(libraryPath, '.trash'))).toBe(true)
    } finally {
      await app.close()
    }
  })
}

test('first run offers to open a library that is already there', async () => {
  await mkdir(join(libraryPath, 'Old board', 'assets'), { recursive: true })
  await writeFile(
    join(libraryPath, 'Old board', 'project.json'),
    JSON.stringify({
      format: 1,
      id: 'old',
      name: 'Old board',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      items: []
    })
  )
  const { app, page } = await launch()
  try {
    await expect(page.getByText('already has a Troveboard library with 1 project')).toBeVisible()
    await page.getByRole('button', { name: 'Open library' }).click()
    await expect(page.getByRole('button', { name: 'Open Old board' })).toBeVisible()
  } finally {
    await app.close()
  }
})

test('projects survive a restart and a forced crash', async () => {
  await withLibrary()
  let { app, page } = await launch()

  // Create a project; it opens on the board. Rename it from the board pill.
  await page.getByRole('button', { name: 'New project' }).click()
  await expect(page.getByTestId('canvas')).toBeVisible()
  await page.getByTestId('board-name').click()
  await page.getByRole('textbox', { name: 'Project name' }).fill('Spring campaign')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('board-name')).toHaveText('Spring campaign')

  // Normal restart.
  await app.close()
  ;({ app, page } = await launch())
  await expect(page.getByRole('button', { name: 'Open Spring campaign' })).toBeVisible()

  // Rename again, then crash straight away.
  await cardMenu(page, 'Spring campaign', 'Rename')
  await page.getByRole('textbox', { name: 'Project name' }).fill('Autumn campaign')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Open Autumn campaign' })).toBeVisible()
  await crash(app)

  ;({ app, page } = await launch())
  try {
    await expect(page.getByRole('button', { name: 'Open Autumn campaign' })).toBeVisible()
    await expect(page.getByTestId('project-card')).toHaveCount(1)
    expect((await readdir(libraryPath)).sort()).toEqual(['.trash', 'Autumn campaign'])
  } finally {
    await app.close()
  }
})

test('duplicate, move to Trash, restore and empty Trash', async () => {
  await withLibrary()
  const { app, page } = await launch()
  try {
    await page.getByRole('button', { name: 'New project' }).click()
    await page.getByRole('button', { name: 'Back to library' }).click()
    await cardMenu(page, 'Untitled project', 'Duplicate')
    await expect(page.getByRole('button', { name: 'Open Untitled project copy' })).toBeVisible()

    await cardMenu(page, 'Untitled project copy', 'Move to Trash')
    await expect(page.getByTestId('project-card')).toHaveCount(1)

    await page.getByRole('button', { name: 'Trash' }).click()
    const trash = page.getByRole('dialog', { name: 'Trash' })
    await expect(trash.getByTestId('trash-row')).toHaveCount(1)
    await expect(trash.getByText('Deleted today · 0 items')).toBeVisible()
    await trash.getByRole('button', { name: 'Restore' }).click()
    await expect(trash.getByText('Trash is empty.')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('project-card')).toHaveCount(2)

    await cardMenu(page, 'Untitled project copy', 'Move to Trash')
    await cardMenu(page, 'Untitled project', 'Move to Trash')
    await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible()

    // Trash opens from Preferences too (D-030).
    await page.getByRole('button', { name: 'Preferences' }).click()
    await page.getByRole('button', { name: 'Open Trash' }).click()
    await page.getByRole('button', { name: 'Empty Trash…' }).click()
    const confirm = page.getByRole('alertdialog', { name: 'Delete 2 projects for good?' })
    await confirm.getByRole('button', { name: 'Delete forever' }).click()
    await expect(page.getByText('Trash is empty.')).toBeVisible()
    expect(await readdir(join(libraryPath, '.trash'))).toEqual([])
  } finally {
    await app.close()
  }
})

test('a missing library is reported, not recreated', async () => {
  await withLibrary()
  await rm(libraryPath, { recursive: true })
  const { app, page } = await launch()
  try {
    await expect(page.getByRole('heading', { name: 'Can’t find your library' })).toBeVisible()
    expect(existsSync(libraryPath)).toBe(false)

    await mkdir(libraryPath) // "Plug the drive back in."
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible()
  } finally {
    await app.close()
  }
})

test('the theme preference is saved and applied', async () => {
  await withLibrary()
  let { app, page } = await launch()
  const bg = (): Promise<string> =>
    page.locator('main').evaluate((el) => getComputedStyle(el).backgroundColor)

  await page.getByRole('button', { name: 'Preferences' }).click()
  await page.getByRole('radio', { name: 'Light' }).click()
  await expect.poll(bg).toBe('rgb(237, 237, 237)')
  await page.getByRole('radio', { name: 'Dark' }).click()
  await expect.poll(bg).toBe('rgb(14, 15, 17)')
  await app.close()

  ;({ app, page } = await launch())
  expect(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark')
  await expect.poll(bg).toBe('rgb(14, 15, 17)')
  await app.close()
})

test('Home sorts projects, and remembers the choice', async () => {
  await withLibrary()
  let { app, page } = await launch()
  for (const name of ['Banana', 'apple', 'Cherry']) {
    await page.getByRole('button', { name: 'New project' }).first().click()
    await page.getByTestId('board-name').click()
    await page.getByRole('textbox', { name: 'Project name' }).fill(name)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('board-name')).toHaveText(name)
    await page.getByRole('button', { name: 'Back to library' }).click()
  }
  const order = (): Promise<string[]> =>
    page.getByTestId('project-card').locator('.project-name').allTextContents()

  await expect.poll(order).toEqual(['Cherry', 'apple', 'Banana']) // Recent first.
  await page.getByRole('button', { name: 'Sort Recent' }).click()
  await page.getByRole('menuitemradio', { name: 'Name' }).click()
  await expect.poll(order).toEqual(['apple', 'Banana', 'Cherry'])
  await page.getByRole('button', { name: 'Reverse order' }).click()
  await expect.poll(order).toEqual(['Cherry', 'Banana', 'apple'])
  await app.close()

  ;({ app, page } = await launch())
  await expect(page.getByRole('button', { name: 'Sort Name' })).toBeVisible()
  await expect.poll(order).toEqual(['Cherry', 'Banana', 'apple'])
  await app.close()
})

/* --- The board (M2) ------------------------------------------------------- */

/** A library holding one project with these items, ready to open from Home. */
async function withProject(items: Record<string, unknown>[], name = 'Board'): Promise<string> {
  await withLibrary()
  const folder = join(libraryPath, name)
  await mkdir(join(folder, 'assets'), { recursive: true })
  await writeFile(
    join(folder, 'project.json'),
    JSON.stringify({
      format: 1,
      id: 'board',
      name,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      items
    })
  )
  return folder
}

async function savedItems(folder: string): Promise<Record<string, unknown>[]> {
  return JSON.parse(await readFile(join(folder, 'project.json'), 'utf8')).items
}

/** Leave the board; Home shows once everything is saved. */
async function backToHome(page: Page, name = 'Board'): Promise<void> {
  await page.getByRole('button', { name: 'Back to library' }).click()
  await expect(page.getByRole('button', { name: `Open ${name}` })).toBeVisible()
}

async function openBoard(page: Page, name = 'Board'): Promise<void> {
  await page.getByRole('button', { name: `Open ${name}` }).click()
  await expect(page.getByTestId('zoom-level')).toBeVisible()
}

/** The middle of an element on screen. */
async function centre(page: Page, selector: string): Promise<{ x: number; y: number }> {
  const box = await page.locator(selector).first().boundingBox()
  if (!box) throw new Error(`${selector} is not on screen`)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
}

test('add a note, undo and redo it, and find it after a restart', async () => {
  await withLibrary()
  let { app, page } = await launch()
  await page.getByRole('button', { name: 'New project' }).click()
  await expect(page.getByTestId('zoom-level')).toHaveText('100%')
  const undo = page.getByRole('button', { name: /^Undo/ })
  await expect(undo).toBeDisabled()

  await page.keyboard.press('n')
  await expect(page.getByRole('button', { name: 'Sticky note (N)' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.mouse.click(700, 450)
  await page.keyboard.type('Keep it calm')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('note')).toHaveText('Keep it calm')
  await expect(page.getByRole('button', { name: 'Undo add note' })).toBeEnabled()

  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('note')).toHaveCount(0)
  await page.getByRole('button', { name: 'Redo add note' }).click()
  await expect(page.getByTestId('note')).toHaveText('Keep it calm')

  await app.close()
  ;({ app, page } = await launch())
  try {
    await openBoard(page, 'Untitled project')
    await expect(page.getByTestId('note')).toHaveText('Keep it calm')
  } finally {
    await app.close()
  }
})

test('text, swatch and frame, changed from the inspector', async () => {
  const folder = await withProject([])
  const { app, page } = await launch()
  try {
    await openBoard(page)

    await page.getByRole('button', { name: 'Text (T)' }).click()
    await page.mouse.click(700, 300)
    await page.keyboard.type('Warm minimal')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('text')).toHaveClass(/text-body/)
    await page.getByRole('radio', { name: 'Title' }).click()
    await expect(page.getByTestId('text')).toHaveClass(/text-title/)

    await page.keyboard.press('c')
    await page.mouse.click(400, 600)
    await expect(page.getByTestId('swatch')).toContainText('#DE8A5E')
    await page.getByRole('textbox', { name: 'Hex colour' }).fill('4a5a45')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('swatch')).toContainText('#4A5A45')
    await expect(page.getByText('RGB')).toBeVisible()
    await expect(page.getByText('74 90 69')).toBeVisible()

    // A frame drawn by dragging, then renamed on the board.
    await page.keyboard.press('f')
    await drag(page, { x: 900, y: 500 }, { x: 1200, y: 700 })
    await page.keyboard.type('Palette')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('frame')).toContainText('Palette')
    await expect(page.getByRole('textbox', { name: 'Frame name' })).toHaveValue('Palette')

    // The note colour chips.
    await page.keyboard.press('n')
    await page.mouse.click(400, 300)
    await page.keyboard.type('Clay')
    await page.keyboard.press('Escape')
    await page.getByRole('radio', { name: 'Blue' }).click()
    await expect(page.getByTestId('note')).toHaveClass(/note-blue/)

    await backToHome(page)
    const items = await savedItems(folder)
    expect(items.map((i) => i['type'])).toEqual(['frame', 'text', 'swatch', 'note'])
    expect(items[0]).toMatchObject({ name: 'Palette', w: 300, h: 200 })
    expect(items[1]).toMatchObject({ text: 'Warm minimal', style: 'title' })
    expect(items[2]).toMatchObject({ color: '#4A5A45' })
    expect(items[3]).toMatchObject({ text: 'Clay', color: 'blue' })
  } finally {
    await app.close()
  }
})

const note = (id: string, x: number, y: number): Record<string, unknown> => ({
  id,
  type: 'note',
  x,
  y,
  w: 200,
  h: 160,
  text: id,
  color: 'yellow'
})

test('select, move, marquee, delete and undo', async () => {
  const folder = await withProject([note('a', 0, 0), note('b', 300, 0), note('c', 600, 0)])
  const { app, page } = await launch()
  try {
    await openBoard(page)
    const a = page.locator('[data-item-id="a"]')
    const before = await a.boundingBox()

    // Drag a note; one undo puts it back.
    const from = await centre(page, '[data-item-id="a"]')
    await drag(page, from, { x: from.x + 100, y: from.y + 150 })
    const after = await a.boundingBox()
    expect(Math.round((after?.y ?? 0) - (before?.y ?? 0))).toBe(150)
    await page.keyboard.press('Control+z')
    expect(await a.boundingBox()).toEqual(before)

    // A marquee from empty board picks up the two it touches; Delete removes them.
    const b = await page.locator('[data-item-id="b"]').boundingBox()
    const c = await page.locator('[data-item-id="c"]').boundingBox()
    if (!b || !c) throw new Error('notes are not on screen')
    await drag(page, { x: b.x + 20, y: b.y - 40 }, { x: c.x + 20, y: c.y + 40 })
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('note')).toHaveCount(1)
    await page.keyboard.press('Control+z')
    await expect(page.getByTestId('note')).toHaveCount(3)

    // Ctrl+A then Delete, then put it all back.
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('note')).toHaveCount(0)
    await page.getByRole('button', { name: 'Undo delete 3 items' }).click()
    await expect(page.getByTestId('note')).toHaveCount(3)

    await backToHome(page)
    expect((await savedItems(folder)).map((i) => [i['id'], i['x'], i['y']])).toEqual([
      ['a', 0, 0],
      ['b', 300, 0],
      ['c', 600, 0]
    ])
  } finally {
    await app.close()
  }
})

test('resize from a corner handle', async () => {
  const folder = await withProject([
    { id: 's', type: 'swatch', x: 0, y: 0, w: 100, h: 100, color: '#DE8A5E' }
  ])
  const { app, page } = await launch()
  try {
    await openBoard(page)
    // Open at 100%, so screen pixels are board units.
    await page.keyboard.press('Control+1')
    await page.locator('[data-item-id="s"]').click()
    await expect(page.getByText('100 × 100')).toBeVisible()
    const handle = await centre(page, '[data-handle="se"]')
    await drag(page, handle, { x: handle.x + 60, y: handle.y + 20 })
    await expect(page.getByText('160 × 120')).toBeVisible()
    await page.keyboard.press('Control+z')
    await expect(page.getByText('100 × 100')).toBeVisible()
    await page.keyboard.press('Control+Shift+z')
    await expect(page.getByText('160 × 120')).toBeVisible()
    await backToHome(page)
    expect((await savedItems(folder))[0]).toMatchObject({ x: 0, y: 0, w: 160, h: 120 })
  } finally {
    await app.close()
  }
})

test('zoom keys and the zoom menu', async () => {
  await withProject([note('a', 0, 0)])
  const { app, page } = await launch()
  try {
    await openBoard(page)
    const level = page.getByTestId('zoom-level')
    await page.keyboard.press('Control+5')
    await expect(level).toHaveText('50%')
    await page.keyboard.press('Control+=')
    await expect(level).toHaveText('67%')
    await page.keyboard.press('Control+-')
    await expect(level).toHaveText('50%')
    await page.keyboard.press('Control+1')
    await expect(level).toHaveText('100%')

    await level.click()
    await expect(page.getByRole('menuitem', { name: 'Zoom to selection' })).toBeDisabled()
    await page.getByRole('menuitem', { name: '200%' }).click()
    await expect(level).toHaveText('200%')

    // Ctrl+wheel zooms; a plain wheel pans without zooming.
    await page.mouse.move(700, 450)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, 200)
    await page.keyboard.up('Control')
    await expect(level).not.toHaveText('200%')
    const zoom = await level.textContent()
    const box = await page.locator('[data-item-id="a"]').boundingBox()
    await page.mouse.wheel(0, 100)
    await expect
      .poll(async () => (await page.locator('[data-item-id="a"]').boundingBox())?.y)
      .toBeCloseTo((box?.y ?? 0) - 100, 0)
    await expect(level).toHaveText(zoom ?? '')

    await page.locator('[data-item-id="a"]').click()
    await page.keyboard.press('Control+.')
    await expect(level).toHaveText('200%')
  } finally {
    await app.close()
  }
})

test('500 items: only the ones on screen are drawn, and panning stays quick', async () => {
  const items = Array.from({ length: 500 }, (_, i) =>
    note(`n${i}`, (i % 25) * 260, Math.floor(i / 25) * 220)
  )
  await withProject(items)
  const { app, page } = await launch()
  try {
    await openBoard(page)
    // Opened fitted: zoomed out to show the whole board, so everything is drawn.
    await expect(page.getByTestId('drawn-count')).toHaveText('500')
    await page.keyboard.press('Control+1')
    const drawn = Number(await page.getByTestId('drawn-count').textContent())
    expect(drawn).toBeLessThan(150)

    // 60 wheel steps, each waiting for the next frame: well under a frame budget on average.
    await page.mouse.move(700, 450)
    const ms = await page.evaluate(async () => {
      const canvas = document.querySelector('[data-testid="canvas"]') as HTMLElement
      const frame = (): Promise<number> => new Promise((r) => requestAnimationFrame(r))
      await frame()
      const start = performance.now()
      for (let i = 0; i < 60; i++) {
        canvas.dispatchEvent(
          new WheelEvent('wheel', { deltaX: 40, deltaY: 30, bubbles: true, cancelable: true })
        )
        await frame()
      }
      return (performance.now() - start) / 60
    })
    expect(ms).toBeLessThan(34)
  } finally {
    await app.close()
  }
})

test('text type controls in the inspector, and the text tool cursor', async () => {
  const folder = await withProject([])
  const { app, page } = await launch()
  try {
    await openBoard(page)
    await page.keyboard.press('t')
    await page.mouse.move(600, 400)
    await expect(page.getByTestId('canvas')).toHaveCSS('cursor', 'text')
    await expect(page.locator('.place-ghost')).toHaveCount(0)
    await page.mouse.click(600, 400)
    await page.keyboard.type('Spring')
    await page.keyboard.press('Escape')

    const text = page.getByTestId('text')
    await expect(page.getByRole('textbox', { name: 'Size' })).toHaveValue('14')
    await page.getByRole('textbox', { name: 'Size' }).fill('40')
    await page.keyboard.press('Enter')
    await expect(text).toHaveCSS('font-size', '40px')
    await page.getByRole('textbox', { name: 'Letter spacing' }).fill('10')
    await page.keyboard.press('Enter')
    await expect(text).toHaveCSS('letter-spacing', '4px')
    await page.getByRole('textbox', { name: 'Line height' }).click()
    await page.keyboard.press('ArrowUp')
    await expect(page.getByRole('textbox', { name: 'Line height' })).toHaveValue('1.55')
    await page.getByRole('radio', { name: 'Align centre' }).click()
    await expect(text).toHaveCSS('text-align', 'center')

    // Undo steps back one change at a time.
    await page.keyboard.press('Escape')
    await page.locator('[data-item-id]').first().click()
    await page.keyboard.press('Control+z')
    await expect(text).toHaveCSS('text-align', 'left')

    await backToHome(page)
    expect((await savedItems(folder))[0]).toMatchObject({
      text: 'Spring',
      fontSize: 40,
      letterSpacing: 10,
      lineHeight: 1.55
    })

    // Picking a style starts over from that style's own type.
    await openBoard(page)
    await page.getByTestId('text').click()
    await page.getByRole('radio', { name: 'Heading' }).click()
    await expect(page.getByTestId('text')).toHaveCSS('font-size', '19px')
  } finally {
    await app.close()
  }
})

test('swatch palette, saved colours, and new notes take the last note colour', async () => {
  await withProject([{ id: 's', type: 'swatch', x: 0, y: 0, w: 72, h: 104, color: '#DE8A5E' }])
  let { app, page } = await launch()
  await openBoard(page)
  await page.locator('[data-item-id="s"] .swatch-block').click()
  await expect(page.getByRole('radiogroup', { name: 'Project colours' })).toHaveCount(0)
  await page.getByRole('radio', { name: '#4A5A45' }).click()
  await expect(page.getByTestId('swatch')).toContainText('#4A5A45')
  await page.getByRole('button', { name: 'Save colour' }).click()
  await expect(page.getByRole('radiogroup', { name: 'Project colours' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save colour' })).toBeDisabled()

  // A note in a saved colour gets light text, and becomes the colour for new notes.
  await page.keyboard.press('n')
  await page.mouse.click(700, 600)
  await page.keyboard.type('Olive')
  await page.keyboard.press('Escape')
  await page
    .getByRole('radiogroup', { name: 'Project colours' })
    .getByRole('radio', { name: '#4A5A45' })
    .click()
  const olive = page.getByTestId('note')
  await expect(olive).toHaveCSS('background-color', 'rgb(74, 90, 69)')
  await expect(olive).toHaveClass(/note-custom-dark/)
  await backToHome(page)
  // Saved colours belong to the project.
  expect(
    JSON.parse(await readFile(join(libraryPath, 'Board', 'project.json'), 'utf8')).savedColors
  ).toEqual(['#4A5A45'])
  await app.close()

  ;({ app, page } = await launch())
  try {
    await openBoard(page)
    await page.keyboard.press('n')
    await page.mouse.click(300, 300)
    await page.keyboard.type('Next')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('note').filter({ hasText: 'Next' })).toHaveCSS(
      'background-color',
      'rgb(74, 90, 69)'
    )
    // Saved colours can be removed: the × shows on hover.
    await page
      .getByRole('radiogroup', { name: 'Project colours' })
      .getByRole('radio', { name: '#4A5A45' })
      .hover()
    await page.getByRole('button', { name: 'Remove #4A5A45 from project colours' }).click()
    await expect(page.getByRole('radiogroup', { name: 'Project colours' })).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('resize from a side handle', async () => {
  const folder = await withProject([
    { id: 'f', type: 'frame', x: 0, y: 0, w: 300, h: 200, name: 'Refs' }
  ])
  const { app, page } = await launch()
  try {
    await openBoard(page)
    await page.keyboard.press('Control+1')
    await page.getByText('Refs').click()
    await expect(page.locator('[data-handle]')).toHaveCount(8)
    const east = await centre(page, '[data-handle="e"]')
    await drag(page, east, { x: east.x + 50, y: east.y + 80 })
    await expect(page.getByText('350 × 200')).toBeVisible()
    const south = await centre(page, '[data-handle="s"]')
    await drag(page, south, { x: south.x - 70, y: south.y + 40 })
    await expect(page.getByText('350 × 240')).toBeVisible()
    await backToHome(page)
    expect((await savedItems(folder))[0]).toMatchObject({ x: 0, y: 0, w: 350, h: 240 })
  } finally {
    await app.close()
  }
})

test('the custom colour picker: square, hue strip, fields, and one undo per drag', async () => {
  const folder = await withProject([
    { id: 's', type: 'swatch', x: 0, y: 0, w: 72, h: 104, color: '#FF0000' }
  ])
  const { app, page } = await launch()
  try {
    await openBoard(page)
    await page.locator('[data-item-id="s"] .swatch-block').click()
    await page.getByRole('button', { name: 'Custom colour' }).click()
    const swatch = page.getByTestId('swatch')

    // The bottom of the square is black, whatever the hue; a drag across it is one undo step.
    // (Start a few pixels in: the square's rounded corners don't take clicks. Dragging past the
    // edge is fine; it stops at the edge.)
    const square = await page.getByTestId('picker-square').boundingBox()
    if (!square) throw new Error('no picker square')
    await drag(
      page,
      { x: square.x + square.width / 2, y: square.y + square.height / 2 },
      { x: square.x + square.width + 40, y: square.y + square.height + 40 }
    )
    await expect(swatch).toContainText('#000000')
    await expect(page.getByRole('button', { name: 'Undo change swatch colour' })).toBeEnabled()
    // Hue and saturation are kept through black: raising brightness again brings back red.
    await page.getByTestId('picker-square').focus()
    for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+ArrowUp')
    await expect(swatch).toContainText('#FF0000')
    // Each key press is its own step: one undo takes brightness back from 100% to 90%.
    await page.keyboard.press('Control+z')
    await expect(swatch).toContainText('#E60000')

    // The hue strip: halfway down is cyan.
    const hue = await page.getByTestId('picker-hue').boundingBox()
    if (!hue) throw new Error('no hue strip')
    await page.getByTestId('picker-square').focus()
    for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+ArrowUp')
    await page.mouse.click(hue.x + hue.width / 2, hue.y + hue.height / 2)
    await expect(swatch).toContainText('#00FFFF')

    // Typed values.
    await page.getByRole('textbox', { name: 'Custom colour HEX' }).fill('4a5a45')
    await page.keyboard.press('Enter')
    await expect(swatch).toContainText('#4A5A45')
    await page.getByRole('textbox', { name: 'R', exact: true }).fill('255')
    await page.keyboard.press('Enter')
    await expect(swatch).toContainText('#FF5A45')

    // "Current" goes back to the colour the picker opened with; Esc closes the picker.
    await page.getByRole('button', { name: 'Go back to #FF0000' }).click()
    await expect(swatch).toContainText('#FF0000')
    await page.getByTestId('picker-square').focus()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('picker-square')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Custom colour' })).toBeVisible()

    await backToHome(page)
    expect((await savedItems(folder))[0]).toMatchObject({ color: '#FF0000' })
  } finally {
    await app.close()
  }
})

test('the picker starts from a built-in note colour and sets the new-note colour', async () => {
  await withProject([note('a', 0, 0)])
  let { app, page } = await launch()
  await openBoard(page)
  await page.locator('[data-item-id="a"]').click()
  await page.getByRole('button', { name: 'Custom colour' }).click()
  await expect(page.getByRole('textbox', { name: 'Custom colour HEX' })).toHaveValue('#F3E3A2')
  await page.getByRole('textbox', { name: 'Custom colour HEX' }).fill('#3E5872')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('note')).toHaveCSS('background-color', 'rgb(62, 88, 114)')
  await app.close()

  ;({ app, page } = await launch())
  try {
    await openBoard(page)
    await page.keyboard.press('n')
    await page.mouse.click(300, 700)
    await page.keyboard.type('Next')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('note').filter({ hasText: 'Next' })).toHaveCSS(
      'background-color',
      'rgb(62, 88, 114)'
    )
  } finally {
    await app.close()
  }
})

test('double-click a note or text to edit it; text hugs its words until given a width', async () => {
  const folder = await withProject([
    note('n', 0, 0),
    {
      id: 't',
      type: 'text',
      x: 0,
      y: 220,
      w: 320,
      h: 24,
      text: 'Short',
      style: 'body',
      autoWidth: true
    }
  ])
  const { app, page } = await launch()
  try {
    await openBoard(page)
    await page.keyboard.press('Control+1')

    await page.locator('[data-item-id="n"]').dblclick()
    await expect(page.getByRole('textbox', { name: 'Note text' })).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(' and more')
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-item-id="n"]')).toHaveText('n and more')

    const text = page.locator('[data-item-id="t"]')
    await text.dblclick()
    await expect(page.getByRole('textbox', { name: 'Text' })).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(' line')
    await page.keyboard.press('Escape')
    await expect(text).toHaveText('Short line')

    // The outline fits the words, not the old 320 px box.
    await text.click()
    const words = (await text.boundingBox())!
    expect(words.width).toBeLessThan(120)
    const outline = (await page.locator('.selection-outline').boundingBox())!
    expect(Math.abs(outline.width - (words.width + 8))).toBeLessThan(2)
    await expect(page.getByRole('radio', { name: 'Auto' })).toHaveAttribute('aria-checked', 'true')

    // Dragging a side handle gives it a fixed width, which it then wraps inside.
    const east = await centre(page, '[data-handle="e"]')
    await drag(page, east, { x: east.x + 100, y: east.y })
    await expect(page.getByRole('radio', { name: 'Fixed' })).toHaveAttribute('aria-checked', 'true')
    expect(Math.round((await text.boundingBox())!.width)).toBe(Math.round(words.width + 100))
    await page.getByRole('radio', { name: 'Auto' }).click()
    expect(Math.round((await text.boundingBox())!.width)).toBe(Math.round(words.width))

    await backToHome(page)
    const saved = await savedItems(folder)
    expect(saved[0]).toMatchObject({ text: 'n and more' })
    expect(saved[1]).toMatchObject({ text: 'Short line', autoWidth: true })
  } finally {
    await app.close()
  }
})

test('the colour picker closes when you click outside it', async () => {
  await withProject([{ id: 's', type: 'swatch', x: 0, y: 0, w: 72, h: 104, color: '#DE8A5E' }])
  const { app, page } = await launch()
  try {
    await openBoard(page)
    await page.locator('[data-item-id="s"] .swatch-block').click()
    const chip = page.getByRole('button', { name: 'Custom colour' })
    await chip.click()
    await expect(page.getByTestId('picker-square')).toBeVisible()
    await page.getByText('Colours', { exact: true }).click()
    await expect(page.getByTestId('picker-square')).toHaveCount(0)
    // The chip still opens and closes it.
    await chip.click()
    await expect(page.getByTestId('picker-square')).toBeVisible()
    await chip.click()
    await expect(page.getByTestId('picker-square')).toHaveCount(0)
    // A click on the board closes it too.
    await chip.click()
    await page.mouse.click(300, 700)
    await expect(page.getByTestId('picker-square')).toHaveCount(0)
  } finally {
    await app.close()
  }
})
