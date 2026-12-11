import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAutoSaver, type SaveStatus } from '@renderer/lib/autosave'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

/** A save function whose calls can be finished or failed by hand. */
function manualSave() {
  const calls: { doc: number; resolve: () => void; reject: (error: Error) => void }[] = []
  const save = vi.fn(
    (doc: number) =>
      new Promise<void>((resolve, reject) => {
        calls.push({ doc, resolve, reject })
      })
  )
  return { save, calls }
}

function recordStatus() {
  const seen: SaveStatus[] = []
  return { seen, onStatus: (status: SaveStatus) => seen.push(status) }
}

describe('auto-save', () => {
  it('saves once, with the newest version, after changes stop', async () => {
    const save = vi.fn(async () => undefined)
    const saver = createAutoSaver<number>({ save, delayMs: 400 })
    saver.change(1)
    await vi.advanceTimersByTimeAsync(100)
    saver.change(2)
    await vi.advanceTimersByTimeAsync(100)
    saver.change(3)
    await vi.advanceTimersByTimeAsync(399)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith(3)
    expect(saver.hasUnsavedChanges()).toBe(false)
  })

  it('still saves during a long stream of changes, such as a drag', async () => {
    const savedAt: number[] = []
    const start = Date.now()
    const save = vi.fn(async () => {
      savedAt.push(Date.now() - start)
    })
    const saver = createAutoSaver<number>({ save, delayMs: 400, maxWaitMs: 2000 })
    // A change every 100 ms for 3 seconds never leaves a 400 ms pause.
    for (let i = 1; i <= 30; i++) {
      saver.change(i)
      await vi.advanceTimersByTimeAsync(100)
    }
    expect(savedAt[0]).toBeDefined()
    expect(savedAt[0]).toBeLessThanOrEqual(2000)
  })

  it('runs one save at a time, then saves what changed meanwhile', async () => {
    const { save, calls } = manualSave()
    const saver = createAutoSaver<number>({ save, delayMs: 10 })
    saver.change(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(calls.map((c) => c.doc)).toEqual([1])

    saver.change(2)
    saver.change(3)
    await vi.advanceTimersByTimeAsync(100)
    expect(calls.map((c) => c.doc)).toEqual([1]) // Still waiting on the first save.

    calls[0]?.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(calls.map((c) => c.doc)).toEqual([1, 3])
    calls[1]?.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(saver.hasUnsavedChanges()).toBe(false)
  })

  it('shows saving, then hides again once saved', async () => {
    const { save, calls } = manualSave()
    const { seen, onStatus } = recordStatus()
    const saver = createAutoSaver<number>({ save, onStatus, delayMs: 10 })
    saver.change(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(seen).toEqual([{ state: 'saving' }])
    calls[0]?.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(seen).toEqual([{ state: 'saving' }, { state: 'saved' }])
  })

  it('reports a failed save, keeps the change and retries it', async () => {
    const { save, calls } = manualSave()
    const { seen, onStatus } = recordStatus()
    const saver = createAutoSaver<number>({ save, onStatus, delayMs: 10, retryMs: 3000 })
    saver.change(1)
    await vi.advanceTimersByTimeAsync(10)
    calls[0]?.reject(new Error('The disk is full.'))
    await vi.advanceTimersByTimeAsync(0)
    expect(seen.at(-1)).toEqual({ state: 'error', message: 'The disk is full.' })
    expect(saver.hasUnsavedChanges()).toBe(true)

    await vi.advanceTimersByTimeAsync(3000)
    expect(calls.map((c) => c.doc)).toEqual([1, 1])
    calls[1]?.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(seen.at(-1)).toEqual({ state: 'saved' })
    expect(saver.hasUnsavedChanges()).toBe(false)
  })

  it('keeps a change made during a failed save, rather than the older version', async () => {
    const { save, calls } = manualSave()
    const saver = createAutoSaver<number>({ save, delayMs: 10, retryMs: 50 })
    saver.change(1)
    await vi.advanceTimersByTimeAsync(10)
    saver.change(2)
    calls[0]?.reject(new Error('busy'))
    await vi.advanceTimersByTimeAsync(50)
    expect(calls.map((c) => c.doc)).toEqual([1, 2])
  })

  it('flush saves pending changes at once, for closing the window', async () => {
    const save = vi.fn(async () => undefined)
    const saver = createAutoSaver<number>({ save, delayMs: 400 })
    saver.change(7)
    await saver.flush()
    expect(save).toHaveBeenCalledWith(7)
    expect(saver.hasUnsavedChanges()).toBe(false)
  })

  it('flush rejects when the save fails, so closing can warn the user', async () => {
    const save = vi.fn(async () => {
      throw new Error('The library folder is missing.')
    })
    const saver = createAutoSaver<number>({ save, delayMs: 400 })
    saver.change(7)
    await expect(saver.flush()).rejects.toThrow(/missing/)
    expect(saver.hasUnsavedChanges()).toBe(true)
    saver.dispose()
  })
})
