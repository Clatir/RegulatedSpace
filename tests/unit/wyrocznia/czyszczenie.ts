/**
 * What a category of cleaning finds, as docs/kontrakty.md 8 describes it. Where it is silent:
 *  - `*` inside a member (`$R*`, `webcache*`) stands for any ending: the contract knows only a whole member,
 *  - a thing named by two patterns, or inside another named one, is counted once, with the outer one,
 *  - „nie ruszać”, cloud, code or an unread folder anywhere in the thing leaves the whole thing alone,
 *  - a thing is as old as the latest change or creation in it; without a date nobody knows, so it is not old,
 *  - a folder on the way of a pattern that nobody could read is named as unread: what is behind it is not known.
 * Settled after the first comparison:
 *  - a link is left alone when it is the thing itself; inside a folder it goes along as a link, its target stays,
 *  - the date of a folder does not count, unless there is no file in it: it changes with everything that comes and goes.
 */
import type { CleanCategory, Places } from '@shared/catalog/types'
import type { LeftWhy } from '@shared/clean'
import { F } from '@shared/scanFormat'
import { above, allocOf, DAY_S, has, isFile, total, within, type Disk, type Thing } from './dysk'
import { isCode, marksProject, marksRepository } from './rodzaje'

export interface Cleanable {
  items: Thing[]
  alloc: number
  files: number
  tooNew: Thing[]
  left: { thing: Thing; why: LeftWhy[] }[]
  /** Things with code or files of the cloud, where these do not hold them back. */
  special: number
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
    '%SYSTEMDRIVE%': places.WINDIR.split('\\')[0]!,
    '%BIN%': places.sid ? `${drive}\\$Recycle.Bin\\${places.sid}` : null
  }
  const start = base[token!]
  if (start === undefined) throw new Error(`Nieznany znacznik: ${pattern}`)
  if (start === null) return null
  const plain = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const members = rest.map((m) => (m === '*' ? '[^\\\\]+' : m.split('*').map(plain).join('[^\\\\]*')))
  return new RegExp(`^${[plain(start), ...members].join('\\\\')}$`, 'i')
}

const OF_PROGRAMS = ['windows', 'program files', 'program files (x86)', 'programdata', 'appdata']
/** T165: a repository reaches down from any height, packages only up to the folder of Windows, of programs or of their data. */
function inCode(t: Thing): boolean {
  const line = above(t).slice(1)
  const border = line.findIndex((x) => OF_PROGRAMS.includes(x.name.toLowerCase()))
  return line.some((x, i) => x.inside.some((c) => marksRepository(c) || (marksProject(c) && (border < 0 || i <= border))))
}
const isCloud = (x: Thing): boolean => has(x, F.CLOUD | F.RECALL)
const isMark = (x: Thing): boolean => marksRepository(x) || marksProject(x)

/** `thrown`: what the user has put into the bin already is not held back by code or the cloud in it. */
export function reasonsOf(t: Thing, keep: readonly string[], thrown = false): LeftWhy[] {
  const inIt = within(t)
  const line = above(t)
  const kept = (x: Thing): boolean => keep.some((k) => k.toLowerCase() === x.path.toLowerCase())
  const why: LeftWhy[] = []
  if (inIt.some(kept) || line.some(kept)) why.push('nie ruszać')
  if (!thrown && inIt.some(isCloud)) why.push('chmura')
  if (!thrown && (inIt.some((x) => isMark(x) || isCode(x)) || inCode(t))) why.push('kod')
  if (inIt.some((x) => has(x, F.DENIED))) why.push('nieodczytane')
  if (has(t, F.SURROGATE)) why.push('dowiązanie')
  return why
}

export function tooNew(t: Thing, days: number, now: number): boolean {
  if (days === 0) return false
  // Contract §8 „Wiek” and T167: the latest date of all of it, folders too; a file without a date is not old.
  const last = (x: Thing): number => Math.max(x.mtime, x.ctime)
  const all = within(t)
  const newest = Math.max(...all.map(last))
  return all.some((x) => !x.dir && last(x) === 0) || newest === 0 || newest * 1000 > now - days * DAY_S * 1000
}

/** What the patterns name; of two things one in the other only the outer one. */
export function namedBy(d: Disk, c: CleanCategory, places: Places): Thing[] {
  const patterns = c.places.map((p) => expressionOf(p, places, d.root.path)).filter((x) => x !== null)
  const named = d.all.filter((t) => t.up && patterns.some((p) => p.test(t.path)))
  return named.filter((t) => !above(t).slice(1).some((x) => named.includes(x)))
}

/** Folders on the way of the patterns that nobody could read; a link is not on the way. */
function closedOnTheWay(d: Disk, c: CleanCategory, places: Places): Thing[] {
  const ways = c.places.flatMap((p) => {
    const members = p.split('\\')
    return members.slice(1).map((_, i) => members.slice(0, i + 1).join('\\'))
  })
  const patterns = ways.map((w) => expressionOf(w, places, d.root.path)).filter((x) => x !== null)
  const start = patterns.length > 0
  return d.all.filter((t) => t.dir && has(t, F.DENIED) && !above(t).some((x) => has(x, F.SURROGATE)) && (t.up ? patterns.some((p) => p.test(t.path) || within(t).some((x) => x.dir && p.test(x.path))) : start))
}

export function cleanable(d: Disk, c: CleanCategory, places: Places, keep: readonly string[], now: number): Cleanable {
  const out: Cleanable = { items: [], alloc: 0, files: 0, tooNew: [], left: [], special: 0 }
  const thrown = c.how === 'recycle-bin'
  for (const thing of closedOnTheWay(d, c, places)) out.left.push({ thing, why: ['nieodczytane'] })
  for (const thing of namedBy(d, c, places)) {
    const why = reasonsOf(thing, keep, thrown)
    if (why.length) out.left.push({ thing, why })
    else if (tooNew(thing, c.minAgeDays, now)) out.tooNew.push(thing)
    else out.items.push(thing)
  }
  out.special = out.items.filter((t) => within(t).some((x) => isCloud(x) || isMark(x))).length
  out.alloc = total(out.items.map(allocOf))
  out.files = total(out.items.map((t) => within(t).filter(isFile).length))
  return out
}
