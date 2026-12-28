/**
 * Large files nobody has opened for long (D38). Only files that can go one by one: what lies with Windows, a program or a
 * game goes with its owner. The place says so, never the extension: an old installer in the downloads is a file of the user.
 * The date is the last opening only when Windows writes it down; otherwise it is the last change
 * and the screen has to call it so.
 */
import type { KindId, OldFiles } from '@shared/api'
import { F } from '@shared/scanFormat'
import { KINDS } from './kinds'
import { findPath } from './tree'
import type { ScanView } from './view'

/** Where the installed programs and games are, also outside the places every Windows has. */
export interface ProgramFolders {
  folders: readonly string[]
  /** False = some of them could not be read. */
  whole: boolean
}

const DAY = 24 * 60 * 60
const OWNED = new Set<KindId>(['system', 'programy', 'gry', 'kod', 'kosz'])

export function oldFiles(v: ScanView, o: { minBytes: number; days: number; offset: number; limit: number; now: number; programs: ProgramFolders }): OldFiles {
  const { s } = v
  const opened = s.header.lastAccessOn === true
  const before = Math.floor(o.now / 1000) - o.days * DAY
  const owned = KINDS.map((k) => OWNED.has(k))
  const folders = new Set(o.programs.folders.map((p) => findPath(s, v.t, p)).filter((i) => i > 0))
  // A virtual machine is the user's wherever its program keeps it: Docker and WSL have theirs in AppData.
  const machine = KINDS.indexOf('maszyny')
  const ofProgram = (i: number): boolean => v.kinds.kind[i] !== machine && (owned[v.kinds.place[i]!] === true || v.under(folders, i))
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
