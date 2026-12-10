import { _electron as electron, expect, test } from '@playwright/test'

for (const theme of ['dark', 'light'] as const) {
  test(`opens a blank dot-grid canvas in the ${theme} theme`, async () => {
    const app = await electron.launch({ args: ['.'] })
    try {
      const page = await app.firstWindow()
      await page.emulateMedia({ colorScheme: theme })

      await expect(page).toHaveTitle('Troveboard')
      const canvas = page.getByTestId('canvas')
      await expect(canvas).toBeVisible()

      const style = await canvas.evaluate((el) => {
        const s = getComputedStyle(el)
        return { bg: s.backgroundColor, image: s.backgroundImage }
      })
      expect(style.bg).toBe(theme === 'dark' ? 'rgb(14, 15, 17)' : 'rgb(237, 237, 237)')
      expect(style.image).toContain('radial-gradient')

      // The bridge works and the window can't reach Node directly.
      const info = await page.evaluate(() => window.troveboard.getAppInfo())
      expect(info.name).toBe('Troveboard')
      expect(await page.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe(
        'undefined'
      )
    } finally {
      await app.close()
    }
  })
}
