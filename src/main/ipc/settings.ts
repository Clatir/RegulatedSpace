import { z } from 'zod'
import { CH, type Channel } from '@shared/channels'
import { SettingsPatch, type SettingsStore } from '../settings'
import type { Handle } from './handle'

export interface SettingsDeps {
  handle: Handle
  send: (channel: Channel, payload: unknown) => void
  settings: SettingsStore
}

export function registerSettings(d: SettingsDeps): void {
  d.handle(CH.settingsGet, z.tuple([]), () => d.settings.get())
  d.handle(CH.settingsSet, z.tuple([SettingsPatch]), (patch) => d.settings.set(patch))
  d.settings.onChange((s) => d.send(CH.settingsChanged, s))
}
