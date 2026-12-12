import { describe, expect, it } from 'vitest'
import type { BoardItem, NoteItem } from '@shared/items'
import {
  HISTORY_LIMIT,
  addItem,
  beginGesture,
  cancelGesture,
  createBoardStore,
  deleteItems,
  endGesture,
  finishEditing,
  redo,
  removeSavedColor,
  replaceItems,
  saveColor,
  startEditing,
  undo,
  updateItem,
  updateLive
} from '@renderer/board/store'
import { boardAction } from '@renderer/board/shortcuts'

function note(id: string, x = 0): NoteItem {
  return { id, type: 'note', x, y: 0, w: 200, h: 160, text: id, color: 'yellow' }
}

function moveBy(store: ReturnType<typeof createBoardStore>, id: string, dx: number): void {
  const { items } = store.getState()
  const item = items.find((i) => i.id === id) as BoardItem
  updateLive(store, replaceItems(items, new Map([[id, { ...item, x: item.x + dx }]])))
}

describe('board undo', () => {
  it('makes a whole drag one undo step', () => {
    const store = createBoardStore([note('a')])
    beginGesture(store)
    for (let i = 0; i < 10; i++) moveBy(store, 'a', 5)
    endGesture(store, 'move note')
    expect(store.getState().items[0]?.x).toBe(50)
    expect(store.getState().past.map((e) => e.label)).toEqual(['move note'])

    undo(store)
    expect(store.getState().items[0]?.x).toBe(0)
    redo(store)
    expect(store.getState().items[0]?.x).toBe(50)
  })

  it('records nothing for a gesture that changed nothing, and cancel puts things back', () => {
    const store = createBoardStore([note('a')])
    beginGesture(store)
    endGesture(store, 'move note')
    expect(store.getState().past).toHaveLength(0)

    beginGesture(store)
    moveBy(store, 'a', 40)
    cancelGesture(store)
    expect(store.getState().items[0]?.x).toBe(0)
    expect(store.getState().past).toHaveLength(0)
  })

  it('a new change clears redo', () => {
    const store = createBoardStore([note('a')])
    updateItem(store, 'a', { color: 'pink' }, 'change note colour')
    undo(store)
    expect(store.getState().future).toHaveLength(1)
    updateItem(store, 'a', { color: 'blue' }, 'change note colour')
    expect(store.getState().future).toHaveLength(0)
  })

  it('brings deleted items and their selection back', () => {
    const store = createBoardStore([note('a'), note('b'), note('c')])
    store.setState({ selection: ['a', 'c'] })
    deleteItems(store, ['a', 'c'])
    expect(store.getState().items.map((i) => i.id)).toEqual(['b'])
    expect(store.getState().past.at(-1)?.label).toBe('delete 2 items')

    undo(store)
    expect(store.getState().items.map((i) => i.id)).toEqual(['a', 'b', 'c'])
    expect(store.getState().selection).toEqual(['a', 'c'])
  })

  it('keeps at most the history limit', () => {
    const store = createBoardStore([note('a')])
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) {
      updateItem(store, 'a', { x: i + 1 }, 'move note')
    }
    expect(store.getState().past).toHaveLength(HISTORY_LIMIT)
  })

  it('does not undo in the middle of a drag', () => {
    const store = createBoardStore([note('a')])
    updateItem(store, 'a', { x: 10 }, 'move note')
    beginGesture(store)
    moveBy(store, 'a', 5)
    undo(store)
    expect(store.getState().items[0]?.x).toBe(15)
  })
})

describe('adding and typing', () => {
  it('makes adding a note and typing into it one undo step', () => {
    const store = createBoardStore([])
    addItem(store, { ...note('n'), text: '' }, { edit: true })
    expect(store.getState().editingId).toBe('n')
    finishEditing(store, 'n', { patch: { text: 'Hello' } })

    const state = store.getState()
    expect(state.editingId).toBeNull()
    expect(state.items).toEqual([{ ...note('n'), text: 'Hello' }])
    expect(state.past.map((e) => e.label)).toEqual(['add note'])
    undo(store)
    expect(store.getState().items).toEqual([])
  })

  it('drops a new text left empty without an undo step', () => {
    const store = createBoardStore([])
    addItem(
      store,
      { id: 't', type: 'text', x: 0, y: 0, w: 320, h: 24, text: '', style: 'body' },
      {
        edit: true
      }
    )
    finishEditing(store, 't', { remove: true })
    expect(store.getState().items).toEqual([])
    expect(store.getState().past).toHaveLength(0)
  })

  it('records an edit only when the text changed', () => {
    const store = createBoardStore([note('a')])
    startEditing(store, 'a')
    finishEditing(store, 'a', { patch: { text: 'a' } })
    expect(store.getState().past).toHaveLength(0)

    startEditing(store, 'a')
    finishEditing(store, 'a', { patch: { text: 'changed' } })
    expect(store.getState().past.map((e) => e.label)).toEqual(['edit note'])
  })

  it('puts new frames at the back and swatches on top', () => {
    const store = createBoardStore([note('a')])
    addItem(
      store,
      { id: 's', type: 'swatch', x: 0, y: 0, w: 72, h: 104, color: '#DE8A5E' },
      {
        edit: false
      }
    )
    addItem(
      store,
      { id: 'f', type: 'frame', x: 0, y: 0, w: 480, h: 320, name: 'Frame' },
      {
        edit: true
      }
    )
    finishEditing(store, 'f', { patch: { name: 'Refs' } })
    expect(store.getState().items.map((i) => i.id)).toEqual(['f', 'a', 's'])
    expect(store.getState().past.map((e) => e.label)).toEqual(['add swatch', 'add frame'])
  })
})

describe('board keys', () => {
  const key = (k: string, mods: Partial<KeyboardEventInit> = {}): KeyboardEvent =>
    ({
      key: k,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      repeat: false,
      ...mods
    }) as KeyboardEvent

  it('maps undo, redo, select all and delete', () => {
    const store = createBoardStore([note('a'), note('b')])
    boardAction(store, key('a', { ctrlKey: true }))?.()
    expect(store.getState().selection).toEqual(['a', 'b'])
    boardAction(store, key('Delete'))?.()
    expect(store.getState().items).toEqual([])
    boardAction(store, key('z', { ctrlKey: true }))?.()
    expect(store.getState().items).toHaveLength(2)
    boardAction(store, key('Z', { ctrlKey: true, shiftKey: true }))?.()
    expect(store.getState().items).toHaveLength(0)
    boardAction(store, key('y', { ctrlKey: true }))
    expect(boardAction(store, key('q'))).toBeNull()
  })

  it('picks tools with letters and Esc puts them away', () => {
    const store = createBoardStore([])
    boardAction(store, key('n'))?.()
    expect(store.getState().tool).toBe('note')
    boardAction(store, key('f'))?.()
    expect(store.getState().tool).toBe('frame')
    boardAction(store, key('Escape'))?.()
    expect(store.getState().tool).toBeNull()
  })

  it('sets zoom levels from Ctrl and a digit', () => {
    const store = createBoardStore([])
    store.setState({ view: { width: 1000, height: 800 } })
    boardAction(store, key('5', { ctrlKey: true }))?.()
    expect(store.getState().camera.zoom).toBe(0.5)
    boardAction(store, key('1', { ctrlKey: true }))?.()
    expect(store.getState().camera.zoom).toBe(1)
    boardAction(store, key('=', { ctrlKey: true }))?.()
    expect(store.getState().camera.zoom).toBe(1.25)
  })
})

describe('project colours', () => {
  it('saves newest first, moves a repeat to the front, removes, and stays out of undo', () => {
    const store = createBoardStore([note('a')], ['#111111'])
    saveColor(store, '#222222')
    saveColor(store, '#111111')
    expect(store.getState().savedColors).toEqual(['#111111', '#222222'])
    removeSavedColor(store, '#222222')
    expect(store.getState().savedColors).toEqual(['#111111'])
    expect(store.getState().past).toHaveLength(0)
  })
})
