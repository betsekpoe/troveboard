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

export type NoteColor = 'yellow' | 'pink' | 'blue' | 'green'
export type TextStyle = 'title' | 'heading' | 'body'

export const NOTE_COLORS: readonly NoteColor[] = ['yellow', 'pink', 'blue', 'green']
export const TEXT_STYLES: readonly TextStyle[] = ['title', 'heading', 'body']

type Box = { id: string; x: number; y: number; w: number; h: number }

/** Plain text on a coloured card; grows to fit its text (ItemTypes frame). */
export type NoteItem = Box & { type: 'note'; text: string; color: NoteColor }
/** Free text in one of three styles. Its height follows its text. */
export type TextItem = Box & { type: 'text'; text: string; style: TextStyle }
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
        color: NOTE_COLORS.includes(raw['color'] as NoteColor)
          ? (raw['color'] as NoteColor)
          : 'yellow'
      }
    case 'text':
      return {
        ...base,
        type: 'text',
        text: typeof raw['text'] === 'string' ? raw['text'] : '',
        style: TEXT_STYLES.includes(raw['style'] as TextStyle)
          ? (raw['style'] as TextStyle)
          : 'body'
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
