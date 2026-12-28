/** What the scan thread can do. The same class runs in a worker (`worker.ts`) and, in tests, in place. */
import { readFileSync } from 'node:fs'
import type { CloudPlace, Growth, KindId, KindRow, MapTile, NodeRow, Page, ScanOverview, ScanSummary, SortKey } from '@shared/api'
import { compareScans } from '@scan/growth'
import { specialRows } from '@scan/balance'
import { ScanView } from '@scan/view'
import { ScanHistory } from './history'

/** Two opened scans are enough for a comparison; one of 2 million files takes about 250 MB. */
const OPEN_VIEWS = 2
const PAGE = 500

export class ScanEngine {
  private readonly history: ScanHistory
  private views: ScanView[] = []
  private keepPaths: string[] = []

  constructor(dir: string) {
    this.history = new ScanHistory(dir)
  }

  private open(v: ScanView): ScanView {
    v.setKeep(this.keepPaths)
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
