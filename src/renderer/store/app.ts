/** What the window knows of the program: its version, the settings, the helper and the updates, kept current. */
import { create } from 'zustand'
import type { AppInfo, HelperStatus, Settings, UpdateStatus } from '@shared/api'
import { toastError } from './toasts'

export interface AppState {
  info: AppInfo | null
  settings: Settings | null
  helper: HelperStatus | null
  updates: UpdateStatus | null
}

export const useApp = create<AppState>(() => ({ info: null, settings: null, helper: null, updates: null }))

/** First the listening, then the question: an answer older than an event that came meanwhile is dropped. */
function follow<K extends keyof AppState>(key: K, listen: ((cb: (v: NonNullable<AppState[K]>) => void) => unknown) | null, ask: () => Promise<NonNullable<AppState[K]>>): void {
  let told = false
  listen?.((value) => {
    told = true
    useApp.setState({ [key]: value } as Partial<AppState>)
  })
  void ask()
    .then((value) => {
      if (!told) useApp.setState({ [key]: value } as Partial<AppState>)
    })
    .catch(toastError)
}

export function loadApp(): void {
  follow('info', null, () => window.rs.app.info())
  follow('settings', window.rs.settings.onChange, () => window.rs.settings.get())
  follow('helper', window.rs.helper.onStatus, () => window.rs.helper.status())
  follow('updates', window.rs.updates.onStatus, () => window.rs.updates.status())
}
