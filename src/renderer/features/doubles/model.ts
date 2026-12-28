/** What is chosen among duplicates and what it gives. One file of every group stays, whatever is clicked. */
import type { DoubleFile, DoubleGroup } from '@shared/doubles'

/** Files that are still there: with one left, a group has no doubles any more. */
export const present = (g: DoubleGroup): DoubleFile[] => g.files.filter((f) => !f.away)
export const open = (groups: readonly DoubleGroup[]): DoubleGroup[] => groups.filter((g) => present(g).length > 1)

/** What the group gives back when only its largest place on the disk stays. */
export const gainOf = (g: DoubleGroup): number => {
  const here = present(g).map((f) => f.alloc)
  return here.length ? here.reduce((s, x) => s + x, 0) - Math.max(...here) : 0
}

/** Why the file cannot be chosen now; null = it can, or it is chosen already. */
export function locked(g: DoubleGroup, f: DoubleFile, chosen: ReadonlySet<number>): string | null {
  if (f.keep) return 'Oznaczone „nie ruszać”.'
  if (chosen.has(f.id)) return null
  return present(g).filter((x) => !chosen.has(x.id)).length > 1 ? null : 'Jeden plik z grupy zawsze zostaje.'
}

export type Stay = 'starszy' | 'nowszy' | 'krotsza'
export const STAY_NAME: Record<Stay, string> = {
  starszy: 'najstarszy',
  nowszy: 'najnowszy',
  krotsza: 'o najkrótszej ścieżce'
}

const age = (f: DoubleFile): number => f.ctime || f.mtime || Infinity
const ORDER: Record<Stay, (a: DoubleFile, b: DoubleFile) => number> = {
  starszy: (a, b) => age(a) - age(b),
  nowszy: (a, b) => (b.ctime || b.mtime) - (a.ctime || a.mtime),
  krotsza: (a, b) => a.path.length - b.path.length
}

/** Everything but one file of each group. A file marked „nie ruszać” is the one that stays; one on another disk may be a backup, so it is not chosen by itself. */
export function chooseCopies(groups: readonly DoubleGroup[], stay: Stay, disk: string): number[] {
  return open(groups).flatMap((g) => {
    const here = [...present(g)].sort((a, b) => Number(b.keep) - Number(a.keep) || ORDER[stay](a, b) || a.id - b.id)
    const mine = here.filter((f) => f.path.startsWith(disk))
    const first = mine[0]
    return mine.filter((f) => f !== first && !f.keep).map((f) => f.id)
  })
}

export function chosenSum(groups: readonly DoubleGroup[], chosen: ReadonlySet<number>): { files: DoubleFile[]; bytes: number } {
  const files = groups.flatMap(present).filter((f) => chosen.has(f.id))
  return { files, bytes: files.reduce((s, f) => s + f.alloc, 0) }
}
