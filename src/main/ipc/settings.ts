import { z } from 'zod'
import { CH, type Channel } from '@shared/channels'
import { KeptPath, SettingsPatch, type SettingsStore } from '../settings'
import type { Handle } from './handle'

export interface SettingsDeps {
  handle: Handle
  send: (channel: Channel, payload: unknown) => void
  settings: SettingsStore
}

export function registerSettings(d: SettingsDeps): void {
  d.handle(CH.settingsGet, z.tuple([]), () => d.settings.get())
  d.handle(CH.settingsSet, z.tuple([SettingsPatch]), (patch) => d.settings.set(patch))
  d.handle(CH.settingsKeep, z.tuple([KeptPath, z.boolean(), z.number().int().min(0).nullable()]), (path, on, at) =>
    d.settings.update(({ keep }) => {
      if (on === keep.includes(path)) return {}
      if (!on) return { keep: keep.filter((p) => p !== path) }
      return { keep: keep.toSpliced(at ?? keep.length, 0, path) }
    })
  )
  d.settings.onChange((s) => d.send(CH.settingsChanged, s))
}
