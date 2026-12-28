/**
 * What a cleaning category finds on a scanned disk (docs/kontrakty.md 8). Sizes are the scan's own, so a category and the
 * „Dysk” page show the same number. Never finds: „nie ruszać”, the cloud, folders of code, links.
 */
import type { CleanCategory, Places } from '@shared/catalog/types'
import type { CleanLeft, LeftWhy } from '@shared/clean'
import { F } from '@shared/scanFormat'
import { nameOf, pathOf } from './scan'
import { childrenOf, fold } from './tree'
import type { ScanView } from './view'

export interface CleanItem {
  node: number
  path: string
  dir: boolean
  alloc: number
  files: number
}

export interface CleanFound {
  id: string
  alloc: number
  files: number
  items: CleanItem[]
  /** How many items there are, also when the list itself is not sent. */
  count: number
  /** Left out because something in them changed within `minAgeDays`. */
  tooNew: number
  /** Left out for another reason: the first ones by path, and how many there are. */
  left: CleanLeft[]
  leftCount: number
}

const LEFT = 50

const DAY = 24 * 60 * 60

/** The segments of a pattern on this disk, or null when it is about another disk. */
export function segmentsOf(pattern: string, places: Places, root: string): string[] | null {
  const m = /^%([A-Z]+)%(?:\\(.*))?$/.exec(pattern)
  if (!m) throw new Error(`Zły wzorzec: ${pattern}`)
  if (m[1] === 'BIN' && !places.sid) return null
  const drive = root.replace(/\\$/, '')
  const base = m[1] === 'DRIVE' ? drive : m[1] === 'BIN' ? `${drive}\\$Recycle.Bin\\${places.sid}` : places[m[1] as Exclude<keyof Places, 'sid'>]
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

const CODE = new Set(['.git', '.hg', '.svn'])

export function findCategory(v: ScanView, c: CleanCategory, places: Places, now: number): CleanFound {
  const { s, t } = v
  const root = s.header.volume.path
  const out: CleanFound = { id: c.id, alloc: 0, files: 0, items: [], count: 0, tooNew: 0, left: [], leftCount: 0 }
  /** Everything the patterns name; what lies inside another of them is counted with it. */
  const named = new Set<number>()
  const oldest = c.minAgeDays > 0 ? Math.floor(now / 1000) - c.minAgeDays * DAY : Infinity

  /** What Windows removes whole and what the user has thrown away already is not kept back by code or the cloud in it. */
  const thrown = c.how === 'recycle-bin'

  /** The newest change in the subtree; a place with something kept, of the cloud or of code in it is not touched at all. */
  const inspect = (top: number): { newest: number; why: LeftWhy | null } => {
    let newest = 0
    const stack = [top]
    while (stack.length) {
      const i = stack.pop()!
      const f = s.flags[i]!
      if (v.isKeepRoot(i)) return { newest, why: 'nie ruszać' }
      if (f & F.DENIED) return { newest, why: 'nieodczytane' }
      if (!thrown && f & (F.CLOUD | F.RECALL)) return { newest, why: 'chmura' }
      if (i === top && f & F.SURROGATE) return { newest, why: 'dowiązanie' }
      // The date of a folder changes when anything in it comes or goes, so the files decide; an empty folder has only its own.
      if (!(f & F.DIR) || (i === top && t.files[i] === 0)) newest = Math.max(newest, s.mtime[i]!, s.ctime[i]!)
      if (f & F.DIR) {
        for (const k of childrenOf(t, i)) {
          if (!thrown && s.nameLen[k]! <= 4 && CODE.has(fold(nameOf(s, k)))) return { newest, why: 'kod' }
          stack.push(k)
        }
      }
    }
    return { newest, why: null }
  }

  const add = (i: number): void => {
    if (v.isInBin(i)) return
    for (let up = s.parent[i]!; up >= 0; up = s.parent[up]!) if (named.has(up)) return
    const { newest, why } = v.isKept(i) ? { newest: 0, why: 'nie ruszać' as const } : inspect(i)
    if (why) {
      out.leftCount++
      if (out.left.length < LEFT) out.left.push({ path: pathOf(s, i), why })
      return
    }
    if (newest > oldest || (newest === 0 && c.minAgeDays > 0)) {
      out.tooNew++
      return
    }
    out.items.push({ node: i, path: pathOf(s, i), dir: (s.flags[i]! & F.DIR) !== 0, alloc: t.alloc[i]!, files: t.files[i]! })
    out.alloc += t.alloc[i]!
    out.files += t.files[i]!
    out.count++
  }

  for (const pattern of c.places) {
    const segments = segmentsOf(pattern, places, root)
    if (!segments) continue
    let at = [0]
    segments.forEach((segment, k) => {
      const match = matcher(segment)
      const last = k === segments.length - 1
      const next: number[] = []
      for (const dir of at) {
        for (const i of childrenOf(t, dir)) {
          if (!match(nameOf(s, i))) continue
          // A link leads somewhere else: its target is not what the pattern says.
          if (!last && (s.flags[i]! & F.SURROGATE || !(s.flags[i]! & F.DIR))) continue
          next.push(i)
        }
      }
      at = next
    })
    for (const i of at) named.add(i)
  }
  for (const i of named) add(i)
  out.items.sort((a, b) => b.alloc - a.alloc || a.node - b.node)
  return out
}
