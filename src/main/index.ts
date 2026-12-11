import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { IpcChannel } from '@shared/api'
import { windowBackground } from '@shared/theme'
import { loadSettings, registerIpc } from './ipc'

// Tests run the app against a throwaway data folder. Set before anything reads it.
if (process.env['TROVEBOARD_USER_DATA']) {
  app.setPath('userData', process.env['TROVEBOARD_USER_DATA'])
}

/** How long the window gets to save before closing anyway (it may have crashed). */
const CLOSE_SAVE_TIMEOUT_MS = 5000

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: 'Troveboard',
    backgroundColor: windowBackground(nativeTheme.shouldUseDarkColors),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => win.show())

  // Never navigate the app window away from the app, and send any link a user
  // clicks to their default browser instead of a new Electron window.
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  saveBeforeClosing(win)

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

/**
 * Before the window closes, ask it to save any pending changes. If the save
 * fails, ask the user before closing, so work is never lost without warning.
 */
function saveBeforeClosing(win: BrowserWindow): void {
  let closing = false
  win.on('close', (event) => {
    if (closing) return
    event.preventDefault()

    let answered = false
    const finish = (saved: boolean): void => {
      if (answered) return
      answered = true
      clearTimeout(timer)
      ipcMain.removeListener(IpcChannel.CloseReply, onReply)
      if (saved) {
        closing = true
        win.close()
        return
      }
      const choice = dialog.showMessageBoxSync(win, {
        type: 'warning',
        title: 'Troveboard',
        message: 'Your latest changes couldn’t be saved.',
        detail: 'If you close now, they’ll be lost.',
        buttons: ['Keep Troveboard open', 'Close without saving'],
        defaultId: 0,
        cancelId: 0
      })
      if (choice === 1) {
        closing = true
        win.close()
      }
    }
    const onReply = (replyEvent: Electron.IpcMainEvent, saved: unknown): void => {
      if (replyEvent.sender === win.webContents) finish(saved === true)
    }
    // No answer in time means the page is stuck; nothing more can be saved.
    const timer = setTimeout(() => finish(true), CLOSE_SAVE_TIMEOUT_MS)
    ipcMain.on(IpcChannel.CloseReply, onReply)
    win.webContents.send(IpcChannel.BeforeClose)
  })
}

// Keep the window background in step with the theme, so it never flashes the
// wrong colour. The page itself switches via prefers-color-scheme.
nativeTheme.on('updated', () => {
  for (const win of BrowserWindow.getAllWindows()) {
    win.setBackgroundColor(windowBackground(nativeTheme.shouldUseDarkColors))
  }
})

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  void app.whenReady().then(async () => {
    app.setAppUserModelId('app.troveboard')
    await loadSettings()
    registerIpc()
    createWindow()
  })

  app.on('window-all-closed', () => app.quit())
}
