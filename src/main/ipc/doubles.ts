import { z } from 'zod'
import { CH, type Channel } from '@shared/channels'
import type { DoublesFeature } from '../features'
import type { Handle } from './handle'

const ScanId = z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/)
const Whole = z.number().int().min(1)

export function registerDoubles(d: { handle: Handle; send: (channel: Channel, payload: unknown) => void; doubles: DoublesFeature }): void {
  const { doubles } = d
  d.handle(CH.doublesFind, z.tuple([z.strictObject({ scanIds: z.array(ScanId).min(1).max(26), minBytes: Whole })]), (o) => doubles.find(o))
  d.handle(CH.doublesStop, z.tuple([]), () => doubles.stop())
  d.handle(CH.doublesProgress, z.tuple([]), () => doubles.progress())
  d.handle(CH.doublesLast, z.tuple([]), () => doubles.last())
  d.handle(CH.doublesTake, z.tuple([Whole, z.array(Whole).min(1).max(100_000), z.boolean()]), (run, ids, forGood) => doubles.take(run, ids, forGood))
  doubles.onProgress((p) => d.send(CH.doublesProgressChanged, p))
}
