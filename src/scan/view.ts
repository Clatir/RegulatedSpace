/** One opened scan and everything the window asks about it. Every number on the screen comes from here (RS-3). */
import type { CloudPlace, CrowdPlace, KindId, KindRow, MapTile, NodeRow, Page, ScanOverview, ScanSummary, SearchPage, SearchQuery, SortKey } from '@shared/api'
import type { AwayPlace } from '@shared/bin'
import { isMovingCopy, MOVING_LENGTH, MOVING_NOTE } from '@shared/files'
import { diskKey, F } from '@shared/scanFormat'
import { balanceOf, specialRows } from './balance'
import { findCrowds, type Crowd } from './crowds'
import { endingAt, Endings } from './endings'
import { buildKinds, KIND_NAME, KINDS, MIXED, type Kinds } from './kinds'
import { layoutMap } from './map'
import { outsideOf } from './outside'
import { buildNotes, heldPlaces, quarantineNote, worthPlaces } from './places'
import { isDir, nameOf, namesOf, openScan, pathOf, quarantineHolders, quarantineOf, type Scan } from './scan'
import { findIn, plainText, type Found } from './search'
import { largestOf } from './top'
import { buildTree, childrenOf, findPaths, type Tree } from './tree'

/** How far down the list of the largest files goes. */
export const LARGEST_LIMIT = 5000
const TOP_PER_KIND = 6
const EXTS_PER_KIND = 8
/** The orders of folders kept: a tree with several of them open asks for the pages of each in turn. */
const ORDERS = 16
const ORDERED = 2_000_000

type Ending = KindRow['exts'][number]
const DOT = 46
/** As `endingAt`, but „.pak” is a name that is all ending: `*.pak` finds it with the others. As long as an ending may be. */
function endingOrWhole(s: Scan, i: number): number {
  const at = endingAt(s, i)
  const from = s.nameAt[i]!
  const end = from + s.nameLen[i]!
  return at === end && end - from > 1 && end - from < 12 && s.names[from] === DOT && s.names[end - 1] !== DOT ? from + 1 : at
}
/** The largest first. Endings that „Szukaj” finds together are one, written as most of their bytes have it. */
function sameEndings(all: Ending[]): Ending[] {
  const largest = (list: Ending[]): Ending[] => list.sort((a, b) => b.alloc - a.alloc || (a.ext < b.ext ? -1 : 1))
  const one = new Map<string, Ending>()
  for (const e of largest(all)) {
    const same = one.get(plainText(e.ext))
    if (same) {
      same.alloc += e.alloc
      same.files += e.files
    } else one.set(plainText(e.ext), e)
  }
  return largest([...one.values()])
}

const names = new Intl.Collator('pl', { numeric: true, sensitivity: 'base' })

export class ScanView {
  readonly s: Scan
  readonly t: Tree
  readonly kinds: Kinds
  private readonly namesOf: (i: number) => number[]
  private outside: Map<number, number> | null = null
  private readonly notes: Map<number, string>
  /** Copies on their way from another disk, or left by a move that broke off. */
  readonly moving: ReadonlySet<number>
  private keepRoots = new Set<number>()
  private binRoots = new Set<number>()
  private goneRoots = new Set<number>()
  /** By folder and order, the one asked about longest ago first. */
  private readonly sorted = new Map<string, Uint32Array>()
  private largestIds = new Map<string, number[]>()
  /** What the file, the sums and the kinds take in memory. */
  readonly bytes: number

  constructor(
    readonly id: string,
    bytes: Uint8Array
  ) {
    this.s = openScan(bytes)
    this.t = buildTree(this.s)
    this.kinds = buildKinds(this.s, this.t)
    this.notes = buildNotes(this.s, this.t)
    this.namesOf = namesOf(this.s)
    const moving = new Set<number>()
    for (let i = 1; i < this.s.n; i++) if (this.s.nameLen[i] === MOVING_LENGTH && isMovingCopy(nameOf(this.s, i))) moving.add(i)
    this.moving = moving
    this.bytes = [...Object.values(this.t), ...Object.values(this.kinds)].reduce((sum, a: ArrayBufferView) => sum + a.byteLength, bytes.byteLength)
  }

  /** „Nie ruszać”: full paths from the settings; those of other disks or gone from this one are left out. */
  setKeep(paths: readonly string[]): void {
    this.keepRoots = new Set(findPaths(this.s, this.t, paths).filter((i) => i >= 0))
  }

  /** Marked itself, not only something above it. */
  isKeepRoot(i: number): boolean {
    return this.keepRoots.has(i)
  }

  isKept(i: number): boolean {
    return this.under(this.keepRoots, i)
  }

  private holders: Set<number> | null = null
  /** A folder of this program's quarantine or something in one, or a folder with one inside; null = neither. */
  quarantine(i: number): 'część' | 'w środku' | null {
    if (quarantineOf(this.s, i) > 0) return 'część'
    this.holders ??= quarantineHolders(this.s)
    return this.holders.has(i) ? 'w środku' : null
  }

  /** What went to the quarantine after this scan; an older move says nothing about a file that is there again. */
  setBin(away: readonly AwayPlace[]): void {
    const { startedAt, volume } = this.s.header
    const mine = away.filter((m) => m.movedAt >= startedAt && (m.disk === undefined || m.disk === diskKey(volume)))
    const at = findPaths(this.s, this.t, mine.map((m) => m.path))
    const rootsOf = (gone: boolean): Set<number> => new Set(at.filter((i, k) => i > 0 && mine[k]!.gone === gone))
    this.binRoots = rootsOf(false)
    this.goneRoots = rootsOf(true)
  }

  /** In the quarantine or removed for good: nothing here can be done with it any more. */
  isAway(i: number): boolean {
    return this.isInBin(i) || this.under(this.goneRoots, i)
  }

  isInBin(i: number): boolean {
    return this.under(this.binRoots, i)
  }

  isMoving(i: number): boolean {
    return this.under(this.moving, i)
  }

  under(roots: ReadonlySet<number>, i: number): boolean {
    if (roots.size === 0) return false
    for (let k = i; k >= 0; k = this.s.parent[k]!) if (roots.has(k)) return true
    return false
  }

  has(i: number): boolean {
    return Number.isInteger(i) && i >= 0 && i < this.s.n
  }

  row(i: number): NodeRow {
    const { s, t } = this
    const outside = isDir(s, i) ? (this.outside ??= outsideOf(s)).get(i) : undefined
    const kind = KINDS[this.kinds.kind[i]!]!
    return {
      id: i,
      name: i === 0 ? s.header.volume.path : nameOf(s, i),
      path: pathOf(s, i),
      dir: isDir(s, i),
      alloc: t.alloc[i]!,
      size: this.sizeOf(i),
      files: t.files[i]!,
      mtime: s.mtime[i]! * 1000,
      atime: s.atime[i]! * 1000,
      flags: s.flags[i]!,
      kind,
      otherNames: s.primary[i]! < 0 ? 0 : this.namesOf(i).length - 1,
      ...(outside !== undefined && { outside }),
      note: this.notes.get(i) ?? (kind === 'kwarantanna' ? quarantineNote(s, i) : this.isMoving(i) ? MOVING_NOTE : null),
      keep: this.isKept(i),
      inBin: this.isInBin(i),
      gone: this.under(this.goneRoots, i)
    }
  }

  /** A further name of a file takes no place of its own, but the file behind it is as long under each name. */
  private sizeOf(i: number): number {
    return this.s.flags[i]! & F.LINK ? this.s.size[this.s.primary[i]!]! : this.t.size[i]!
  }

  otherNames(i: number): string[] {
    return this.namesOf(i).filter((k) => k !== i).map((k) => pathOf(this.s, k))
  }

  summary(): ScanSummary {
    const { header } = this.s
    return {
      id: this.id,
      volume: header.serverLinks ? { ...header.volume, serverLinks: header.serverLinks } : header.volume,
      startedAt: header.startedAt,
      finishedAt: header.finishedAt,
      files: this.t.files[0]!,
      folders: this.t.folders[0]!,
      balance: balanceOf(header, this.t.alloc[0]!)
    }
  }

  overview(): ScanOverview {
    return { ...this.summary(), special: specialRows(this.s, this.t), skipped: this.s.header.skipped, lastAccessOn: this.s.header.lastAccessOn, held: heldPlaces(this.s, this.t), places: worthPlaces(this.s, this.t).map((i) => this.row(i)) }
  }

  children(node: number, o: { sort: SortKey; desc: boolean; offset: number; limit: number }): Page<NodeRow> {
    const key = `${node} ${o.sort} ${o.desc}`
    const ids = this.sorted.get(key) ?? this.sort(childrenOf(this.t, node).slice(), o.sort, o.desc)
    this.sorted.delete(key)
    this.sorted.set(key, ids)
    let held = 0
    for (const kept of this.sorted.values()) held += kept.length
    for (const [old, kept] of this.sorted) {
      if (old === key || (this.sorted.size <= ORDERS && held <= ORDERED)) break
      this.sorted.delete(old)
      held -= kept.length
    }
    return { rows: Array.from(ids.subarray(o.offset, o.offset + o.limit), (i) => this.row(i)), total: ids.length }
  }

  private sort(ids: Uint32Array, by: SortKey, desc: boolean): Uint32Array {
    const { s, t } = this
    const sign = desc ? -1 : 1
    if (by === 'name') {
      const text = new Map<number, string>()
      for (const i of ids) text.set(i, nameOf(s, i))
      return ids.sort((a, b) => sign * names.compare(text.get(a)!, text.get(b)!) || a - b)
    }
    const value = by === 'alloc' ? t.alloc : by === 'files' ? t.files : s.mtime
    const of = by === 'size' ? (i: number): number => this.sizeOf(i) : (i: number): number => value[i]!
    return ids.sort((a, b) => sign * (of(a) - of(b)) || t.alloc[b]! - t.alloc[a]! || a - b)
  }

  trail(node: number): NodeRow[] {
    const out: NodeRow[] = []
    for (let i = node; i >= 0; i = this.s.parent[i]!) out.push(this.row(i))
    return out.reverse()
  }

  map(node: number, w: number, h: number): MapTile[] {
    const { s, t, kinds } = this
    const source = { alloc: t.alloc, own: (i: number) => s.alloc[i]!, children: (i: number) => childrenOf(t, i), dir: (i: number) => isDir(s, i) }
    return layoutMap(source, node, { x: 0, y: 0, w, h }).map(({ id, ...p }) =>
      id < 0
        ? { id, name: '', path: '', dir: false, kind: 'inne' as const, ...p }
        : { id, name: nameOf(s, id), path: pathOf(s, id), dir: isDir(s, id), kind: KINDS[kinds.kind[id]!]!, ...p }
    )
  }

  largest(o: { kind?: KindId; offset: number; limit: number }): Page<NodeRow> {
    const key = o.kind ?? ''
    let ids = this.largestIds.get(key)
    if (!ids) {
      const { flags, alloc } = this.s
      const k = o.kind ? KINDS.indexOf(o.kind) : -1
      ids = largestOf(alloc, (i) => (flags[i]! & (F.DIR | F.LINK)) === 0 && alloc[i]! > 0 && (k < 0 || this.kinds.kind[i] === k), LARGEST_LIMIT)
      this.largestIds.set(key, ids)
    }
    return { rows: ids.slice(o.offset, o.offset + o.limit).map((i) => this.row(i)), total: ids.length }
  }

  private lastSearch: { key: string; found: Found; ids: number[] } | null = null
  search({ offset, limit, ...q }: SearchQuery): SearchPage {
    const key = JSON.stringify([q.text.trim(), q.what, q.kind, q.minBytes, q.before, q.after])
    if (this.lastSearch?.key !== key) {
      const found = findIn(this.s, this.t, this.kinds, q)
      this.lastSearch = { key, found, ids: largestOf(this.t.alloc, (i) => found.hit[i] === 1, LARGEST_LIMIT) }
    }
    const { found, ids } = this.lastSearch
    return { rows: ids.slice(offset, offset + limit).map((i) => this.row(i)), total: ids.length, found: found.count, links: found.links, bytes: found.bytes }
  }

  private crowdsFound: Crowd[] | null = null
  /** Folders crowded with small files, largest first; none lies in another. */
  crowds(): CrowdPlace[] {
    this.crowdsFound ??= findCrowds(this.s, this.t, this.moving)
    return this.crowdsFound.map((c) => ({ row: this.row(c.id), here: c.here, lost: c.lost, newest: c.newest * 1000, random: c.random }))
  }

  private kindsFound: (Omit<KindRow, 'top'> & { top: number[] })[] | null = null
  /**
   * The rows add up to the files of the whole disk: every node counts to exactly one kind. The scan never changes, so the sums
   * are made once; the marks on the places are of now, so the rows of those are made each time.
   */
  kindRows(): KindRow[] {
    this.kindsFound ??= this.sumKinds()
    return this.kindsFound.map((k) => ({ ...k, top: k.top.map((i) => this.row(i)) }))
  }

  private sumKinds(): (Omit<KindRow, 'top'> & { top: number[] })[] {
    const { s, t } = this
    const { kind, pure } = this.kinds
    const alloc = new Float64Array(KINDS.length)
    const files = new Uint32Array(KINDS.length)
    const endings = new Endings()
    // By the number of the ending, and within it by kind.
    const width = KINDS.length
    let of = { alloc: new Float64Array(1024 * width), files: new Uint32Array(1024 * width) }
    /** Whole folders of one kind, or single files where the folder around them is mixed. */
    const tops = KINDS.map((): number[] => [])
    for (let i = 0; i < s.n; i++) {
      const on = kind[i]!
      if (pure[i] !== MIXED && t.alloc[i]! > 0 && (i === 0 || pure[s.parent[i]!] === MIXED)) tops[pure[i]!]!.push(i)
      alloc[on]! += s.alloc[i]!
      if (s.flags[i]! & (F.DIR | F.LINK)) continue
      files[on]!++
      const at = endings.of(s.names, endingOrWhole(s, i), s.nameAt[i]! + s.nameLen[i]!) * width + on
      if (at >= of.files.length) {
        const more = { alloc: new Float64Array(of.files.length * 2), files: new Uint32Array(of.files.length * 2) }
        more.alloc.set(of.alloc)
        more.files.set(of.files)
        of = more
      }
      of.alloc[at]! += s.alloc[i]!
      of.files[at]!++
    }
    const ofKind = (k: number): Ending[] => endings.text.flatMap((ext, e) => (of.files[e * width + k] ? [{ ext, alloc: of.alloc[e * width + k]!, files: of.files[e * width + k]! }] : []))
    return KINDS.map((id, k) => ({
      kind: id,
      name: KIND_NAME[id],
      alloc: alloc[k]!,
      files: files[k]!,
      top: largestOf(t.alloc, () => true, TOP_PER_KIND, tops[k]),
      exts: sameEndings(ofKind(k)).filter((e) => e.alloc > 0).slice(0, EXTS_PER_KIND)
    }))
      .filter((r) => r.alloc > 0 || r.files > 0)
      .sort((a, b) => b.alloc - a.alloc)
  }

  private cloudFound: CloudPlace[] | null = null
  /** The folders of a cloud drive: what lies on the disk and what only in the cloud (D12). */
  cloud(): CloudPlace[] {
    return (this.cloudFound ??= this.findCloud())
  }

  private findCloud(): CloudPlace[] {
    const { s, t } = this
    const place = new Map<number, CloudPlace>()
    const root = new Int32Array(s.n).fill(-1)
    for (let k = 1; k < s.n; k++) {
      const i = t.order[k]!
      const up = root[s.parent[i]!]!
      if (up < 0) {
        if ((s.flags[i]! & (F.CLOUD | F.DIR)) !== (F.CLOUD | F.DIR)) continue
        root[i] = i
        place.set(i, { id: i, path: pathOf(s, i), onDisk: t.alloc[i]!, onlyInCloud: 0, filesOnDisk: 0, filesInCloud: 0 })
        continue
      }
      root[i] = up
      if (s.flags[i]! & (F.DIR | F.LINK)) continue
      const p = place.get(up)!
      if (s.flags[i]! & F.RECALL) {
        p.filesInCloud++
        p.onlyInCloud += Math.max(0, s.size[i]! - s.alloc[i]!)
      } else p.filesOnDisk++
    }
    return [...place.values()].sort((a, b) => b.onDisk + b.onlyInCloud - (a.onDisk + a.onlyInCloud))
  }
}
