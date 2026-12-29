/** What the measurement of a start says in words, and its processes put together into programs. Pure; nothing is estimated here. */
import { BOOT_RUN_MAX_MS, type BootRun, type BootRunRow } from './bootRun'
import { counted, formatDateTime, formatDuration } from './format'

/** The last reading comes a moment before or after the end of the time. */
const NEARLY_MS = 5000
const measured = (r: BootRun): number => r.lengthMs - (r.firstMs ?? 0)
const whole = (r: BootRun): boolean => measured(r) >= BOOT_RUN_MAX_MS - NEARLY_MS
const MOST_MINUTES = BOOT_RUN_MAX_MS / 60_000
/** What every time without a date is counted from. */
export const sinceWords = (r: BootRun): string => (r.at === null ? 'po pierwszym odczycie' : 'po zalogowaniu')

/** The same words for the last measurement and for the one before it; null = it ended before anybody could say. */
function calmed(r: BootRun): string | null {
  if (r.calmMs === null) return whole(r) ? `nie uspokoił się w ${MOST_MINUTES} minut` : null
  // What was before the first reading nobody saw.
  if (r.calmMs <= (r.firstMs ?? 0)) return `był spokojny już przy pierwszym odczycie${r.firstMs === null ? '' : `, ${formatDuration(r.calmMs)} po zalogowaniu`}`
  return `uspokoił się ${formatDuration(r.calmMs)} ${sinceWords(r)}`
}
const unknownWords = (r: BootRun): string => `nie wiadomo, kiedy komputer się uspokoił: pomiar skończył się po ${formatDuration(measured(r))}.`

export function calmWords(r: BootRun): string {
  const said = calmed(r)
  return said ? `Komputer ${said}.` : unknownWords(r).replace(/^n/, 'N')
}

export function signInWords(r: BootRun): string {
  if (r.at === null) return `Pomiar skończył się ${formatDateTime(r.savedAt)}. Kiedy było zalogowanie, nie wiadomo.`
  const start = r.startedAt === null || r.startedAt > r.at ? 'Kiedy zaczął startować Windows, nie wiadomo.' : `Windows zaczął startować ${formatDuration(r.at - r.startedAt)} wcześniej${r.startKind === 'szybki' ? ' (szybkie uruchamianie)' : r.startKind === 'pelny' ? ' (pełny start)' : ''}.`
  return `Zalogowanie: ${formatDateTime(r.at)}. ${start}`
}

/** What the measurement saw and what it could not. */
export function sawWords(r: BootRun): string {
  if (r.firstMs === null) return 'Programu, który skończył się przed pierwszym odczytem, tu nie ma, a działające wtedy liczą się od tej chwili.'
  return `Pierwszy odczyt był ${formatDuration(r.firstMs)} po zalogowaniu. Programu, który skończył się wcześniej, tu nie ma, a działające przed zalogowaniem liczą się od tej chwili.`
}

/** A sign-in long after the start comes when Windows and its services have done their part already. */
const startOf = (r: BootRun): string | null => (r.at === null || r.startedAt === null || r.startKind === null ? null : `${r.startKind}${r.at - r.startedAt > BOOT_RUN_MAX_MS ? ' dawno' : ''}`)

/** Why the two say nothing of each other; null = they were made the same way. */
function apart(a: BootRun, b: BootRun): string | null {
  if (a.gaps.length || b.gaps.length) return 'w jednym z nich czegoś brakuje'
  const [x, y] = [startOf(a), startOf(b)]
  if (x === null || y === null) return 'nie wiadomo, jak Windows wtedy startował'
  return x === y ? null : 'Windows startował za każdym razem inaczej'
}

/** The measurement before the last one, `r`, with the same reservations as the last one has. */
export function previousWords(r: BootRun, last: BootRun): string {
  const why = apart(r, last), said = calmed(r)
  return `Poprzedni pomiar (${formatDateTime(r.at ?? r.savedAt)}): ${said ? `komputer ${said}.` : unknownWords(r)}${why ? ` Tych wyników nie da się porównać: ${why}.` : ''}`
}

/** One program with all its processes: a browser has twenty, and none of them alone says how much it took. */
export interface BootGroup {
  key: string
  name: string
  program: string | null
  services: string[] | null
  cpuMs: number
  readBytes: number
  writtenBytes: number
  count: number
  /** `BootRunRow.startedMs` of the first of them. */
  startedMs: number | null
  /** None of them ran at the end of the measurement. */
  ended: boolean
  seen: { pid: number; born: string }[]
}

/** The most of the processor first. A host of services stands for its services, so each is a thing of its own. */
export function bootGroups(rows: readonly BootRunRow[]): BootGroup[] {
  const groups = new Map<string, BootGroup>()
  for (const r of rows) {
    const alone = r.program === null || r.services === null || r.services.length > 0
    const key = alone ? `${r.pid} ${r.born}` : r.program!.toLowerCase()
    const g = groups.get(key)
    const seen = { pid: r.pid, born: r.born }
    if (!g) {
      groups.set(key, { key, name: r.name, program: r.program, services: r.services, cpuMs: r.cpuMs, readBytes: r.readBytes, writtenBytes: r.writtenBytes, count: 1, startedMs: r.startedMs, ended: r.ended, seen: [seen] })
      continue
    }
    g.cpuMs += r.cpuMs
    g.readBytes += r.readBytes
    g.writtenBytes += r.writtenBytes
    g.count++
    g.startedMs = g.startedMs === null || r.startedMs === null ? null : Math.min(g.startedMs, r.startedMs)
    g.ended &&= r.ended
    g.seen.push(seen)
  }
  return [...groups.values()].sort((a, b) => b.cpuMs - a.cpuMs || b.readBytes - a.readBytes)
}

export function groupWords(g: BootGroup, r: BootRun): string {
  const many = g.count > 1
  const before = `działał już ${r.at === null ? 'przy pierwszym odczycie' : 'przed zalogowaniem'}`
  return [
    many && counted(g.count, 'proces', 'procesy', 'procesów'),
    g.startedMs !== null ? `od ${formatDuration(g.startedMs)} ${sinceWords(r)}` : many ? `pierwszy ${before}` : before,
    g.ended && (many ? 'wszystkie skończyły się w trakcie pomiaru' : 'skończył się w trakcie pomiaru')
  ]
    .filter(Boolean)
    .join(', ')
}
