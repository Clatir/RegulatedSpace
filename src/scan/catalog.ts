/**
 * What a cleaning category finds on a scanned disk (docs/kontrakty.md 8). Sizes are the scan's own, so a category and the
 * „Dysk” page show the same number. Never finds: „nie ruszać”, the cloud, folders of code, links.
 */
import type { CleanCategory, Places } from '@shared/catalog/types'
import type { CleanLeft, LeftWhy } from '@shared/clean'
import { F } from '@shared/scanFormat'
import { codeMark, ofPrograms } from './kinds'
import { nameOf, pathOf, quarantineOf, waitsInQuarantine } from './scan'
import { childrenOf, fold } from './tree'
import type { ScanView } from './view'

export interface CleanItem {
  node: number
  path: string
  dir: boolean
  alloc: number
  files: number
  /** Which of the category's patterns named it. */
  pattern: number
  /** The day it was last touched, in seconds; what kind of day that is says `CleanFound.date`. */
  used: number
}

export interface CleanFound {
  id: string
  alloc: number
  files: number
  items: CleanItem[]
  /** How many items there are, also when the list itself is not sent. */
  count: number
  /** The same numbers for each pattern: two programs of one category are not open at once. */
  by: { alloc: number; files: number; count: number }[]
  /** What the age was counted from: Windows does not write openings down everywhere. */
  date: 'otwarcie' | 'zmiana'
  /** Left out because something in them changed within `minAgeDays`. */
  tooNew: number
  /** Left out for another reason: the first ones by path, and how many there are. */
  left: CleanLeft[]
  leftCount: number
  /** How many of the latter could not be read, so nobody knows what is in them. */
  unread: number
  /** Items of the bin with code or files of the cloud in them: thrown away already, so they go, but it is said. */
  special: number
}

const LEFT = 50
/** Files that make what was downloaded somebody's project, also without a repository around it. */
const PROJECT_FILE = /^(package\.json|pyproject\.toml|cargo\.toml|.+\.(sln|csproj))$/i

const DAY = 24 * 60 * 60

/** The segments of a pattern on this disk, or null when it is about another disk. */
export function segmentsOf(pattern: string, places: Places, root: string): string[] | null {
  const m = /^%([A-Z]+)%(?:\\(.*))?$/.exec(pattern)
  if (!m) throw new Error(`Zły wzorzec: ${pattern}`)
  if (m[1] === 'BIN' && !places.sid) return null
  const drive = root.replace(/\\$/, '')
  const base = m[1] === 'DRIVE' ? drive : m[1] === 'SYSTEMDRIVE' ? places.WINDIR.slice(0, 2) : m[1] === 'BIN' ? `${drive}\\$Recycle.Bin\\${places.sid}` : places[m[1] as Exclude<keyof Places, 'sid'>]
  if (base === undefined) throw new Error(`Nieznany znacznik: ${pattern}`)
  const full = m[2] ? `${base}\\${m[2]}` : base
  if (!fold(`${full}\\`).startsWith(fold(root))) return null
  const segments = full.slice(root.length).split('\\').filter(Boolean)
  // A pattern can never mean a whole disk or everything in its root.
  if (segments.length === 0 || segments[0] === '*') throw new Error(`Wzorzec obejmuje cały dysk: ${pattern}`)
  return segments
}

/** `*` = any one name; a segment with `*` inside matches part of a name. */
const matcher = (segment: string): ((name: string) => boolean) => {
  if (segment === '*') return () => true
  if (!segment.includes('*')) {
    const want = fold(segment)
    return (name) => fold(name) === want
  }
  const re = new RegExp(`^${segment.split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i')
  return (name) => re.test(name)
}

interface Inside {
  /** The latest date of anything in it, itself included; 0 = nie wiadomo. */
  newest: number
  why: LeftWhy | null
  /** Something of the cloud or of code, where that does not hold it back. */
  special: boolean
}

export function findCategory(v: ScanView, c: CleanCategory, places: Places, now: number, days = c.minAgeDays): CleanFound {
  const { s, t } = v
  const root = s.header.volume.path
  // Windows has no bin on a network disk: a folder with that name belongs to the computer that shares it.
  const here = s.header.volume.kind === 'network' ? { ...places, sid: null } : places
  const opened = c.pick && s.header.lastAccessOn === true
  const out: CleanFound = { id: c.id, alloc: 0, files: 0, items: [], count: 0, by: c.places.map(() => ({ alloc: 0, files: 0, count: 0 })), date: opened ? 'otwarcie' : 'zmiana', tooNew: 0, left: [], leftCount: 0, unread: 0, special: 0 }
  /** Everything the patterns name, with the first pattern that does; what lies inside another of them is counted with it. */
  const named = new Map<number, number>()
  const oldest = days > 0 ? Math.floor(now / 1000) - days * DAY : Infinity

  /** What the user has thrown away already is not kept back by code or the cloud in it. */
  const thrown = c.how === 'recycle-bin'

  const left: CleanLeft[] = []
  const leave = (i: number, why: LeftWhy): void => {
    if (why === 'nieodczytane') out.unread++
    left.push({ path: pathOf(s, i), why })
  }

  const marks = new Map<number, ReturnType<typeof codeMark>>()
  const markOf = (dir: number): ReturnType<typeof codeMark> => {
    let mark = marks.get(dir)
    if (mark !== undefined) return mark
    mark = null
    for (const k of childrenOf(t, dir)) if (mark !== 'repozytorium') mark = codeMark(s, k) ?? mark
    marks.set(dir, mark)
    return mark
  }
  /**
   * In code that begins above it, up to the root of the disk. Packages installed by accident in the folder of the user do not
   * make the data of all programs a project; „Rodzaje” sees it the same way.
   */
  const inCode = (i: number): boolean => {
    let program = false
    for (let up = s.parent[i]!; up >= 0; up = s.parent[up]!) {
      const mark = markOf(up)
      if (mark === 'repozytorium' || (mark && !program)) return true
      program ||= ofPrograms(s, up)
    }
    return false
  }

  /** Something kept, not read, of the cloud or of code anywhere in it leaves the whole place alone. */
  const inspect = (top: number): Inside => {
    const at: Inside = { newest: 0, why: null, special: false }
    /** A file nobody knows the age of: neither is the place's known. */
    let undated = false
    const stack = [top]
    /** The same for each of the stack: it lies in the folder of a program that the previous Windows had. */
    const shipped = [false]
    while (stack.length) {
      const i = stack.pop()!
      const program = shipped.pop()!
      const f = s.flags[i]!
      if (v.isKeepRoot(i)) return { ...at, why: 'nie ruszać' }
      if (v.moving.has(i) && !thrown) return { ...at, why: 'przenoszenie' }
      if (!thrown && waitsInQuarantine(s, i)) return { ...at, why: 'kwarantanna' }
      if (f & F.DENIED) return { ...at, why: 'nieodczytane' }
      const cloud = (f & (F.CLOUD | F.RECALL)) !== 0
      if (cloud && !thrown) return { ...at, why: 'chmura' }
      if (i === top && f & F.SURROGATE) return { ...at, why: 'dowiązanie' }
      const mark = codeMark(s, i)
      const code = mark === 'repozytorium' || (mark !== null && !program) || (c.pick && !(f & F.DIR) && PROJECT_FILE.test(nameOf(s, i)))
      if (code && !thrown) return { ...at, why: 'kod' }
      if (cloud || code) at.special = true
      // The same dates the helper takes before the question (`newest`): of a folder too, for something came into it or left it.
      // When a folder was opened says nothing, for listing it is enough.
      const folder = (f & F.DIR) !== 0
      const date = Math.max(s.mtime[i]!, s.ctime[i]!, opened && !folder ? s.atime[i]! : 0)
      at.newest = Math.max(at.newest, date)
      undated ||= !folder && !date
      if (folder) {
        for (const k of childrenOf(t, i)) {
          stack.push(k)
          shipped.push(program || (c.how === 'windows-old' && ofPrograms(s, k)))
        }
      }
    }
    return undated ? { ...at, newest: 0 } : at
  }

  /** Windows' own mark of a folder and other files it hides: nobody downloaded them. */
  const hidden = (i: number): boolean => c.pick && (fold(nameOf(s, i)) === 'desktop.ini' || (s.flags[i]! & (F.HIDDEN | F.SYSTEM)) === (F.HIDDEN | F.SYSTEM))

  const add = (i: number, pattern: number): void => {
    if (v.isAway(i) || hidden(i)) return
    for (let up = s.parent[i]!; up >= 0; up = s.parent[up]!) if (named.has(up)) return
    if (v.isKept(i)) return leave(i, 'nie ruszać')
    if (v.isMoving(i) && !thrown) return leave(i, 'przenoszenie')
    if (!thrown && quarantineOf(s, i) > 0) return leave(i, 'kwarantanna')
    const { newest, why, special } = inspect(i)
    if (why) return leave(i, why)
    if (!thrown && inCode(i)) return leave(i, 'kod')
    if (days > 0 && (newest > oldest || newest === 0)) {
      out.tooNew++
      return
    }
    if (special) out.special++
    out.items.push({ node: i, path: pathOf(s, i), dir: (s.flags[i]! & F.DIR) !== 0, alloc: t.alloc[i]!, files: t.files[i]!, pattern, used: newest })
    for (const sum of [out, out.by[pattern]!]) {
      sum.alloc += t.alloc[i]!
      sum.files += t.files[i]!
      sum.count++
    }
  }

  /** On the way of a pattern and not read: what would be found behind them is not known. */
  const closed = new Set<number>()
  c.places.forEach((pattern, p) => {
    const segments = segmentsOf(pattern, here, root)
    if (!segments) return
    let at = [0]
    segments.forEach((segment, k) => {
      const match = matcher(segment)
      const last = k === segments.length - 1
      const next: number[] = []
      for (const dir of at) {
        if (s.flags[dir]! & F.DENIED) closed.add(dir)
        for (const i of childrenOf(t, dir)) {
          if (!match(nameOf(s, i))) continue
          // A link leads somewhere else: its target is not what the pattern says.
          if (!last && (s.flags[i]! & F.SURROGATE || !(s.flags[i]! & F.DIR))) continue
          next.push(i)
        }
      }
      at = next
    })
    for (const i of at) if (!named.has(i)) named.set(i, p)
  })
  for (const i of closed) leave(i, 'nieodczytane')
  for (const [i, p] of named) add(i, p)
  out.items.sort((a, b) => b.alloc - a.alloc || a.node - b.node)
  out.leftCount = left.length
  out.left = left.sort((a, b) => (a.path < b.path ? -1 : 1)).slice(0, LEFT)
  return out
}

/**
 * Which category empties the most of each of these folders; null = none that would take at least half of it. What is taken
 * one by one by hand (`pick`) says nothing about a folder, and neither does Windows' own store, of which nobody knows how much
 * will go. What Windows removes whole does not go at all when one thing in it has to stay.
 */
export function categoriesOf(v: ScanView, folders: readonly number[], categories: readonly CleanCategory[], places: Places, now: number): (string | null)[] {
  const { s, t } = v
  const best = new Map(folders.map((f) => [f, { id: null as string | null, bytes: 0 }]))
  for (const c of categories) {
    if (c.pick || c.how === 'component-cleanup') continue
    const { items, leftCount } = findCategory(v, c, places, now)
    if (c.how !== 'kwarantanna' && leftCount) continue
    const whole = new Set(items.map((i) => i.node))
    const inside = new Map<number, number>()
    for (const i of items) for (let up = i.node; up >= 0; up = s.parent[up]!) if (best.has(up)) inside.set(up, (inside.get(up) ?? 0) + i.alloc)
    for (const [f, b] of best) {
      let bytes = inside.get(f) ?? 0
      for (let up = s.parent[f]!; up >= 0 && !bytes; up = s.parent[up]!) if (whole.has(up)) bytes = t.alloc[f]!
      if (bytes > b.bytes && bytes * 2 >= t.alloc[f]!) best.set(f, { id: c.id, bytes })
    }
  }
  return folders.map((f) => best.get(f)!.id)
}
