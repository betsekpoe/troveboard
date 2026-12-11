import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannel, type IpcResult, type TroveboardApi } from '@shared/api'

/** Call the main process and turn its { ok, message } answer back into a value or an Error. */
async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T>
  if (result.ok) return result.value
  throw new Error(result.message)
}

let beforeClose: (() => Promise<boolean>) | undefined
ipcRenderer.on(IpcChannel.BeforeClose, () => {
  void (async () => {
    let saved = true
    try {
      if (beforeClose) saved = await beforeClose()
    } catch {
      saved = false
    }
    ipcRenderer.send(IpcChannel.CloseReply, saved)
  })()
})

const api: TroveboardApi = {
  getAppInfo: () => call(IpcChannel.GetAppInfo),
  getStartup: () => call(IpcChannel.GetStartup),
  updateSettings: (change) => call(IpcChannel.UpdateSettings, change),

  chooseFolder: (startIn) => call(IpcChannel.ChooseFolder, startIn),
  checkFolder: (path) => call(IpcChannel.CheckFolder, path),
  useLibrary: (path) => call(IpcChannel.UseLibrary, path),

  listProjects: () => call(IpcChannel.ListProjects),
  createProject: (name) => call(IpcChannel.CreateProject, name),
  readProject: (folder) => call(IpcChannel.ReadProject, folder),
  saveProject: (folder, doc) => call(IpcChannel.SaveProject, folder, doc),
  renameProject: (folder, name) => call(IpcChannel.RenameProject, folder, name),
  duplicateProject: (folder) => call(IpcChannel.DuplicateProject, folder),
  showProjectInFolder: (folder) => call(IpcChannel.ShowProjectInFolder, folder),
  moveToTrash: (folder) => call(IpcChannel.MoveToTrash, folder),

  listTrash: () => call(IpcChannel.ListTrash),
  restoreFromTrash: (entry) => call(IpcChannel.RestoreFromTrash, entry),
  deleteForever: (entry) => call(IpcChannel.DeleteForever, entry),
  emptyTrash: () => call(IpcChannel.EmptyTrash),

  onBeforeClose: (handler) => {
    beforeClose = handler
  }
}

contextBridge.exposeInMainWorld('troveboard', api)
