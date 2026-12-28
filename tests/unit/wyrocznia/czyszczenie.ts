/**
 * What a category of cleaning finds, as docs/kontrakty.md 8 describes it. Where it is silent:
 *  - `*` inside a member (`$R*`, `webcache*`) stands for any ending: the contract knows only a whole member,
 *  - a thing named by two patterns, or inside another named one, is counted once, with the outer one,
 *  - „nie ruszać”, cloud, code or an unread folder anywhere in the thing leaves the whole thing alone,
 *  - a thing is as old as the latest change or creation in it; without a date nobody knows, so it is not old.
 * Settled after the first comparison:
 *  - a link is left alone when it is the thing itself; inside a folder it goes along as a link, its target stays,
 *  - the date of a folder does not count, unless there is no file in it: it changes with everything that comes and goes.
 */
import type { CleanCategory, Places } from '@shared/catalog/types'
import type { LeftWhy } from '@shared/clean'
import { F } from '@shared/scanFormat'
import { above, allocOf, DAY_S, has, isFile, total, within, type Disk, type Thing } from './dysk'
import { isCode } from './rodzaje'

export interface Cleanable {
  items: Thing[]
  alloc: number
  files: number
  tooNew: Thing[]
  left: { thing: Thing; why: LeftWhy[] }[]
}

/** The pattern as an expression over a full path, or null when this computer has no such place. */
export function expressionOf(pattern: string, places: Places, root: string): RegExp | null {
  const [token, ...rest] = pattern.split('\\')
  const drive = root.replace(/\\$/, '')
  const base: Record<string, string | null> = {
    '%LOCALAPPDATA%': places.LOCALAPPDATA,
    '%APPDATA%': places.APPDATA,
    '%USERPROFILE%': places.USERPROFILE,
    '%PROGRAMDATA%': places.PROGRAMDATA,
    '%WINDIR%': places.WINDIR,
    '%DRIVE%': drive,
    '%BIN%': places.sid ? `${drive}\\$Recycle.Bin\\${places.sid}` : null
  }
  const start = base[token!]
  if (start === undefined) throw new Error(`Nieznany znacznik: ${pattern}`)
  if (start === null) return null
  const plain = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const members = rest.map((m) => (m === '*' ? '[^\\\\]+' : m.split('*').map(plain).join('[^\\\\]*')))
  return new RegExp(`^${[plain(start), ...members].join('\\\\')}$`, 'i')
}

export function reasonsOf(t: Thing, keep: readonly string[]): LeftWhy[] {
  const inIt = within(t)
  const line = above(t)
  const kept = (x: Thing): boolean => keep.some((k) => k.toLowerCase() === x.path.toLowerCase())
  const why: LeftWhy[] = []
  if (inIt.some(kept) || line.some(kept)) why.push('nie ruszać')
  if (inIt.some((x) => has(x, F.CLOUD | F.RECALL))) why.push('chmura')
  if (inIt.some((x) => isCode(x) || x.name.toLowerCase() === '.git') || line.some(isCode)) why.push('kod')
  if (inIt.some((x) => has(x, F.DENIED))) why.push('nieodczytane')
  if (has(t, F.SURROGATE)) why.push('dowiązanie')
  return why
}

export function tooNew(t: Thing, days: number, now: number): boolean {
  if (days === 0) return false
  const files = within(t).filter((x) => !x.dir)
  return (files.length ? files : [t]).some((x) => {
    const last = Math.max(x.mtime, x.ctime)
    return last === 0 || last * 1000 > now - days * DAY_S * 1000
  })
}

/** What the patterns name; of two things one in the other only the outer one. */
export function namedBy(d: Disk, c: CleanCategory, places: Places): Thing[] {
  const patterns = c.places.map((p) => expressionOf(p, places, d.root.path)).filter((x) => x !== null)
  const named = d.all.filter((t) => t.up && patterns.some((p) => p.test(t.path)))
  return named.filter((t) => !above(t).slice(1).some((x) => named.includes(x)))
}

export function cleanable(d: Disk, c: CleanCategory, places: Places, keep: readonly string[], now: number): Cleanable {
  const out: Cleanable = { items: [], alloc: 0, files: 0, tooNew: [], left: [] }
  for (const thing of namedBy(d, c, places)) {
    const why = reasonsOf(thing, keep)
    if (why.length) out.left.push({ thing, why })
    else if (tooNew(thing, c.minAgeDays, now)) out.tooNew.push(thing)
    else out.items.push(thing)
  }
  out.alloc = total(out.items.map(allocOf))
  out.files = total(out.items.map((t) => within(t).filter(isFile).length))
  return out
}
