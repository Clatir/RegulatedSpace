/** What „Diagnoza” remembers between two openings of the program, on its real files. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDiagnosis, sharing } from '../../src/main/slow/diagnosis'
import { noHistoryWords } from '../../src/shared/diagnosis'
import type { HelperReply } from '../../src/shared/protocol'
import type { Listed, StartupEntry } from '../../src/shared/slow'

let dir: string
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-diagnoza-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const HOUR = 60 * 60_000
const reply = (r: Record<string, unknown>): HelperReply => ({ re: 1, ok: true, ...r })
const no = (error: string): HelperReply => ({ re: 1, ok: false, code: 'system' as never, error })
const entry = (name: string, source: StartupEntry['source'] = 'run-user'): StartupEntry => ({ id: `${source}:${name}`, name, program: null, publisher: null, protected: null, changeId: null, source, command: name, enabled: true, delayMinutes: null, gone: false })

/** One opening of the program. */
function opening(o: { at: number; entries?: StartupEntry[]; gaps?: string[]; answers?: Record<string, HelperReply> }) {
  const list: Listed<StartupEntry> = { entries: o.entries ?? [], gaps: o.gaps ?? [] }
  const answers: Record<string, HelperReply> = { 'startup.other': reply({ entries: [], gaps: [] }), ...o.answers }
  const ask = (cmd: string): Promise<HelperReply> => Promise.resolve(answers[cmd] ?? no(`nie ma ${cmd}`))
  const open = vi.fn(async () => {})
  return { list, answers, open, api: createDiagnosis({ link: { agent: ask, service: ask }, startup: async () => ({ ok: true, value: { ...list } }), seenFile: join(dir, 'startup-seen.json'), disksFile: join(dir, 'disk-health.json'), open, now: () => o.at, log: () => {} }) }
}
const news = async (o: ReturnType<typeof opening>): Promise<{ since: number | null; names: string[] }> => {
  const r = await o.api.startup()
  if (!r.ok) throw new Error(r.error)
  return { since: r.value.newSince, names: r.value.entries.filter((e) => e.isNew).map((e) => e.name) }
}

describe('what is new in the autostart', () => {
  it('nothing the first time, then what was not there at the previous opening', async () => {
    expect(await news(opening({ at: 1000, entries: [entry('A')] }))).toEqual({ since: null, names: [] })
    const second = opening({ at: 2000, entries: [entry('A'), entry('B')] })
    expect(await news(second)).toEqual({ since: 1000, names: ['B'] })
    // Asked again in the same opening it is still new, and so is what came meanwhile.
    second.list.entries.push(entry('C'))
    expect(await news(second)).toEqual({ since: 1000, names: ['B', 'C'] })
    expect(await news(opening({ at: 3000, entries: [entry('A'), entry('B')] }))).toEqual({ since: 2000, names: [] })
  })

  it('an entry that could not be read for a moment does not come back as a new one', async () => {
    await news(opening({ at: 1000, entries: [entry('A'), entry('B')] }))
    await news(opening({ at: 2000, entries: [entry('A')], gaps: ['Nie udało się odczytać folderu.'] }))
    expect(await news(opening({ at: 3000, entries: [entry('A'), entry('B')] }))).toEqual({ since: 2000, names: [] })
  })

  it('counts the rarer places, but not what runs once', async () => {
    const other = (...entries: StartupEntry[]) => ({ 'startup.other': reply({ entries: entries.map(({ id, source, name, command, program, publisher, gone }) => ({ id, source, name, command, program, publisher, gone })), gaps: [] }) })
    await news(opening({ at: 1000, answers: other() }))
    const second = opening({ at: 2000, answers: other(entry('Raz', 'once-user'), entry('Obcy', 'logon-init')) })
    expect(await news(second)).toEqual({ since: 1000, names: ['Obcy'] })
    const r = await second.api.startup()
    expect(r.ok && r.value.entries.map((e) => [e.name, e.changeId, e.enabled])).toEqual([
      ['Raz', null, true],
      ['Obcy', null, true]
    ])
  })

  it('the list stays when the rarer places do not read, and says so', async () => {
    const r = await opening({ at: 1000, entries: [entry('A')], answers: { 'startup.other': no('Rejestr nie odpowiada.') } }).api.startup()
    expect(r).toMatchObject({ ok: true, value: { entries: [{ name: 'A' }], gaps: ['Nie udało się odczytać rzadszych miejsc autostartu. Rejestr nie odpowiada.'] } })
  })

  it('a file held by another program at first is read once it is free', async () => {
    await news(opening({ at: 1000, entries: [entry('A')] }))
    const file = join(dir, 'startup-seen.json'), kept = readFileSync(file, 'utf8')
    rmSync(file)
    // A folder in its place does not read, as a file held by another program.
    mkdirSync(file)
    const second = opening({ at: 2000, entries: [entry('A'), entry('B')] })
    expect((await news(second)).names).toEqual([])
    rmSync(file, { recursive: true })
    writeFileSync(file, kept)
    expect(await news(second)).toEqual({ since: 1000, names: ['B'] })
  })

  it('a damaged file starts anew instead of calling everything new', async () => {
    writeFileSync(join(dir, 'startup-seen.json'), '{"at":')
    expect(await news(opening({ at: 1000, entries: [entry('A')] }))).toEqual({ since: null, names: [] })
  })
})

const numbers = (moved: number | null) => ({ used: null, spare: null, errors: null, written: null, moved, waiting: null, lost: null })
const health = (moved: number | null, key: string | null = 'aa11'): Record<string, HelperReply> => ({ 'disks.health': reply({ rows: [{ id: 'dysk:0', celsius: 30, health: 'dobry', detail: '', key, serial: key !== null, numbers: numbers(moved) }] }), 'sensors.read': reply({ rows: [{ id: 'dysk:0', kind: 'dysk', name: 'Dysk X' }] }) })
describe('the disks over time', () => {
  const disk = async (at: number, moved: number | null, key: string | null = 'aa11') => {
    const r = await opening({ at, answers: health(moved, key) }).api.disks()
    if (!r.ok) throw new Error(r.error)
    return r.value[0]!
  }

  it('keeps one sample a day and gives what earlier openings left', async () => {
    expect(await disk(HOUR * 100, 0)).toMatchObject({ name: 'Dysk X', now: { moved: 0 }, before: [] })
    expect((await disk(HOUR * 101, 1)).before).toEqual([{ at: HOUR * 100, ...numbers(0) }])
    await disk(HOUR * 125, 2)
    expect((await disk(HOUR * 150, 3)).before!.map((s) => [s.at / HOUR, s.moved])).toEqual([
      [100, 0],
      [125, 2]
    ])
  })

  it('what this opening has written itself is nothing to compare with', async () => {
    const { api } = opening({ at: HOUR * 100, answers: health(8) })
    await api.disks()
    expect(await api.disks()).toMatchObject({ value: [{ before: [] }] })
    expect(await disk(HOUR * 101, 8)).toMatchObject({ before: [{ at: HOUR * 100, moved: 8 }] })
  })

  it('a disk without a serial number or without counters is not written down', async () => {
    expect((await disk(HOUR * 100, 5, null)).before).toBeNull()
    expect((await disk(HOUR * 100, null)).before).toEqual([])
    expect(() => readFileSync(join(dir, 'disk-health.json'))).toThrow()
  })

  it('the oldest sample stays, however many there are', async () => {
    writeFileSync(join(dir, 'disk-health.json'), JSON.stringify({ aa11: Array.from({ length: 200 }, (_, i) => ({ at: i, ...numbers(i) })) }))
    await disk(HOUR * 100, 500)
    const kept = JSON.parse(readFileSync(join(dir, 'disk-health.json'), 'utf8')) as { aa11: { at: number }[] }
    expect([kept.aa11.length, kept.aa11[0]!.at, kept.aa11.at(-1)!.at]).toEqual([120, 0, HOUR * 100])
  })

  const two = (a: number, b: number): Record<string, HelperReply> => {
    const row = (id: string, moved: number) => ({ id, celsius: 30, health: 'dobry', detail: '', key: 'aa11', serial: true, numbers: numbers(moved) })
    return { 'disks.health': reply({ rows: [row('dysk:1', a), row('dysk:2', b)] }), 'sensors.read': reply({ rows: [] }) }
  }
  it('two disks with one serial number get no history, so neither gets the numbers of the other', async () => {
    await opening({ at: HOUR * 100, answers: two(50, 0) }).api.disks()
    const r = await opening({ at: HOUR * 200, answers: two(50, 0) }).api.disks()
    expect(r).toMatchObject({ ok: true, value: [{ before: null, noHistory: 'wspolny-numer' }, { before: null, noHistory: 'wspolny-numer' }] })
    expect(() => readFileSync(join(dir, 'disk-health.json'))).toThrow()
  })

  it('a clock that was in the future for a day neither stops the readings nor is compared with', async () => {
    await disk(HOUR * 100, 0)
    await disk(HOUR * 100_000, 1)
    expect((await disk(HOUR * 200, 2)).before!.map((s) => s.at / HOUR)).toEqual([100])
    expect((await disk(HOUR * 300, 3)).before!.map((s) => [s.at / HOUR, s.moved])).toEqual([
      [100, 0],
      [200, 2]
    ])
  })

  it('a clock that stood years back for a day does not become the oldest reading', async () => {
    await disk(HOUR * 500_000, 0)
    await disk(HOUR * 400_000, 0)
    expect((await disk(HOUR * 500_030, 1)).before!.map((s) => s.at / HOUR)).toEqual([500_000, 400_000])
  })

  it('a history held by another program is „not now”, not „none”, and comes back', async () => {
    await disk(HOUR * 100, 0)
    const file = join(dir, 'disk-health.json'), kept = readFileSync(file, 'utf8')
    rmSync(file)
    mkdirSync(file)
    const second = opening({ at: HOUR * 200, answers: health(8) })
    expect(await second.api.disks()).toMatchObject({ value: [{ before: null, noHistory: 'plik' }] })
    rmSync(file, { recursive: true })
    writeFileSync(file, kept)
    expect(await second.api.disks()).toMatchObject({ value: [{ before: [{ at: HOUR * 100, moved: 0 }], noHistory: null }] })
  })

  it('no serial number and no answer are two things', async () => {
    const row = (serial: boolean | null) => ({ 'disks.health': reply({ rows: [{ id: 'dysk:0', celsius: null, health: null, detail: 'Dysk nie odpowiada.', key: null, serial, numbers: numbers(null) }] }), 'sensors.read': reply({ rows: [] }) })
    expect(await opening({ at: 1, answers: row(false) }).api.disks()).toMatchObject({ value: [{ before: null, noHistory: 'bez-numeru' }] })
    expect(await opening({ at: 1, answers: row(null) }).api.disks()).toMatchObject({ value: [{ before: null, noHistory: 'cisza' }] })
  })

  it('a failed reading is an error, not „no disks”', async () => {
    expect(await opening({ at: 1, answers: { 'disks.health': no('Dysk nie odpowiada.') } }).api.disks()).toMatchObject({ ok: false, error: 'Dysk nie odpowiada.' })
  })
})

describe('an older helper, not updated yet', () => {
  it('its disks without counters are shown, and the page says what the history needs', async () => {
    // As version 0.2.0 answers.
    const old = { 'disks.health': reply({ rows: [{ id: 'dysk:0', celsius: 30, health: 'uwaga', detail: 'Zużyte 91%.' }] }), 'sensors.read': reply({ rows: [{ id: 'dysk:0', kind: 'dysk', name: 'Dysk X' }] }) }
    const r = await opening({ at: HOUR * 100, answers: old }).api.disks()
    expect(r).toEqual({ ok: true, value: [{ id: 'dysk:0', name: 'Dysk X', health: 'uwaga', detail: 'Zużyte 91%.', now: numbers(null), before: null, noHistory: 'pomocnik' }] })
    expect(noHistoryWords('pomocnik')).toContain('nowszy pomocnik')
  })

  it('a question it does not know is answered with what to do', async () => {
    const unknown: HelperReply = { re: 1, ok: false, code: 'nieznane', error: 'Pomocnik nie zna takiego polecenia.' }
    expect(await opening({ at: 1, answers: { 'boot.delays': unknown } }).api.delays()).toMatchObject({ ok: false, error: 'Co opóźniało start, odczyta dopiero nowszy pomocnik. Zaktualizujesz go w Ustawieniach.' })
    expect(await opening({ at: 1, answers: { 'boot.delays': no('Dziennik jest zajęty.') } }).api.delays()).toMatchObject({ error: 'Dziennik jest zajęty.' })
  })

  it('an answer of a shape nobody expects is a sentence in Polish, never an exception', async () => {
    const odd = { 'disks.health': reply({ rows: [null] }), 'boot.delays': reply({ rows: [null, null] }), 'troubles.list': reply({ rows: [null, null], since: 1 }), 'sensors.read': reply({ rows: [] }) }
    const { api } = opening({ at: 1, answers: odd })
    for (const r of [await api.disks(), await api.delays(), await api.troubles()]) expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/^Nie udało się .*\.$/) as unknown })
  })
})

describe('the rest', () => {
  it('hands on what the helper says about the plan and about sources read in part', async () => {
    const partial = [{ id: 'reset', since: 5 }]
    const { api } = opening({ at: 1, answers: { 'troubles.list': reply({ rows: [], since: 1, partial, gaps: [] }), 'diagnosis.read': reply({ savingPlan: true, gaps: [] }) } })
    expect(await api.troubles()).toMatchObject({ ok: true, value: { partial } })
    expect(await api.diagnosis()).toMatchObject({ ok: true, value: { savingPlan: true } })
  })

  it('opens only a page of the closed list', async () => {
    const o = opening({ at: 1 })
    await o.api.openSettings('ekran')
    expect(o.open).toHaveBeenCalledExactlyOnceWith('ms-settings:display-advanced')
  })

  it('asks a slow question once for two pages at the same moment, and again later', async () => {
    const agent = vi.fn(async () => reply({ rows: [] }))
    const link = sharing({ agent, service: agent }, 'disks.health')
    await Promise.all([link.service('disks.health'), link.service('disks.health'), link.agent('system.facts'), link.agent('system.facts')])
    expect(agent).toHaveBeenCalledTimes(3)
    await link.service('disks.health')
    expect(agent).toHaveBeenCalledTimes(4)
  })
})
