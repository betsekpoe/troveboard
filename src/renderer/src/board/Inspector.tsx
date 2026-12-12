import { useRef, useState } from 'react'
import { useStore } from 'zustand'
import {
  NOTE_COLORS,
  TEXT_STYLES,
  hexToRgb,
  isFrame,
  isNote,
  isSwatch,
  isText,
  normaliseHex,
  rgbToHsl,
  type BoardItem
} from '@shared/items'
import { CloseIcon } from '../components/Icons'
import { updateItem, type BoardStore } from './store'

const COLOR_NAMES = { yellow: 'Yellow', pink: 'Pink', blue: 'Blue', green: 'Green' } as const
const STYLE_NAMES = { title: 'Title', heading: 'Heading', body: 'Body' } as const

interface InspectorProps {
  store: BoardStore
  onCopied: (value: string) => void
}

/**
 * The right-hand panel for one selected note, text, swatch or frame
 * (InspectorVariants frame). Tags, "items inside" and frame export come with M5.
 * Closing it hides it until the selection changes.
 */
export function Inspector({ store, onCopied }: InspectorProps): React.JSX.Element | null {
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
      <Panel key={item.id} item={item} store={store} onCopied={onCopied} />
    </aside>
  )
}

function Panel({
  item,
  store,
  onCopied
}: {
  item: BoardItem
  store: BoardStore
  onCopied: (value: string) => void
}): React.JSX.Element | null {
  if (isNote(item)) {
    return (
      <div>
        <div className="inspector-label">Colour</div>
        <div className="color-chips" role="radiogroup" aria-label="Note colour">
          {NOTE_COLORS.map((color) => (
            <button
              key={color}
              role="radio"
              aria-checked={item.color === color}
              aria-label={COLOR_NAMES[color]}
              className={`color-chip note-${color}`}
              onClick={() => updateItem(store, item.id, { color }, 'change note colour')}
            />
          ))}
        </div>
      </div>
    )
  }

  if (isText(item)) {
    return (
      <div>
        <div className="inspector-label">Style</div>
        <div className="segmented wide" role="radiogroup" aria-label="Text style">
          {TEXT_STYLES.map((style) => (
            <button
              key={style}
              role="radio"
              aria-checked={item.style === style}
              className={item.style === style ? 'segment active' : 'segment'}
              onClick={() => updateItem(store, item.id, { style }, 'change text style')}
            >
              {STYLE_NAMES[style]}
            </button>
          ))}
        </div>
      </div>
    )
  }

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
            <button className="copy-button" onClick={() => copy(item.color)}>
              Copy
            </button>
          </div>
          <ValueRow name="RGB" value={rgb.join(' ')} onCopy={copy} />
          <ValueRow name="HSL" value={`${h}° ${s}% ${l}%`} onCopy={copy} />
        </div>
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
            return clean !== ''
          }}
        />
      </div>
    )
  }

  return null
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
          return hex !== null
        }}
      />
    </label>
  )
}

/**
 * A text field that applies its value on Enter or blur. `onCommit` returns
 * false for a value it refused, and the field goes back to the current value.
 */
function CommitField({
  value,
  label,
  className,
  maxLength,
  onCommit
}: {
  value: string
  label: string
  className: string
  maxLength: number
  onCommit: (text: string) => boolean
}): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  // Esc drops the draft, and the blur that follows must not apply it.
  const dropped = useRef(false)
  const commit = (): void => {
    const text = dropped.current ? null : draft
    dropped.current = false
    setDraft(null)
    if (text !== null) onCommit(text)
  }
  return (
    <input
      className={className}
      aria-label={label}
      value={draft ?? value}
      maxLength={maxLength}
      spellCheck={false}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          e.nativeEvent.stopImmediatePropagation()
          dropped.current = true
          e.currentTarget.blur()
        }
      }}
    />
  )
}
