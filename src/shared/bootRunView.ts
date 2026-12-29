/** What the measurement of a start says in words, and its processes put together into programs. Pure; nothing is estimated here. */
import { BOOT_RUN_MAX_MS, type BootRun, type BootRunRow } from './bootRun'
import { counted, formatDateTime, formatDuration } from './format'

/** The last reading comes a moment before or after the end of the time. */
const NEARLY_MS = 5000
const whole = (r: BootRun): boolean => r.lengthMs - r.firstMs >= BOOT_RUN_MAX_MS - NEARLY_MS
const MOST_MINUTES = BOOT_RUN_MAX_MS / 60_000

export function calmWords(r: BootRun): string {
  if (r.calmMs === null) return whole(r) ? `Komputer nie uspokoił się w ${MOST_MINUTES} minut.` : `Nie wiadomo, kiedy komputer się uspokoił: pomiar skończył się po ${formatDuration(r.lengthMs - r.firstMs)}.`
  // What was before the first reading nobody saw.
  if (r.calmMs <= r.firstMs) return `Komputer był spokojny już przy pierwszym odczycie, ${formatDuration(r.calmMs)} po zalogowaniu.`
  return `Komputer uspokoił się ${formatDuration(r.calmMs)} po zalogowaniu.`
}

export function signInWords(r: BootRun): string {
  const start = r.startedAt === null || r.startedAt > r.at ? 'Kiedy zaczął startować Windows, nie wiadomo.' : `Windows zaczął startować ${formatDuration(r.at - r.startedAt)} wcześniej.`
  return `Zalogowanie: ${formatDateTime(r.at)}. ${start}`
}

export function previousWords(r: BootRun): string {
  const calm = r.calmMs !== null ? `spokój ${formatDuration(r.calmMs)} po zalogowaniu` : whole(r) ? `bez spokoju w ${MOST_MINUTES} minut` : 'nie wiadomo, kiedy był spokój'
  return `Poprzedni pomiar (${formatDateTime(r.at)}): ${calm}.`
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
  /** ms after the sign-in of the first of them; null = it ran before the sign-in. */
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

export function groupWords(g: BootGroup): string {
  const many = g.count > 1
  return [
    many && counted(g.count, 'proces', 'procesy', 'procesów'),
    g.startedMs !== null ? `od ${formatDuration(g.startedMs)} po zalogowaniu` : many ? 'pierwszy działał już przed zalogowaniem' : 'działał już przed zalogowaniem',
    g.ended && (many ? 'wszystkie skończyły się w trakcie pomiaru' : 'skończył się w trakcie pomiaru')
  ]
    .filter(Boolean)
    .join(', ')
}
