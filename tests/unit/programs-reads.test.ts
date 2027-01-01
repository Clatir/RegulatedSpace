/** How often „Programy” asks the helper, and what is still known when it does not answer: src/main/programs/index.ts. */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '@shared/api'
import type { ProgramEntry, UninstallStep } from '@shared/programs'
import type { HelperEvent, HelperReply } from '@shared/protocol'
import { createPrograms } from '../../src/main/programs'
import { createHistory } from '../../src/main/programs/history'

const NOW = Date.now()
const MONTH = 30 * 24 * 60 * 60_000
const ok = (r: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: true, ...r })
const no = (error: string): HelperReply => ({ re: 1, ok: false, code: 'blad', error })
const entry = (id: string, o: Partial<ProgramEntry> = {}): ProgramEntry => ({ id, name: id, publisher: 'Firma', version: '1', source: 'windows', installedAt: NOW - 20 * MONTH, folder: `C:\\Programy\\${id}`, executables: [`C:\\Programy\\${id}\\${id}.exe`], claimedBytes: null, canUninstall: true, essential: null, builtIn: false, ...o })

let dir: string
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-programy-'))))
afterEach(() => {
  vi.useRealTimers()
  rmSync(dir, { recursive: true, force: true })
})

type Reply = HelperReply | Promise<HelperReply>
/** A computer with programs whose entries go when their uninstaller has run; `answer` comes before it. */
function computer(o: { ids?: string[]; answer?: (cmd: string, args: Record<string, unknown>, ms?: number) => Reply | null; dataFolders?: string[]; now?: () => number } = {}) {
  const there = new Map((o.ids ?? ['Edytor', 'Kosmos']).map((id) => [id, entry(id)]))
  const asked: string[] = []
  const measureIds: unknown[] = []
  const stopped: unknown[] = []
  /** How many times the rest of the program was told that what starts with Windows may have changed. */
  let ended = 0
  const events = new Set<(e: HelperEvent) => void>()
  let settings = { programs: { months: 6, keep: {} } } as unknown as Settings
  const api = createPrograms({
    link: {
      agent: async (cmd, args = {}, ms) => {
        asked.push(cmd)
        if (cmd === 'files.measure') measureIds.push(args.measureId)
        const own = o.answer?.(cmd, args, ms)
        if (own) return own
        if (cmd === 'programs.list') return ok({ entries: [...there.values()], gaps: ['Jedna luka.'] })
        if (cmd === 'usage.user') return ok({ traces: [...there.keys()].map((id) => ({ source: 'userassist', program: `C:\\Programy\\${id}\\${id}.exe`, at: NOW - 4 * MONTH })), coverage: [], gaps: [] })
        if (cmd === 'programs.uninstall') return there.delete(args.program as string), ok({ gone: true, launcher: false, waited: true })
        if (cmd === 'programs.there') return ok({ there: there.has(args.program as string) })
        if (cmd === 'files.measure') return ok({ items: (args.paths as string[]).map((path) => ({ path, dir: true, record: 7, seq: 1, bytes: 4096, files: 2 })) })
        return ok({ volumes: [] })
      },
      service: async (cmd, args) => (cmd === 'files.measureStop' ? stopped.push(args?.measureId) : asked.push(cmd), ok({ traces: [], coverage: [{ source: 'prefetch', since: NOW - 12 * MONTH }], gaps: [] })),
      onEvent: (cb) => (events.add(cb), () => events.delete(cb))
    },
    engine: { places: async (paths) => paths.map(() => null) },
    history: createHistory({ file: join(dir, 'usage.json'), log: () => undefined }),
    settings: { get: () => settings, update: async (change) => (settings = { ...settings, ...change(settings) }) },
    dataFolders: (o.dataFolders ?? []).map((path) => ({ path, whose: 'konto' as const })),
    profile: 'C:\\Users\\Test',
    removed: async () => undefined,
    ended: () => void ended++,
    now: o.now ?? (() => NOW),
    log: () => undefined
  })
  const steps: UninstallStep[] = []
  api.onStep((s) => steps.push(s))
  return { api, asked, measureIds, stopped, there, steps, tell: (e: HelperEvent) => events.forEach((cb) => cb(e)), times: (cmd: string) => asked.filter((c) => c === cmd).length, settings: () => settings, ended: () => ended }
}

/** An answer that comes when the test says so. */
function later<T>() {
  let give!: (v: T) => void
  const promise = new Promise<T>((r) => (give = r))
  return { promise, give }
}


/** A folder with data that a program leaves behind. Its path is made with „\\”: on Linux that is one name beside the folder that is listed. */
function leftBehind(id: string): { data: string; path: string } {
  const data = join(dir, 'dane')
  const path = `${data}\\${id}`
  for (const p of [join(data, id), path]) mkdirSync(p, { recursive: true })
  return { data, path }
}

describe('reading the list', () => {
  it('whoever asks while it is being read gets the same answer', async () => {
    const list = later<HelperReply>()
    const t = computer({ answer: (cmd) => (cmd === 'programs.list' ? list.promise : null) })
    const first = t.api.list()
    const folders = [t.api.folders(), t.api.folders(), t.api.folders()]
    const second = t.api.list()
    list.give(ok({ entries: [entry('Edytor')], gaps: ['Luka.'] }))
    expect(await Promise.all(folders)).toEqual(Array(3).fill({ folders: ['C:\\Programy\\Edytor'], whole: true }))
    expect(await first).toMatchObject({ ok: true, value: { rows: [{ id: 'Edytor' }], gaps: ['Luka.'] } })
    expect(await second).toEqual(await first)
    expect(t.times('programs.list')).toBe(1)
    expect(t.times('usage.user')).toBe(1)
    // The next question is a new one.
    await t.api.list()
    expect(t.times('programs.list')).toBe(2)
  })

  it('one that began before the uninstaller ended is not taken for the list after it', async () => {
    const slow = later<HelperReply>()
    let held = false
    const t = computer({ answer: (cmd) => (cmd === 'programs.list' && held ? ((held = false), slow.promise) : null) })
    await t.api.list()
    held = true
    const old = t.api.list()
    await t.api.uninstall('Kosmos')
    expect(await t.api.list()).toMatchObject({ ok: true, value: { rows: [{ id: 'Edytor' }] } })
    slow.give(ok({ entries: [entry('Edytor'), entry('Kosmos')], gaps: [] }))
    await old
    // Neither the folders nor the rows go back to it.
    expect((await t.api.folders()).folders).toEqual(['C:\\Programy\\Edytor'])
    expect(await t.api.recount()).toMatchObject({ ok: true, value: { rows: [{ id: 'Edytor' }] } })
  })

  it('one uninstall reads the whole list once, after the uninstaller', async () => {
    const t = computer()
    await t.api.list()
    t.asked.length = 0
    expect(await t.api.uninstall('Kosmos')).toMatchObject({ ok: true, value: { gone: true } })
    expect(await t.api.list()).toMatchObject({ ok: true, value: { rows: [{ id: 'Edytor' }], gaps: ['Jedna luka.'] } })
    expect(t.asked.filter((c) => c.startsWith('programs.'))).toEqual(['programs.uninstall', 'programs.list'])
    // Later it is asked for again: what was read after the uninstaller is good for one page.
    await t.api.list()
    expect(t.times('programs.list')).toBe(2)
  })

  it('a queue of three reads it once for each, and not before the first', async () => {
    const t = computer({ ids: ['a', 'b', 'c', 'd'] })
    await t.api.list()
    t.asked.length = 0
    const pages: Promise<unknown>[] = []
    let ended = 0
    t.api.onQueue((rows) => {
      const now = rows.filter((r) => r.state === 'odinstalowany').length
      if (now > ended) ((ended = now), pages.push(t.api.list()))
    })
    await t.api.uninstallMany(['a', 'b', 'c'])
    await Promise.all(pages)
    expect(pages).toHaveLength(3)
    expect(t.asked.find((c) => c.startsWith('programs.'))).toBe('programs.uninstall')
    expect(t.times('programs.list')).toBe(3)
  })

  it('says that the helper gave no traces, so that the page asks again once it is there', async () => {
    const t = computer()
    expect((await t.api.list()) as { value: object }).not.toHaveProperty('value.withoutHelper')
    const without = createPrograms({ ...({} as Parameters<typeof createPrograms>[0]), link: { agent: async (cmd) => (cmd === 'programs.list' ? ok({ entries: [], gaps: [] }) : ok()), service: async () => no('Nie ma pomocnika.'), onEvent: () => () => undefined }, engine: { places: async () => [] }, history: createHistory({ file: join(dir, 'u.json'), log: () => undefined }), settings: { get: t.settings, update: async () => t.settings() }, dataFolders: [], profile: null, removed: async () => undefined, ended: () => undefined, now: () => NOW, log: () => undefined })
    expect(await without.list()).toMatchObject({ ok: true, value: { withoutHelper: true } })
  })
})

describe('„Zostaw” and the months', () => {
  it('count the rows anew from what was read, without a question to the helper', async () => {
    const t = computer()
    expect(await t.api.list()).toMatchObject({ ok: true, value: { months: 6, rows: [{ state: 'uzywany' }, { state: 'uzywany' }] } })
    t.asked.length = 0
    t.settings().programs.months = 3
    expect(await t.api.recount()).toMatchObject({ ok: true, value: { months: 3, gaps: ['Jedna luka.'], rows: [{ state: 'nieuzywany' }, { state: 'nieuzywany' }] } })
    await t.api.keep('Kosmos', 'na studia')
    expect(await t.api.recount()).toMatchObject({ ok: true, value: { rows: [{ state: 'nieuzywany' }, { state: 'zostaw', keepReason: 'na studia' }] } })
    await t.api.keep('Kosmos', null)
    expect(await t.api.recount()).toMatchObject({ ok: true, value: { rows: [{ state: 'nieuzywany' }, { state: 'nieuzywany', keepReason: null }] } })
    expect(t.asked).toEqual([])
  })

  it('read the list when nothing was read yet, or when an uninstaller has worked since', async () => {
    const t = computer()
    expect(await t.api.recount()).toMatchObject({ ok: true, value: { rows: [{ id: 'Edytor' }, { id: 'Kosmos' }] } })
    await t.api.uninstall('Kosmos')
    expect(await t.api.recount()).toMatchObject({ ok: true, value: { rows: [{ id: 'Edytor' }] } })
  })
})

describe('what a program left', () => {
  it('is measured for as long as it takes, not for two minutes', async () => {
    const { data, path } = leftBehind('Kosmos')
    let given: number | undefined
    const t = computer({ dataFolders: [data], answer: (cmd, _args, ms) => (cmd === 'files.measure' ? ((given = ms), null) : null) })
    expect(await t.api.uninstall('Kosmos')).toMatchObject({ ok: true, value: { gone: true, leftovers: [{ path, bytes: 4096 }] } })
    expect(given).toBe(20 * 60_000)
  })

  it('is shown without a size when it cannot be measured, and can be measured again', async () => {
    const { data, path } = leftBehind('Kosmos')
    let works = false
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === 'files.measure' && !works ? no('Dysk nie odpowiada.') : null) })
    const r = await t.api.uninstall('Kosmos')
    expect(r).toEqual({ ok: true, value: { gone: true, launcher: false, leftovers: [], unmeasured: [{ path, why: expect.any(String) }], gaps: ['Nie udało się zmierzyć pozostałych folderów. Dysk nie odpowiada.'], recheck: true } })
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: true, value: { gone: true, leftovers: [], unmeasured: [{ path }], recheck: true } })
    works = true
    const again = await t.api.leftovers('Kosmos')
    expect(again).toMatchObject({ ok: true, value: { gone: true, leftovers: [{ path, bytes: 4096 }], gaps: [] } })
    expect(again).not.toHaveProperty('value.recheck')
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: false, code: 'brak' })
  })

  it('the profile of a browser says so, measured or not (D59)', async () => {
    const data = `${dir}\\AppData\\Roaming`
    for (const p of [join(data, 'Mozilla'), join(`${data}\\Mozilla`, 'Firefox')]) mkdirSync(p, { recursive: true })
    const path = `${data}\\Mozilla\\Firefox`
    let works = false
    const t = computer({ ids: ['Edytor', 'Mozilla Firefox'], dataFolders: [data], answer: (cmd) => (cmd === 'files.measure' && !works ? no('Dysk nie odpowiada.') : null) })
    t.there.get('Mozilla Firefox')!.publisher = 'Mozilla'
    expect(await t.api.uninstall('Mozilla Firefox')).toMatchObject({ value: { leftovers: [], unmeasured: [{ path, personal: 'przegladarka' }] } })
    works = true
    expect(await t.api.leftovers('Mozilla Firefox')).toMatchObject({ value: { leftovers: [{ path, bytes: 4096, personal: 'przegladarka' }] } })
  })

  it('one folder of several that cannot be measured says why at its own row', async () => {
    const { data, path } = leftBehind('Kosmos')
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === 'files.measure' ? ok({ items: [{ path, error: 'Windows nie pozwala tam zajrzeć.' }] }) : null) })
    expect(await t.api.uninstall('Kosmos')).toMatchObject({ ok: true, value: { leftovers: [], unmeasured: [{ path, error: 'Windows nie pozwala tam zajrzeć.' }], gaps: [], recheck: true } })
  })

  it('a hole in the list hides it only until the list can be read whole', async () => {
    const { data, path } = leftBehind('Kosmos')
    let blind = true
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === 'programs.list' && blind ? ok({ entries: t.there.has('Kosmos') ? [entry('Kosmos')] : [], gaps: ['Jedna z gier ma nieczytelny opis.'], blind }) : null) })
    expect(await t.api.uninstall('Kosmos')).toMatchObject({ ok: true, value: { gone: true, leftovers: [], recheck: true } })
    blind = false
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: true, value: { gone: true, leftovers: [{ path }] } })
  })

  it('is found also for a program that goes a moment after its uninstaller, with one cheap question until then', async () => {
    const { data, path } = leftBehind('Kosmos')
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === 'programs.uninstall' ? ok({ gone: false, launcher: false, waited: true }) : null) })
    await t.api.list()
    expect(await t.api.uninstall('Kosmos')).toMatchObject({ ok: true, value: { gone: false, launcher: false } })
    t.asked.length = 0
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: true, value: { gone: false } })
    expect(t.asked).toEqual(['programs.there'])
    t.there.delete('Kosmos')
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: true, value: { gone: true, leftovers: [{ path }] } })
  })
})

describe('„Nie czekaj dalej”', () => {
  it('ends the waiting for the uninstaller, says that nobody knows how it ended, and offers no folders until somebody asks', async () => {
    const { data, path } = leftBehind('Kosmos')
    const uninstaller = later<HelperReply>()
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === 'programs.uninstall' ? uninstaller.promise : cmd === 'programs.uninstall.stop' ? (t.there.delete('Kosmos'), uninstaller.give(ok({ gone: true, launcher: false, waited: false })), ok()) : null) })
    const all = t.api.uninstall('Kosmos')
    await vi.waitFor(() => expect(t.steps).toEqual([{ id: 'Kosmos', at: 'przygotowanie' }]))
    expect(t.api.busy()).toMatchObject({ what: 'Działa deinstalator programu „Kosmos”.' })
    t.tell({ type: 'uninstall.started', program: 'Edytor' })
    t.tell({ type: 'uninstall.started', program: 'Kosmos' })
    await t.api.stopWaiting('Edytor')
    expect(t.asked).not.toContain('programs.uninstall.stop')
    await t.api.stopWaiting('Kosmos')
    const r = await all
    expect(r).toMatchObject({ ok: true, value: { gone: true, waited: false, leftovers: [], gaps: [expect.stringMatching(/^RegulatedSpace przestał czekać na deinstalator programu „Kosmos”/)], recheck: true } })
    expect(t.steps.map((s) => s.at)).toEqual(['przygotowanie', 'deinstalator'])
    expect(t.times('files.measure')).toBe(0)
    expect(t.api.busy()).toBeNull()
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: true, value: { gone: true, leftovers: [{ path }] } })
  })

  it('in a queue stops the rest: the next uninstaller waits for a click', async () => {
    const uninstaller = later<HelperReply>()
    const t = computer({ ids: ['a', 'b'], answer: (cmd) => (cmd === 'programs.uninstall' ? uninstaller.promise : cmd === 'programs.uninstall.stop' ? (uninstaller.give(ok({ gone: false, launcher: false, waited: false })), ok()) : null) })
    const all = t.api.uninstallMany(['a', 'b'])
    await vi.waitFor(() => expect(t.steps).toHaveLength(1))
    await t.api.stopWaiting('a')
    expect(await all).toMatchObject({ ok: true, value: [{ id: 'a', state: 'zostal' }, { id: 'b', state: 'pominiety' }] })
    expect(t.times('programs.uninstall')).toBe(1)
  })

  it('ends also the waiting for the sizes: the folders stay on view as not measured', async () => {
    const { data, path } = leftBehind('Kosmos')
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === 'files.measure' ? new Promise<HelperReply>(() => undefined) : null) })
    const all = t.api.uninstall('Kosmos')
    await vi.waitFor(() => expect(t.asked).toContain('files.measure'))
    expect(t.steps.at(-1)).toEqual({ id: 'Kosmos', at: 'foldery' })
    // The folders take minutes, and its services are gone already.
    expect(t.ended()).toBe(1)
    await t.api.stopWaiting('Kosmos')
    expect(await all).toMatchObject({ ok: true, value: { gone: true, leftovers: [], unmeasured: [{ path }], recheck: true } })
    expect(t.asked).not.toContain('programs.uninstall.stop')
    // Nobody waits for the numbers any more, so the helper does not go on counting them.
    expect(t.stopped).toEqual([t.measureIds[0]])
    // Nothing goes on: there is nothing to stop.
    t.asked.length = 0
    await t.api.stopWaiting('Kosmos')
    expect(t.asked).toEqual([])
  })

  it('works also while the list is being read, before there is anything to measure', async () => {
    const { data } = leftBehind('Kosmos')
    const slow = later<HelperReply>()
    let held = false
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === 'programs.list' && held ? slow.promise : null) })
    await t.api.list()
    held = true
    const all = t.api.uninstall('Kosmos')
    await vi.waitFor(() => expect(t.steps.at(-1)).toEqual({ id: 'Kosmos', at: 'foldery' }))
    await t.api.stopWaiting('Kosmos')
    expect(await all).toMatchObject({ ok: true, value: { gone: true, leftovers: [], gaps: [expect.stringMatching(/^Szukanie pozostałych folderów zostało przerwane/)], recheck: true } })
    held = false
    slow.give(ok({ entries: [entry('Edytor')], gaps: [] }))
    await new Promise((r) => setTimeout(r, 5))
    expect(t.times('files.measure')).toBe(0)
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: true, value: { gone: true, leftovers: [{ bytes: 4096 }] } })
  })

  it('counts also when it comes before the program is known to be gone, and never takes away what was known before', async () => {
    const { data, path } = leftBehind('Kosmos')
    const never = new Promise<HelperReply>(() => undefined)
    let hangs = ''
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === hangs ? never : cmd === 'files.measure' && !hangs ? ok({ items: [{ path, code: 'blad', error: 'Dysk nie odpowiada.' }] }) : null) })
    const known = [{ state: 'odinstalowany', result: { unmeasured: [{ path, error: 'Dysk nie odpowiada.' }] } }]
    expect(await t.api.uninstallMany(['Kosmos'])).toMatchObject({ ok: true, value: known })
    const measured = t.times('files.measure')
    hangs = 'programs.there'
    const early = t.api.leftovers('Kosmos')
    await vi.waitFor(() => expect(t.asked).toContain('programs.there'))
    await t.api.stopWaiting('Kosmos')
    expect(await early).toMatchObject({ ok: false, code: 'przerwane' })
    expect(t.times('files.measure')).toBe(measured)
    hangs = 'files.measure'
    const late = t.api.leftovers('Kosmos')
    await vi.waitFor(() => expect(t.times('files.measure')).toBe(measured + 1))
    await t.api.stopWaiting('Kosmos')
    expect(await late).toMatchObject({ ok: true, value: { gone: true, stopped: true, recheck: true } })
    // What a page loaded anew shows.
    expect(await t.api.queue()).toMatchObject(known)
  })

  it('of one program does not depend on the end of another one', async () => {
    const { data } = leftBehind('Edytor')
    leftBehind('Kosmos')
    const measured: ((r: HelperReply) => void)[] = []
    let works = false
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd !== 'files.measure' ? null : works ? new Promise<HelperReply>((r) => measured.push(r)) : no('Dysk nie odpowiada.')) })
    await t.api.uninstall('Edytor')
    works = true
    const again = t.api.leftovers('Edytor')
    await vi.waitFor(() => expect(measured).toHaveLength(1))
    const other = t.api.uninstall('Kosmos')
    await vi.waitFor(() => expect(measured).toHaveLength(2))
    measured[0]!(no('Dysk nie odpowiada.'))
    await again
    await t.api.stopWaiting('Kosmos')
    expect(await other).toMatchObject({ ok: true, value: { gone: true, unmeasured: [{}], recheck: true } })
    // „Zmierz jeszcze raz” can be given up as well.
    const third = t.api.leftovers('Edytor')
    await vi.waitFor(() => expect(measured).toHaveLength(3))
    await t.api.stopWaiting('Edytor')
    expect(await third).toMatchObject({ ok: true, value: { gone: true, unmeasured: [{}], recheck: true } })
  })

  it('leaves the folders alone also when the program goes from the list later: its uninstaller may still be at them', async () => {
    const { data, path } = leftBehind('Kosmos')
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === 'programs.uninstall' ? ok({ gone: false, launcher: false, waited: false }) : null) })
    expect(await t.api.uninstall('Kosmos')).toMatchObject({ ok: true, value: { gone: false, waited: false } })
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: true, value: { gone: false } })
    t.there.delete('Kosmos')
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: true, value: { gone: true, waited: false, leftovers: [], gaps: [expect.stringMatching(/^RegulatedSpace przestał czekać na deinstalator programu „Kosmos”/)], recheck: true } })
    expect(t.times('files.measure')).toBe(0)
    // „Sprawdź foldery”: now somebody has asked.
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: true, value: { gone: true, leftovers: [{ path }] } })
  })

  it('a window left open after „Nie czekaj dalej” in a queue never says that the uninstaller may still work: by then it may have ended', async () => {
    const { data } = leftBehind('Kosmos')
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === 'programs.uninstall' ? ok({ gone: false, launcher: false, waited: false }) : null) })
    await t.api.uninstallMany(['Kosmos', 'Edytor'])
    t.there.delete('Kosmos')
    await t.api.leftovers('Kosmos')
    const rows = await t.api.queue()
    expect(rows).toMatchObject([{ id: 'Kosmos', state: 'odinstalowany', result: { recheck: true } }, { id: 'Edytor', state: 'pominiety' }])
    for (const words of rows.flatMap((r) => [r.error ?? '', ...(r.result?.gaps ?? [])])) expect(words).not.toMatch(/nadal/)
  })

  it('and so it is when the helper was lost while the uninstaller worked, also in a queue', async () => {
    const { data } = leftBehind('Kosmos')
    const t = computer({ dataFolders: [data], answer: (cmd) => (cmd === 'programs.uninstall' ? { ...no('Program pomocniczy przestał działać.'), lost: true } : null) })
    expect(await t.api.uninstallMany(['Kosmos', 'Edytor'])).toMatchObject({ ok: true, value: [{ id: 'Kosmos', state: 'blad', code: 'agent' }, { id: 'Edytor', state: 'pominiety' }] })
    t.there.delete('Kosmos')
    expect(await t.api.leftovers('Kosmos')).toMatchObject({ ok: true, value: { gone: true, waited: false, leftovers: [], recheck: true } })
    expect(t.times('files.measure')).toBe(0)
    const [row] = await t.api.queue()
    expect(row).toMatchObject({ id: 'Kosmos', state: 'odinstalowany' })
    expect(row).not.toHaveProperty('code')
  })
})
