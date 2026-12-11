import { useCallback, useEffect, useState } from 'react'
import type { TrashEntry } from '@shared/project'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import { TrashIcon } from '../components/Icons'
import { formatBytes, formatDeleted, formatItems, formatProjects } from '../lib/format'

const api = window.troveboard

interface TrashProps {
  onClose: () => void
  /** Something was restored, so Home should reload. */
  onChanged: () => void
  notify: (message: string) => void
}

type Confirming = { kind: 'one'; entry: TrashEntry } | { kind: 'all' } | null

/**
 * S10, Trash (D-030, D-038): restore or delete forever per project; Empty
 * Trash asks first. Deleting forever also asks, since it can't be undone.
 */
export function Trash({ onClose, onChanged, notify }: TrashProps): React.JSX.Element {
  const [entries, setEntries] = useState<TrashEntry[] | null>(null)
  const [confirming, setConfirming] = useState<Confirming>(null)

  const load = useCallback(async () => {
    try {
      setEntries(await api.listTrash())
    } catch (e) {
      notify(`Couldn’t open Trash. ${(e as Error).message}`)
    }
  }, [notify])

  useEffect(() => {
    // Loading data on open is what this effect is for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  const act = async (what: string, action: () => Promise<unknown>): Promise<void> => {
    try {
      await action()
    } catch (e) {
      notify(`Couldn’t ${what}. ${(e as Error).message}`)
    }
    await load()
  }

  const confirm = (): void => {
    const target = confirming
    setConfirming(null)
    if (target?.kind === 'one') {
      void act('delete the project', () => api.deleteForever(target.entry.entry))
    } else if (target?.kind === 'all') {
      void act('empty Trash', () => api.emptyTrash())
    }
  }

  return (
    <>
      <Dialog title="Trash" onClose={onClose} className="trash">
        {entries?.length === 0 && <p className="trash-empty">Trash is empty.</p>}
        <ul className="trash-list" aria-label="Deleted projects">
          {entries?.map((entry) => (
            <li key={entry.entry} className="trash-row" data-testid="trash-row">
              <span className="trash-thumb" aria-hidden="true" />
              <div className="trash-text">
                <div className="trash-name">{entry.name}</div>
                <div className="trash-meta">
                  {formatDeleted(entry.trashedAt)}
                  {entry.itemCount !== null && ` · ${formatItems(entry.itemCount)}`}
                </div>
              </div>
              <button
                className="button small-control"
                onClick={() =>
                  void act('restore the project', async () => {
                    await api.restoreFromTrash(entry.entry)
                    onChanged()
                  })
                }
              >
                Restore
              </button>
              <button
                className="icon-button"
                aria-label={`Delete ${entry.name} permanently`}
                onClick={() => setConfirming({ kind: 'one', entry })}
              >
                <TrashIcon size={15} />
              </button>
            </li>
          ))}
        </ul>
        {entries && entries.length > 0 && (
          <div className="trash-footer">
            <span className="muted small">
              {formatProjects(entries.length)} ·{' '}
              {formatBytes(entries.reduce((total, e) => total + e.sizeBytes, 0))}
            </span>
            <button
              className="button pill small danger"
              onClick={() => setConfirming({ kind: 'all' })}
            >
              Empty Trash…
            </button>
          </div>
        )}
      </Dialog>
      {confirming && (
        <ConfirmDialog
          title={
            confirming.kind === 'all'
              ? `Delete ${formatProjects(entries?.length ?? 0)} for good?`
              : `Delete “${confirming.entry.name}” for good?`
          }
          body={
            confirming.kind === 'all'
              ? 'Their files are removed from this PC. This can’t be undone.'
              : 'Its files are removed from this PC. This can’t be undone.'
          }
          confirmLabel="Delete forever"
          onConfirm={confirm}
          onCancel={() => setConfirming(null)}
        />
      )}
    </>
  )
}
