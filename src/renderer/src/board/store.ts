import { createStore, type StoreApi } from 'zustand/vanilla'
import { MAX_SAVED_COLORS, type BoardItem } from '@shared/items'
import type { Camera } from './geometry'

/**
 * Board state and undo (D-044: Zustand with an undo history of recorded changes).
 *
 * Items are never changed in place: every change makes a new array, reusing
 * the items that didn't change. So a history entry is just the previous array
 * (plus the selection), which costs little even with many items.
 *
 * Gestures such as a drag update the items live, then record one history
 * entry when they end, so one drag is one undo.
 */

export type Tool = 'note' | 'text' | 'swatch' | 'frame'

interface Snapshot {
  items: BoardItem[]
  selection: string[]
}

export interface HistoryEntry extends Snapshot {
  /** What undoing this does, e.g. "move 3 items". */
  label: string
}

/** An item's size as drawn, for items that size themselves to their words. */
export type Measured = Record<string, { w: number; h: number }>

export interface BoardState {
  items: BoardItem[]
  selection: string[]
  /** The item whose text or name is being typed, if any. */
  editingId: string | null
  /** A tool waiting for a click on the board, if any. */
  tool: Tool | null
  past: HistoryEntry[]
  future: HistoryEntry[]
  /** The state when the current gesture began. */
  gestureStart: Snapshot | null
  /** Sizes measured on screen for items that grow with their text. Not saved or undone. */
  measured: Measured
  /** The project's saved colours, newest first. Saved with the project; not undone. */
  savedColors: string[]
  /** Where the board is scrolled and zoomed to. Not saved or undone. */
  camera: Camera
  /** The canvas size on screen, in pixels; 0 until it's been measured. */
  view: { width: number; height: number }
}

export const HISTORY_LIMIT = 200

export type BoardStore = StoreApi<BoardState>

export function createBoardStore(items: BoardItem[], savedColors: string[] = []): BoardStore {
  return createStore<BoardState>(() => ({
    items,
    selection: [],
    editingId: null,
    tool: null,
    past: [],
    future: [],
    gestureStart: null,
    measured: {},
    savedColors,
    camera: { x: 0, y: 0, zoom: 1 },
    view: { width: 0, height: 0 }
  }))
}

function snapshot(state: BoardState): Snapshot {
  return { items: state.items, selection: state.selection }
}

function pushPast(past: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  const next = [...past, entry]
  return next.length > HISTORY_LIMIT ? next.slice(next.length - HISTORY_LIMIT) : next
}

/** Record a change: the current state goes on the undo list as `label`. */
export function commit(
  store: BoardStore,
  label: string,
  items: BoardItem[],
  selection?: string[]
): void {
  const state = store.getState()
  if (items === state.items) return
  store.setState({
    past: pushPast(state.past, { label, ...snapshot(state) }),
    future: [],
    items,
    selection: selection ?? state.selection.filter((id) => items.some((i) => i.id === id))
  })
}

export function beginGesture(store: BoardStore): void {
  store.setState({ gestureStart: snapshot(store.getState()) })
}

/** Change items during a gesture, without recording history yet. */
export function updateLive(store: BoardStore, items: BoardItem[], selection?: string[]): void {
  store.setState(selection ? { items, selection } : { items })
}

/** Finish a gesture: one history entry if anything changed. */
export function endGesture(store: BoardStore, label: string): void {
  const { gestureStart, items, past } = store.getState()
  if (!gestureStart) return
  if (gestureStart.items === items) {
    store.setState({ gestureStart: null })
    return
  }
  store.setState({
    gestureStart: null,
    past: pushPast(past, { label, ...gestureStart }),
    future: []
  })
}

/** Abandon a gesture, putting everything back as it was. */
export function cancelGesture(store: BoardStore): void {
  const { gestureStart } = store.getState()
  if (!gestureStart) return
  store.setState({ ...gestureStart, gestureStart: null })
}

export function undo(store: BoardStore): void {
  const state = store.getState()
  const entry = state.past.at(-1)
  if (!entry || state.gestureStart) return
  store.setState({
    past: state.past.slice(0, -1),
    future: [...state.future, { label: entry.label, ...snapshot(state) }],
    items: entry.items,
    selection: entry.selection,
    editingId: null
  })
}

export function redo(store: BoardStore): void {
  const state = store.getState()
  const entry = state.future.at(-1)
  if (!entry || state.gestureStart) return
  store.setState({
    future: state.future.slice(0, -1),
    past: pushPast(state.past, { label: entry.label, ...snapshot(state) }),
    items: entry.items,
    selection: entry.selection,
    editingId: null
  })
}

/** Replace some items by id, keeping the order. */
export function replaceItems(items: BoardItem[], changed: Map<string, BoardItem>): BoardItem[] {
  if (changed.size === 0) return items
  return items.map((item) => changed.get(item.id) ?? item)
}

export function updateItem(
  store: BoardStore,
  id: string,
  patch: Partial<BoardItem>,
  label: string
): void {
  const { items } = store.getState()
  const item = items.find((i) => i.id === id)
  if (!item) return
  const next = { ...item, ...patch } as BoardItem
  commit(store, label, replaceItems(items, new Map([[id, next]])))
}

export function deleteItems(store: BoardStore, ids: readonly string[]): void {
  const doomed = new Set(ids)
  if (doomed.size === 0) return
  const { items } = store.getState()
  const kept = items.filter((i) => !doomed.has(i.id))
  if (kept.length === items.length) return
  commit(store, `delete ${countLabel(items.length - kept.length)}`, kept, [])
}

export function setSelection(store: BoardStore, selection: string[]): void {
  store.setState({ selection })
}

export function selectAll(store: BoardStore): void {
  store.setState((s) => ({ selection: s.items.map((i) => i.id) }))
}

/** Keep a colour in the project's saved colours (moved to the front if already there). */
export function saveColor(store: BoardStore, hex: string): void {
  store.setState((s) => ({
    savedColors: [hex, ...s.savedColors.filter((c) => c !== hex)].slice(0, MAX_SAVED_COLORS)
  }))
}

export function removeSavedColor(store: BoardStore, hex: string): void {
  store.setState((s) => ({ savedColors: s.savedColors.filter((c) => c !== hex) }))
}

/** "1 item", "3 items", for undo labels. */
export function countLabel(count: number): string {
  return count === 1 ? '1 item' : `${count} items`
}

const TYPE_NAMES: Record<string, string> = {
  note: 'note',
  text: 'text',
  swatch: 'swatch',
  frame: 'frame'
}

/** "note", "text"… for undo labels. */
export function typeName(type: string): string {
  return TYPE_NAMES[type] ?? 'item'
}

/**
 * Add a new item, selected. Notes, text and frames go straight into typing;
 * the add and the typing become one undo step when typing ends. Frames go to
 * the bottom of the stack so they sit behind what's placed on them.
 */
export function addItem(store: BoardStore, item: BoardItem, { edit }: { edit: boolean }): void {
  const { items } = store.getState()
  const next = item.type === 'frame' ? [item, ...items] : [...items, item]
  if (!edit) {
    commit(store, `add ${typeName(item.type)}`, next, [item.id])
    store.setState({ tool: null })
    return
  }
  beginGesture(store)
  updateLive(store, next, [item.id])
  store.setState({ editingId: item.id, tool: null })
}

/** Pick a tool, or put it away if it's already picked. Not while typing. */
export function pickTool(store: BoardStore, tool: Tool): void {
  const state = store.getState()
  if (state.editingId) return
  store.setState({ tool: state.tool === tool ? null : tool })
}

/** Start typing into an existing item. */
export function startEditing(store: BoardStore, id: string): void {
  if (!store.getState().gestureStart) beginGesture(store)
  store.setState({ editingId: id, selection: [id] })
}

/**
 * Stop typing. `patch` holds the new text or name; `remove` drops the item
 * (an empty text). A new item left empty disappears without an undo step.
 */
export function finishEditing(
  store: BoardStore,
  id: string,
  change: { patch: Partial<BoardItem> } | { remove: true }
): void {
  const { gestureStart, items } = store.getState()
  const item = items.find((i) => i.id === id)
  const isNew = gestureStart ? !gestureStart.items.some((i) => i.id === id) : false
  store.setState({ editingId: null })
  if (!item) {
    endGesture(store, 'edit')
    return
  }
  if ('remove' in change) {
    if (isNew) {
      cancelGesture(store)
      return
    }
    updateLive(
      store,
      items.filter((i) => i.id !== id),
      []
    )
    endGesture(store, `delete ${typeName(item.type)}`)
    return
  }
  const changed = Object.entries(change.patch).some(
    ([key, value]) => (item as Record<string, unknown>)[key] !== value
  )
  if (changed) {
    updateLive(
      store,
      replaceItems(items, new Map([[id, { ...item, ...change.patch } as BoardItem]]))
    )
  }
  endGesture(store, isNew ? `add ${typeName(item.type)}` : `edit ${typeName(item.type)}`)
}
