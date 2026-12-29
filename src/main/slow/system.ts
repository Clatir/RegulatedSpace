/**
 * Windows' own settings that can be changed and taken back (docs/kontrakty.md 10, D54). The service changes the power, hibernation
 * and waking and keeps their journal. A monitor belongs to the session of the person, so the agent changes it and its journal is
 * here: first the entry, then the change, and what was broken off in between is settled by what the monitor shows.
 */
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Outcome } from '@shared/api'
import { shownName } from '@shared/format'
import type { HelperReply } from '@shared/protocol'
import type { Change, Listed, SlowApi } from '@shared/slow'
import { DISPLAY_CHANGE, displayTarget, type RefreshDisplay, type RefreshTrial, type SystemSettings } from '@shared/system'
import type { HelperLink } from '../helper'
import { jsonFile } from '../jsonFile'

type SystemApi = Pick<SlowApi, 'system' | 'tryRefresh' | 'keepRefresh' | 'dropRefresh' | 'changes' | 'undo'>

const Entry = z.strictObject({
  id: z.string(),
  at: z.number(),
  display: z.string(),
  name: z.string().nullable(),
  before: z.number(),
  after: z.number(),
  /** `pending` and `undoing`: written before the agent was asked, so the end of the program may have come in between. */
  state: z.enum(['pending', 'active', 'undoing', 'undone', 'changed-elsewhere'])
})
type Entry = z.output<typeof Entry>
const Journal = z.strictObject({ entries: z.array(Entry) })
type Journal = z.output<typeof Journal>
/** Newest first; more of them nobody reads. */
const MOST = 200

export interface SystemDeps {
  link: Pick<HelperLink, 'agent'>
  /** The changes of the helper's service, which this list is joined with. */
  service: Pick<SlowApi, 'changes' | 'undo'>
  file: string
  now(): number
  log(level: 'warn', msg: string, e?: unknown): void
}

/** The rate of each monitor now; null = the agent did not say. */
type Now = Map<string, number | null> | null

const summary = (e: Entry): string => `Odświeżanie monitora${e.name ? ` „${shownName(e.name)}”` : ''}: ${e.after}\u00a0Hz zamiast ${e.before}\u00a0Hz.`
const shown = (e: Entry): Change => ({ id: e.id, at: e.at, what: 'display', target: displayTarget(e.display), name: e.name ?? 'Monitor', summary: summary(e), delayMinutes: null, state: e.state === 'pending' || e.state === 'undoing' ? 'active' : e.state })

/**
 * The entry `id` has become true. An older change of the same monitor gives it the rate from before this program, so that
 * „Cofnij” leads there; when that is the very rate chosen now, the older one is simply taken back.
 */
export function settled({ entries }: Journal, id: string): Journal {
  const made = entries.find((e) => e.id === id)!
  const older = entries.find((e) => e !== made && e.display === made.display && e.state === 'active')
  const mine = older?.after === made.before
  const before = mine ? older!.before : made.before
  return {
    entries: entries.flatMap((e) => {
      if (e === older) return [{ ...e, state: mine ? ('undone' as const) : ('changed-elsewhere' as const) }]
      if (e !== made) return [e]
      return before === made.after ? [] : [{ ...e, before, state: 'active' as const }]
    })
  }
}

export function createSystem(d: SystemDeps): SystemApi {
  const journal = jsonFile<Journal>({ file: d.file, schema: Journal, empty: { entries: [] }, log: d.log })
  /** The trial under way; `undoes`: the change it takes back. */
  let trial: (RefreshTrial & { undoes: string | null }) | null = null
  const names = new Map<string, string | null>()

  const said = (r: HelperReply, or: string): { ok: false; error: string; code?: string } => ({ ok: false, error: r.error ?? or, ...(r.code && { code: r.code }) })
  const put = (id: string, state: Entry['state']): Promise<void> => journal.change(({ entries }) => ({ entries: entries.map((e) => (e.id === id ? { ...e, state } : e)) }))

  const displays = async (): Promise<RefreshDisplay[] | null> => {
    const r = await d.link.agent('system.settings', { only: 'displays' })
    if (!r.ok || !Array.isArray(r.displays)) return null
    const all = r.displays as RefreshDisplay[]
    for (const x of all) names.set(x.id, x.name)
    return all
  }

  /** What a trial shows for these seconds is not decided yet. */
  const rates = async (): Promise<Now> => {
    const all = await displays()
    return all && new Map(all.map((x) => [x.id, trial?.display === x.id && d.now() < trial.until && x.hz === trial.hz ? trial.before : x.hz]))
  }

  const stateOf = (e: Entry, now: Now): Change => {
    const c = shown(e)
    if (c.state !== 'active') return c
    const unsure = 'więc nie wiadomo, czy ta zmiana jest jeszcze w mocy.'
    if (!now) return { ...c, trouble: `Nie udało się odczytać ustawień monitora, ${unsure}` }
    if (!now.has(e.display)) return { ...c, trouble: `Ten monitor nie jest teraz podłączony do tego samego gniazda, ${unsure}` }
    const hz = now.get(e.display)
    if (hz === null) return { ...c, trouble: `Windows nie podał odświeżania tego monitora, ${unsure}` }
    return hz === e.after ? c : { ...c, state: 'changed-elsewhere' }
  }

  /** What the end of the program broke off. A monitor nobody can ask now is left for the next time. */
  const settle = async (now: Now): Promise<void> => {
    for (const e of journal.get().entries) {
      if ((e.state !== 'pending' && e.state !== 'undoing') || (trial !== null && trial.display === e.display)) continue
      const hz = now?.get(e.display)
      if (hz === undefined || hz === null) continue
      if (e.state === 'undoing') await put(e.id, hz === e.before ? 'undone' : 'active')
      else await journal.change((j) => (hz === e.after ? settled(j, e.id) : { entries: j.entries.filter((x) => x.id !== e.id) }))
    }
  }

  const own = async (): Promise<Change[]> => {
    const asks = (e: Entry): boolean => e.state !== 'undone' && e.state !== 'changed-elsewhere'
    if (!journal.get().entries.some(asks)) return journal.get().entries.map(shown)
    const now = await rates()
    try {
      await settle(now)
    } catch (e) {
      d.log('warn', 'dziennik zmian monitora', e)
    }
    return journal.get().entries.map((e) => stateOf(e, now))
  }

  const start = (r: HelperReply, undoes: string | null, or: string): Outcome<RefreshTrial> => {
    if (!r.ok) return said(r, or)
    const value: RefreshTrial = { display: String(r.display), hz: Number(r.hz), before: Number(r.before), until: Number(r.until) }
    trial = { ...value, undoes }
    return { ok: true, value }
  }

  const drop = async (): Promise<Outcome> => {
    trial = null
    const r = await d.link.agent('display.drop')
    return r.ok ? { ok: true, value: undefined } : said(r, 'Nie udało się przywrócić poprzedniego odświeżania.')
  }

  return {
    system: async () => {
      const r = await d.link.agent('system.settings')
      if (!r.ok) return said(r, 'Nie udało się odczytać ustawień Windowsa.')
      const { plans, mode, displays, hibernation, wake, gaps } = r as unknown as SystemSettings
      for (const x of displays ?? []) names.set(x.id, x.name)
      return { ok: true, value: { plans, mode, displays, hibernation, wake, gaps } }
    },
    tryRefresh: async (display, hz) => {
      if (!names.has(display)) await displays()
      return start(await d.link.agent('display.try', { display, hz }), null, 'Nie udało się zmienić odświeżania monitora.')
    },
    keepRefresh: async () => {
      if (!trial) return { ok: false, code: 'brak', error: 'Nie trwa próba żadnego odświeżania.' }
      const { undoes, display, before, hz } = trial
      const id = undoes ?? `${DISPLAY_CHANGE}${randomUUID()}`
      try {
        if (undoes) await put(id, 'undoing')
        else await journal.change(({ entries }) => ({ entries: [{ id, at: d.now(), display, name: names.get(display) ?? null, before, after: hz, state: 'pending' as const }, ...entries].slice(0, MOST) }))
      } catch (e) {
        d.log('warn', 'dziennik zmian monitora', e)
        const back = await drop()
        return { ok: false, error: `Nie udało się zapisać tej zmiany w dzienniku, więc nie dałoby się jej cofnąć. ${back.ok ? 'Dlatego wróciło poprzednie odświeżanie.' : back.error}` }
      }
      const r = await d.link.agent('display.keep')
      trial = null
      try {
        if (!r.ok) {
          if (undoes) await put(id, 'active')
          else await journal.change(({ entries }) => ({ entries: entries.filter((e) => e.id !== id) }))
          return said(r, 'Nie udało się zostawić nowego odświeżania.')
        }
        const older = journal.get().entries.find((e) => e.id !== id && e.display === display && e.state === 'active')
        if (undoes) await put(id, 'undone')
        else await journal.change((j) => settled(j, id))
        const now = journal.get().entries
        // Gone from the journal: the rate from before the older change was chosen, so that one is taken back.
        return { ok: true, value: shown(now.find((e) => e.id === id) ?? now.find((e) => e.id === older!.id)!) }
      } catch (e) {
        // The entry stands as it was written before the change, and the next look at the list settles it.
        d.log('warn', 'dziennik zmian monitora', e)
        return r.ok ? { ok: false, error: 'Nowe odświeżanie zostało, ale nie udało się dokończyć zapisu w dzienniku. Stan tej zmiany pokaże zakładka „Zmiany”.' } : said(r, 'Nie udało się zostawić nowego odświeżania.')
      }
    },
    dropRefresh: drop,
    changes: async () => {
      const [r, mine] = await Promise.all([d.service.changes(), own()])
      if (!r.ok && !mine.length) return r
      const other: Listed<Change> = r.ok ? r.value : { entries: [], gaps: [`Pozostałych zmian teraz nie widać. ${r.error}`] }
      return { ok: true, value: { ...other, entries: [...other.entries, ...mine].sort((a, b) => b.at - a.at) } }
    },
    undo: async (id) => {
      if (!id.startsWith(DISPLAY_CHANGE)) return d.service.undo(id)
      const e = journal.get().entries.find((x) => x.id === id)
      if (!e) return { ok: false, code: 'brak', error: 'Nie ma takiej zmiany.' }
      if (e.state === 'undone') return { ok: false, code: 'brak', error: 'Ta zmiana jest już cofnięta.' }
      const r = start(await d.link.agent('display.set', { display: e.display, hz: e.before, from: e.after }), id, 'Nie udało się cofnąć zmiany.')
      return r.ok ? { ok: true, value: { trouble: null, trial: r.value } } : r
    }
  }
}
