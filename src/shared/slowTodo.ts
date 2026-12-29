/**
 * The „Szybkość” part of „Do zrobienia” (D7, D17): only what Windows or the disk itself measured. A number of seconds is
 * given only for a measured start of Windows; what a program used is told as it is, never as time that would be saved.
 */
import { BACKUP, noHistoryWords, type DiskTrend } from './diagnosis'
import { formatDate, formatDuration, formatSize, shownName } from './format'
import type { BootRow, SensorRow, StartupEntry, StartupImpactRow } from './slow'
import type { TodoItem } from './todo'

/** A faster start than this is nothing to do. */
export const SLOW_START_MS = 60_000
/** A program that used less than both is not worth a line. */
export const BUSY_CPU_MS = 1000
export const BUSY_DISK_BYTES = 100 * 1024 ** 2
const MOST_PROGRAMS = 3

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1).replace('.', ',')}\u00a0s`

/** What a program used of the last measured start. */
export function impactWords(row: StartupImpactRow | undefined): string {
  return row ? `procesor ${seconds(row.cpuMs)}, dysk ${formatSize(row.diskBytes)}` : 'nie zmierzono'
}

/** Windows' file names know no case. */
export function impactOf(program: string | null, rows: readonly StartupImpactRow[]): StartupImpactRow | undefined {
  if (!program) return undefined
  const wanted = program.toLowerCase()
  return rows.find((r) => r.program.toLowerCase() === wanted)
}

const KIND = { pelny: 'Pełny start', szybki: 'Start z szybkim uruchamianiem', hibernacja: 'Wybudzenie z hibernacji' } as const

type Asked<T> = { ok: true; value: T } | { ok: false; error: string }

/** What the disks did not let anyone compare this time. One that never can be compared says so on its own page only. */
function uncomparedWords(disks: readonly DiskTrend[]): string[] {
  const why = (['pomocnik', 'plik'] as const).find((w) => disks.some((d) => d.noHistory === w))
  if (why) return [`Nie sprawdzono, czy stan dysków się pogarsza. ${noHistoryWords(why)}`]
  return disks.filter((d) => d.noHistory === 'cisza').map((d) => `Nie sprawdzono, czy pogarsza się stan dysku „${shownName(d.name)}”, bo nie odpowiedział.`)
}

/** Silence would pass for „checked and fine”: what could not be read is named, with the first reason, and so is a hole in what was. */
export function uncheckedWords(o: { boots: Asked<BootRow[]>; impact: Asked<unknown>; startup: Asked<unknown>; sensors: Asked<SensorRow[]>; facts: Asked<{ gaps: string[] }>; troubles: Asked<{ gaps: string[] }>; disks: Asked<DiskTrend[]> }): string[] {
  const disks = o.sensors.ok ? o.sensors.value.filter((s) => s.kind === 'dysk') : []
  const what: string[] = []
  if (!o.sensors.ok || !o.disks.ok || (disks.length > 0 && disks.every((s) => s.health === null))) what.push('stan dysków')
  if (!o.boots.ok) what.push('czas startu Windowsa')
  if (!o.startup.ok || !o.impact.ok) what.push('programy, które ruszają z Windowsem')
  if (!o.troubles.ok) what.push('awarie z dziennika Windowsa')
  if (!o.facts.ok) what.push('ustawienia, które mogą spowalniać')
  const why = [o.boots, o.impact, o.startup, o.sensors, o.disks, o.troubles, o.facts].find((r) => !r.ok)
  return [
    ...(what.length ? [`Nie udało się sprawdzić: ${what.join(', ')}.${why && !why.ok ? ` ${why.error}` : ''}`] : []),
    ...(o.facts.ok ? o.facts.value.gaps : []),
    ...(o.troubles.ok ? o.troubles.value.gaps : []),
    ...(o.disks.ok ? uncomparedWords(o.disks.value) : [])
  ]
}

/** A disk that complains and whose counters grow is one thing to do, not two. */
export function speedTodos(slow: readonly TodoItem[], diagnosis: readonly TodoItem[]): TodoItem[] {
  const grew = new Map(diagnosis.map((i) => [i.id, i]))
  const joined = slow.map((i) => {
    const id = i.id.replace(/^zdrowie-/, 'dysk-rosnie-')
    const more = id === i.id ? undefined : grew.get(id)
    if (!more) return i
    grew.delete(id)
    return { ...i, title: `${i.title}, a jego stan się pogarsza`, detail: `${i.detail} ${i.detail.includes(BACKUP) ? more.detail.replace(` ${BACKUP}`, '') : more.detail}`, open: more.open }
  })
  return [...joined, ...grew.values()]
}

/** Only what this program can switch off is something to do. */
export const isOther = (e: Pick<StartupEntry, 'source'>): boolean => /^(once|policy|logon)-/.test(e.source)

export function slowTodos(o: { boots: BootRow[]; impact: StartupImpactRow[]; startup: StartupEntry[]; sensors: SensorRow[] }): TodoItem[] {
  const base = { group: 'szybkosc' as const, bytes: null, seconds: null, page: 'slow' }
  const out: TodoItem[] = []
  const sick = o.sensors.filter((s) => s.kind === 'dysk' && (s.health === 'zly' || s.health === 'uwaga')).sort((a, b) => Number(b.health === 'zly') - Number(a.health === 'zly'))
  for (const s of sick) out.push({ ...base, id: `zdrowie-${s.id}`, title: `${s.name} ${s.health === 'zly' ? 'zgłasza błąd' : 'wymaga uwagi'}`, detail: s.detail, open: { tab: 'sensors' } })

  const last = [...o.boots].sort((a, b) => b.at - a.at)[0]
  if (last && last.ms !== null && last.ms >= SLOW_START_MS) {
    const when = `${last.kind ? KIND[last.kind] : 'Start'} z ${formatDate(last.at)}.`
    out.push({ ...base, id: 'start', title: `Start Windowsa trwał ${formatDuration(last.ms)}`, detail: `${when} Zobacz, co rusza razem z Windowsem.`, seconds: Math.round(last.ms / 1000), open: { tab: 'startup' } })
  }

  o.startup
    .filter((e) => e.enabled && !e.protected && !isOther(e))
    .flatMap((e) => {
      const used = impactOf(e.program, o.impact)
      return used && (used.cpuMs >= BUSY_CPU_MS || used.diskBytes >= BUSY_DISK_BYTES) ? [{ e, used }] : []
    })
    .sort((a, b) => b.used.cpuMs - a.used.cpuMs)
    .slice(0, MOST_PROGRAMS)
    .forEach(({ e, used }) =>
      out.push({ ...base, id: `start-${e.id}`, title: `${e.name} rusza razem z Windowsem`, detail: `Przy ostatnim mierzonym starcie: ${impactWords(used)}. Można wyłączyć albo opóźnić.`, open: { tab: 'startup', entry: e.id } })
    )
  return out
}
