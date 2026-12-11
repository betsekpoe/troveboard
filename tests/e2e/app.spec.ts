import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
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
