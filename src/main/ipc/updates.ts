import { z } from 'zod'
import { CH, type Channel } from '@shared/channels'
import type { UpdatesFeature } from '../features'
import type { Handle } from './handle'

export interface UpdatesDeps {
  handle: Handle
  send: (channel: Channel, payload: unknown) => void
  updates: UpdatesFeature
}

export function registerUpdates(d: UpdatesDeps): void {
  d.handle(CH.updatesStatus, z.tuple([]), () => d.updates.status())
  d.handle(CH.updatesCheck, z.tuple([]), () => d.updates.check())
  d.handle(CH.updatesDownload, z.tuple([]), () => d.updates.download())
  d.handle(CH.updatesInstall, z.tuple([]), () => d.updates.install())
  d.updates.onStatus((s) => d.send(CH.updatesChanged, s))
}
