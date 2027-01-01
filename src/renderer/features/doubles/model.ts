/** What is chosen among duplicates and what it gives. One file of every group stays, whatever is clicked. */
import { freedBy, present, type ByHand, type DoubleFile, type DoubleGroup } from '@shared/doubles'

export const open = (groups: readonly DoubleGroup[]): DoubleGroup[] => groups.filter((g) => present(g).length > 1)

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

/** Everything but one file of each group. A file marked „nie ruszać” is the one that stays; one on another disk may be a backup, and documents, pictures and files next to a program are never chosen in bulk. */
export function chooseCopies(groups: readonly DoubleGroup[], stay: Stay, disk: string): number[] {
  return open(groups).flatMap((g) => {
    const here = [...present(g)].sort((a, b) => Number(b.keep) - Number(a.keep) || ORDER[stay](a, b) || a.id - b.id)
    const mine = here.filter((f) => f.path.startsWith(disk))
    const first = mine[0]
    return mine.filter((f) => f !== first && !f.keep && !f.byHand).map((f) => f.id)
  })
}

export type PassedOver = Record<ByHand | 'inny-dysk', number>
/** How many files `chooseCopies` left alone that somebody may still want to choose, each under the one reason that says how. */
export function passedOver(groups: readonly DoubleGroup[], stay: Stay, disk: string): PassedOver {
  const taken = new Set(chooseCopies(groups, stay, disk))
  const plain = groups.map((g) => ({ ...g, files: g.files.map((f) => ({ ...f, byHand: null })) }))
  const all = new Set(chooseCopies(plain, stay, disk))
  const out: PassedOver = { wlasne: 0, 'obok-programu': 0, 'inny-dysk': 0 }
  for (const f of groups.flatMap((g) => g.files)) if (f.byHand && all.has(f.id) && !taken.has(f.id)) out[f.byHand]++
  for (const g of open(groups)) {
    const far = present(g).filter((f) => !f.path.startsWith(disk))
    // With nothing of the group here, one of them is the one that stays.
    const copies = far.filter((f) => !f.keep).slice(far.length < present(g).length || far.some((f) => f.keep) ? 0 : 1)
    for (const f of copies) out[f.byHand === 'obok-programu' ? f.byHand : 'inny-dysk']++
  }
  return out
}

/** Without the last backslash, so that „C:\\” is a folder like the others. */
export const folderIn = (path: string): string => path.slice(0, path.lastIndexOf('\\'))

/**
 * The copies that lie in this very folder, for somebody who has pointed at it: documents and pictures too, for that is where they are
 * copied to. Never the last one of a group, nor „nie ruszać”, nor a file next to a program. What is chosen already is not repeated.
 */
export function copiesIn(groups: readonly DoubleGroup[], folder: string, chosen: ReadonlySet<number>, stay: Stay): number[] {
  const where = folder.toLowerCase().replace(/\\$/, '')
  return open(groups).flatMap((g) => {
    const left = present(g).filter((f) => !chosen.has(f.id))
    const mine = left.filter((f) => !f.keep && f.byHand !== 'obok-programu' && folderIn(f.path).toLowerCase() === where).sort((a, b) => ORDER[stay](a, b) || a.id - b.id)
    return (mine.length < left.length ? mine : mine.slice(1)).map((f) => f.id)
  })
}

export function chosenSum(groups: readonly DoubleGroup[], chosen: ReadonlySet<number>): { files: DoubleFile[]; bytes: number } {
  const files = groups.flatMap(present).filter((f) => chosen.has(f.id))
  return { files, bytes: files.reduce((s, f) => s + freedBy(f), 0) }
}
