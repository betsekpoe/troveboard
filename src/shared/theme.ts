/** Canvas colours from docs 04-visual-direction (D-007, D-008). */
export const canvasColor = {
  dark: '#0E0F11',
  light: '#EDEDED'
} as const

/**
 * The colour Electron paints the window with before the page loads, so the
 * window never flashes white on a dark system (or dark on a light one).
 */
export function windowBackground(prefersDark: boolean): string {
  return prefersDark ? canvasColor.dark : canvasColor.light
}
