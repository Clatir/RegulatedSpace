/**
 * „Co przybyło” as the documents describe it: scans are compared by path (T108), the rows add up to the change of files, small
 * changes of a folder share one row „reszta”, a folder that one scan could not read is „nie wiadomo” (T145). The documents do
 * not say which folder of a chain gets the row, so the oracle knows the truth about every path and judges the rows by it.
 */
import type { GrowthRow } from '@shared/api'
import { F } from '@shared/scanFormat'
import { allocOf, has, same, total, type Disk, type Thing } from './dysk'

export interface Pair {
  path: string
  was: Thing | null
  is: Thing | null
  inside: Pair[]
}

/**
 * Windows takes `Foo` and `foo` for one name; where both stand side by side (WSL) the exact one goes first. A folder in the place
 * of a file is another thing: one is gone and one is new.
 */
function pair(was: Thing | null, is: Thing | null): Pair {
  const old = [...(was?.inside ?? [])]
  const fresh = [...(is?.inside ?? [])]
  const inside: Pair[] = []
  for (const eq of [(a: string, b: string) => a === b, same])
    for (const n of [...fresh]) {
      const o = old.find((x) => x.dir === n.dir && eq(x.name, n.name))
      if (!o) continue
      old.splice(old.indexOf(o), 1)
      fresh.splice(fresh.indexOf(n), 1)
      inside.push(pair(o, n))
    }
  return { path: (is ?? was)!.path, was, is, inside: [...inside, ...fresh.map((n) => pair(null, n)), ...old.map((o) => pair(o, null))] }
}

const flat = (p: Pair): Pair[] => [p, ...p.inside.flatMap(flat)]
const before = (p: Pair): number => (p.was ? allocOf(p.was) : 0)
const after = (p: Pair): number => (p.is ? allocOf(p.is) : 0)
const changeOf = (p: Pair): number => after(p) - before(p)
const unread = (t: Thing | null): boolean => t !== null && has(t, F.DENIED)

export const pairs = (older: Disk, newer: Disk): Pair => pair(older.root, newer.root)

function stateOf(p: Pair): GrowthRow['state'] {
  if (unread(p.was) || unread(p.is)) return 'nie wiadomo'
  if (!p.was) return 'nowe'
  if (!p.is) return 'usunięte'
  return changeOf(p) > 0 ? 'większe' : 'mniejsze'
}

/** What is wrong with the rows; nothing = they tell the truth and the whole of it. */
export function judge(older: Disk, newer: Disk, rows: readonly GrowthRow[], rowFrom: number, full = false): string[] {
  const wrong: string[] = []
  const top = pairs(older, newer)
  const all = flat(top)
  const of = (p: Pair, r: GrowthRow): boolean => r.path === p.path && (r.id === null) === (p.is === null)
  const below = (p: Pair): GrowthRow[] => {
    const inIt = flat(p).slice(1)
    return rows.filter((r) => inIt.some((x) => of(x, r)))
  }
  const sum = total(rows.map((r) => r.change))
  if (sum !== changeOf(top)) wrong.push(`suma ${sum} zamiast ${changeOf(top)}`)
  const seen = new Set<string>()
  for (const r of rows) {
    const p = all.find((x) => of(x, r))
    if (!p) {
      wrong.push(`${r.path}: nie ma takiej ścieżki`)
      continue
    }
    const key = `${r.rest} ${r.id === null} ${r.path}`
    if (seen.has(key)) wrong.push(`${r.path}: dwa razy`)
    seen.add(key)
    if (r.id !== (p.is?.id ?? null)) wrong.push(`${r.path}: węzeł ${r.id}`)
    if (r.dir !== (p.is ?? p.was)!.dir) wrong.push(`${r.path}: folder czy plik`)
    if (r.rest) {
      const left = changeOf(p) - total(below(p).map((x) => x.change))
      if (r.change !== left) wrong.push(`${r.path}: reszta ${r.change} zamiast ${left}`)
      if (r.change === 0) wrong.push(`${r.path}: pusta reszta`)
      continue
    }
    const want = { before: unread(p.was) ? null : before(p), after: unread(p.is) ? null : after(p), change: changeOf(p), state: stateOf(p) }
    const got = { before: r.before, after: r.after, change: r.change, state: r.state }
    if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${r.path}: ${JSON.stringify(got)} zamiast ${JSON.stringify(want)}`)
    if (r.change === 0) wrong.push(`${r.path}: wiersz bez zmiany`)
    if (below(p).length) wrong.push(`${r.path}: ma wiersz i w środku też są wiersze`)
  }
  // Nothing certain may be said about what lies in a folder that one of the scans could not read.
  for (const p of all)
    if (unread(p.was) || unread(p.is)) for (const r of below(p)) wrong.push(`${r.path}: ${r.state} w nieodczytanym folderze`)
  if (full) return wrong
  // A thing that changed enough by itself has a row, or the folder that came or went with it does.
  const covered = (p: Pair, by: boolean): void => {
    const mine = by || rows.some((r) => !r.rest && of(p, r))
    const own = (p.is?.alloc ?? 0) - (p.was?.alloc ?? 0)
    if (!mine && !(p.is ?? p.was)!.dir && Math.abs(own) >= rowFrom) wrong.push(`${p.path}: zmiana ${own} bez wiersza`)
    for (const c of p.inside) covered(c, mine)
  }
  covered(top, false)
  return wrong
}
