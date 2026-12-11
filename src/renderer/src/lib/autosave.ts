/**
 * Auto-save: saves the board a short moment after each change.
 *
 * - Changes in quick succession (typing, dragging) are saved together, but a
 *   long stream of changes still saves at least every `maxWaitMs`.
 * - Only one save runs at a time; changes made during a save are saved right
 *   after it, and only the newest version is written.
 * - A failed save is retried, and the newest version is never dropped.
 *
 * Status drives the save pill, which shows only while saving or on error (D-018).
 */

export type SaveStatus =
  { state: 'saved' } | { state: 'saving' } | { state: 'error'; message: string }

export interface AutoSaverOptions<T> {
  save: (doc: T) => Promise<void>
  onStatus?: (status: SaveStatus) => void
  /** Quiet time after the last change before saving. */
  delayMs?: number
  /** Longest a change waits while changes keep coming. */
  maxWaitMs?: number
  /** Wait before retrying a failed save. */
  retryMs?: number
}

export interface AutoSaver<T> {
  /** Record that the board changed; `doc` is its newest state. */
  change(doc: T): void
  /** Save any pending change now and wait until everything is on disk. Rejects if the save fails. */
  flush(): Promise<void>
  /** True while a change hasn't been written yet. */
  hasUnsavedChanges(): boolean
  /** Stop timers. Pending changes are not saved; call flush first. */
  dispose(): void
}

export function createAutoSaver<T>(options: AutoSaverOptions<T>): AutoSaver<T> {
  const {
    save,
    onStatus = () => undefined,
    delayMs = 400,
    maxWaitMs = 2000,
    retryMs = 3000
  } = options

  let pending: { doc: T } | undefined
  let firstPendingAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<void> | undefined
  let status: SaveStatus = { state: 'saved' }
  let disposed = false

  function setStatus(next: SaveStatus): void {
    const unchanged =
      next.state === 'error'
        ? status.state === 'error' && status.message === next.message
        : status.state === next.state
    if (unchanged) return
    status = next
    onStatus(next)
  }

  function schedule(wait: number): void {
    if (timer !== undefined) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      void runSaves().catch(() => undefined)
    }, wait)
  }

  /** Write pending changes until there are none. Only one copy of this runs at a time. */
  function runSaves(): Promise<void> {
    if (running) return running
    running = (async () => {
      try {
        while (pending && !disposed) {
          const { doc } = pending
          pending = undefined
          setStatus({ state: 'saving' })
          try {
            await save(doc)
          } catch (error) {
            // Keep the newest version: a change made during the failed save wins.
            pending ??= { doc }
            firstPendingAt = Date.now()
            setStatus({ state: 'error', message: messageOf(error) })
            if (!disposed) schedule(retryMs)
            throw error
          }
        }
        if (!pending) setStatus({ state: 'saved' })
      } finally {
        running = undefined
      }
    })()
    return running
  }

  return {
    change(doc) {
      if (disposed) return
      if (!pending) firstPendingAt = Date.now()
      pending = { doc }
      if (running) return // runSaves picks it up when the current save ends.
      const waited = Date.now() - firstPendingAt
      schedule(Math.max(0, Math.min(delayMs, maxWaitMs - waited)))
    },

    async flush() {
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
      }
      if (running) await running.catch(() => undefined)
      if (pending) await runSaves()
    },

    hasUnsavedChanges() {
      return pending !== undefined || running !== undefined
    },

    dispose() {
      disposed = true
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
    }
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
