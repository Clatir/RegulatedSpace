/** The reading and the changes of „Co zamula” (docs/kontrakty.md 5). Joins the agent's lists with the service's changes. */
import type { Outcome } from '@shared/api'
import { bootEffect } from '@shared/effect'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { AddonEntry, BootRow, Change, Listed, ProcessRef, ProcessSample, SensorRow, ServiceEntry, SlowApi, StartupEntry, StartupImpactRow, SystemFacts, TaskEntry } from '@shared/slow'
import type { createMeasure } from './measure'

/** What `diagnosis.ts` adds to or reads beside these lists. */
type Diagnosis = 'startup' | 'delays' | 'diagnosis' | 'troubles' | 'disks' | 'openSettings'
type Elsewhere = 'system' | 'tryRefresh' | 'keepRefresh' | 'dropRefresh' | 'bootRun' | 'armBootRun'
type Recording = 'recorder' | 'record' | 'mark' | 'onRecorder' | 'onRecording' | 'recordings' | 'recording' | 'removeRecording'

export interface SlowDeps {
  link: {
    agent(cmd: string, args?: CommandArgs): Promise<HelperReply>
    service(cmd: string, args?: CommandArgs): Promise<HelperReply>
    consent(ticketId: string, summary: string): Promise<HelperReply>
  }
  browsers(): Promise<Listed<AddonEntry>> | Listed<AddonEntry>
  /** `lastStart`: when Windows last started as its own log says, null when it does not say. */
  measure(sample: (ms: number) => Promise<Outcome<ProcessSample>>, lastStart: () => Promise<number | null>): ReturnType<typeof createMeasure>
  now(): number
}

export function createSlowApi(d: SlowDeps): Omit<SlowApi, Recording | Diagnosis | Elsewhere> & { startup(): Promise<Outcome<Listed<StartupEntry>>>; catchUp(): Promise<void>; dispose(): void } {
  const said = (r: HelperReply, or: string): { ok: false; error: string; code?: string } => ({ ok: false, error: r.error ?? or, ...(r.code && { code: r.code }) })
  const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

  const listed = async <T>(cmd: string, or: string): Promise<Outcome<Listed<T>>> => {
    const r = await d.link.agent(cmd)
    return r.ok && Array.isArray(r.entries) ? { ok: true, value: { entries: r.entries as T[], gaps: texts(r.gaps) } } : said(r, or)
  }

  const changes = async (wakeReading?: number): Promise<Outcome<Listed<Change>>> => {
    const r = await d.link.service('changes.list', wakeReading ? { wakeReading } : undefined)
    return r.ok && Array.isArray(r.entries) ? { ok: true, value: { entries: [...(r.entries as Change[])].sort((a, b) => b.at - a.at), gaps: texts(r.gaps), ...(typeof r.wakeReading === 'number' && { wakeReading: r.wakeReading }) } } : said(r, 'Nie udało się odczytać listy zmian.')
  }

  /** The agent does not know the changes: they are the service's, and stay in force when the helper is removed (T285). */
  const withChanges = async <T extends { id: string; changeId: string | null }>(list: Promise<Outcome<Listed<T>>>, join: (e: T, c: Change) => T): Promise<Outcome<Listed<T>>> => {
    const [r, made] = await Promise.all([list, changes()])
    if (!r.ok) return r
    // Without the helper the list as such is whole: only an entry that is off says that nobody knows who did it.
    if (!made.ok) return { ok: true, value: { ...r.value, changesUnknown: made.error, gaps: made.code === 'brak' ? r.value.gaps : [...r.value.gaps, `Nie wiadomo, które wpisy zmienił RegulatedSpace. ${made.error}`] } }
    // A service that was only stopped is set as it was, so its row has nothing to undo.
    const active = new Map(made.value.entries.filter((c) => c.state === 'active' && c.what !== 'stop').map((c) => [c.target, c]))
    // An entry changed by a lost change would pass for one changed elsewhere.
    return { ok: true, value: { gaps: [...r.value.gaps, ...made.value.gaps], entries: r.value.entries.map((e) => (active.has(e.id) ? join(told(e, active.get(e.id)!), active.get(e.id)!) : e)) } }
  }
  const told = <T extends object>(e: T, c: Change): T => (c.trouble ? { ...e, changeTrouble: c.trouble } : e)
  const mark = <T extends { changeId: string | null }>(e: T, c: Change): T => ({ ...e, changeId: c.id })

  const processes = async (ms: number): Promise<Outcome<ProcessSample>> => {
    const r = await d.link.agent('processes.sample', { ms })
    if (!r.ok || !Array.isArray(r.rows)) return said(r, 'Nie udało się zmierzyć obciążenia.')
    const { at, cpuPercent, memoryUsed, memoryTotal, rows } = r as unknown as ProcessSample
    return { ok: true, value: { at, ms: Number(r.ms), cpuPercent, memoryUsed, memoryTotal, rows } }
  }
  const boots = async (): Promise<Outcome<BootRow[]>> => {
    const r = await d.link.service('boot.history')
    return r.ok && Array.isArray(r.rows) ? { ok: true, value: [...(r.rows as BootRow[])].sort((a, b) => b.at - a.at) } : said(r, 'Nie udało się odczytać czasu startu Windowsa.')
  }

  const measure = d.measure(processes, async () => {
    const r = await boots()
    return r.ok ? (r.value[0]?.at ?? null) : null
  })

  /** A change that needs Windows' consent is only prepared by the service: it happens once the person says yes. */
  const agreed = async (r: HelperReply): Promise<HelperReply> => (r.ok && typeof r.ticketId === 'string' && typeof r.summary === 'string' ? await d.link.consent(r.ticketId, r.summary) : r)

  /** `now`: it works from this moment, so what is measured after it is no longer „before”. */
  const change = async (cmd: string, args: CommandArgs, now = false): Promise<Outcome<Change>> => {
    const r = await d.link.service(cmd, args)
    const done = await agreed(r)
    if (!done.ok) return said(done, 'Nie udało się wprowadzić zmiany.')
    let made = r.change as Change | null | undefined
    if (!made && typeof r.changeId === 'string') {
      const all = await changes()
      if (!all.ok) {
        // It happened, only its entry is out of sight: „before” is measured now or never.
        void measure.changed(r.changeId, d.now())
        return { ok: false, error: `Windows wprowadził zmianę, ale nie udało się odczytać listy zmian. ${all.error} Gdy lista da się odczytać, cofniesz ją w zakładce „Zmiany”.` }
      }
      made = all.value.entries.find((c) => c.id === r.changeId && c.state === 'active')
    }
    if (!made) return { ok: false, error: 'Windows przyjął zmianę, ale nie widać jej na liście zmian. Odśwież stronę i sprawdź jej stan.' }
    // The window does not wait for it: the change works from the next start, so this is still „before”.
    if (!now) void measure.changed(made.id, made.at)
    return { ok: true, value: made }
  }

  return {
    startup: () => withChanges(listed<StartupEntry>('startup.list', 'Nie udało się odczytać autostartu.'), (e, c) => ({ ...e, changeId: c.id, delayMinutes: c.delayMinutes })),
    tasks: () => withChanges(listed<TaskEntry>('tasks.list', 'Nie udało się odczytać zadań.'), mark),
    services: () => withChanges(listed<ServiceEntry>('services.list', 'Nie udało się odczytać usług.'), mark),
    addons: async () => {
      const [explorer, browsers] = await Promise.all([withChanges(listed<AddonEntry>('addons.list', 'Nie udało się odczytać dodatków Eksploratora.'), mark), d.browsers()])
      return { ok: true, value: { ...(explorer.ok && explorer.value.changesUnknown && { changesUnknown: explorer.value.changesUnknown }), entries: [...browsers.entries, ...(explorer.ok ? explorer.value.entries : [])], gaps: [...browsers.gaps, ...(explorer.ok ? explorer.value.gaps : [explorer.error])] } }
    },
    processes,
    sensors: async () => {
      const [r, own] = await Promise.all([d.link.agent('sensors.read'), d.link.service('disks.health')])
      if (!r.ok || !Array.isArray(r.rows)) return said(r, 'Nie udało się odczytać temperatur.')
      const health = new Map(own.ok && Array.isArray(own.rows) ? (own.rows as Pick<SensorRow, 'id' | 'celsius' | 'health' | 'detail'>[]).map((h) => [h.id, h]) : [])
      return {
        ok: true,
        value: (r.rows as SensorRow[]).map((row) => {
          const h = health.get(row.id)
          if (row.kind === 'dysk' && !own.ok) return { ...row, detail: [row.detail, `Stanu dysku nie udało się odczytać. ${own.error ?? ''}`.trim()].filter(Boolean).join(' ') }
          return h ? { ...row, celsius: row.celsius ?? h.celsius, health: h.health, detail: h.detail || (row.celsius === null && h.celsius === null ? row.detail : '') } : row
        })
      }
    },
    facts: async () => {
      const r = await d.link.agent('system.facts')
      if (!r.ok) return said(r, 'Nie udało się odczytać ustawień Windowsa.')
      const { hypervisor, coreIsolation, fastStartup, powerPlan, memoryTotal, memoryUsed, virtualBox } = r as unknown as SystemFacts
      return { ok: true, value: { hypervisor, coreIsolation, fastStartup, powerPlan, memoryTotal, memoryUsed, virtualBox } }
    },
    boots,
    impact: async () => {
      const r = await d.link.service('startup.impact')
      return r.ok && Array.isArray(r.rows) ? { ok: true, value: r.rows as StartupImpactRow[] } : said(r, 'Nie udało się odczytać pomiaru programów przy starcie.')
    },
    setStartup: (id, wish, ack) => change('startup.set', { target: id, ...wish, ack }),
    disableTask: (id, ack) => change('task.set', { target: id, enabled: false, ack }),
    setService: (id, start, stopNow, ack) => change('service.set', { target: id, start, stopNow, ack }),
    stopService: async (id, ack) => {
      const r = await d.link.service('service.stop', { target: id, ack })
      const done = await agreed(r)
      if (!done.ok) return said(done, 'Nie udało się zatrzymać usługi.')
      if (r === done) return { ok: true, value: { running: r.running === true, trouble: typeof r.trouble === 'string' ? r.trouble : null, changeId: (r.change as Change | null)?.id ?? null } }
      // After a consent only the entry knows what became of it.
      const all = await changes()
      if (!all.ok) return { ok: false, error: `Usługa już nie działa, ale nie udało się odczytać listy zmian. ${all.error} Gdy lista da się odczytać, zobacz w zakładce „Zmiany”, czy jest co cofnąć.` }
      const made = all.value.entries.find((c) => c.id === r.changeId)
      const active = made?.state === 'active', trouble = made?.trouble ?? null
      return { ok: true, value: { running: active && trouble !== null, trouble, changeId: active ? made.id : null } }
    },
    setSystem: (wish) => change('system.set', { ...wish }, true),
    setAddon: (id) => change('addon.set', { target: id, enabled: false }),
    openAddons: async (id) => {
      // „chrome:Default:<number of the add-on>”, as `addons.ts` makes it.
      const [where, profile] = id.split(':')
      const r = await d.link.agent('addon.open', { where, profile })
      return r.ok ? { ok: true, value: { page: r.page === true, address: typeof r.address === 'string' ? r.address : '' } } : said(r, 'Nie udało się otworzyć przeglądarki.')
    },
    closeProcess: async ({ pid, born }: ProcessRef, ack) => {
      const r = await d.link.agent('process.close', { pid, born, ack })
      return r.ok ? { ok: true, value: { closed: r.closed === true } } : said(r, 'Nie udało się poprosić programu o zamknięcie.')
    },
    killProcess: async ({ pid, born }: ProcessRef) => {
      const own = await d.link.agent('process.kill', { pid, born })
      const r = own.ok || own.code !== 'uprawnienia' ? own : await agreed(await d.link.service('process.ticket', { pid, born }))
      return r.ok ? { ok: true, value: undefined } : said(r, 'Nie udało się zakończyć procesu.')
    },
    undo: async (changeId) => {
      const r = await agreed(await d.link.service('change.undo', { changeId }))
      if (!r.ok) return said(r, 'Nie udało się cofnąć zmiany.')
      // Only the list says whether a service that ran before is running again.
      const all = await changes()
      const trouble = all.ok ? all.value.entries.find((c) => c.id === changeId)?.trouble : `Nie udało się sprawdzić, czy wszystko jest jak przedtem. ${all.error}`
      return { ok: true, value: { trouble: trouble ?? null } }
    },
    changes,
    effect: async (changeId) => {
      const [made, starts] = await Promise.all([changes(), boots()])
      if (!made.ok) return made
      // A service that was only stopped starts with Windows as ever, so it changes no start of it; what may wake the computer neither.
      return { ok: true, value: { boot: bootEffect(changeId, made.value.entries.filter((c) => c.what !== 'stop' && c.what !== 'wake'), starts.ok ? starts.value : []), bootError: starts.ok ? null : starts.error, ...measure.of(changeId) } }
    },
    catchUp: measure.catchUp,
    dispose: measure.dispose
  }
}
