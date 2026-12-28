/** What the scan thread can do. The same class runs in a worker (`worker.ts`) and, in tests, in place. */
import { readFileSync } from 'node:fs'
import type { CloudPlace, Growth, KindId, KindRow, MapTile, NodeRow, OldFiles, Page, ScanOverview, ScanSummary, SortKey } from '@shared/api'
import { compareScans } from '@scan/growth'
import { oldFiles } from '@scan/old'
import { specialRows } from '@scan/balance'
import { CATALOG } from '@shared/catalog'
import type { Places } from '@shared/catalog/types'
import { type CleanFound, findCategory } from '@scan/catalog'
import { findPath, fold } from '@scan/tree'
import { ScanView } from '@scan/view'
import { ScanHistory } from './history'

export interface ScanItem {
  node: number
  path: string
  record: number
  seq: number
  bytes: number
  files: number
  keep: boolean
  inBin: boolean
}

export interface ScanPlace {
  scanId: string
  node: number
  at: number
  bytes: number
  files: number
}

/** Two opened scans are enough for a comparison; one of 2 million files takes about 250 MB. */
const OPEN_VIEWS = 2
const PAGE = 500

export class ScanEngine {
  private readonly history: ScanHistory
  private views: ScanView[] = []
  private keepPaths: string[] = []
  private binned: { path: string; movedAt: number }[] = []

  constructor(dir: string) {
    this.history = new ScanHistory(dir)
  }

  private open(v: ScanView): ScanView {
    v.setKeep(this.keepPaths)
    v.setBin(this.binned)
    this.views = [v, ...this.views.filter((x) => x.id !== v.id)].slice(0, OPEN_VIEWS)
    return v
  }

  private view(id: string): ScanView {
    const at = this.views.findIndex((v) => v.id === id)
    if (at === 0) return this.views[0]!
    if (at > 0) return this.open(this.views[at]!)
    return this.open(new ScanView(id, this.history.read(id)))
  }

  private node(v: ScanView, i: number): number {
    if (!v.has(i)) throw new Error('Nie ma takiego miejsca w tym skanie.')
    return i
  }

  /** Takes over the file a helper wrote; the caller removes it. */
  take(id: string, file: string): ScanSummary {
    const bytes = readFileSync(file)
    const v = new ScanView(id, bytes)
    const summary = v.summary()
    this.history.save(summary, bytes)
    this.open(v)
    return summary
  }

  list(): ScanSummary[] {
    return this.history.list()
  }

  remove(id: string): void {
    this.views = this.views.filter((v) => v.id !== id)
    this.history.remove(id)
  }

  keep(paths: string[]): void {
    this.keepPaths = paths
    for (const v of this.views) v.setKeep(paths)
  }

  /** The content of the quarantine: the same places in a scan from before the move are marked. */
  bin(moved: { path: string; movedAt: number }[]): void {
    this.binned = moved
    for (const v of this.views) v.setBin(moved)
  }

  overview(id: string): ScanOverview {
    return this.view(id).overview()
  }

  children(id: string, node: number, o: { sort: SortKey; desc: boolean; offset: number; limit: number }): Page<NodeRow> {
    const v = this.view(id)
    return v.children(this.node(v, node), { ...o, ...page(o) })
  }

  trail(id: string, node: number): NodeRow[] {
    const v = this.view(id)
    return v.trail(this.node(v, node))
  }

  map(id: string, node: number, w: number, h: number): MapTile[] {
    const v = this.view(id)
    const side = (x: number): number => Math.min(8000, Math.max(0, Number.isFinite(x) ? x : 0))
    return v.map(this.node(v, node), side(w), side(h))
  }

  largest(id: string, o: { kind?: KindId; offset: number; limit: number }): Page<NodeRow> {
    return this.view(id).largest({ ...o, ...page(o) })
  }

  kinds(id: string): KindRow[] {
    return this.view(id).kindRows()
  }

  cloud(id: string): CloudPlace[] {
    return this.view(id).cloud()
  }

  names(id: string, node: number): string[] {
    const v = this.view(id)
    return v.otherNames(this.node(v, node))
  }

  old(id: string, o: { minBytes: number; days: number; offset: number; limit: number; now: number }): OldFiles {
    return oldFiles(this.view(id), o)
  }

  growth(newerId: string, olderId: string): Growth {
    const older = this.view(olderId)
    const newer = this.view(newerId)
    const { files, rows } = compareScans(older, newer)
    const before = new Map(specialRows(older.s, older.t).map((r) => [r.id, r]))
    const special = specialRows(newer.s, newer.t).map((r) => {
      const was = before.get(r.id)?.bytes ?? 0
      before.delete(r.id)
      return { ...r, bytes: r.bytes - was }
    })
    for (const r of before.values()) special.push({ ...r, bytes: -r.bytes })
    const a = older.summary()
    const b = newer.summary()
    return { newer: b, older: a, change: b.balance.usedByWindows - a.balance.usedByWindows, files, special: special.filter((r) => r.bytes !== 0), rows }
  }

  /** What the service needs to move these places: the same thing it was during the scan, or nothing happens. */
  items(id: string, nodes: number[]): ScanItem[] {
    const v = this.view(id)
    return nodes.map((n) => {
      const r = v.row(this.node(v, n))
      return { node: n, path: r.path, record: v.s.record[n]!, seq: v.s.seq[n]!, bytes: r.alloc, files: r.files, keep: r.keep, inBin: r.inBin }
    })
  }

  /** What each category of the catalog finds in the newest scan of every disk whose files can go to the quarantine. */
  clean(places: Places, now: number, only?: string): { at: number; scanId: string; found: CleanFound[] }[] {
    const scans = this.history.list().filter((s) => s.volume.fs === 'NTFS' && s.volume.kind !== 'network')
    const newest = scans.filter((s, i) => scans.findIndex((x) => x.volume.path === s.volume.path) === i)
    return newest.map((s) => {
      const v = this.view(s.id)
      const found = CATALOG.filter((c) => !only || c.id === only).map((c) => findCategory(v, c, places, now))
      return { at: s.finishedAt, scanId: s.id, found: only ? found : found.map((f) => ({ ...f, items: [], count: f.items.length })) }
    })
  }

  /** Each path in the newest scan of its disk; null = no scan, or not in it. */
  places(paths: string[]): (ScanPlace | null)[] {
    const scans = this.history.list()
    const out: (ScanPlace | null)[] = paths.map(() => null)
    const roots = [...new Set(scans.map((s) => s.volume.path))]
    for (const root of roots) {
      const mine = paths.flatMap((p, i) => (fold(`${p}\\`).startsWith(fold(root)) ? [i] : []))
      const newest = scans.find((s) => s.volume.path === root)
      if (!mine.length || !newest) continue
      const v = this.view(newest.id)
      for (const i of mine) {
        const node = findPath(v.s, v.t, paths[i]!)
        if (node > 0) out[i] = { scanId: newest.id, node, at: newest.finishedAt, bytes: v.t.alloc[node]!, files: v.t.files[node]! }
      }
    }
    return out
  }

  /** The row of one node, for an action on it (open the folder, „nie ruszać”). */
  row(id: string, node: number): NodeRow {
    const v = this.view(id)
    return v.row(this.node(v, node))
  }
}

const page = (o: { offset: number; limit: number }): { offset: number; limit: number } => ({
  offset: Math.max(0, Math.floor(o.offset) || 0),
  limit: Math.min(PAGE, Math.max(0, Math.floor(o.limit) || 0))
})

type Methods = { [K in keyof ScanEngine as ScanEngine[K] extends (...a: never[]) => unknown ? K : never]: ScanEngine[K] }
/** The engine as the main process sees it: every answer is a promise. */
export type RemoteEngine = { [K in keyof Methods]: (...a: Parameters<Methods[K]>) => Promise<ReturnType<Methods[K]>> }
export type EngineCall = { id: number; method: keyof Methods; args: unknown[] }
export type EngineReply = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string }
