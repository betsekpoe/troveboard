import { describe, expect, it } from 'vitest'
import {
  MAX_SAVED_COLORS,
  cleanSavedColors,
  hexToRgb,
  hsvToRgb,
  isLightColor,
  normaliseHex,
  normaliseItem,
  rgbToHex,
  rgbToHsl,
  rgbToHsv,
  textType,
  type TextItem
} from '@shared/items'
import { cleanSettingsChange, parseSettings } from '@shared/settings'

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

describe('text type and custom colours', () => {
  it('keeps valid text overrides, clamps them, and drops junk', () => {
    expect(
      normaliseItem({
        id: 't',
        type: 'text',
        style: 'heading',
        fontSize: 9999,
        letterSpacing: 'wide',
        lineHeight: 1.4,
        align: 'center'
      })
    ).toMatchObject({ fontSize: 400, lineHeight: 1.4, align: 'center' })
    const plain = normaliseItem({ id: 't', type: 'text', align: 'diagonal', letterSpacing: 'x' })
    expect(plain).not.toHaveProperty('align')
    expect(plain).not.toHaveProperty('letterSpacing')
    expect(plain).not.toHaveProperty('autoWidth')
    expect(normaliseItem({ id: 't', type: 'text', autoWidth: true })).toMatchObject({
      autoWidth: true
    })
  })

  it('falls back to the style for anything not set', () => {
    const item = normaliseItem({ id: 't', type: 'text', style: 'title', lineHeight: 2 })
    expect(textType(item as TextItem)).toEqual({
      fontSize: 30,
      letterSpacing: -2,
      lineHeight: 2,
      align: 'left'
    })
  })

  it('keeps custom note colours as hex, and picks readable text for them', () => {
    expect(normaliseItem({ id: 'n', type: 'note', color: '#1e3350' })).toMatchObject({
      color: '#1E3350'
    })
    expect(normaliseItem({ id: 'n', type: 'note', color: 'teal' })).toMatchObject({
      color: 'yellow'
    })
    expect(isLightColor('#F3E3A2')).toBe(true)
    expect(isLightColor('#1E3350')).toBe(false)
  })
})

describe('saved colours and the note colour setting', () => {
  it('keeps saved colours clean, unique and capped', () => {
    const many = Array.from({ length: 40 }, (_, i) => `#${i.toString(16).padStart(6, '0')}`)
    const saved = cleanSavedColors(['#abc', '#AABBCC', 'red', 5, ...many])
    expect(saved[0]).toBe('#AABBCC')
    expect(saved).toHaveLength(MAX_SAVED_COLORS)
    expect(cleanSavedColors('nope')).toEqual([])
    expect(cleanSavedColors(undefined)).toEqual([])
  })

  it('keeps the note colour per PC', () => {
    expect(parseSettings({ noteColor: 'pink' }).noteColor).toBe('pink')
    expect(parseSettings({ noteColor: 'nope' }).noteColor).toBe('yellow')
    expect(cleanSettingsChange({ noteColor: '#123456', savedColors: ['#FFFFFF'] })).toEqual({
      noteColor: '#123456'
    })
  })
})

describe('colour picker maths', () => {
  it('goes from hex to HSB and back without drifting', () => {
    for (const hex of ['#DE8A5E', '#4A5A45', '#000000', '#FFFFFF', '#7B61FF', '#3E5872']) {
      expect(rgbToHex(hsvToRgb(rgbToHsv(hexToRgb(hex))))).toBe(hex)
    }
  })

  it('knows the corners of the picker square', () => {
    expect(rgbToHex(hsvToRgb([0, 100, 100]))).toBe('#FF0000')
    expect(rgbToHex(hsvToRgb([120, 100, 100]))).toBe('#00FF00')
    expect(rgbToHex(hsvToRgb([240, 0, 100]))).toBe('#FFFFFF')
    expect(rgbToHex(hsvToRgb([240, 100, 0]))).toBe('#000000')
    expect(rgbToHsv([255, 0, 0])).toEqual([0, 100, 100])
  })
})
