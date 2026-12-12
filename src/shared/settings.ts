/** Per-PC preferences, kept in the app's own data folder (not in the library). */
import { normaliseHex, normaliseNoteColor, type NoteColor } from './items'

export type ThemeSetting = 'system' | 'light' | 'dark'
/** What happens when files from this PC are added (D-024). Used from M3. */
export type AddFilesSetting = 'ask' | 'copy' | 'link'
/** How Home orders projects. Each has a natural direction; `homeSortReversed` flips it. */
export type HomeSort = 'recent' | 'name' | 'size'

export interface Settings {
  /** The library folder, or null before first run is finished. */
  libraryPath: string | null
  theme: ThemeSetting
  addFiles: AddFilesSetting
  /** Snap to items and grid. Used from M5. */
  snapping: boolean
  homeSort: HomeSort
  homeSortReversed: boolean
  /** Colours the user saved from a swatch or note, newest first. Shared by every project. */
  savedColors: string[]
  /** The colour new notes get: the one last picked for a note. */
  noteColor: NoteColor
}

/** How many saved colours are kept; saving one more drops the oldest. */
export const MAX_SAVED_COLORS = 24

export const DEFAULT_SETTINGS: Settings = {
  libraryPath: null,
  theme: 'system',
  addFiles: 'ask',
  snapping: true,
  homeSort: 'recent',
  homeSortReversed: false,
  savedColors: [],
  noteColor: 'yellow'
}

function cleanColors(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  const hexes = value.map((v) => (typeof v === 'string' ? normaliseHex(v) : null))
  return [...new Set(hexes.filter((h): h is string => h !== null))].slice(0, MAX_SAVED_COLORS)
}

/** The parts of Settings the window may change directly. The library folder has its own checks. */
export type SettingsChange = Partial<Omit<Settings, 'libraryPath'>>

const THEMES: readonly ThemeSetting[] = ['system', 'light', 'dark']
const ADD_FILES: readonly AddFilesSetting[] = ['ask', 'copy', 'link']
const HOME_SORTS: readonly HomeSort[] = ['recent', 'name', 'size']

/** Read settings leniently: anything missing or invalid falls back to its default. */
export function parseSettings(raw: unknown): Settings {
  const s = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  return {
    libraryPath:
      typeof s['libraryPath'] === 'string' && s['libraryPath'] !== '' ? s['libraryPath'] : null,
    theme: THEMES.includes(s['theme'] as ThemeSetting)
      ? (s['theme'] as ThemeSetting)
      : DEFAULT_SETTINGS.theme,
    addFiles: ADD_FILES.includes(s['addFiles'] as AddFilesSetting)
      ? (s['addFiles'] as AddFilesSetting)
      : DEFAULT_SETTINGS.addFiles,
    snapping: typeof s['snapping'] === 'boolean' ? s['snapping'] : DEFAULT_SETTINGS.snapping,
    homeSort: HOME_SORTS.includes(s['homeSort'] as HomeSort)
      ? (s['homeSort'] as HomeSort)
      : DEFAULT_SETTINGS.homeSort,
    homeSortReversed:
      typeof s['homeSortReversed'] === 'boolean'
        ? s['homeSortReversed']
        : DEFAULT_SETTINGS.homeSortReversed,
    savedColors: cleanColors(s['savedColors']) ?? DEFAULT_SETTINGS.savedColors,
    noteColor: normaliseNoteColor(s['noteColor']) ?? DEFAULT_SETTINGS.noteColor
  }
}

/** Keep only valid changes, so the window can't store junk. */
export function cleanSettingsChange(change: unknown): SettingsChange {
  const c = (typeof change === 'object' && change !== null ? change : {}) as Record<string, unknown>
  const clean: SettingsChange = {}
  if (THEMES.includes(c['theme'] as ThemeSetting)) clean.theme = c['theme'] as ThemeSetting
  if (ADD_FILES.includes(c['addFiles'] as AddFilesSetting)) {
    clean.addFiles = c['addFiles'] as AddFilesSetting
  }
  if (typeof c['snapping'] === 'boolean') clean.snapping = c['snapping']
  if (HOME_SORTS.includes(c['homeSort'] as HomeSort)) clean.homeSort = c['homeSort'] as HomeSort
  if (typeof c['homeSortReversed'] === 'boolean') clean.homeSortReversed = c['homeSortReversed']
  const saved = cleanColors(c['savedColors'])
  if (saved) clean.savedColors = saved
  const noteColor = normaliseNoteColor(c['noteColor'])
  if (noteColor) clean.noteColor = noteColor
  return clean
}
