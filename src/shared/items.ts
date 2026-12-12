/**
 * Items on a board, as stored in project.json. Positions and sizes are in
 * board units (screen pixels at 100% zoom). The items array is also the
 * stacking order: later items are drawn on top.
 *
 * M2 brings the native items: note, text, swatch and frame. Items of other
 * types (from later milestones or a newer Troveboard) keep every field and
 * are drawn as a plain placeholder, so nothing is lost on save.
 */
import type { ProjectItem } from './project'

/** One of the four built-in note colours, or a custom one as #RRGGBB. */
export type NamedNoteColor = 'yellow' | 'pink' | 'blue' | 'green'
export type NoteColor = NamedNoteColor | string
export type TextStyle = 'title' | 'heading' | 'body'
export type TextAlign = 'left' | 'center' | 'right' | 'justify'

export const NOTE_COLORS: readonly NamedNoteColor[] = ['yellow', 'pink', 'blue', 'green']
export const TEXT_STYLES: readonly TextStyle[] = ['title', 'heading', 'body']
export const TEXT_ALIGNS: readonly TextAlign[] = ['left', 'center', 'right', 'justify']

export const isNamedNoteColor = (color: string): color is NamedNoteColor =>
  (NOTE_COLORS as readonly string[]).includes(color)

/**
 * Each text style's type: size in px, letter spacing in % of the size, line
 * height as a multiple of the size. A text item can override any of them.
 */
export const TEXT_STYLE_DEFAULTS: Record<
  TextStyle,
  { fontSize: number; letterSpacing: number; lineHeight: number }
> = {
  title: { fontSize: 30, letterSpacing: -2, lineHeight: 1.2 },
  heading: { fontSize: 19, letterSpacing: 0, lineHeight: 1.3 },
  body: { fontSize: 14, letterSpacing: 0, lineHeight: 1.5 }
}

/** Limits for the text inspector's number fields. */
export const TEXT_LIMITS = {
  fontSize: { min: 6, max: 400 },
  letterSpacing: { min: -20, max: 100 },
  lineHeight: { min: 0.5, max: 4 }
} as const

/** The swatch inspector's ready-made colours. They are content, not app colours. */
export const PRESET_SWATCHES: readonly string[] = [
  '#EDE3D4',
  '#CDB89C',
  '#F4C08C',
  '#DE8A5E',
  '#B5674A',
  '#8E7659',
  '#4A5A45',
  '#7F9C8A',
  '#9DB4C9',
  '#3E5872',
  '#7B61FF',
  '#C25B6E',
  '#2B2B2E'
]

type Box = { id: string; x: number; y: number; w: number; h: number }

/** Plain text on a coloured card; grows to fit its text (ItemTypes frame). */
export type NoteItem = Box & { type: 'note'; text: string; color: NoteColor }
/**
 * Free text in one of three styles. Its height follows its text. Size,
 * letter spacing and line height, when set, override the style's own.
 */
export type TextItem = Box & {
  type: 'text'
  text: string
  style: TextStyle
  fontSize?: number
  letterSpacing?: number
  lineHeight?: number
  align?: TextAlign
  /**
   * True: the box is as wide as its longest line and only wraps at line
   * breaks (`w` is then just the last measured width). Otherwise the text
   * wraps at `w`. New text starts auto; resizing its width fixes it (D-054).
   */
  autoWidth?: boolean
}
/** A colour sample with its hex code underneath. `color` is #RRGGBB. */
export type SwatchItem = Box & { type: 'swatch'; color: string }
/** A named area. Its name sits above it in small capitals. */
export type FrameItem = Box & { type: 'frame'; name: string }
/** Anything else: kept as found. */
export type OtherItem = Box & { type: string; [key: string]: unknown }

export type BoardItem = NoteItem | TextItem | SwatchItem | FrameItem | OtherItem

export const isNote = (item: BoardItem): item is NoteItem => item.type === 'note'
export const isText = (item: BoardItem): item is TextItem => item.type === 'text'
export const isSwatch = (item: BoardItem): item is SwatchItem => item.type === 'swatch'
export const isFrame = (item: BoardItem): item is FrameItem => item.type === 'frame'
export const isNative = (item: BoardItem): boolean =>
  isNote(item) || isText(item) || isSwatch(item) || isFrame(item)

/** Default sizes for new items, from the design frames. */
export const NEW_ITEM_SIZE: Record<'note' | 'text' | 'swatch' | 'frame', { w: number; h: number }> =
  {
    note: { w: 200, h: 160 },
    text: { w: 320, h: 24 },
    swatch: { w: 72, h: 104 },
    frame: { w: 480, h: 320 }
  }

/** Text gets wider by default for bigger styles, so a title fits on one line. */
export const TEXT_WIDTH: Record<TextStyle, number> = { title: 560, heading: 400, body: 320 }

export const DEFAULT_SWATCH = '#DE8A5E'
export const MIN_ITEM_SIZE = 16

const HEX = /^#[0-9a-f]{6}$/i

/** "#abc", "abc", "#AABBCC" → "#AABBCC"; anything else → null. */
export function normaliseHex(value: string): string | null {
  let hex = value.trim().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    hex = hex
      .split('')
      .map((c) => c + c)
      .join('')
  }
  hex = `#${hex.toUpperCase()}`
  return HEX.test(hex) ? hex : null
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** A number inside the limits, or undefined if missing or not a number. */
function optionalNumber(value: unknown, limits: { min: number; max: number }): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.min(limits.max, Math.max(limits.min, value))
}

/** A note colour as stored: a built-in name or a hex code. */
export function normaliseNoteColor(value: unknown): NoteColor | null {
  if (typeof value !== 'string') return null
  if (isNamedNoteColor(value)) return value
  return normaliseHex(value)
}

/**
 * Turn a stored item into a board item: fill in anything missing with a safe
 * default, and keep every field this build doesn't know about.
 */
export function normaliseItem(raw: ProjectItem): BoardItem {
  const base = {
    ...raw,
    x: finite(raw['x'], 0),
    y: finite(raw['y'], 0),
    w: Math.max(MIN_ITEM_SIZE, finite(raw['w'], 200)),
    h: Math.max(MIN_ITEM_SIZE, finite(raw['h'], 160))
  }
  switch (raw.type) {
    case 'note':
      return {
        ...base,
        type: 'note',
        text: typeof raw['text'] === 'string' ? raw['text'] : '',
        color: normaliseNoteColor(raw['color']) ?? 'yellow'
      }
    case 'text': {
      const text: TextItem = {
        ...base,
        type: 'text',
        text: typeof raw['text'] === 'string' ? raw['text'] : '',
        style: TEXT_STYLES.includes(raw['style'] as TextStyle)
          ? (raw['style'] as TextStyle)
          : 'body'
      }
      // Overrides that aren't valid are dropped, so the style's own value shows.
      for (const key of ['fontSize', 'letterSpacing', 'lineHeight'] as const) {
        const value = optionalNumber(raw[key], TEXT_LIMITS[key])
        if (value === undefined) delete text[key]
        else text[key] = value
      }
      if (TEXT_ALIGNS.includes(raw['align'] as TextAlign)) text.align = raw['align'] as TextAlign
      else delete text.align
      if (raw['autoWidth'] === true) text.autoWidth = true
      else delete text.autoWidth
      return text
    }
    case 'swatch':
      return {
        ...base,
        type: 'swatch',
        color: normaliseHex(String(raw['color'] ?? '')) ?? DEFAULT_SWATCH
      }
    case 'frame':
      return {
        ...base,
        type: 'frame',
        name: typeof raw['name'] === 'string' ? raw['name'] : 'Frame'
      }
    default:
      return base
  }
}

/** The type a text item is drawn in: its overrides, or its style's defaults. */
export function textType(item: TextItem): {
  fontSize: number
  letterSpacing: number
  lineHeight: number
  align: TextAlign
} {
  const base = TEXT_STYLE_DEFAULTS[item.style]
  return {
    fontSize: item.fontSize ?? base.fontSize,
    letterSpacing: item.letterSpacing ?? base.letterSpacing,
    lineHeight: item.lineHeight ?? base.lineHeight,
    align: item.align ?? 'left'
  }
}

/** True for a colour light enough to need dark text on it (custom note colours). */
export function isLightColor(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18
}

/** Colour values for the swatch inspector: "222 138 94" and "21° 67% 62%". */
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255]
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, Math.round(l * 100)]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)]
}

/** How many saved colours a project keeps; saving one more drops the oldest. */
export const MAX_SAVED_COLORS = 24

/** A project's saved colours, cleaned up: hex codes only, no repeats, at most the limit. */
export function cleanSavedColors(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const hexes = value.map((v) => (typeof v === 'string' ? normaliseHex(v) : null))
  return [...new Set(hexes.filter((h): h is string => h !== null))].slice(0, MAX_SAVED_COLORS)
}

/** [222, 138, 94] → "#DE8A5E". Values are rounded and kept within 0–255. */
export function rgbToHex(rgb: readonly [number, number, number]): string {
  return `#${rgb
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')
    .toUpperCase()}`
}

/**
 * Hue (0–360), saturation and brightness (0–100), the colour picker's own
 * terms (Photoshop's HSB).
 */
export function hsvToRgb([h, s, v]: readonly [number, number, number]): [number, number, number] {
  const sn = s / 100
  const vn = v / 100
  const k = (n: number): number => (n + h / 60) % 6
  const f = (n: number): number => vn - vn * sn * Math.max(0, Math.min(k(n), 4 - k(n), 1))
  return [f(5) * 255, f(3) * 255, f(1) * 255]
}

export function rgbToHsv([r, g, b]: readonly [number, number, number]): [number, number, number] {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255]
  const max = Math.max(rn, gn, bn)
  const d = max - Math.min(rn, gn, bn)
  let h = 0
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
  }
  return [(h * 60 + 360) % 360, max === 0 ? 0 : (d / max) * 100, max * 100]
}
