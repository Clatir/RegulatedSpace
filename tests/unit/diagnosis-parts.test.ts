/** What „Diagnoza” remembers between two openings of the program, on its real files. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDiagnosis, sharing } from '../../src/main/slow/diagnosis'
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

  it('a damaged file starts anew instead of calling everything new', async () => {
    writeFileSync(join(dir, 'startup-seen.json'), '{"at":')
    expect(await news(opening({ at: 1000, entries: [entry('A')] }))).toEqual({ since: null, names: [] })
  })
})

const numbers = (moved: number | null) => ({ used: null, spare: null, errors: null, written: null, moved, waiting: null, lost: null })
const health = (moved: number | null, key: string | null = 'aa11'): Record<string, HelperReply> => ({ 'disks.health': reply({ rows: [{ id: 'dysk:0', celsius: 30, health: 'dobry', detail: '', key, numbers: numbers(moved) }] }), 'sensors.read': reply({ rows: [{ id: 'dysk:0', kind: 'dysk', name: 'Dysk X' }] }) })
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

  it('a failed reading is an error, not „no disks”', async () => {
    expect(await opening({ at: 1, answers: { 'disks.health': no('Dysk nie odpowiada.') } }).api.disks()).toMatchObject({ ok: false, error: 'Dysk nie odpowiada.' })
  })
})

describe('the rest', () => {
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
