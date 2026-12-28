/**
 * The reading of „Diagnoza” and what is remembered between two openings of the program: the autostart as it was seen the
 * last time and the disks' own counters. Both are written only when they are read, never in the background.
 */
import { z } from 'zod'
import type { Outcome } from '@shared/api'
import type { DelayRow, DiagnosisFacts, DiskNumbers, DiskTrend, NoHistory, SettingsPage, Troubles } from '@shared/diagnosis'
import { SETTINGS_PAGES } from '@shared/diagnosis'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { Listed, SensorRow, SlowApi, StartupEntry, StartupList } from '@shared/slow'
import { jsonFile } from '../jsonFile'

const HOUR = 60 * 60_000
/** Once a day is enough for counters that move over weeks; the program may be opened ten times a day. */
const EVERY_MS = 20 * HOUR
/** The oldest stays for the comparison, so the ones after it go first. */
const MOST_SAMPLES = 120

const Seen = z.strictObject({ at: z.number(), names: z.record(z.string(), z.string()) }).nullable()
type Seen = z.output<typeof Seen>

const Count = z.number().nullable()
const Numbers = { used: Count, spare: Count, errors: Count, written: Count, moved: Count, waiting: Count, lost: Count }
const History = z.record(z.string(), z.array(z.strictObject({ at: z.number(), ...Numbers })))
type History = z.output<typeof History>

export interface DiagnosisDeps {
  link: {
    agent(cmd: string, args?: CommandArgs): Promise<HelperReply>
    service(cmd: string, args?: CommandArgs): Promise<HelperReply>
  }
  /** The autostart with this program's changes. */
  startup(): Promise<Outcome<Listed<StartupEntry>>>
  seenFile: string
  disksFile: string
  open(address: string): Promise<void>
  now(): number
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

/** `key`, `serial` and `numbers` are there since helper 0.5.0; `serial` false = the disk has none, null = it did not answer. */
type Health = { id: string; key?: string | null; serial?: boolean | null; health: DiskTrend['health']; detail: string; numbers?: DiskNumbers }
const NO_NUMBERS: DiskNumbers = { used: null, spare: null, errors: null, written: null, moved: null, waiting: null, lost: null }

export function createDiagnosis(d: DiagnosisDeps): Pick<SlowApi, 'startup' | 'delays' | 'diagnosis' | 'troubles' | 'disks' | 'openSettings'> {
  const said = (r: HelperReply, or: string): { ok: false; error: string; code?: string } => ({ ok: false, error: r.error ?? or, ...(r.code && { code: r.code }) })
  /** One reading that breaks is a sentence on its own part of the page and never takes the others with it. */
  const safe = async <T>(or: string, read: () => Promise<Outcome<T>>): Promise<Outcome<T>> => {
    try {
      return await read()
    } catch (e) {
      d.log('error', or, e)
      return { ok: false, error: `${or} Pomocnik odpowiedział inaczej, niż program oczekuje.` }
    }
  }
  const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  const newest = <T extends { at: number }>(rows: T[]): T[] => [...rows].sort((a, b) => b.at - a.at)

  const seen = jsonFile<Seen>({ file: d.seenFile, schema: Seen, empty: null, log: d.log })
  const history = jsonFile<History>({ file: d.disksFile, schema: History, empty: {}, log: d.log })
  /** The autostart as the previous opening left it; undefined = not read yet in this one. */
  let before: Seen | undefined
  /** The disks as earlier openings left them; undefined = not read yet in this one. */
  let earlier: History | undefined

  /** What runs once is gone by the next opening and would only make noise. */
  const lasting = (e: StartupEntry): boolean => !e.source.startsWith('once-')

  const remember = async (list: Listed<StartupEntry>): Promise<void> => {
    if (before !== undefined || !seen.ready()) return
    before = seen.get()
    const now = Object.fromEntries(list.entries.filter(lasting).map((e) => [e.id, e.name]))
    // An entry that only could not be read this time is not a new one the next time.
    const names = list.gaps.length ? { ...before?.names, ...now } : now
    await seen.change(() => ({ at: d.now(), names })).catch((e: unknown) => d.log('warn', 'nie udało się zapamiętać autostartu', e))
  }

  const startup = async (): Promise<Outcome<StartupList>> => {
    const [list, other] = await Promise.all([d.startup(), d.link.agent('startup.other')])
    if (!list.ok) return list
    const more = other.ok && Array.isArray(other.entries) ? (other.entries as Pick<StartupEntry, 'id' | 'source' | 'name' | 'command' | 'program' | 'publisher' | 'gone'>[]) : []
    const value: Listed<StartupEntry> = {
      ...list.value,
      entries: [...list.value.entries, ...more.map((e): StartupEntry => ({ ...e, enabled: true, delayMinutes: null, protected: null, changeId: null }))],
      gaps: [...list.value.gaps, ...(other.ok ? texts(other.gaps) : [`Nie udało się odczytać rzadszych miejsc autostartu. ${other.error ?? ''}`.trim()])]
    }
    await remember(value)
    const known = before
    return { ok: true, value: { ...value, newSince: known?.at ?? null, entries: known ? value.entries.map((e) => (lasting(e) && !Object.hasOwn(known.names, e.id) ? { ...e, isNew: true as const } : e)) : value.entries } }
  }

  /** A clock that was wrong for a while leaves samples of days that have not come yet: they are kept, but nothing is compared with them. */
  const past = (all: History, key: string): History[string] => (all[key] ?? []).filter((x) => x.at <= d.now())

  /** One sample a day at most. A file held by another program is neither taken for empty nor written over. */
  const record = async (disks: readonly { key: string; numbers: DiskNumbers }[]): Promise<void> => {
    if (!history.ready()) return
    const was = history.get()
    earlier ??= was
    const now = d.now()
    const fresh = disks.filter((h) => Object.values(h.numbers).some((n) => n !== null) && now - (past(was, h.key).at(-1)?.at ?? 0) >= EVERY_MS)
    if (fresh.length)
      await history
        .change((all) => {
          const next = { ...all }
          for (const h of fresh) {
            // In the order of the readings, not of their dates: a clock set years back must not make the oldest one.
            const [oldest, ...rest] = [...(all[h.key] ?? []), { at: now, ...h.numbers }]
            next[h.key] = [oldest!, ...rest.slice(-(MOST_SAMPLES - 1))]
          }
          return next
        })
        .catch((e: unknown) => d.log('warn', 'nie udało się zapisać stanu dysków', e))
  }

  const disks = async (): Promise<Outcome<DiskTrend[]>> => {
    const [own, named] = await Promise.all([d.link.service('disks.health'), d.link.agent('sensors.read')])
    if (!own.ok || !Array.isArray(own.rows)) return said(own, 'Nie udało się odczytać stanu dysków.')
    const rows = own.rows as Health[]
    const names = new Map(named.ok && Array.isArray(named.rows) ? (named.rows as SensorRow[]).map((s) => [s.id, s.name]) : [])
    // Some cases for disks give the same number to every disk put in them.
    const twice = (key: string): boolean => rows.filter((h) => h.key === key).length > 1
    await record(rows.flatMap((h) => (h.key && h.numbers && !twice(h.key) ? [{ key: h.key, numbers: h.numbers }] : [])))
    const historyOf = (h: Health): Pick<DiskTrend, 'before' | 'noHistory'> => {
      const none = (noHistory: NoHistory) => ({ before: null, noHistory })
      if (h.key === undefined || !h.numbers) return none('pomocnik')
      if (h.key === null) return none(h.serial === false ? 'bez-numeru' : 'cisza')
      if (twice(h.key)) return none('wspolny-numer')
      return earlier ? { before: past(earlier, h.key), noHistory: null } : none('plik')
    }
    return { ok: true, value: rows.map((h) => ({ id: h.id, name: names.get(h.id) ?? `Dysk ${h.id.replace('dysk:', '')}`, health: h.health, detail: h.detail, now: h.numbers ?? NO_NUMBERS, ...historyOf(h) })) }
  }

  return {
    startup: () => safe('Nie udało się odczytać autostartu.', startup),
    delays: () =>
      safe('Nie udało się odczytać, co opóźniało start.', async () => {
        const r = await d.link.service('boot.delays')
        if (r.ok && Array.isArray(r.rows)) return { ok: true, value: { rows: newest(r.rows as DelayRow[]), gaps: texts(r.gaps) } }
        // The program is newer than the helper until Windows' consent to its update.
        if (r.code === 'nieznane') return { ok: false, error: 'Co opóźniało start, odczyta dopiero nowszy pomocnik. Zaktualizujesz go w Ustawieniach.', code: r.code }
        return said(r, 'Nie udało się odczytać, co opóźniało start.')
      }),
    diagnosis: () =>
      safe('Nie udało się zbadać komputera.', async () => {
        const r = await d.link.agent('diagnosis.read')
        if (!r.ok) return said(r, 'Nie udało się zbadać komputera.')
        const { displays, memory, systemDisk, powerMode, savingPlan, onBattery, bios, batteries, zones, cards } = r as unknown as DiagnosisFacts
        return { ok: true, value: { displays, memory, systemDisk, powerMode, savingPlan, onBattery, bios, batteries, zones, cards, gaps: texts(r.gaps) } }
      }),
    troubles: () =>
      safe('Nie udało się odczytać dziennika Windowsa.', async () => {
        const r = await d.link.agent('troubles.list')
        if (!r.ok || !Array.isArray(r.rows) || typeof r.since !== 'number') return said(r, 'Nie udało się odczytać dziennika Windowsa.')
        return { ok: true, value: { rows: newest(r.rows as Troubles['rows']), since: r.since, partial: Array.isArray(r.partial) ? (r.partial as Troubles['partial']) : [], gaps: texts(r.gaps) } }
      }),
    disks: () => safe('Nie udało się odczytać stanu dysków.', disks),
    openSettings: (page: SettingsPage) => d.open(SETTINGS_PAGES[page])
  }
}

type Link = DiagnosisDeps['link']

/** Two pages that ask the same slow question at the same moment get the same answer: a disk is not asked twice. */
export function sharing(link: Link, ...slow: string[]): Link {
  const under = new Map<string, Promise<HelperReply>>()
  const once = (ask: Link['agent']): Link['agent'] => (cmd, args) => {
    if (!slow.includes(cmd)) return ask(cmd, args)
    const now = under.get(cmd) ?? ask(cmd, args).finally(() => under.delete(cmd))
    under.set(cmd, now)
    return now
  }
  return { agent: once(link.agent), service: once(link.service) }
}
