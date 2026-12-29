/**
 * Large files nobody has opened for long (D38). Only files that can go one by one (`owned.ts`).
 * The date is the last opening only when Windows writes it down; otherwise it is the last change
 * and the screen has to call it so.
 */
import type { OldFiles } from '@shared/api'
import { F } from '@shared/scanFormat'
import { KINDS } from './kinds'
import { ownedPlaces, type ProgramFolders } from './owned'
import type { ScanView } from './view'

const DAY = 24 * 60 * 60

export function oldFiles(v: ScanView, o: { minBytes: number; days: number; offset: number; limit: number; now: number; programs: ProgramFolders }): OldFiles {
  const { s } = v
  const opened = s.header.lastAccessOn === true
  const before = Math.floor(o.now / 1000) - o.days * DAY
  const owned = ownedPlaces(v, o.programs)
  // A virtual machine is the user's wherever its program keeps it: Docker and WSL have theirs in AppData.
  const machine = KINDS.indexOf('maszyny')
  const ofProgram = (i: number): boolean => (v.kinds.kind[i] !== machine || v.isMoving(i)) && owned(i)
  const ids: number[] = []
  let alloc = 0
  for (let i = 0; i < s.n; i++) {
    if (s.flags[i]! & (F.DIR | F.LINK | F.SYSTEM) || s.alloc[i]! < Math.max(1, o.minBytes)) continue
    // A file copied yesterday keeps the old date of its change: it is not old here yet.
    const date = Math.max(opened ? s.atime[i]! : 0, s.mtime[i]!, s.ctime[i]!)
    // No date at all is „nie wiadomo”, not „very old”.
    if (date <= 0 || date > before || v.isKept(i) || v.isAway(i) || ofProgram(i)) continue
    ids.push(i)
    alloc += s.alloc[i]!
  }
  ids.sort((a, b) => s.alloc[b]! - s.alloc[a]! || a - b)
  return { rows: ids.slice(o.offset, o.offset + o.limit).map((i) => v.row(i)), total: ids.length, alloc, date: opened ? 'otwarcie' : 'zmiana', programsKnown: o.programs.whole }
}
