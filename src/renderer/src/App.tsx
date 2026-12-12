import { useCallback, useEffect, useRef, useState } from 'react'
import type { Startup } from '@shared/api'
import type { SettingsChange } from '@shared/settings'
import { Notice } from './components/Notice'
import { Preferences } from './dialogs/Preferences'
import { Trash } from './dialogs/Trash'
import { Board } from './screens/Board'
import { FirstRun, LibraryMissing } from './screens/FirstRun'
import { Home } from './screens/Home'

const api = window.troveboard

type Screen = { kind: 'home' } | { kind: 'board'; folder: string }
type OpenDialog = 'preferences' | 'trash' | null

export function App(): React.JSX.Element {
  const [startup, setStartup] = useState<Startup | null>(null)
  const [screen, setScreen] = useState<Screen>({ kind: 'home' })
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [homeRefresh, setHomeRefresh] = useState(0)
  const flush = useRef<(() => Promise<boolean>) | null>(null)

  const notify = useCallback((message: string) => setNotice(message), [])
  const dismiss = useCallback(() => setNotice(null), [])

  /** Apply a preference at once, then save it; say so if saving fails. */
  const changeSettings = (change: SettingsChange): void => {
    setStartup((s) => s && { ...s, settings: { ...s.settings, ...change } })
    api
      .updateSettings(change)
      .catch((e: Error) => notify(`Couldn’t save your preferences. ${e.message}`))
  }

  useEffect(() => {
    api.getStartup().then(
      (result) => {
        setStartup(result)
        if (result.settingsProblem) setNotice(result.settingsProblem)
      },
      (e: Error) => setNotice(`Troveboard couldn’t start properly. ${e.message}`)
    )
    // Closing the window: save the open board first (main waits for the answer).
    api.onBeforeClose(async () => (flush.current ? flush.current() : true))
  }, [])

  const libraryReady = (next: Startup): void => {
    setStartup(next)
    setScreen({ kind: 'home' })
    setDialog(null)
    setHomeRefresh((n) => n + 1)
  }

  const noticeView = notice && <Notice message={notice} onDismiss={dismiss} />
  if (!startup) {
    return (
      <>
        <main className="center-stage" aria-busy="true" />
        {noticeView}
      </>
    )
  }

  const { library } = startup
  if (library.state !== 'ready') {
    return (
      <>
        {library.state === 'first-run' ? (
          <FirstRun suggestedPath={library.suggestedPath} onReady={libraryReady} />
        ) : (
          <LibraryMissing path={library.path} onReady={libraryReady} />
        )}
        {noticeView}
      </>
    )
  }

  return (
    <>
      {screen.kind === 'board' ? (
        <Board
          key={screen.folder}
          folder={screen.folder}
          onBack={() => {
            setScreen({ kind: 'home' })
            setHomeRefresh((n) => n + 1)
          }}
          notify={notify}
          noteColor={startup.settings.noteColor}
          savedColors={startup.settings.savedColors}
          onSettings={changeSettings}
          registerFlush={(fn) => {
            flush.current = fn
          }}
        />
      ) : (
        <Home
          libraryPath={library.path}
          refreshKey={homeRefresh}
          sort={startup.settings.homeSort}
          sortReversed={startup.settings.homeSortReversed}
          onSortChange={changeSettings}
          onOpen={(folder) => setScreen({ kind: 'board', folder })}
          onOpenPreferences={() => setDialog('preferences')}
          onOpenTrash={() => setDialog('trash')}
          notify={notify}
        />
      )}

      {dialog === 'preferences' && (
        <Preferences
          settings={startup.settings}
          libraryPath={library.path}
          onSettings={(settings) => setStartup({ ...startup, settings })}
          onLibraryChanged={libraryReady}
          onOpenTrash={() => setDialog('trash')}
          onClose={() => setDialog(null)}
          notify={notify}
        />
      )}
      {dialog === 'trash' && (
        <Trash
          onClose={() => setDialog(null)}
          onChanged={() => setHomeRefresh((n) => n + 1)}
          notify={notify}
        />
      )}
      {noticeView}
    </>
  )
}
