import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannel, type TroveboardApi } from '@shared/api'

const api: TroveboardApi = {
  getAppInfo: () => ipcRenderer.invoke(IpcChannel.GetAppInfo)
}

contextBridge.exposeInMainWorld('troveboard', api)
