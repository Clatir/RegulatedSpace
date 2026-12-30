/** What the scan thread can do. The same class runs in a worker (`worker.ts`) and, in tests, in place. */
import { readFileSync } from 'node:fs'
import type { AcrossDisks, CloudPlace, CrowdPlace, DamagedScan, Growth, KindId, KindRow, MapTile, NodeRow, OldFiles, Page, ScanOverview, ScanSummary, SearchPage, SearchQuery, SortKey } from '@shared/api'
import type { AwayPlace } from '@shared/bin'
import { compareScans } from '@scan/growth'
import { oldFiles } from '@scan/old'
import { specialRows } from '@scan/balance'
import { CATALOG } from '@shared/catalog'
import type { Places } from '@shared/catalog/types'
import type { CrowdCategory } from '@shared/clean'
import { categoriesOf, type CleanFound, findCategory } from '@scan/catalog'
import { findPaths, fold } from '@scan/tree'
import { candidates, comparable, sameLength, type DoubleCandidate } from '@scan/doubles'
import type { ProgramFolders } from '@scan/owned'
import type { LeftOut } from '@shared/doubles'
import { ScanView } from '@scan/view'
import { diskKey } from '@shared/scanFormat'
import { errorSentence } from '@shared/systemErrors'
import { ScanHistory } from './history'

/** Why a place cannot go, by `ScanView.quarantine`. */
const HOLDS = {
  część: 'To część kwarantanny tego programu. Zajmiesz się nią na ekranie „Kwarantanna”.',
  'w środku': 'W środku leży kwarantanna tego programu. Najpierw opróżnij ją na ekranie „Kwarantanna”, także na komputerach, które używają tego folderu, a potem zeskanuj dysk jeszcze raz.'
}

export interface ScanItem {
  node: number
  path: string
  /** By the scan. */
  network: boolean
  /** Both 0 on a network disk: the numbers of records mean nothing there. */
  record: number
  seq: number
  bytes: number
  files: number
  /** Of a single file on a network disk, ms UTC of a whole second: it stands for the numbers above. */
  mtime: number | null
  keep: boolean
  inBin: boolean
  gone: boolean
  /** Why it cannot go: a quarantine lies in it, or it is a part of one. null = neither. */
  barred: string | null
  /** A folder of a server that does not tell where its folders really lie. */
  linksUnknown: boolean
}

/** What the categories found in the newest scan of one disk. */
export interface CleanDisk {
  at: number
  /** What came to the disk after this moment may be missing from the scan. */
  startedAt: number
  letter: string | null
  scanId: string
  found: CleanFound[]
}

export interface ScanPlace {
  scanId: string
  node: number
  at: number
  bytes: number
  files: number
}

/** A comparison needs two opened scans, whatever they take. */
const LEAST_OPEN = 2
/** More stay open only within this: three disks of 1.5 million files each. Opening one of them again takes seconds. */
const OPEN_BYTES = 600 * 1024 * 1024
const PAGE = 500
const LARGEST_ACROSS = 200

export class ScanEngine {
  private readonly history: ScanHistory
  private views: ScanView[] = []
  private keepPaths: string[] = []
  private binned: AwayPlace[] = []
  /** Those being written down, and the last scan of each disk that could not be: shown until the program ends. */
  private unsaved: { view: ScanView; summary: ScanSummary; bytes: Uint8Array }[] = []
  /** Two scans never change, so neither does what lies between them. */
  private compared: { ids: string; growth: Growth } | null = null

  constructor(
    dir: string,
    clean = true,
    private readonly openBytes = OPEN_BYTES
  ) {
    this.history = new ScanHistory(dir, clean)
  }

  /** The one asked about last goes first; those asked about longest ago are closed. */
  private front(v: ScanView): ScanView {
    if (this.views[0] === v) return v
    let bytes = 0
    this.views = [v, ...this.views.filter((x) => x.id !== v.id)].filter((x, k) => (bytes += x.bytes) <= this.openBytes || k < LEAST_OPEN)
    return v
  }

  /** The marks are set once here; `keep` and `bin` keep them up to date in every open scan. */
  private made(id: string, bytes: Uint8Array): ScanView {
    const v = new ScanView(id, bytes)
    v.setKeep(this.keepPaths)
    v.setBin(this.binned)
    return this.front(v)
  }

  private view(id: string): ScanView {
    const open = this.views.find((v) => v.id === id) ?? this.unsaved.find((u) => u.summary.id === id)?.view
    return open ? this.front(open) : this.made(id, this.history.read(id))
  }

  private node(v: ScanView, i: number): number {
    if (!v.has(i)) throw new Error('Nie ma takiego miejsca w tym skanie.')
    return i
  }

  /** Takes over the file a helper wrote; the caller removes it, and then has the scan written down with `save`. */
  take(id: string, file: string): ScanSummary {
    const bytes = readFileSync(file)
    const v = this.made(id, bytes)
    const summary = v.summary()
    // One still being written down is on its way to the history.
    this.unsaved = [{ view: v, summary, bytes }, ...this.unsaved.filter((u) => !u.summary.unsaved || diskKey(u.summary.volume) !== diskKey(summary.volume))]
    return summary
  }

  /**
   * Writes a scan just taken down. On a full disk it cannot, and that disk is the one whose owner needs the answer most: the scan
   * is then shown from memory and says so. null = „Usuń z historii” came first, so there is no such scan.
   */
  async save(id: string): Promise<ScanSummary | null> {
    const last = this.unsaved.find((u) => u.summary.id === id)
    if (!last) return null
    const { unsaved: _, ...summary } = last.summary
    try {
      await this.history.save(summary, last.bytes)
    } catch (e) {
      if (!this.unsaved.includes(last)) return null
      last.summary = { ...summary, unsaved: (e as NodeJS.ErrnoException).code === 'ENOSPC' ? 'Na dysku zabrakło na niego miejsca.' : errorSentence(e) }
      return last.summary
    }
    if (!this.unsaved.includes(last)) {
      // When it cannot go, it is on the list after all, and the one who asked has to hear it.
      this.history.remove(id)
      return null
    }
    this.unsaved = this.unsaved.filter((u) => u !== last)
    return summary
  }

  list(): ScanSummary[] {
    const kept = this.history.list().filter((s) => !this.unsaved.some((u) => u.summary.id === s.id))
    return [...this.unsaved.map((u) => u.summary), ...kept].sort((a, b) => b.finishedAt - a.finishedAt)
  }

  damaged(): DamagedScan[] {
    return this.history.damaged()
  }

  removeDamaged(): void {
    this.history.removeDamaged()
  }

  remove(id: string): void {
    if (this.unsaved.some((u) => u.summary.id === id)) this.unsaved = this.unsaved.filter((u) => u.summary.id !== id)
    else this.history.remove(id)
    this.views = this.views.filter((v) => v.id !== id)
    if (this.compared?.ids.includes(id)) this.compared = null
  }

  keep(paths: string[]): void {
    this.keepPaths = paths
    for (const v of this.inMemory()) v.setKeep(paths)
  }

  private inMemory(): Set<ScanView> {
    return new Set([...this.views, ...this.unsaved.map((u) => u.view)])
  }

  /** What lies in the quarantine or was removed from it: the same places in a scan from before the move are marked. */
  bin(moved: AwayPlace[]): void {
    this.binned = moved
    for (const v of this.inMemory()) v.setBin(moved)
  }

  overview(id: string): ScanOverview {
    const unsaved = this.unsaved.find((u) => u.summary.id === id)?.summary.unsaved
    return { ...this.view(id).overview(), ...(unsaved && { unsaved }) }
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

  search(id: string, q: SearchQuery): SearchPage {
    return this.view(id).search(q)
  }

  /** Files that may have the same content, over several scans; each is opened in turn, so many disks need no more memory. */
  doubles(ids: string[], minBytes: number, programs: ProgramFolders): { files: DoubleCandidate[]; left: LeftOut } {
    const all = ids.map((id) => comparable(this.view(id), minBytes, programs))
    const nodes = sameLength(all)
    const left: LeftOut = { away: 0, owned: 0, cloud: 0, small: 0 }
    for (const a of all) for (const k of ['away', 'owned', 'cloud', 'small'] as const) left[k] += a.left[k]
    return { files: ids.flatMap((id, k) => candidates(this.view(id), nodes[k]!)), left }
  }

  crowds(id: string): CrowdPlace[] {
    return this.view(id).crowds()
  }

  largest(id: string, o: { kind?: KindId; offset: number; limit: number }): Page<NodeRow> {
    return this.view(id).largest({ ...o, ...page(o) })
  }

  /** One disk after another, so that many of them need no more memory than those that stay open anyway. */
  across(ids: string[]): AcrossDisks {
    const kinds = new Map<KindId, AcrossDisks['kinds'][number]>()
    const scans: ScanSummary[] = []
    const largest: AcrossDisks['largest'] = []
    ids.forEach((id, k) => {
      const v = this.view(id)
      scans.push(v.summary())
      for (const r of v.kindRows()) {
        const row = kinds.get(r.kind) ?? { kind: r.kind, name: r.name, alloc: ids.map(() => 0) }
        row.alloc[k] = r.alloc
        kinds.set(r.kind, row)
      }
      largest.push(...v.largest({ offset: 0, limit: LARGEST_ACROSS }).rows.map((row) => ({ scanId: id, row })))
    })
    const sum = (a: number[]): number => a.reduce((s, x) => s + x, 0)
    return {
      scans,
      kinds: [...kinds.values()].sort((a, b) => sum(b.alloc) - sum(a.alloc)),
      largest: largest.sort((a, b) => b.row.alloc - a.row.alloc).slice(0, LARGEST_ACROSS)
    }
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

  old(id: string, o: Parameters<typeof oldFiles>[1]): OldFiles {
    return oldFiles(this.view(id), o)
  }

  growth(newerId: string, olderId: string): Growth {
    const ids = `${newerId} ${olderId}`
    if (this.compared?.ids !== ids) this.compared = { ids, growth: this.compare(newerId, olderId) }
    return this.compared.growth
  }

  private compare(newerId: string, olderId: string): Growth {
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
    const far = v.s.header.volume.kind === 'network'
    return nodes.map((n) => {
      const r = v.row(this.node(v, n))
      return { node: n, path: r.path, network: far, record: far ? 0 : v.s.record[n]!, seq: far ? 0 : v.s.seq[n]!, bytes: r.alloc, files: r.files, mtime: far && !r.dir ? v.s.mtime[n]! * 1000 : null, keep: r.keep, inBin: r.inBin, gone: r.gone, barred: ((q) => q && HOLDS[q])(v.quarantine(n)), linksUnknown: r.dir && v.s.header.serverLinks === 'unknown' }
    })
  }

  /** What the categories find in these scans; `days` = the age chosen for those picked one by one. All of them come without their items. */
  clean(scans: string[], places: Places, now: number, days: number, only?: string[]): CleanDisk[] {
    return this.list().filter((s) => scans.includes(s.id)).map((s) => {
      const v = this.view(s.id)
      const found = CATALOG.filter((c) => !only || only.includes(c.id)).map((c) => findCategory(v, c, places, now, c.pick ? days : c.minAgeDays))
      return { at: s.finishedAt, startedAt: s.startedAt, letter: s.volume.letter, scanId: s.id, found: only ? found : found.map((f) => ({ ...f, items: [] })) }
    })
  }

  /** The folders of „Małe pliki” that a category of the cleaning would empty. */
  crowdCategories(id: string, places: Places, now: number): CrowdCategory[] {
    const v = this.view(id)
    const nodes = v.crowds().map((c) => c.row.id)
    return categoriesOf(v, nodes, CATALOG, places, now).flatMap((category, i) => (category ? [{ node: nodes[i]!, category }] : []))
  }

  /**
   * Each path in the newest scan of its disk; null = no scan, or not in it. `present` = the disks in the computer now
   * (`diskKey`): a letter passes from one disk to another, and a scan of the one before says nothing about this one.
   */
  places(paths: string[], present?: readonly string[]): (ScanPlace | null)[] {
    const scans = this.list().filter((s) => !present || present.includes(diskKey(s.volume)))
    const out: (ScanPlace | null)[] = paths.map(() => null)
    const roots = [...new Set(scans.map((s) => s.volume.path))]
    for (const root of roots) {
      const mine = paths.flatMap((p, i) => (fold(`${p}\\`).startsWith(fold(root)) ? [i] : []))
      const newest = scans.find((s) => s.volume.path === root)
      if (!mine.length || !newest) continue
      const v = this.view(newest.id)
      const nodes = findPaths(v.s, v.t, mine.map((i) => paths[i]!))
      for (const [k, i] of mine.entries()) {
        const node = nodes[k]!
        if (node > 0) out[i] = { scanId: newest.id, node, at: newest.finishedAt, bytes: v.t.alloc[node]!, files: v.t.files[node]! }
      }
    }
    return out
  }

  /** The row of one node, for an action on it (open the folder, „nie ruszać”). */
  row(id: string, node: number): NodeRow {
    return this.rows(id, [node])[0]!
  }

  rows(id: string, nodes: number[]): NodeRow[] {
    const v = this.view(id)
    return nodes.map((n) => v.row(this.node(v, n)))
  }
}

const page = (o: { offset: number; limit: number }): { offset: number; limit: number } => ({
  offset: Math.max(0, Math.floor(o.offset) || 0),
  limit: Math.min(PAGE, Math.max(0, Math.floor(o.limit) || 0))
})

type Methods = { [K in keyof ScanEngine as ScanEngine[K] extends (...a: never[]) => unknown ? K : never]: ScanEngine[K] }
/** The engine as the main process sees it: every answer is a promise. */
export type RemoteEngine = { [K in keyof Methods]: (...a: Parameters<Methods[K]>) => Promise<Awaited<ReturnType<Methods[K]>>> }
export type EngineCall = { id: number; method: keyof Methods; args: unknown[] }
export type EngineReply = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string }
