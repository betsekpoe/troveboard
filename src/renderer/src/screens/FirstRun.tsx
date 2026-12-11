import { useEffect, useState } from 'react'
import type { FolderCheck, Startup } from '@shared/api'
import { FolderIcon } from '../components/Icons'
import { formatProjects } from '../lib/format'

const api = window.troveboard

interface FirstRunProps {
  suggestedPath: string
  onReady: (startup: Startup) => void
}

/**
 * S1: one card with the library folder, Change… and Get started (D-025), plus
 * its two problem states: a folder Troveboard can't save in, and a folder that
 * already holds a library.
 */
export function FirstRun({ suggestedPath, onReady }: FirstRunProps): React.JSX.Element {
  const [path, setPath] = useState(suggestedPath)
  const [lastCheck, setCheck] = useState<FolderCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Only a check of the folder now shown counts; an older one is still loading.
  const check = lastCheck?.path === path ? lastCheck : null

  useEffect(() => {
    let current = true
    api.checkFolder(path).then(
      (result) => current && setCheck(result),
      (e: Error) => current && setError(e.message)
    )
    return () => {
      current = false
    }
  }, [path])

  const change = async (): Promise<void> => {
    const chosen = await api.chooseFolder(path)
    if (chosen) {
      setError(null)
      setPath(chosen)
    }
  }

  const start = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      onReady(await api.useLibrary(path))
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const unusable = check !== null && !check.usable
  const existing = check?.usable === true && check.hasLibrary

  return (
    <main className="center-stage dotted">
      <section className="setup-card" aria-labelledby="first-run-title">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">Troveboard</span>
        </div>
        <h1 id="first-run-title" className="setup-title">
          Where should your projects live?
        </h1>
        <div>
          <div className="folder-row">
            <div
              className={unusable ? 'folder-field invalid' : 'folder-field'}
              data-testid="library-path"
            >
              <FolderIcon />
              <span className="mono">{path}</span>
            </div>
            <button className="button field" onClick={() => void change()} disabled={busy}>
              Change…
            </button>
          </div>
          {unusable && <p className="field-note danger">{check.problem}</p>}
          {existing && (
            <p className="field-note">
              This folder already has a Troveboard library
              {check.projectCount > 0 ? ` with ${formatProjects(check.projectCount)}` : ''}. Open it
              to carry on where you left off.
            </p>
          )}
          {error && <p className="field-note danger">{error}</p>}
        </div>
        {existing ? (
          <div className="setup-actions end">
            <button className="button pill" onClick={() => void change()} disabled={busy}>
              Pick another
            </button>
            <button className="button pill accent" onClick={() => void start()} disabled={busy}>
              Open library
            </button>
          </div>
        ) : (
          <div className="setup-actions">
            <span className="hint">You can move it later in Preferences.</span>
            <button
              className="button pill accent large"
              onClick={() => void start()}
              disabled={busy || check === null || unusable}
            >
              Get started
            </button>
          </div>
        )}
      </section>
    </main>
  )
}

interface LibraryMissingProps {
  path: string
  onReady: (startup: Startup) => void
}

/**
 * S2 state "library folder missing/disconnected": the saved library can't be
 * found. It's never recreated silently; the drive may just be unplugged.
 */
export function LibraryMissing({ path, onReady }: LibraryMissingProps): React.JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const retry = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const startup = await api.getStartup()
      if (startup.library.state === 'missing') {
        setError('Still can’t find it.')
      } else {
        onReady(startup)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const chooseAnother = async (): Promise<void> => {
    const chosen = await api.chooseFolder()
    if (!chosen) return
    setBusy(true)
    setError(null)
    try {
      onReady(await api.useLibrary(chosen))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="center-stage dotted">
      <section className="setup-card" aria-labelledby="missing-title">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">Troveboard</span>
        </div>
        <h1 id="missing-title" className="setup-title">
          Can’t find your library
        </h1>
        <div>
          <div className="folder-field invalid">
            <FolderIcon />
            <span className="mono">{path}</span>
          </div>
          <p className="field-note">
            If it’s on a drive that’s unplugged, plug it in and try again. If you moved the folder,
            choose where it is now.
          </p>
          {error && <p className="field-note danger">{error}</p>}
        </div>
        <div className="setup-actions end">
          <button className="button pill" onClick={() => void chooseAnother()} disabled={busy}>
            Choose another folder…
          </button>
          <button className="button pill accent" onClick={() => void retry()} disabled={busy}>
            Try again
          </button>
        </div>
      </section>
    </main>
  )
}
