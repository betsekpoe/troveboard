import { useEffect } from 'react'
import {
  deleteItems,
  pickTool,
  redo,
  selectAll,
  setSelection,
  startEditing,
  undo,
  type BoardStore,
  type Tool
} from './store'
import { fitToScreen, zoomStep, zoomTo, zoomToSelection } from './view'

const TOOL_KEYS: Record<string, Tool> = { n: 'note', t: 'text', c: 'swatch', f: 'frame' }

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

/** What a key does on the board, or null if it does nothing here. */
export function boardAction(store: BoardStore, e: KeyboardEvent): (() => void) | null {
  const ctrl = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()
  const state = store.getState()

  if (ctrl && !e.altKey) {
    if (key === 'z' && !e.shiftKey) return () => undo(store)
    if ((key === 'z' && e.shiftKey) || key === 'y') return () => redo(store)
    if (key === 'a') return () => selectAll(store)
    if (key === '=' || key === '+') return () => zoomStep(store, 1)
    if (key === '-' || key === '_') return () => zoomStep(store, -1)
    if (key === '0') return () => fitToScreen(store)
    if (key === '.') return () => zoomToSelection(store)
    // Ctrl 1 is 100%; Ctrl 2–9 are 20–90%.
    if (/^[1-9]$/.test(key)) {
      const zoom = key === '1' ? 1 : Number(key) / 10
      return () => zoomTo(store, zoom)
    }
    return null
  }
  if (e.altKey) return null

  if (key === 'escape') {
    if (state.tool) return () => store.setState({ tool: null })
    if (state.selection.length > 0) return () => setSelection(store, [])
    return null
  }
  if (key === 'delete' || key === 'backspace') {
    return state.selection.length > 0 ? () => deleteItems(store, state.selection) : null
  }
  if (key === 'enter' && state.selection.length === 1) {
    const item = state.items.find((i) => i.id === state.selection[0])
    if (item && (item.type === 'note' || item.type === 'text' || item.type === 'frame')) {
      return () => startEditing(store, item.id)
    }
    return null
  }
  const tool = TOOL_KEYS[key]
  if (tool && !e.shiftKey && !e.repeat) return () => pickTool(store, tool)
  return null
}

/**
 * Board keys (Shortcuts frame): undo/redo, select all, delete, the tool
 * letters and the zoom keys. Ignored while typing, and while a dialog or menu
 * has taken Esc.
 */
export function useBoardShortcuts(store: BoardStore, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || typing(e.target)) return
      // Enter on a focused button presses the button, nothing more.
      if (e.key === 'Enter' && e.target instanceof HTMLButtonElement) return
      if (store.getState().editingId || store.getState().gestureStart) {
        // Mid-drag or mid-typing: only zooming makes sense.
        if (!(e.ctrlKey || e.metaKey) || /^[zya]$/i.test(e.key)) return
      }
      const action = boardAction(store, e)
      if (!action) return
      e.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [store, enabled])
}
