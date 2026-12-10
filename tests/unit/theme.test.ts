import { describe, expect, it } from 'vitest'
import { canvasColor, windowBackground } from '@shared/theme'

describe('windowBackground', () => {
  it('uses the dark canvas colour on a dark system', () => {
    expect(windowBackground(true)).toBe(canvasColor.dark)
  })

  it('uses the light canvas colour on a light system', () => {
    expect(windowBackground(false)).toBe(canvasColor.light)
  })
})
