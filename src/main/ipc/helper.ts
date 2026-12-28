import { z } from 'zod'
import { CH, type Channel } from '@shared/channels'
import type { HelperFeature } from '../features'
import type { Handle } from './handle'

export interface HelperDeps {
  handle: Handle
  send: (channel: Channel, payload: unknown) => void
  helper: HelperFeature
}

export function registerHelper(d: HelperDeps): void {
  d.handle(CH.helperStatus, z.tuple([]), () => d.helper.status())
  d.handle(CH.helperInstall, z.tuple([]), () => d.helper.install())
  d.handle(CH.helperRemove, z.tuple([]), () => d.helper.remove())
  d.helper.onStatus((s) => d.send(CH.helperChanged, s))
}
