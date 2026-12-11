import { useEffect, useState } from 'react'
import type { AppInfo, FolderCheck, Startup } from '@shared/api'
import type { AddFilesSetting, Settings, SettingsChange, ThemeSetting } from '@shared/settings'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import { formatProjects } from '../lib/format'

const api = window.troveboard

interface PreferencesProps {
  settings: Settings
  libraryPath: string
  onSettings: (settings: Settings) => void
  onLibraryChanged: (startup: Startup) => void
  onOpenTrash: () => void
  onClose: () => void
  notify: (message: string) => void
}

type Section = 'general' | 'about'

/**
 * S8, Preferences (D-029): General (library folder, adding files, snapping,
 * theme, Open Trash) and About. Shortcuts joins once there are shortcuts (M2).
 */
export function Preferences({
  settings,
  libraryPath,
  onSettings,
  onLibraryChanged,
  onOpenTrash,
  onClose,
  notify
}: PreferencesProps): React.JSX.Element {
  const [section, setSection] = useState<Section>('general')
  const [folderProblem, setFolderProblem] = useState<string | null>(null)
  // Switching away from a library that has projects waits for the user to read the notice.
  const [pendingSwitch, setPendingSwitch] = useState<{
    check: FolderCheck
    projectCount: number
  } | null>(null)

  const change = async (next: SettingsChange): Promise<void> => {
    try {
      onSettings(await api.updateSettings(next))
    } catch (e) {
      notify(`Couldn’t save your preferences. ${(e as Error).message}`)
    }
  }

  const changeLibrary = async (): Promise<void> => {
    const chosen = await api.chooseFolder(libraryPath)
    if (!chosen || chosen === libraryPath) return
    setFolderProblem(null)
    try {
      const check = await api.checkFolder(chosen)
      if (!check.usable) {
        setFolderProblem(check.problem ?? 'That folder can’t be used.')
        return
      }
      const { projects, unreadable } = await api.listProjects()
      const projectCount = projects.length + unreadable.length
      if (projectCount > 0) {
        setPendingSwitch({ check, projectCount })
        return
      }
      await switchTo(chosen)
    } catch (e) {
      setFolderProblem((e as Error).message)
    }
  }

  const switchTo = async (path: string): Promise<void> => {
    setPendingSwitch(null)
    try {
      onLibraryChanged(await api.useLibrary(path))
    } catch (e) {
      setFolderProblem((e as Error).message)
    }
  }

  return (
    <>
      <Dialog title="Preferences" onClose={onClose} className="preferences" hideTitle>
        <nav className="pref-nav" aria-label="Preferences sections">
          <div className="pref-heading" aria-hidden="true">
            Preferences
          </div>
          <button
            className={section === 'general' ? 'pref-tab active' : 'pref-tab'}
            aria-current={section === 'general'}
            onClick={() => setSection('general')}
          >
            General
          </button>
          <button
            className={section === 'about' ? 'pref-tab active' : 'pref-tab'}
            aria-current={section === 'about'}
            onClick={() => setSection('about')}
          >
            About
          </button>
        </nav>
        <div className="pref-body">
          {section === 'general' ? (
            <>
              <div className="label">General</div>
              <Row title="Library folder" detail="Where all projects are kept.">
                <span className="mono path">{libraryPath}</span>
                <button className="button small-control" onClick={() => void changeLibrary()}>
                  Change
                </button>
              </Row>
              {folderProblem && <p className="field-note danger pref-note">{folderProblem}</p>}
              <Row
                title="Adding files from this PC"
                detail="Ask on first drop, then use your choice."
              >
                <Segmented<AddFilesSetting>
                  label="Adding files from this PC"
                  value={settings.addFiles}
                  options={[
                    ['ask', 'Ask'],
                    ['copy', 'Copy'],
                    ['link', 'Link']
                  ]}
                  onChange={(addFiles) => void change({ addFiles })}
                />
              </Row>
              <Row
                title="Snap to items and grid"
                detail="Hold Alt while dragging to temporarily disable."
              >
                <button
                  role="switch"
                  aria-checked={settings.snapping}
                  aria-label="Snap to items and grid"
                  className="switch"
                  onClick={() => void change({ snapping: !settings.snapping })}
                >
                  <span className="switch-knob" />
                </button>
              </Row>
              <Row title="Theme">
                <Segmented<ThemeSetting>
                  label="Theme"
                  value={settings.theme}
                  options={[
                    ['system', 'System'],
                    ['light', 'Light'],
                    ['dark', 'Dark']
                  ]}
                  onChange={(theme) => void change({ theme })}
                />
              </Row>
              <Row title="Trash" detail="Deleted projects wait here until you empty it.">
                <button className="button small-control" onClick={onOpenTrash}>
                  Open Trash
                </button>
              </Row>
            </>
          ) : (
            <About />
          )}
        </div>
      </Dialog>
      {pendingSwitch && (
        <ConfirmDialog
          title="Your projects won’t move"
          body={switchNotice(libraryPath, pendingSwitch.projectCount, pendingSwitch.check)}
          confirmLabel="Switch folder"
          tone="neutral"
          onConfirm={() => void switchTo(pendingSwitch.check.path)}
          onCancel={() => setPendingSwitch(null)}
        />
      )}
    </>
  )
}

/**
 * Moving projects to a new library folder is V1.x (D-048). Until then,
 * switching only changes which folder Troveboard shows, and says so.
 */
function switchNotice(oldPath: string, count: number, check: FolderCheck): string {
  const existing =
    check.hasLibrary && check.projectCount > 0
      ? ` The new folder already has ${formatProjects(check.projectCount)}, which will show instead.`
      : ''
  return (
    `Your ${formatProjects(count)} will stay in ${oldPath}.${existing} ` +
    'To take them with you, move their folders into the new folder in File Explorer first. ' +
    'You can switch back any time.'
  )
}

function Row({
  title,
  detail,
  children
}: {
  title: string
  detail?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="pref-row">
      <div>
        <div className="pref-row-title">{title}</div>
        {detail && <div className="pref-row-detail">{detail}</div>}
      </div>
      <div className="pref-row-control">{children}</div>
    </div>
  )
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}): React.JSX.Element {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([option, text]) => (
        <button
          key={option}
          role="radio"
          aria-checked={value === option}
          className={value === option ? 'segment active' : 'segment'}
          onClick={() => onChange(option)}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

function About(): React.JSX.Element {
  const [info, setInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    void api.getAppInfo().then(setInfo)
  }, [])
  return (
    <>
      <div className="label">About</div>
      <div className="about">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">Troveboard</span>
        </div>
        <p className="mono about-version">Version {info?.version ?? ''}</p>
        <p>An offline moodboard. Your projects stay on this PC: no accounts, no cloud.</p>
        <p className="muted">Free and open source under the GNU GPL v3.</p>
      </div>
    </>
  )
}
