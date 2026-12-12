import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useStore } from 'zustand'
import { normaliseItem, type NoteColor } from '@shared/items'
import type { ProjectDocument } from '@shared/project'
import type { SettingsChange } from '@shared/settings'
import { Canvas } from '../board/Canvas'
import { Inspector } from '../board/Inspector'
import { useBoardShortcuts } from '../board/shortcuts'
import { createBoardStore, redo, undo, type BoardStore } from '../board/store'
import { Toolbar } from '../board/Toolbar'
import { ZoomControl } from '../board/ZoomControl'
import { GridIcon, RedoIcon, UndoIcon } from '../components/Icons'
import { createAutoSaver, type AutoSaver, type SaveStatus } from '../lib/autosave'
import { NameField } from './Home'

const api = window.troveboard

interface BoardProps {
  folder: string
  onBack: () => void
  notify: (message: string) => void
  /** Per-PC colour choices: the colour for new notes and the user's saved colours. */
  noteColor: NoteColor
  savedColors: string[]
  onSettings: (change: SettingsChange) => void
  /** Give the app a way to save before the window closes. */
  registerFlush: (flush: (() => Promise<boolean>) | null) => void
}

interface Loaded {
  doc: ProjectDocument
  store: BoardStore
}

/**
 * S3, the board: the canvas, the board pill (back to Home, the project name,
 * undo/redo, and the save status while saving or on error, D-018), the tool
 * island, the zoom control and the inspector. Every change saves itself.
 */
export function Board({
  folder: initialFolder,
  onBack,
  notify,
  noteColor,
  savedColors,
  onSettings,
  registerFlush
}: BoardProps): React.JSX.Element {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [status, setStatus] = useState<SaveStatus>({ state: 'saved' })
  const [renaming, setRenaming] = useState(false)
  // The folder can change when the project is renamed; saves always use the current one.
  const folder = useRef(initialFolder)
  const saver = useRef<AutoSaver<ProjectDocument> | null>(null)
  // The document as last saved or queued, for building the next save.
  const latest = useRef<ProjectDocument | null>(null)

  const failedToOpen = useEffectEvent((message: string) => {
    notify(`Couldn’t open the project. ${message}`)
    onBack()
  })
  const register = useEffectEvent((flush: (() => Promise<boolean>) | null) => registerFlush(flush))

  useEffect(() => {
    let current = true
    let unsubscribe = (): void => undefined
    const autoSaver = createAutoSaver<ProjectDocument>({
      save: async (next) => {
        await api.saveProject(folder.current, next)
      },
      onStatus: (next) => current && setStatus(next)
    })
    saver.current = autoSaver
    register(async () => {
      try {
        await autoSaver.flush()
        return true
      } catch {
        return false
      }
    })
    api.readProject(initialFolder).then(
      (doc) => {
        if (!current) return
        const store = createBoardStore(doc.items.map(normaliseItem))
        latest.current = doc
        // Save whenever the items change: each drag frame, each keystroke batch (the saver waits for a pause).
        unsubscribe = store.subscribe((state, previous) => {
          if (state.items === previous.items || !latest.current) return
          latest.current = { ...latest.current, items: state.items }
          autoSaver.change(latest.current)
        })
        setLoaded({ doc, store })
      },
      (e: Error) => current && failedToOpen(e.message)
    )
    return () => {
      current = false
      unsubscribe()
      register(null)
      // Leaving the board: write anything still pending, then stop.
      void autoSaver
        .flush()
        .catch(() => undefined)
        .finally(() => autoSaver.dispose())
    }
  }, [initialFolder])

  const back = async (): Promise<void> => {
    try {
      await saver.current?.flush()
      onBack()
    } catch (e) {
      notify(`Your latest changes couldn’t be saved. ${(e as Error).message}`)
    }
  }

  const rename = async (name: string): Promise<void> => {
    setRenaming(false)
    const doc = latest.current
    if (!doc || name.trim() === '' || name.trim() === doc.name) return
    try {
      await saver.current?.flush()
      const renamed = await api.renameProject(folder.current, name)
      folder.current = renamed.folder
      latest.current = { ...doc, name: renamed.name, updatedAt: renamed.updatedAt }
      setLoaded((l) => (l ? { ...l, doc: latest.current ?? l.doc } : l))
    } catch (e) {
      notify(`Couldn’t rename the project. ${(e as Error).message}`)
    }
  }

  const copied = (value: string): void => notify(`Copied ${value}`)

  return (
    <>
      {loaded ? (
        <BoardCanvas
          store={loaded.store}
          onCopied={copied}
          noteColor={noteColor}
          savedColors={savedColors}
          onSettings={onSettings}
        />
      ) : (
        <main className="canvas" aria-label="Canvas" aria-busy="true" />
      )}
      <div className="board-pill">
        <button className="icon-button" aria-label="Back to library" onClick={() => void back()}>
          <GridIcon />
        </button>
        <span className="pill-divider" aria-hidden="true" />
        {renaming && loaded ? (
          <NameField
            name={loaded.doc.name}
            label="Project name"
            className="pill-name-field"
            onDone={(name) => void rename(name)}
          />
        ) : (
          <button
            className="pill-name"
            onClick={() => setRenaming(true)}
            disabled={!loaded}
            title="Rename"
            data-testid="board-name"
          >
            <span className="pill-swatch" aria-hidden="true" />
            {loaded?.doc.name ?? ''}
          </button>
        )}
        {loaded && <UndoButtons store={loaded.store} />}
        <SaveStatusBadge status={status} />
      </div>
    </>
  )
}

/** The canvas and everything that floats over it once the project is open. */
function BoardCanvas({
  store,
  onCopied,
  noteColor,
  savedColors,
  onSettings
}: {
  store: BoardStore
  onCopied: (value: string) => void
  noteColor: NoteColor
  savedColors: string[]
  onSettings: (change: SettingsChange) => void
}): React.JSX.Element {
  useBoardShortcuts(store, true)
  return (
    <>
      <Canvas store={store} textStyle="body" noteColor={noteColor} onCopied={onCopied} />
      <Toolbar store={store} />
      <ZoomControl store={store} />
      <Inspector
        store={store}
        onCopied={onCopied}
        savedColors={savedColors}
        onSettings={onSettings}
      />
    </>
  )
}

function UndoButtons({ store }: { store: BoardStore }): React.JSX.Element {
  const undoLabel = useStore(store, (s) => s.past.at(-1)?.label)
  const redoLabel = useStore(store, (s) => s.future.at(-1)?.label)
  return (
    <>
      <span className="pill-divider" aria-hidden="true" />
      <button
        className="icon-button"
        aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
        title={undoLabel ? `Undo ${undoLabel} (Ctrl Z)` : 'Nothing to undo'}
        disabled={!undoLabel}
        onClick={() => undo(store)}
      >
        <UndoIcon />
      </button>
      <button
        className="icon-button"
        aria-label={redoLabel ? `Redo ${redoLabel}` : 'Redo'}
        title={redoLabel ? `Redo ${redoLabel} (Ctrl Shift Z)` : 'Nothing to redo'}
        disabled={!redoLabel}
        onClick={() => redo(store)}
      >
        <RedoIcon />
      </button>
    </>
  )
}

function SaveStatusBadge({ status }: { status: SaveStatus }): React.JSX.Element | null {
  if (status.state === 'saved') return null
  return (
    <>
      <span className="pill-divider" aria-hidden="true" />
      <span
        className={status.state === 'error' ? 'save-status error' : 'save-status'}
        role="status"
        title={status.state === 'error' ? status.message : undefined}
      >
        {status.state === 'saving' ? 'Saving…' : 'Couldn’t save'}
      </span>
    </>
  )
}
