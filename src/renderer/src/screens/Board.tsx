import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { ProjectDocument } from '@shared/project'
import { GridIcon } from '../components/Icons'
import { createAutoSaver, type AutoSaver, type SaveStatus } from '../lib/autosave'
import { NameField } from './Home'

const api = window.troveboard

interface BoardProps {
  folder: string
  onBack: () => void
  notify: (message: string) => void
  /** Give the app a way to save before the window closes. */
  registerFlush: (flush: (() => Promise<boolean>) | null) => void
}

/**
 * S3, the board. In M1 it's the empty canvas with the board pill: back to
 * Home, the project name (rename inline) and the save status, shown only while
 * saving or on error (D-018). Items, tools and undo arrive in M2.
 */
export function Board({
  folder: initialFolder,
  onBack,
  notify,
  registerFlush
}: BoardProps): React.JSX.Element {
  const [doc, setDoc] = useState<ProjectDocument | null>(null)
  const [status, setStatus] = useState<SaveStatus>({ state: 'saved' })
  const [renaming, setRenaming] = useState(false)
  // The folder can change when the project is renamed; saves always use the current one.
  const folder = useRef(initialFolder)
  const saver = useRef<AutoSaver<ProjectDocument> | null>(null)

  const failedToOpen = useEffectEvent((message: string) => {
    notify(`Couldn’t open the project. ${message}`)
    onBack()
  })
  const register = useEffectEvent((flush: (() => Promise<boolean>) | null) => registerFlush(flush))

  useEffect(() => {
    let current = true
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
      (loaded) => current && setDoc(loaded),
      (e: Error) => current && failedToOpen(e.message)
    )
    return () => {
      current = false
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
    if (!doc || name.trim() === '' || name.trim() === doc.name) return
    try {
      await saver.current?.flush()
      const renamed = await api.renameProject(folder.current, name)
      folder.current = renamed.folder
      setDoc((d) => (d ? { ...d, name: renamed.name, updatedAt: renamed.updatedAt } : d))
    } catch (e) {
      notify(`Couldn’t rename the project. ${(e as Error).message}`)
    }
  }

  return (
    <main className="canvas" aria-label="Canvas" data-testid="canvas">
      <div className="board-pill">
        <button className="icon-button" aria-label="Back to library" onClick={() => void back()}>
          <GridIcon />
        </button>
        <span className="pill-divider" aria-hidden="true" />
        {renaming && doc ? (
          <NameField
            name={doc.name}
            label="Project name"
            className="pill-name-field"
            onDone={(name) => void rename(name)}
          />
        ) : (
          <button
            className="pill-name"
            onClick={() => setRenaming(true)}
            disabled={!doc}
            title="Rename"
            data-testid="board-name"
          >
            <span className="pill-swatch" aria-hidden="true" />
            {doc?.name ?? ''}
          </button>
        )}
        <SaveStatusBadge status={status} />
      </div>
    </main>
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
