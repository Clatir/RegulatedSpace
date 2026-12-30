import { z } from 'zod'
import { CH, type Channel } from '@shared/channels'
import type { ScanFeature } from '../features'
import type { Handle } from './handle'

export interface ScanDeps {
  handle: Handle
  send: (channel: Channel, payload: unknown) => void
  scan: ScanFeature
}

/** The id names a file of the history: no separators, no dots at the start. */
const ScanId = z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/)
const Node = z.number().int().min(0)
const Offset = z.number().int().min(0)
/** The window asks only for the rows it shows (docs/kontrakty.md 4). */
const Limit = z.number().int().min(1).max(500)
const Kind = z.enum(['gry', 'filmy', 'zdjecia', 'muzyka', 'programy', 'system', 'dokumenty', 'kod', 'archiwa', 'maszyny', 'kosz', 'kwarantanna', 'inne'])
const Pixels = z.number().min(0).max(32767)
const Sort = z.enum(['alloc', 'size', 'name', 'files', 'mtime'])
const Moment = z.number().int().min(0).max(8.64e15)
const Search = z.strictObject({ text: z.string().max(1000), what: z.enum(['files', 'folders']).optional(), kind: Kind.optional(), minBytes: z.number().int().min(0).optional(), before: Moment.optional(), after: Moment.optional(), offset: Offset, limit: Limit })
const Scan = z.tuple([ScanId])
const ScanNode = z.tuple([ScanId, Node])

export function registerScan(d: ScanDeps): void {
  const s = d.scan
  d.handle(CH.scanVolumes, z.tuple([]), () => s.volumes())
  d.handle(CH.scanSilent, z.tuple([]), () => s.silent())
  d.handle(CH.scanStart, z.tuple([z.string().min(1).max(32767)]), (path) => s.start(path))
  d.handle(CH.scanCancel, z.tuple([z.string().min(1).max(32767).optional()]), (path) => s.cancel(path))
  d.handle(CH.scanProgress, z.tuple([]), () => s.progress())
  d.handle(CH.scanList, z.tuple([]), () => s.list())
  d.handle(CH.scanDamaged, z.tuple([]), () => s.damaged())
  d.handle(CH.scanRemoveDamaged, z.tuple([]), () => s.removeDamaged())
  d.handle(CH.scanRemove, Scan, (id) => s.remove(id))
  d.handle(CH.scanOverview, Scan, (id) => s.overview(id))
  d.handle(CH.scanChildren, z.tuple([ScanId, Node, z.strictObject({ sort: Sort, desc: z.boolean(), offset: Offset, limit: Limit })]), (id, node, o) => s.children(id, node, o))
  d.handle(CH.scanTrail, ScanNode, (id, node) => s.trail(id, node))
  d.handle(CH.scanRows, z.tuple([ScanId, z.array(Node).max(100_000)]), (id, nodes) => s.rows(id, nodes))
  d.handle(CH.scanMap, z.tuple([ScanId, Node, Pixels, Pixels]), (id, node, w, h) => s.map(id, node, w, h))
  d.handle(CH.scanLargest, z.tuple([ScanId, z.strictObject({ kind: Kind.optional(), offset: Offset, limit: Limit })]), (id, o) => s.largest(id, o))
  d.handle(CH.scanCrowds, Scan, (id) => s.crowds(id))
  d.handle(CH.scanSearch, z.tuple([ScanId, Search]), (id, q) => s.search(id, q))
  d.handle(CH.scanKinds, Scan, (id) => s.kinds(id))
  d.handle(CH.scanUsage, z.tuple([z.string().max(600)]), async (key) => s.usage(key))
  d.handle(CH.scanAcross, z.tuple([z.array(ScanId).min(1).max(26)]), (ids) => s.across(ids))
  d.handle(CH.scanCloud, Scan, (id) => s.cloud(id))
  d.handle(CH.scanNames, ScanNode, (id, node) => s.names(id, node))
  d.handle(CH.scanOld, z.tuple([ScanId, z.strictObject({ minBytes: z.number().int().min(1), days: z.number().int().min(1).max(36_500), offset: z.number().int().min(0), limit: z.number().int().min(1).max(500) })]), (id, o) => s.old(id, o))
  d.handle(CH.scanGrowth, z.tuple([ScanId, ScanId]), (id, older) => s.growth(id, older))
  d.handle(CH.scanReveal, ScanNode, (id, node) => s.reveal(id, node))
  d.handle(CH.scanKeep, z.tuple([ScanId, Node, z.boolean()]), (id, node, on) => s.keep(id, node, on))
  s.onProgress((p) => d.send(CH.scanProgressChanged, p))
}
