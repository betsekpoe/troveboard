/**
 * The typed bridge between the window (renderer) and the main process.
 *
 * Ground rule: the window's code never touches the disk. Everything it needs
 * from the system goes through this small API, exposed by the preload script
 * as `window.troveboard`. Keep it minimal and add to it one milestone at a time.
 */

/** IPC channel names, shared by main and preload so they can't drift apart. */
export const IpcChannel = {
  GetAppInfo: 'app:get-info'
} as const

export interface AppInfo {
  name: string
  version: string
  platform: string
}

export interface TroveboardApi {
  getAppInfo(): Promise<AppInfo>
}
