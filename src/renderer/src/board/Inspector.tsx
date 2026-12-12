import { useState } from 'react'
import { useStore } from 'zustand'
import {
  DEFAULT_SWATCH,
  NOTE_COLORS,
  PRESET_SWATCHES,
  TEXT_ALIGNS,
  TEXT_LIMITS,
  TEXT_STYLES,
  hexToRgb,
  isFrame,
  isNamedNoteColor,
  isNote,
  isSwatch,
  isText,
  normaliseHex,
  rgbToHsl,
  textType,
  type BoardItem,
  type NoteColor,
  type TextItem
} from '@shared/items'
import type { SettingsChange } from '@shared/settings'
import { AlignIcon, CloseIcon, PipetteIcon, PlusIcon } from '../components/Icons'
import { ColorPicker } from './ColorPicker'
import { CommitField, NumberField } from './fields'
import {
  beginGesture,
  commit,
  endGesture,
  removeSavedColor,
  replaceItems,
  saveColor,
  updateItem,
  updateLive,
  type BoardStore
} from './store'

const COLOR_NAMES = { yellow: 'Yellow', pink: 'Pink', blue: 'Blue', green: 'Green' } as const
const STYLE_NAMES = { title: 'Title', heading: 'Heading', body: 'Body' } as const
const ALIGN_NAMES = {
  left: 'Align left',
  center: 'Align centre',
  right: 'Align right',
  justify: 'Justify'
} as const

interface InspectorProps {
  store: BoardStore
  onCopied: (value: string) => void
  onSettings: (change: SettingsChange) => void
}

/**
 * The right-hand panel for one selected note, text, swatch or frame
 * (InspectorVariants frame). Tags, "items inside" and frame export come with M5.
 * Closing it hides it until the selection changes.
 */
export function Inspector({
  store,
  onCopied,
  onSettings
}: InspectorProps): React.JSX.Element | null {
  const item = useStore(store, (s) =>
    s.selection.length === 1 && !s.tool ? s.items.find((i) => i.id === s.selection[0]) : undefined
  )
  const [closedFor, setClosedFor] = useState<string | null>(null)
  if (!item || closedFor === item.id) return null
  if (!isNote(item) && !isText(item) && !isSwatch(item) && !isFrame(item)) return null

  return (
    <aside className="inspector" aria-label="Inspector">
      <div className="inspector-head">
        <span className="label">{item.type.toUpperCase()}</span>
        <button
          className="icon-button small"
          aria-label="Close inspector"
          onClick={() => setClosedFor(item.id)}
        >
          <CloseIcon />
        </button>
      </div>
      {/* Keyed by id so a field never carries a half-typed value to another item. */}
      <Panel key={item.id} item={item} store={store} onCopied={onCopied} onSettings={onSettings} />
    </aside>
  )
}

interface PanelProps extends InspectorProps {
  item: BoardItem
}

function Panel({ item, store, onCopied, onSettings }: PanelProps): React.JSX.Element | null {
  /** Colour changes from dragging in the picker show live, and undo as one step when the drag ends. */
  const preview = (color: string): void => {
    const state = store.getState()
    const current = state.items.find((i) => i.id === item.id)
    if (!current || (current as { color?: unknown }).color === color) return
    if (!state.gestureStart) beginGesture(store)
    updateLive(store, replaceItems(state.items, new Map([[item.id, { ...current, color }]])))
  }

  const savedColors = useStore(store, (s) => s.savedColors)
  const save = (hex: string): void => saveColor(store, hex)
  const remove = (hex: string): void => removeSavedColor(store, hex)

  if (isNote(item)) {
    // The colour picked last becomes the colour for new notes.
    const pick = (color: NoteColor): void => {
      updateItem(store, item.id, { color }, 'change note colour')
      onSettings({ noteColor: color })
    }
    return (
      <ColorSection
        label="Colour"
        groupLabel="Note colour"
        current={item.color}
        presets={NOTE_COLORS.map((name) => ({ value: name, name: COLOR_NAMES[name] }))}
        presetClass={(value) => `note-${value}`}
        savedColors={savedColors}
        onPick={pick}
        onPreview={preview}
        onPreviewEnd={() => {
          endGesture(store, 'change note colour')
          const now = store.getState().items.find((i) => i.id === item.id)
          if (now && isNote(now)) onSettings({ noteColor: now.color })
        }}
        onSave={save}
        onRemove={remove}
      />
    )
  }

  if (isText(item)) return <TextPanel item={item} store={store} />

  if (isSwatch(item)) {
    const rgb = hexToRgb(item.color)
    const [h, s, l] = rgbToHsl(rgb)
    const copy = (value: string): void => {
      void navigator.clipboard.writeText(value).then(() => onCopied(value))
    }
    return (
      <>
        <div className="inspector-swatch" style={{ background: item.color }} />
        <div className="color-values">
          <div className="color-row">
            <HexField
              value={item.color}
              onChange={(color) => updateItem(store, item.id, { color }, 'change swatch colour')}
            />
            <button className="copy-button" aria-label="Copy HEX" onClick={() => copy(item.color)}>
              Copy
            </button>
          </div>
          <ValueRow name="RGB" value={rgb.join(' ')} onCopy={copy} />
          <ValueRow name="HSL" value={`${h}° ${s}% ${l}%`} onCopy={copy} />
        </div>
        <ColorSection
          label="Colours"
          groupLabel="Swatch colour"
          current={item.color}
          presets={PRESET_SWATCHES.map((hex) => ({ value: hex, name: hex }))}
          savedColors={savedColors}
          onPick={(color) => updateItem(store, item.id, { color }, 'change swatch colour')}
          onPreview={preview}
          onPreviewEnd={() => endGesture(store, 'change swatch colour')}
          onSave={save}
          onRemove={remove}
        />
      </>
    )
  }

  if (isFrame(item)) {
    return (
      <div>
        <div className="inspector-label">Name</div>
        <CommitField
          className="inspector-field"
          label="Frame name"
          value={item.name}
          maxLength={80}
          onCommit={(name) => {
            const clean = name.trim()
            if (clean) updateItem(store, item.id, { name: clean }, 'rename frame')
          }}
        />
      </div>
    )
  }

  return null
}

/* --- Text ------------------------------------------------------------------ */

function TextPanel({ item, store }: { item: TextItem; store: BoardStore }): React.JSX.Element {
  const type = textType(item)

  // Picking a style starts over from that style's own size, spacing and line height.
  const pickStyle = (style: TextItem['style']): void => {
    const { items } = store.getState()
    const next: TextItem = { ...item, style }
    delete next.fontSize
    delete next.letterSpacing
    delete next.lineHeight
    commit(store, 'change text style', replaceItems(items, new Map([[item.id, next]])))
  }

  // Auto: the box hugs its longest line. Fixed: it keeps today's width and wraps inside it.
  const setWidth = (auto: boolean): void => {
    if (auto === (item.autoWidth === true)) return
    const { items, measured } = store.getState()
    const next: TextItem = auto
      ? { ...item, autoWidth: true }
      : { ...item, w: measured[item.id]?.w ?? item.w }
    if (!auto) delete next.autoWidth
    commit(store, 'change text width', replaceItems(items, new Map([[item.id, next]])))
  }

  return (
    <>
      <div>
        <div className="inspector-label">Style</div>
        <div className="segmented wide" role="radiogroup" aria-label="Text style">
          {TEXT_STYLES.map((style) => (
            <button
              key={style}
              role="radio"
              aria-checked={item.style === style}
              className={item.style === style ? 'segment active' : 'segment'}
              onClick={() => pickStyle(style)}
            >
              {STYLE_NAMES[style]}
            </button>
          ))}
        </div>
      </div>
      <div className="number-fields">
        <NumberField
          label="Size"
          value={type.fontSize}
          step={1}
          limits={TEXT_LIMITS.fontSize}
          unit="px"
          onChange={(fontSize) => updateItem(store, item.id, { fontSize }, 'change text size')}
        />
        <NumberField
          label="Letter spacing"
          value={type.letterSpacing}
          step={0.5}
          limits={TEXT_LIMITS.letterSpacing}
          unit="%"
          onChange={(letterSpacing) =>
            updateItem(store, item.id, { letterSpacing }, 'change letter spacing')
          }
        />
        <NumberField
          label="Line height"
          value={type.lineHeight}
          step={0.05}
          limits={TEXT_LIMITS.lineHeight}
          onChange={(lineHeight) =>
            updateItem(store, item.id, { lineHeight }, 'change line height')
          }
        />
      </div>
      <div>
        <div className="inspector-label">Width</div>
        <div className="segmented wide" role="radiogroup" aria-label="Width">
          <button
            role="radio"
            aria-checked={item.autoWidth === true}
            className={item.autoWidth ? 'segment active' : 'segment'}
            title="As wide as the longest line"
            onClick={() => setWidth(true)}
          >
            Auto
          </button>
          <button
            role="radio"
            aria-checked={item.autoWidth !== true}
            className={item.autoWidth ? 'segment' : 'segment active'}
            title="Wraps inside a set width (drag a side handle to change it)"
            onClick={() => setWidth(false)}
          >
            Fixed
          </button>
        </div>
      </div>
      <div>
        <div className="inspector-label">Alignment</div>
        <div className="segmented wide" role="radiogroup" aria-label="Alignment">
          {TEXT_ALIGNS.map((align) => (
            <button
              key={align}
              role="radio"
              aria-checked={type.align === align}
              aria-label={ALIGN_NAMES[align]}
              title={ALIGN_NAMES[align]}
              className={type.align === align ? 'segment active' : 'segment'}
              onClick={() => updateItem(store, item.id, { align }, 'change alignment')}
            >
              <AlignIcon align={align} />
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

/* --- Colours ---------------------------------------------------------------- */

interface ColorSectionProps {
  label: string
  groupLabel: string
  current: string
  presets: { value: string; name: string }[]
  /** Built-in note colours are drawn by class; everything else by its hex. */
  presetClass?: (value: string) => string
  savedColors: string[]
  onPick: (color: string) => void
  onPreview: (color: string) => void
  onPreviewEnd: () => void
  onSave: (color: string) => void
  onRemove: (color: string) => void
}

/**
 * Ready-made colours, a custom colour picker, and "Project colours": colours
 * the user saved in this project, kept in its project.json (D-054).
 */
function ColorSection({
  label,
  groupLabel,
  current,
  presets,
  presetClass,
  savedColors,
  onPick,
  onPreview,
  onPreviewEnd,
  onSave,
  onRemove
}: ColorSectionProps): React.JSX.Element {
  const customHex = isNamedNoteColor(current) ? null : current
  const saved = customHex !== null && savedColors.includes(customHex)
  const [picking, setPicking] = useState(false)
  return (
    <>
      <div>
        <div className="inspector-label">{label}</div>
        <div className="color-chips" role="radiogroup" aria-label={groupLabel}>
          {presets.map(({ value, name }) => (
            <button
              key={value}
              role="radio"
              aria-checked={current === value}
              aria-label={name}
              title={name}
              className={`color-chip ${presetClass?.(value) ?? ''}`}
              style={presetClass ? undefined : { background: value }}
              onClick={() => onPick(value)}
            />
          ))}
          <button
            className={picking ? 'color-chip custom-chip active' : 'color-chip custom-chip'}
            aria-label="Custom colour"
            aria-expanded={picking}
            data-picker-toggle
            title="Custom colour"
            onClick={() => setPicking((p) => !p)}
          >
            <PipetteIcon />
          </button>
        </div>
      </div>
      {picking && (
        <ColorPicker
          value={customHex ?? noteColorHex(current)}
          onPreview={onPreview}
          onPreviewEnd={onPreviewEnd}
          onPick={onPick}
          onClose={() => setPicking(false)}
        />
      )}
      <div>
        <div className="inspector-label-row">
          <span className="inspector-label">Project colours</span>
          <button
            className="text-button"
            disabled={customHex === null || saved}
            title={customHex === null ? 'Pick a custom colour to save it' : undefined}
            onClick={() => customHex && onSave(customHex)}
          >
            <PlusIcon size={12} />
            Save colour
          </button>
        </div>
        {savedColors.length === 0 ? (
          <div className="inspector-hint"></div>
        ) : (
          <div className="color-chips" role="radiogroup" aria-label="Project colours">
            {savedColors.map((hex) => (
              <span key={hex} className="saved-chip">
                <button
                  role="radio"
                  aria-checked={current === hex}
                  aria-label={hex}
                  title={hex}
                  className="color-chip"
                  style={{ background: hex }}
                  onClick={() => onPick(hex)}
                />
                <button
                  className="saved-chip-remove"
                  aria-label={`Remove ${hex} from project colours`}
                  title="Remove"
                  onClick={() => onRemove(hex)}
                >
                  <CloseIcon size={10} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

/** A built-in note colour's hex, from the design tokens, so the picker can start from it. */
function noteColorHex(name: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--tb-note-${name}`)
  return normaliseHex(value) ?? DEFAULT_SWATCH
}

function ValueRow({
  name,
  value,
  onCopy
}: {
  name: string
  value: string
  onCopy: (value: string) => void
}): React.JSX.Element {
  return (
    <div className="color-row">
      <span className="mono color-value">
        <span className="color-value-name">{name}</span>
        {value}
      </span>
      <button className="copy-button" aria-label={`Copy ${name}`} onClick={() => onCopy(value)}>
        Copy
      </button>
    </div>
  )
}

/** The swatch's hex code, editable: Enter or clicking away applies it, Esc puts it back. */
function HexField({
  value,
  onChange
}: {
  value: string
  onChange: (hex: string) => void
}): React.JSX.Element {
  return (
    <label className="mono color-value">
      <span className="color-value-name">HEX</span>
      <CommitField
        className="hex-field"
        label="Hex colour"
        value={value}
        maxLength={7}
        onCommit={(text) => {
          const hex = normaliseHex(text)
          if (hex && hex !== value) onChange(hex)
        }}
      />
    </label>
  )
}
