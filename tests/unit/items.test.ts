import { describe, expect, it } from 'vitest'
import { hexToRgb, normaliseHex, normaliseItem, rgbToHsl } from '@shared/items'

describe('items from project.json', () => {
  it('fills in missing fields with safe defaults', () => {
    expect(normaliseItem({ id: 'a', type: 'note' })).toEqual({
      id: 'a',
      type: 'note',
      x: 0,
      y: 0,
      w: 200,
      h: 160,
      text: '',
      color: 'yellow'
    })
    expect(normaliseItem({ id: 'b', type: 'text', style: 'shouty', text: 5 })).toMatchObject({
      style: 'body',
      text: ''
    })
    expect(normaliseItem({ id: 'c', type: 'swatch', color: 'abc' })).toMatchObject({
      color: '#AABBCC'
    })
    expect(normaliseItem({ id: 'd', type: 'swatch', color: 'nope' })).toMatchObject({
      color: '#DE8A5E'
    })
  })

  it('refuses bad numbers and tiny sizes', () => {
    expect(
      normaliseItem({ id: 'a', type: 'frame', x: 'left', y: Infinity, w: 2, h: -5, name: 'Refs' })
    ).toMatchObject({ x: 0, y: 0, w: 16, h: 16, name: 'Refs' })
  })

  it('keeps fields and item types it does not know', () => {
    const future = { id: 'x', type: 'image', x: 1, y: 2, w: 30, h: 40, file: 'media/a.png' }
    expect(normaliseItem(future)).toEqual(future)
    expect(normaliseItem({ id: 'n', type: 'note', tags: ['warm'] })).toMatchObject({
      tags: ['warm']
    })
  })
})

describe('colours', () => {
  it('cleans up hex codes', () => {
    expect(normaliseHex('#de8a5e')).toBe('#DE8A5E')
    expect(normaliseHex(' fff ')).toBe('#FFFFFF')
    expect(normaliseHex('#12345')).toBeNull()
    expect(normaliseHex('red')).toBeNull()
  })

  it('converts to RGB and HSL as the swatch inspector shows them', () => {
    expect(hexToRgb('#DE8A5E')).toEqual([222, 138, 94])
    expect(rgbToHsl([222, 138, 94])).toEqual([21, 66, 62]) // The design frame rounds it to 67%; it is 65.98%.
    expect(rgbToHsl([128, 128, 128])).toEqual([0, 0, 50])
  })
})
