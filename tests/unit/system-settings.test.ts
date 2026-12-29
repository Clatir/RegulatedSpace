/** Windows' own settings in the main process (docs/kontrakty.md 10, D54): the journal of the monitors and its joining with the service's. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Outcome } from '../../src/shared/api'
import type { HelperReply } from '../../src/shared/protocol'
import type { Change, Listed } from '../../src/shared/slow'
import { createSlowApi } from '../../src/main/slow/service'
import { createSystem } from '../../src/main/slow/system'

let dir: string, file: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'rs-system-'))
  file = join(dir, 'display-changes.json')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const no = (code: string, error: string): HelperReply => ({ re: 1, ok: false, code: code as never, error })
const plan = (id: string, at: number, extra: Partial<Change> = {}): Change => ({ id, at, what: 'power', target: 'power:plan', name: 'Plan zasilania', summary: 'Plan.', delayMinutes: null, state: 'active', ...extra })

/** An agent with two monitors of the same name, that behaves as SystemRefresh.cs does. */
function computer(o: { service?: Outcome<Listed<Change>> } = {}) {
  const hz: Record<string, number | null> = { A: 60, B: 60 }
  const saved = { ...hz }
  let trial: { id: string; before: number } | null = null
  /** What the agent is asked and does without an answer: it hangs, or ends in the middle. */
  const mute = new Set<string>()
  /** How `display.drop` ends when the old rate is not back. */
  let notBack: HelperReply | null = null
  let now = 1000
  const asked: string[] = []
  const say = (r: Record<string, unknown>): HelperReply => ({ re: 1, ok: true, ...r })
  const attempt = (id: string, to: number): HelperReply => {
    if (trial) return no('zajete', 'Trwa już próba.')
    if (!(id in hz)) return no('brak', 'Nie ma teraz takiego monitora.')
    trial = { id, before: hz[id]! }
    hz[id] = to
    return say({ display: id, hz: to, before: trial.before, until: now + 15_000 })
  }
  const agent = async (cmd: string, args: Record<string, unknown> = {}): Promise<HelperReply> => {
    const r = done(cmd, args)
    return mute.has(cmd) ? { re: 0, ok: false, code: 'blad', error: 'Program pomocniczy nie odpowiedział na czas.' } : r
  }
  const near = (a: number | null | undefined, b: unknown): boolean => typeof a === 'number' && Math.abs(a - (b as number)) <= 1
  const done = (cmd: string, args: Record<string, unknown>): HelperReply => {
    asked.push(cmd)
    const id = args.display as string
    switch (cmd) {
      case 'system.settings':
        return say({ displays: Object.entries(hz).map(([id, hz]) => ({ id, name: 'DELL U2723QE', width: 2560, height: 1440, hz, choices: [144, 120, 60], dynamic: false })), gaps: [], ...(args.only ? {} : { plans: [], mode: null, hibernation: null, wake: [] }) })
      case 'display.try':
        return attempt(id, args.hz as number)
      case 'display.set':
        return near(hz[id], args.from) ? attempt(id, args.hz as number) : no('zmienione', 'Zmienił je ktoś inny.')
      case 'display.keep': {
        if (!trial) return no('brak', 'Minęło 15 sekund.')
        const { id, before } = trial
        saved[id] = hz[id]!
        trial = null
        return say({ display: id, before, after: hz[id] })
      }
      case 'display.drop':
        if (trial) hz[trial.id] = trial.before
        trial = null
        return notBack ?? say({})
      default:
        return no('nieznane', cmd)
    }
  }
  const undone: string[] = []
  const start = () =>
    createSystem({
      link: { agent },
      service: {
        changes: async () => o.service ?? { ok: true, value: { entries: [], gaps: [] } },
        undo: async (id) => {
          undone.push(id)
          return { ok: true, value: { trouble: null } }
        }
      },
      file,
      now: () => now,
      log: () => undefined
    })
  return { hz, saved, asked, undone, mute, notBack: (r: HelperReply) => (notBack = r), start, s: start(), tick: (ms: number) => (now += ms), late: () => void agent('display.drop'), unplug: (id: string) => delete hz[id] }
}
const listed = async (s: ReturnType<typeof createSystem>): Promise<Change[]> => {
  const r = await s.changes()
  if (!r.ok) throw new Error(r.error)
  return r.value.entries
}
const kept = async (c: ReturnType<typeof computer>, to: number, id = 'A'): Promise<Change> => {
  expect(await c.s.tryRefresh(id, to)).toMatchObject({ ok: true })
  const r = await c.s.keepRefresh()
  if (!r.ok) throw new Error(r.error)
  c.tick(1000)
  return r.value
}
const onDisk = (): { state: string }[] => (JSON.parse(readFileSync(file, 'utf8')) as { entries: { state: string }[] }).entries

describe('a new refresh rate', () => {
  it('is on trial first, and is a change only once it is kept', async () => {
    const c = computer()
    expect(await c.s.tryRefresh('A', 144)).toEqual({ ok: true, value: { display: 'A', hz: 144, before: 60, until: 16_000 } })
    expect(await listed(c.s)).toEqual([])
    const r = await c.s.keepRefresh()
    expect(r).toEqual({ ok: true, value: { id: expect.stringMatching(/^ekran-[0-9a-f-]{36}$/) as unknown, at: 1000, what: 'display', target: 'display:A', name: 'DELL U2723QE', summary: 'Odświeżanie monitora „DELL U2723QE”: 144\u00a0Hz zamiast 60\u00a0Hz.', delayMinutes: null, state: 'active' } })
    expect(await listed(c.s)).toEqual([r.ok && r.value])
    // The program closed and opened again knows it too.
    expect(await listed(c.start())).toEqual([r.ok && r.value])
  })

  it('nobody answered, or the answer was no: there is no change', async () => {
    const c = computer()
    await c.s.tryRefresh('A', 144)
    expect(await c.s.dropRefresh()).toEqual({ ok: true, value: undefined })
    await c.s.tryRefresh('A', 144)
    c.late()
    expect(await c.s.keepRefresh()).toEqual({ ok: false, code: 'brak', error: 'Minęło 15 sekund.' })
    expect(await listed(c.s)).toEqual([])
    expect(await c.s.keepRefresh()).toMatchObject({ ok: false, code: 'brak' })
  })

  it('is not kept when it cannot be written down: there would be no „Cofnij”', async () => {
    const c = computer()
    rmSync(dir, { recursive: true, force: true })
    writeFileSync(dir, 'plik zamiast folderu')
    await c.s.tryRefresh('A', 144)
    const r = await c.s.keepRefresh()
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('wróciło poprzednie odświeżanie') as unknown })
    expect([c.hz.A, c.saved.A]).toEqual([60, 60])
  })

  it('the second change of the same monitor leads back to what was there before the program', async () => {
    const c = computer()
    const first = await kept(c, 120)
    const second = await kept(c, 144)
    expect(second.summary).toContain('144\u00a0Hz zamiast 60\u00a0Hz')
    expect((await listed(c.s)).map((x) => [x.id, x.state])).toEqual([[second.id, 'active'], [first.id, 'undone']])
    // Another monitor of the same name is another thing.
    const other = await kept(c, 120, 'B')
    expect((await listed(c.s)).map((x) => [x.id, x.state])).toEqual([[other.id, 'active'], [second.id, 'active'], [first.id, 'undone']])
    // Choosing the old rate by hand is „Cofnij”.
    expect(await kept(c, 60)).toMatchObject({ id: second.id, state: 'undone' })
    expect((await listed(c.s)).map((x) => x.state)).toEqual(['active', 'undone', 'undone'])
  })
})

describe('the agent does not answer', () => {
  it('to „Zostaw”: the entry waits, and the monitor itself says what came of it', async () => {
    const c = computer()
    await c.s.tryRefresh('A', 144)
    c.mute.add('display.keep')
    expect(await c.s.keepRefresh()).toEqual({ ok: false, code: 'blad', error: 'Program pomocniczy nie odpowiedział na czas. Nie wiadomo, czy nowe odświeżanie zostało. Stan pokaże zakładka „Zmiany”.' })
    expect(onDisk()[0]!.state).toBe('pending')
    expect((await listed(c.s)).map((x) => [x.state, x.summary])).toEqual([['active', 'Odświeżanie monitora „DELL U2723QE”: 144\u00a0Hz zamiast 60\u00a0Hz.']])
    // Nor to „Zostaw” of a „Cofnij”.
    await c.s.undo((await listed(c.s))[0]!.id)
    await c.s.keepRefresh()
    expect(onDisk()[0]!.state).toBe('undoing')
    expect((await listed(c.s))[0]!.state).toBe('undone')
  })

  it('a refusal is an answer: nothing was kept, so there is no entry', async () => {
    const c = computer()
    await c.s.tryRefresh('A', 144)
    c.late()
    expect(await c.s.keepRefresh()).toMatchObject({ ok: false, code: 'brak' })
    expect(onDisk()).toEqual([])
  })
})

it('„Przywróć” says what the agent says: the old rate is back, not yet, or somebody has changed it', async () => {
  const c = computer()
  for (const [code, error] of [['blad', 'Windows nie przywrócił jeszcze poprzedniego odświeżania.'], ['zmienione', 'Zmienił je ktoś inny.']] as const) {
    c.notBack(no(code, error))
    await c.s.tryRefresh('A', 144)
    expect(await c.s.dropRefresh()).toEqual({ ok: false, code, error })
  }
})

describe('59.94 Hz is 59 once and 60 another time', () => {
  it('and is no change by somebody else', async () => {
    const c = computer()
    c.hz.A = 144
    const { id } = await kept(c, 60)
    c.hz.A = 59
    expect((await listed(c.s))[0]!.state).toBe('active')
    expect(await c.s.undo(id)).toMatchObject({ ok: true })
    await c.s.keepRefresh()
    expect((await listed(c.s))[0]!.state).toBe('undone')
  })

  it('an older change of the monitor still leads back to what was there before the program', async () => {
    const c = computer()
    c.hz.A = 144
    await kept(c, 60)
    c.hz.A = 59
    expect((await kept(c, 120)).summary).toContain('120\u00a0Hz zamiast 144\u00a0Hz')
  })

  it('but 59 and 60 chosen one after the other are two rates', async () => {
    const c = computer()
    const { id } = await kept(c, 59)
    expect(await listed(c.s)).toMatchObject([{ id, state: 'active' }])
    c.hz.A = 60
    expect((await listed(c.s))[0]!.state).toBe('changed-elsewhere')
  })
})

describe('a journal nobody can read', () => {
  it('damaged: the list says that something is missing, and where the copy is', async () => {
    writeFileSync(file, '{"entries": [')
    const r = await computer().s.changes()
    expect(r).toMatchObject({ ok: true, value: { entries: [], gaps: [expect.stringMatching(/^Zmian odświeżania monitora sprzed teraz nie widać: .*display-changes\.uszkodzone\.json.*\.$/) as unknown] } })
    // Of a monitor: the removal of the helper takes none of these changes away.
    expect(r.ok && r.value.displayGaps).toEqual(r.ok && r.value.gaps)
  })

  it('held by another program: the list says so, and does not say that there are none', async () => {
    // A folder in its place cannot be read as a file either.
    mkdirSync(file)
    const c = computer({ service: { ok: false, code: 'brak', error: 'Nie ma pomocnika.' } })
    expect(await c.s.changes()).toMatchObject({ ok: true, value: { entries: [], gaps: ['Pozostałych zmian teraz nie widać. Nie ma pomocnika.', expect.stringMatching(/^Zmian odświeżania monitora teraz nie widać: inny program/) as unknown], displayGaps: [expect.stringMatching(/^Zmian odświeżania/) as unknown] } })
  })
})

describe('„Cofnij” of a monitor', () => {
  it('is on trial too, and counts once it is kept', async () => {
    const c = computer()
    const { id } = await kept(c, 144)
    expect(await c.s.undo(id)).toEqual({ ok: true, value: { trouble: null, trial: { display: 'A', hz: 60, before: 144, until: 17_000 } } })
    // Not yet decided: what is on the screen for these seconds is nobody's change elsewhere.
    expect((await listed(c.s))[0]!.state).toBe('active')
    await c.s.dropRefresh()
    expect((await listed(c.s))[0]!.state).toBe('active')
    await c.s.undo(id)
    expect(await c.s.keepRefresh()).toMatchObject({ ok: true, value: { id, state: 'undone' } })
    expect((await listed(c.s))[0]!.state).toBe('undone')
    expect(c.saved.A).toBe(60)
    expect(await c.s.undo(id)).toMatchObject({ ok: false, code: 'brak', error: 'Ta zmiana jest już cofnięta.' })
    expect(await c.s.undo('ekran-nieznana')).toMatchObject({ ok: false, code: 'brak' })
    expect(c.undone).toEqual([])
  })

  it('changed elsewhere since: nothing is touched, and the list says so', async () => {
    const c = computer()
    const { id } = await kept(c, 144)
    c.hz.A = 120
    expect((await listed(c.s))[0]!.state).toBe('changed-elsewhere')
    expect(await c.s.undo(id)).toEqual({ ok: false, code: 'zmienione', error: 'Zmienił je ktoś inny.' })
    expect(c.hz.A).toBe(120)
    // Changed again from here: the old one is no longer ours to go back to.
    expect((await kept(c, 144)).summary).toContain('144\u00a0Hz zamiast 120\u00a0Hz')
    expect((await listed(c.s)).map((x) => x.state)).toEqual(['active', 'changed-elsewhere'])
  })

  it('a monitor that is away or silent: not known, not changed elsewhere', async () => {
    const c = computer()
    await kept(c, 144)
    c.hz.A = null
    expect((await listed(c.s))[0]).toMatchObject({ state: 'active', trouble: expect.stringContaining('nie wiadomo') as unknown })
    c.unplug('A')
    expect((await listed(c.s))[0]).toMatchObject({ state: 'active', trouble: expect.stringContaining('nie jest teraz podłączony') as unknown })
  })

  it('an answer broken off by the end of the program is settled by what the monitor shows', async () => {
    const c = computer()
    await kept(c, 144)
    const entries = onDisk()
    const write = (state: string): void => writeFileSync(file, JSON.stringify({ entries: [{ ...entries[0], state }] }))
    const states = async (): Promise<string[]> => (await listed(c.start())).map((x) => x.state)
    write('pending')
    expect(await states()).toEqual(['active'])
    expect(onDisk()[0]!.state).toBe('active')
    write('undoing')
    expect(await states()).toEqual(['active'])
    c.hz.A = 60
    write('undoing')
    expect(await states()).toEqual(['undone'])
    // It was never kept, so there is nothing to tell.
    write('pending')
    expect(await states()).toEqual([])
  })
})

describe('one list of changes', () => {
  it('is joined by time, and every „Cofnij” goes to its own journal', async () => {
    const c = computer({ service: { ok: true, value: { entries: [plan('p2', 5000), plan('p1', 500, { state: 'undone' })], gaps: ['Coś.'] } } })
    const { id } = await kept(c, 144)
    const r = await c.s.changes()
    expect(r).toMatchObject({ ok: true, value: { gaps: ['Coś.'] } })
    expect((await listed(c.s)).map((x) => x.id)).toEqual(['p2', id, 'p1'])
    await c.s.undo('p2')
    expect(c.undone).toEqual(['p2'])
  })

  it('the service does not answer: the monitors stay on view with a sentence, and without them it is an error', async () => {
    const c = computer({ service: { ok: false, code: 'brak', error: 'Nie ma pomocnika.' } })
    expect(await c.s.changes()).toEqual({ ok: false, code: 'brak', error: 'Nie ma pomocnika.' })
    await kept(c, 144)
    expect(await c.s.changes()).toMatchObject({ ok: true, value: { entries: [{ what: 'display' }], gaps: ['Pozostałych zmian teraz nie widać. Nie ma pomocnika.'] } })
  })

  it('no monitor was ever changed: the agent is not asked', async () => {
    const c = computer()
    expect(await listed(c.s)).toEqual([])
    expect(c.asked).toEqual([])
  })
})

it('the settings come from the agent; its refusal is said', async () => {
  const c = computer()
  expect(await c.s.system()).toMatchObject({ ok: true, value: { plans: [], mode: null, displays: [{ id: 'A' }, { id: 'B' }], gaps: [] } })
  // The devices Windows was still looking for: the same question again, with its number.
  const said: unknown[] = []
  const slow = createSystem({ link: { agent: async (_, args) => (said.push(args), { re: 1, ok: true, plans: [], mode: null, displays: [], hibernation: null, wake: args?.wakeReading ? [] : null, wakeReading: args?.wakeReading ? null : 7, gaps: [] }) }, service: { changes: async () => ({ ok: true, value: { entries: [], gaps: [] } }), undo: async () => ({ ok: true, value: { trouble: null } }) }, file, now: () => 0, log: () => undefined })
  expect(await slow.system()).toMatchObject({ ok: true, value: { wake: null, wakeReading: 7, gaps: [] } })
  expect(await slow.system(7)).toMatchObject({ ok: true, value: { wake: [], wakeReading: null } })
  expect(said).toEqual([{}, { wakeReading: 7 }])
  // The number of the list of changes is the service's own, and goes both ways.
  const numbers: unknown[] = []
  const list = createSystem({ link: { agent: async () => no('blad', '') }, service: { changes: async (n) => (numbers.push(n), { ok: true, value: { entries: [], gaps: [], ...(!n && { wakeReading: 3 }) } }), undo: async () => ({ ok: true, value: { trouble: null } }) }, file, now: () => 0, log: () => undefined })
  expect(await list.changes()).toEqual({ ok: true, value: { entries: [], gaps: [], wakeReading: 3 } })
  expect(await list.changes(3)).toEqual({ ok: true, value: { entries: [], gaps: [] } })
  expect(numbers).toEqual([undefined, 3])
  const deaf = createSystem({ link: { agent: async () => no('blad', 'Pomocnik milczy.') }, service: { changes: async () => ({ ok: true, value: { entries: [], gaps: [] } }), undo: async () => ({ ok: true, value: { trouble: null } }) }, file, now: () => 0, log: () => undefined })
  expect(await deaf.system()).toEqual({ ok: false, code: 'blad', error: 'Pomocnik milczy.' })
})

it('a change of power works at once, so nothing is measured „before” it; its starts are compared, a wake or a monitor changes none', async () => {
  const measured: string[] = []
  const boot = (at: number, ms: number) => ({ at, ms, mainMs: null, kind: 'pelny' })
  const answers: Record<string, unknown> = {
    'system.set': { change: plan('p1', 1000) },
    'changes.list': { entries: [plan('p1', 1000), plan('w1', 1500, { what: 'wake', target: 'wake:X' })], gaps: [] },
    'boot.history': { rows: [boot(800, 60_000), boot(900, 60_000), boot(1600, 40_000), boot(1700, 40_000)] }
  }
  const sent: unknown[] = []
  const s = createSlowApi({
    link: {
      agent: async () => no('nieznane', ''),
      service: async (cmd, args) => {
        if (cmd === 'system.set') sent.push(args)
        return { re: 1, ok: true, ...(answers[cmd] as object) }
      },
      consent: async () => no('blad', 'bez okna zgody')
    },
    browsers: () => ({ entries: [], gaps: [] }),
    measure: () => ({ changed: async (id) => void measured.push(id), of: () => ({ before: null, after: null }), catchUp: async () => undefined, dispose: () => undefined }),
    now: () => 0
  })
  // Which of the two modes was on view goes along: the service refuses when it is the other one's turn by then.
  await s.setSystem({ what: 'mode', mode: 'wydajny', source: 'bateria' })
  expect(sent.splice(0)).toEqual([{ what: 'mode', mode: 'wydajny', source: 'bateria' }])
  expect(await s.setSystem({ what: 'plan', plan: 'x' })).toEqual({ ok: true, value: plan('p1', 1000) })
  expect(sent).toEqual([{ what: 'plan', plan: 'x' }])
  expect(measured).toEqual([])
  expect(await s.effect('p1')).toMatchObject({ ok: true, value: { boot: { verdict: 'lepiej', together: [] } } })
})
