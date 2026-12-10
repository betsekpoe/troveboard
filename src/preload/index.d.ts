import type { TroveboardApi } from '../shared/api'

declare global {
  interface Window {
    troveboard: TroveboardApi
  }
}

export {}
