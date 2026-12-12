import { memo, useLayoutEffect, useRef, useState } from 'react'
import {
  isFrame,
  isLightColor,
  isNamedNoteColor,
  isNote,
  isSwatch,
  isText,
  textType,
  type BoardItem,
  type NoteItem,
  type TextItem
} from '@shared/items'
import { finishEditing, type BoardStore } from './store'

interface ItemViewProps {
  item: BoardItem
  editing: boolean
  store: BoardStore
}

/**
 * One item on the board, in board units (the layer around it does the panning
 * and zooming). Memoised: it only redraws when its own item changes.
 */
export const ItemView = memo(function ItemView({ item, editing, store }: ItemViewProps) {
  const ref = useRef<HTMLDivElement>(null)
  const grows = isNote(item) || isText(item)

  // Notes and text grow with their words; tell the board how big they really are.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !grows) return
    const report = (): void => {
      const size = { w: el.offsetWidth, h: el.offsetHeight }
      const known = store.getState().measured[item.id]
      if (known?.w !== size.w || known?.h !== size.h) {
        store.setState((s) => ({ measured: { ...s.measured, [item.id]: size } }))
      }
    }
    report()
    const observer = new ResizeObserver(report)
    observer.observe(el)
    return () => observer.disconnect()
  }, [grows, item.id, store])

  const position: React.CSSProperties = { left: item.x, top: item.y, width: item.w }

  if (isNote(item)) {
    return (
      <div
        ref={ref}
        className={`item note ${noteColorClass(item)}`}
        style={{
          ...position,
          minHeight: item.h,
          ...(isNamedNoteColor(item.color) ? {} : { background: item.color })
        }}
        data-item-id={item.id}
        data-testid="note"
      >
        {editing ? (
          <TextEditor
            className="note-editor"
            value={item.text}
            label="Note text"
            onDone={(text) => finishEditing(store, item.id, { patch: { text } })}
          />
        ) : (
          item.text
        )}
      </div>
    )
  }

  if (isText(item)) {
    return (
      <div
        ref={ref}
        className={`item text text-${item.style}${item.autoWidth ? ' text-auto' : ''}`}
        style={{
          ...position,
          // An automatic width follows the longest line.
          ...(item.autoWidth ? { width: 'max-content' } : {}),
          ...textStyleOf(item)
        }}
        data-item-id={item.id}
        data-testid="text"
      >
        {editing ? (
          <TextEditor
            className="text-editor"
            value={item.text}
            label="Text"
            placeholder="Type something"
            onDone={(text) =>
              finishEditing(
                store,
                item.id,
                text.trim() === ''
                  ? { remove: true }
                  : {
                      patch: {
                        text,
                        h: ref.current?.offsetHeight ?? item.h,
                        // Keep the stored width close to what's drawn, for drawing before it's measured.
                        ...(item.autoWidth ? { w: ref.current?.offsetWidth ?? item.w } : {})
                      }
                    }
              )
            }
          />
        ) : (
          item.text
        )}
      </div>
    )
  }

  if (isSwatch(item)) {
    return (
      <div
        className="item swatch"
        style={{ ...position, height: item.h }}
        data-item-id={item.id}
        data-testid="swatch"
      >
        <div className="swatch-block" style={{ background: item.color }} />
        <div className="swatch-hex" data-copy={item.color} title="Click to copy">
          {item.color}
        </div>
      </div>
    )
  }

  if (isFrame(item)) {
    return (
      <div
        className="item frame"
        style={{ ...position, height: item.h }}
        data-item-id={item.id}
        data-testid="frame"
      >
        <div className="frame-label">
          {editing ? (
            <NameEditor
              value={item.name}
              onDone={(name) =>
                finishEditing(store, item.id, { patch: { name: name.trim() || item.name } })
              }
            />
          ) : (
            item.name
          )}
        </div>
      </div>
    )
  }

  // An item from a later milestone or a newer Troveboard: kept, shown plainly.
  return (
    <div className="item unknown" style={{ ...position, height: item.h }} data-item-id={item.id}>
      <span className="label">{item.type}</span>
    </div>
  )
})

/** A built-in colour has its own class; a custom one picks dark or light text to stay readable. */
function noteColorClass(item: NoteItem): string {
  if (isNamedNoteColor(item.color)) return `note-${item.color}`
  return isLightColor(item.color) ? 'note-custom-light' : 'note-custom-dark'
}

/** A text item's own size, spacing, line height and alignment. */
function textStyleOf(item: TextItem): React.CSSProperties {
  const type = textType(item)
  return {
    fontSize: type.fontSize,
    letterSpacing: `${type.letterSpacing / 100}em`,
    lineHeight: type.lineHeight,
    textAlign: type.align
  }
}

interface TextEditorProps {
  value: string
  label: string
  className: string
  placeholder?: string
  onDone: (text: string) => void
}

/**
 * Typing into a note or text item. Esc or clicking away finishes; Enter makes
 * a new line. The box grows as you type.
 */
function TextEditor({
  value,
  label,
  className,
  placeholder,
  onDone
}: TextEditorProps): React.JSX.Element {
  const [text, setText] = useState(value)
  const ref = useRef<HTMLTextAreaElement>(null)
  const done = useRef(false)

  const finish = (): void => {
    if (done.current) return
    done.current = true
    onDone(text)
  }

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text])

  useLayoutEffect(() => {
    const el = ref.current
    el?.focus()
    el?.setSelectionRange(el.value.length, el.value.length)
  }, [])

  return (
    <textarea
      ref={ref}
      className={className}
      aria-label={label}
      value={text}
      placeholder={placeholder}
      rows={1}
      spellCheck
      onChange={(e) => setText(e.currentTarget.value)}
      onBlur={finish}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.nativeEvent.stopImmediatePropagation()
          finish()
        }
      }}
    />
  )
}

/** Renaming a frame on the board: Enter or Esc finishes. */
function NameEditor({
  value,
  onDone
}: {
  value: string
  onDone: (name: string) => void
}): React.JSX.Element {
  const [name, setName] = useState(value)
  const done = useRef(false)
  const finish = (): void => {
    if (done.current) return
    done.current = true
    onDone(name)
  }
  return (
    <input
      className="frame-name-editor"
      aria-label="Frame name"
      value={name}
      maxLength={80}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setName(e.currentTarget.value)}
      onBlur={finish}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault()
          e.nativeEvent.stopImmediatePropagation()
          finish()
        }
      }}
    />
  )
}
