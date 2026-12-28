/**
 * Large files nobody has opened for long (D38). Only files that can go one by one: what belongs to Windows, a program or a
 * game goes with its owner. The date is the last opening only when Windows writes it down; otherwise it is the last change
 * and the screen has to call it so.
 */
import type { KindId, NodeRow } from '@shared/api'
import { F } from '@shared/scanFormat'
import { KINDS } from './kinds'
import { largestOf } from './top'
import type { ScanView } from './view'

export interface OldFiles {
  rows: NodeRow[]
  total: number
  /** Of all of them, not only of the page. */
  alloc: number
  /** What the days were counted from. */
  date: 'otwarcie' | 'zmiana'
}

/** More than anybody will go through; the list says so when it ends here. */
export const OLD_LIMIT = 5000
const DAY = 24 * 60 * 60
const OWNED = new Set<KindId>(['system', 'programy', 'gry', 'kod', 'kosz', 'kwarantanna'])

export function oldFiles(v: ScanView, o: { minBytes: number; days: number; offset: number; limit: number; now: number }): OldFiles {
  const { s } = v
  const opened = s.header.lastAccessOn === true
  const before = Math.floor(o.now / 1000) - o.days * DAY
  const owned = KINDS.map((k) => OWNED.has(k))
  const ids = largestOf(
    s.alloc,
    (i) => {
      if (s.flags[i]! & (F.DIR | F.LINK | F.SYSTEM) || s.alloc[i]! < Math.max(1, o.minBytes) || owned[v.kinds.kind[i]!]) return false
      // A file copied yesterday keeps the old date of its change: it is not old here yet.
      const date = Math.max(opened ? s.atime[i]! : 0, s.mtime[i]!, s.ctime[i]!)
      // No date at all is „nie wiadomo”, not „very old”.
      return date > 0 && date <= before && !v.isKept(i) && !v.isAway(i)
    },
    OLD_LIMIT
  )
  return { rows: ids.slice(o.offset, o.offset + o.limit).map((i) => v.row(i)), total: ids.length, alloc: ids.reduce((sum, i) => sum + s.alloc[i]!, 0), date: opened ? 'otwarcie' : 'zmiana' }
}
