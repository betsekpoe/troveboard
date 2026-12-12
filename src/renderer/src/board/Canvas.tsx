import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useStore } from 'zustand'
import {
  DEFAULT_SWATCH,
  MIN_ITEM_SIZE,
  NEW_ITEM_SIZE,
  TEXT_WIDTH,
  isFrame,
  isText,
  type BoardItem,
  type NoteColor,
  type TextItem
} from '@shared/items'
import {
  boundingBox,
  containsRect,
  fitCamera,
  grow,
  intersects,
  mapRect,
  rectFromPoints,
  resizeRect,
  toBoard,
  toScreen,
  visibleArea,
  zoomAt,
  type Camera,
  type Corner,
  type Rect
} from './geometry'
import { ItemView } from './ItemView'
import {
  addItem,
  beginGesture,
  cancelGesture,
  countLabel,
  endGesture,
  replaceItems,
  setSelection,
  startEditing,
  typeName,
  updateLive,
  type BoardStore,
  type Measured,
  type Tool
} from './store'
import { drawnRect, itemRect } from './view'

/** A press that moves less than this (in screen pixels) is a click. */
const CLICK_SLOP = 3

type Gesture =
  | { kind: 'pan'; sx: number; sy: number; camera: Camera }
  | {
      kind: 'move'
      sx: number
      sy: number
      starts: Map<string, BoardItem>
      started: boolean
      copy: string | null
    }
  | { kind: 'marquee'; bx: number; by: number; base: string[] }
  | {
      kind: 'resize'
      sx: number
      sy: number
      corner: Corner
      box: Rect
      starts: Map<string, { item: BoardItem; rect: Rect }>
      started: boolean
    }
  | { kind: 'place-frame'; bx: number; by: number }

interface CanvasProps {
  store: BoardStore
  textStyle: 'title' | 'heading' | 'body'
  /** The colour new notes get (the last one picked for a note). */
  noteColor: NoteColor
  onCopied: (hex: string) => void
}

/**
 * The board (S3): one panned and zoomed layer of items. Only items near the
 * screen are drawn. Wheel scrolls, Shift+wheel scrolls sideways, Ctrl+wheel
 * zooms at the cursor, Space+drag or middle-drag pans (D-039).
 */
export function Canvas({ store, textStyle, noteColor, onCopied }: CanvasProps): React.JSX.Element {
  const root = useRef<HTMLElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const [space, setSpace] = useState(false)
  const [panning, setPanning] = useState(false)
  const [marquee, setMarquee] = useState<Rect | null>(null)
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const [frameDraft, setFrameDraft] = useState<Rect | null>(null)

  const items = useStore(store, (s) => s.items)
  const selection = useStore(store, (s) => s.selection)
  const editingId = useStore(store, (s) => s.editingId)
  const tool = useStore(store, (s) => s.tool)
  const measured = useStore(store, (s) => s.measured)
  const camera = useStore(store, (s) => s.camera)
  const view = useStore(store, (s) => s.view)

  // Track the canvas size; the first time it's known, show the whole board.
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    let first = true
    // Measured now, not on the observer's first call, so the opening fit can't undo a key pressed straight away.
    const measure = (): void => {
      const view = { width: el.clientWidth, height: el.clientHeight }
      if (first && view.width > 0) {
        first = false
        const { items, measured } = store.getState()
        const box = boundingBox(items.map((i) => drawnRect(i, measured)))
        const camera = box
          ? fitCamera(box, view.width, view.height)
          : { x: view.width / 2, y: view.height / 2, zoom: 1 }
        store.setState({ view, camera })
      } else {
        store.setState({ view })
      }
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [store])

  // Wheel: needs a non-passive listener so the page itself never scrolls or zooms.
  useEffect(() => {
    const el = root.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1
      let dx = e.deltaX * unit
      let dy = e.deltaY * unit
      const { camera } = store.getState()
      if (e.ctrlKey || e.metaKey) {
        const bounds = el.getBoundingClientRect()
        const zoom = camera.zoom * Math.exp(-dy * 0.002)
        store.setState({
          camera: zoomAt(camera, zoom, e.clientX - bounds.left, e.clientY - bounds.top)
        })
        return
      }
      if (e.shiftKey && dx === 0) {
        dx = dy
        dy = 0
      }
      store.setState({ camera: { ...camera, x: camera.x - dx, y: camera.y - dy } })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [store])

  // Space held down: drag to pan.
  useEffect(() => {
    const typing = (e: KeyboardEvent): boolean =>
      e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
    const down = (e: KeyboardEvent): void => {
      if (e.code === 'Space' && !typing(e)) {
        e.preventDefault()
        setSpace(true)
      }
    }
    const up = (e: KeyboardEvent): void => {
      if (e.code === 'Space') setSpace(false)
    }
    const blur = (): void => setSpace(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  const local = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
    const bounds = root.current?.getBoundingClientRect()
    return { x: e.clientX - (bounds?.left ?? 0), y: e.clientY - (bounds?.top ?? 0) }
  }

  const rectOf = (item: BoardItem): Rect => itemRect(item, store.getState().measured)

  const place = (kind: Tool, bx: number, by: number, rect?: Rect): void => {
    const id = crypto.randomUUID()
    const size = NEW_ITEM_SIZE[kind]
    const w = kind === 'text' ? TEXT_WIDTH[textStyle] : size.w
    // Text starts where you click, like typing in a document; other items centre on the click.
    const box = rect ?? {
      x: kind === 'text' ? bx : bx - w / 2,
      y: by - size.h / 2,
      w,
      h: size.h
    }
    const base = {
      id,
      x: Math.round(box.x),
      y: Math.round(box.y),
      w: Math.round(box.w),
      h: Math.round(box.h)
    }
    switch (kind) {
      case 'note':
        addItem(store, { ...base, type: 'note', text: '', color: noteColor }, { edit: true })
        break
      case 'text':
        addItem(
          store,
          { ...base, type: 'text', text: '', style: textStyle, autoWidth: true },
          { edit: true }
        )
        break
      case 'swatch':
        addItem(store, { ...base, type: 'swatch', color: DEFAULT_SWATCH }, { edit: false })
        break
      case 'frame':
        addItem(store, { ...base, type: 'frame', name: 'Frame' }, { edit: true })
        break
    }
  }

  const onPointerDown = (e: React.PointerEvent<HTMLElement>): void => {
    const el = root.current
    if (!el) return
    const state = store.getState()
    const p = local(e)
    const target = e.target as Element

    if (e.button === 1 || (e.button === 0 && space)) {
      e.preventDefault()
      gesture.current = { kind: 'pan', sx: p.x, sy: p.y, camera: state.camera }
      setPanning(true)
      el.setPointerCapture(e.pointerId)
      return
    }
    if (e.button !== 0) return
    // Clicking the board while typing just finishes typing (the editor's blur does it).
    if (state.editingId) return

    const b = toBoard(state.camera, p.x, p.y)

    if (state.tool) {
      // Keep the browser from moving focus on mouse-down, or the new item's editor would lose it at once.
      e.preventDefault()
      if (state.tool === 'frame') {
        gesture.current = { kind: 'place-frame', bx: b.x, by: b.y }
        el.setPointerCapture(e.pointerId)
      } else {
        place(state.tool, b.x, b.y)
      }
      return
    }

    const handle = target.closest<HTMLElement>('[data-handle]')
    if (handle) {
      const chosen = new Set(state.selection)
      const starts = new Map<string, { item: BoardItem; rect: Rect }>()
      for (const item of state.items) {
        if (chosen.has(item.id)) starts.set(item.id, { item, rect: rectOf(item) })
      }
      const box = boundingBox([...starts.values()].map((s) => s.rect))
      if (!box) return
      gesture.current = {
        kind: 'resize',
        sx: p.x,
        sy: p.y,
        corner: handle.dataset['handle'] as Corner,
        box,
        starts,
        started: false
      }
      el.setPointerCapture(e.pointerId)
      return
    }

    const id = target.closest<HTMLElement>('[data-item-id]')?.dataset['itemId']
    if (id) {
      if (e.ctrlKey || e.shiftKey || e.metaKey) {
        setSelection(
          store,
          state.selection.includes(id)
            ? state.selection.filter((s) => s !== id)
            : [...state.selection, id]
        )
        return
      }
      const selection = state.selection.includes(id) ? state.selection : [id]
      if (selection !== state.selection) setSelection(store, selection)
      const chosen = new Set(selection)
      gesture.current = {
        kind: 'move',
        sx: p.x,
        sy: p.y,
        starts: new Map(state.items.filter((i) => chosen.has(i.id)).map((i) => [i.id, i])),
        started: false,
        copy: target.closest<HTMLElement>('[data-copy]')?.dataset['copy'] ?? null
      }
      el.setPointerCapture(e.pointerId)
      return
    }

    // Empty board: marquee. Ctrl/Shift adds to the current selection.
    const additive = e.ctrlKey || e.shiftKey || e.metaKey
    gesture.current = { kind: 'marquee', bx: b.x, by: b.y, base: additive ? state.selection : [] }
    if (!additive) setSelection(store, [])
    el.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLElement>): void => {
    const p = local(e)
    const state = store.getState()
    if (state.tool) setPointer(p)
    const g = gesture.current
    if (!g) return
    const b = toBoard(state.camera, p.x, p.y)

    switch (g.kind) {
      case 'pan':
        store.setState({
          camera: { ...g.camera, x: g.camera.x + p.x - g.sx, y: g.camera.y + p.y - g.sy }
        })
        return
      case 'move': {
        if (!g.started) {
          if (Math.hypot(p.x - g.sx, p.y - g.sy) < CLICK_SLOP) return
          g.started = true
          beginGesture(store)
        }
        const dx = (p.x - g.sx) / state.camera.zoom
        const dy = (p.y - g.sy) / state.camera.zoom
        const moved = new Map<string, BoardItem>()
        for (const [id, item] of g.starts) {
          moved.set(id, { ...item, x: Math.round(item.x + dx), y: Math.round(item.y + dy) })
        }
        updateLive(store, replaceItems(state.items, moved))
        return
      }
      case 'marquee': {
        const rect = rectFromPoints(g.bx, g.by, b.x, b.y)
        setMarquee(rect)
        const hit = state.items
          .filter((item) => {
            const r = itemRect(item, state.measured)
            // A frame is only picked up whole, so a marquee inside it selects what's on it.
            return isFrame(item) ? containsRect(rect, r) : intersects(rect, r)
          })
          .map((i) => i.id)
        setSelection(store, [...new Set([...g.base, ...hit])])
        return
      }
      case 'resize': {
        if (!g.started) {
          if (Math.hypot(p.x - g.sx, p.y - g.sy) < CLICK_SLOP) return
          g.started = true
          beginGesture(store)
        }
        const dx = (p.x - g.sx) / state.camera.zoom
        const dy = (p.y - g.sy) / state.camera.zoom
        // Native items resize freely; Shift keeps proportions (02-features: ratio is for media).
        const box = resizeRect(g.box, g.corner, dx, dy, e.shiftKey, MIN_ITEM_SIZE)
        const resized = new Map<string, BoardItem>()
        for (const [id, { item, rect }] of g.starts) {
          const r = g.starts.size === 1 ? box : mapRect(rect, g.box, box)
          resized.set(
            id,
            isText(item)
              ? fixedWidth(item, Math.round(r.x), Math.round(Math.max(MIN_ITEM_SIZE, r.w)))
              : {
                  ...item,
                  x: Math.round(r.x),
                  y: Math.round(r.y),
                  w: Math.round(Math.max(MIN_ITEM_SIZE, r.w)),
                  h: Math.round(Math.max(MIN_ITEM_SIZE, r.h))
                }
          )
        }
        updateLive(store, replaceItems(state.items, resized))
        return
      }
      case 'place-frame':
        if (Math.hypot(b.x - g.bx, b.y - g.by) * state.camera.zoom >= CLICK_SLOP) {
          setFrameDraft(rectFromPoints(g.bx, g.by, b.x, b.y))
        }
        return
    }
  }

  const finishGesture = (e: React.PointerEvent<HTMLElement>, cancelled: boolean): void => {
    const g = gesture.current
    gesture.current = null
    if (root.current?.hasPointerCapture(e.pointerId))
      root.current.releasePointerCapture(e.pointerId)
    if (!g) return
    switch (g.kind) {
      case 'pan':
        setPanning(false)
        return
      case 'move':
        if (!g.started) {
          if (g.copy && !cancelled) {
            void navigator.clipboard.writeText(g.copy).then(() => onCopied(g.copy ?? ''))
          }
          return
        }
        if (cancelled) cancelGesture(store)
        else endGesture(store, `move ${moveLabel(g.starts)}`)
        return
      case 'resize':
        if (!g.started) return
        if (cancelled) cancelGesture(store)
        else
          endGesture(
            store,
            `resize ${moveLabel(new Map([...g.starts].map(([id, s]) => [id, s.item])))}`
          )
        return
      case 'marquee':
        setMarquee(null)
        return
      case 'place-frame': {
        const draft = frameDraft
        setFrameDraft(null)
        if (cancelled) return
        const b = toBoard(store.getState().camera, local(e).x, local(e).y)
        if (draft && draft.w >= MIN_ITEM_SIZE && draft.h >= MIN_ITEM_SIZE) {
          place('frame', b.x, b.y, draft)
        } else {
          place('frame', b.x, b.y)
        }
        return
      }
    }
  }

  const onDoubleClick = (e: React.MouseEvent<HTMLElement>): void => {
    // The first click captured the pointer (to allow a drag), so the double-click is aimed at
    // the canvas itself. Look for the item that is really under the pointer.
    const under = document.elementFromPoint(e.clientX, e.clientY)
    const id = under?.closest<HTMLElement>('[data-item-id]')?.dataset['itemId']
    const item = id ? store.getState().items.find((i) => i.id === id) : undefined
    if (item && (item.type === 'note' || item.type === 'text' || item.type === 'frame')) {
      startEditing(store, item.id)
    }
  }

  // What to draw: items near the screen, plus anything selected or being typed into.
  const visible = useMemo(() => {
    if (view.width === 0) return []
    const area = grow(visibleArea(camera, view.width, view.height), 200 / camera.zoom)
    const keep = new Set(selection)
    if (editingId) keep.add(editingId)
    return items.filter((item) => keep.has(item.id) || intersects(drawnRect(item, measured), area))
  }, [items, measured, camera, view, selection, editingId])

  const dot = dotSpacing(camera.zoom)
  const cursor = panning
    ? 'grabbing'
    : space
      ? 'grab'
      : tool === 'text'
        ? 'text'
        : tool
          ? 'crosshair'
          : undefined

  return (
    <main
      ref={root}
      className="canvas"
      aria-label="Canvas"
      data-testid="canvas"
      data-zoom={camera.zoom}
      style={{
        backgroundSize: `${dot}px ${dot}px`,
        backgroundPosition: `${camera.x}px ${camera.y}px`,
        cursor
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finishGesture(e, false)}
      onPointerCancel={(e) => finishGesture(e, true)}
      onPointerLeave={() => setPointer(null)}
      onDoubleClick={onDoubleClick}
    >
      <div
        className="board-layer"
        style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})` }}
      >
        <ItemsLayer items={visible} editingId={editingId} store={store} />
      </div>

      {!tool && (
        <SelectionOverlay
          items={items}
          selection={selection}
          measured={measured}
          camera={camera}
          editing={editingId !== null}
        />
      )}
      {marquee && <div className="marquee" style={screenStyle(toScreen(camera, marquee))} />}
      {tool && frameDraft && (
        <div className="place-ghost" style={screenStyle(toScreen(camera, frameDraft))} />
      )}
      {tool && tool !== 'text' && !frameDraft && pointer && (
        <PlaceGhost tool={tool} textStyle={textStyle} camera={camera} pointer={pointer} />
      )}
      <div className="visually-hidden" data-testid="drawn-count">
        {visible.length}
      </div>
    </main>
  )
}

/** Redraws the items only when the set of drawn items or one of them changes, not on every pan. */
const ItemsLayer = memo(
  function ItemsLayer({
    items,
    editingId,
    store
  }: {
    items: BoardItem[]
    editingId: string | null
    store: BoardStore
  }) {
    return items.map((item) => (
      <ItemView key={item.id} item={item} editing={item.id === editingId} store={store} />
    ))
  },
  (a, b) =>
    a.editingId === b.editingId &&
    a.store === b.store &&
    a.items.length === b.items.length &&
    a.items.every((item, i) => item === b.items[i])
)

function SelectionOverlay({
  items,
  selection,
  measured,
  camera,
  editing
}: {
  items: BoardItem[]
  selection: string[]
  measured: Measured
  camera: Camera
  editing: boolean
}): React.JSX.Element | null {
  const chosen = new Set(selection)
  const selected = items.filter((i) => chosen.has(i.id))
  if (selected.length === 0) return null
  const rects = selected.map((i) => toScreen(camera, itemRect(i, measured)))
  const single = selected.length === 1 ? selected[0] : undefined
  const box = boundingBox(rects)
  if (!box) return null
  const boardBox = single ? itemRect(single, measured) : null

  return (
    <div className="selection-layer" aria-hidden="true">
      {rects.map((r, i) => (
        <div
          key={selected[i]?.id}
          className={`selection-outline outline-${selected[i]?.type ?? 'item'}`}
          // Text gets a little more room, so the outline doesn't touch the letters.
          style={screenStyle(grow(r, selected[i]?.type === 'text' ? 4 : 2))}
        />
      ))}
      {!single && <div className="selection-box" style={screenStyle(grow(box, 6))} />}
      {!editing &&
        handlesFor(single, box).map((corner) => {
          const outer = single ? grow(box, single.type === 'text' ? 4 : 2) : grow(box, 6)
          const x = corner.includes('w')
            ? outer.x
            : corner.includes('e')
              ? outer.x + outer.w
              : outer.x + outer.w / 2
          const y = corner.includes('n')
            ? outer.y
            : corner.includes('s')
              ? outer.y + outer.h
              : outer.y + outer.h / 2
          return (
            <div
              key={corner}
              className={`handle handle-${corner}`}
              data-handle={corner}
              style={{ left: x - 4, top: y - 4 }}
            />
          )
        })}
      {single && boardBox && !editing && (
        <div className="size-label" style={{ left: box.x + box.w / 2, top: box.y + box.h + 12 }}>
          {Math.round(boardBox.w)} × {Math.round(boardBox.h)}
        </div>
      )}
    </div>
  )
}

const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se']
/** Side handles show only when the side is long enough on screen to hold one clear of the corners. */
const SIDE_HANDLE_ROOM = 40

/**
 * The handles to draw. A single text item gets only its left and right sides:
 * its height follows its words.
 */
function handlesFor(single: BoardItem | undefined, box: Rect): readonly Corner[] {
  if (single?.type === 'text') return ['w', 'e']
  const sides: Corner[] = []
  if (box.w >= SIDE_HANDLE_ROOM) sides.push('n', 's')
  if (box.h >= SIDE_HANDLE_ROOM) sides.push('w', 'e')
  return [...CORNERS, ...sides]
}

/** Where the new item will land while a tool waits for a click (as in D-023). */
function PlaceGhost({
  tool,
  textStyle,
  camera,
  pointer
}: {
  tool: Tool
  textStyle: 'title' | 'heading' | 'body'
  camera: Camera
  pointer: { x: number; y: number }
}): React.JSX.Element {
  const size = NEW_ITEM_SIZE[tool]
  const w = (tool === 'text' ? TEXT_WIDTH[textStyle] : size.w) * camera.zoom
  const h = size.h * camera.zoom
  return (
    <div
      className="place-ghost"
      style={{ left: pointer.x - w / 2, top: pointer.y - h / 2, width: w, height: h }}
    />
  )
}

function screenStyle(r: Rect): React.CSSProperties {
  return { left: r.x, top: r.y, width: r.w, height: r.h }
}

/** Dots stay at least 12 px apart when zoomed out, so the grid never turns to noise. */
function dotSpacing(zoom: number): number {
  let spacing = 24 * zoom
  while (spacing < 12) spacing *= 2
  return spacing
}

/** A text item resized sideways: its width is now fixed, and it wraps inside it. */
function fixedWidth(item: TextItem, x: number, w: number): TextItem {
  const next: TextItem = { ...item, x, w }
  delete next.autoWidth
  return next
}

function moveLabel(items: Map<string, BoardItem>): string {
  if (items.size === 1) {
    const only = [...items.values()][0]
    return only ? typeName(only.type) : 'item'
  }
  return countLabel(items.size)
}
