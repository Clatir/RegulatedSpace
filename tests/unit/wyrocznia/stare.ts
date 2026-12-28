/**
 * Old files as docs/kontrakty.md 9 describes them; what is „nie ruszać” is proposed nowhere (docs/kontrakty.md 4).
 *
 * Settled after the first comparison, where the document can be read two ways:
 *  - when Windows does not keep the dates of opening, one that is there does not count: the days go from the change and the screen
 *    says so. Read word for word, the document would count it („the latest of opened, changed and created”),
 *  - a file that takes nothing on the disk is not large, also when `minBytes` is 0.
 */
import type { OldFiles } from '@shared/api'
import { above, DAY_S, isFile, total, type Disk, type Thing } from './dysk'
import { kindOf } from './rodzaje'

const NOT_MINE = ['system', 'programy', 'gry', 'kod', 'kosz']

export interface OldAsked {
  minBytes: number
  days: number
  now: number
  keep?: readonly string[]
}

export function oldOnes(d: Disk, o: OldAsked): { things: Thing[]; alloc: number; date: OldFiles['date'] } {
  const opens = d.header.lastAccessOn === true
  const things = d.all
    .filter(isFile)
    .filter((t) => t.alloc > 0 && t.alloc >= o.minBytes)
    .filter((t) => {
      const last = Math.max(opens ? t.atime : 0, t.mtime, t.ctime)
      return last > 0 && last * 1000 <= o.now - o.days * DAY_S * 1000
    })
    .filter((t) => !NOT_MINE.includes(kindOf(t) ?? ''))
    .filter((t) => !above(t).some((x) => o.keep?.includes(x.path)))
    .sort((a, b) => b.alloc - a.alloc)
  return { things, alloc: total(things.map((t) => t.alloc)), date: opens ? 'otwarcie' : 'zmiana' }
}
