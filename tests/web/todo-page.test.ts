// @vitest-environment jsdom
/** „Do zrobienia” while its readings come one after another, and on the visits after that. */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NodeRow, ScanOverview, VolumeInfo } from '@shared/api'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const GB = 1024 ** 3
const volume = (letter: string, o: Partial<VolumeInfo> = {}): VolumeInfo => ({ letter, path: `${letter}:\\`, label: '', fs: 'NTFS', serial: letter, clusterBytes: 4096, totalBytes: 500 * GB, usedBytes: 300 * GB, freeBytes: 200 * GB, kind: 'internal', system: letter === 'C', method: 'mft', drives: [0], ...o })
const place = (id: number, name: string, alloc: number): NodeRow => ({ id, name, path: `C:\\${name}`, dir: true, alloc, size: alloc, files: 1, mtime: 0, atime: 0, flags: 1, kind: 'system', otherNames: 0, note: 'Opis.', keep: false, inBin: false, gone: false })
const overview = (places: NodeRow[]): ScanOverview => ({ id: 's1', volume: volume('C'), startedAt: 0, finishedAt: Date.now(), files: 1, folders: 1, balance: { usedByWindows: 1, files: 1, accounts: 0, unexplained: 0, changedDuring: 0, complete: true, reasons: [] }, special: [], skipped: [], lastAccessOn: null, held: [], places })

const ok = (value: unknown) => ({ ok: true, value })
const sick = { id: 'dysk:0', kind: 'dysk', name: 'Dysk X', celsius: null, health: 'zly', detail: 'Zrób kopię.' }
const unused = { rows: [{ id: 'p', name: 'Gra', state: 'nieuzywany', bytes: 60 * GB, folder: 'C:\\Gry\\Gra', scan: null }], gaps: [], months: 6, historySince: null, profile: null }
const binned = { items: [{ id: 'q', path: 'C:\\Users\\Test\\plik', dir: false, bytes: GB, files: 1, movedAt: 0, expired: true, reason: '' }], gaps: [] }

function later<T>() {
  let done!: (value: T) => void
  const promise = new Promise<T>((r) => (done = r))
  return { promise, done }
}

let asked: string[] = []
let started: string[] = []
/** What each reading gives; a promise makes the page wait for it. */
let gives: Record<'volumes' | 'list' | 'programs' | 'bin' | 'clean' | 'sensors', unknown>
let root: Root
let host: HTMLElement

const page = async () => {
  vi.resetModules()
  const [{ TodoPage }, app, nav, clean, disk, slow] = await Promise.all([
    import('../../src/renderer/features/todo/TodoPage'),
    import('../../src/renderer/store/app'),
    import('../../src/renderer/store/nav'),
    import('../../src/renderer/features/clean/store'),
    import('../../src/renderer/features/scan/store'),
    import('../../src/renderer/features/slow/store')
  ])
  app.useApp.setState({ helper: { agent: 'running', helper: { state: 'ready', installed: '1', bundled: '1', detail: null } } as never })
  const show = () => act(async () => root.render(h(TodoPage)))
  const leave = () => act(async () => root.render(null))
  return { ...app, ...nav, ...clean, ...disk, ...slow, show, leave }
}
const wait = (ms = 0) => act(() => new Promise<void>((r) => setTimeout(r, ms)))
const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const titles = () => [...host.querySelectorAll('[data-testid="todo-title"]')].map((e) => e.textContent)
const click = (title: string) => act(async () => [...host.querySelectorAll<HTMLElement>('[data-testid="todo-item"]')].find((e) => e.textContent!.includes(title))!.click())

beforeEach(() => {
  asked = []
  started = []
  gives = { volumes: ok([volume('C')]), list: [overview([place(5, 'Windows.old', 9 * GB), place(6, '$Recycle.Bin', 2 * GB)])], programs: ok({ ...unused, rows: [] }), bin: ok({ items: [], gaps: [] }), clean: ok({ rows: [], scannedAt: null, gaps: [] }), sensors: ok([sick]) }
  const listen = () => () => undefined
  const reading = (id: string, value: unknown) => async () => (asked.push(id), value)
  const scans = gives.list as ScanOverview[]
  Object.assign(window, {
    rs: {
      scan: { volumes: async () => gives.volumes, silent: async () => [], list: async () => gives.list, damaged: async () => [], progress: async () => [], onProgress: listen, overview: async (id: string) => scans.find((s) => s.id === id), old: async () => ({ total: 0, rows: [], alloc: 0, date: 'zmiana' }), start: (path: string) => (started.push(path), new Promise(() => undefined)) },
      programs: { list: async () => gives.programs, queue: async () => [], onQueue: listen, onStep: listen },
      bin: { list: async () => gives.bin, onChange: listen, onProgress: listen },
      clean: { list: async () => gives.clean, onStep: listen },
      files: { left: async () => ok([]), onProgress: listen },
      slow: { boots: reading('boots', ok([])), impact: reading('impact', ok([])), startup: reading('startup', ok({ entries: [], gaps: [] })), sensors: async () => (asked.push('sensors'), gives.sensors), diagnosis: reading('diagnosis', ok({ displays: [], powerMode: 'zrownowazony', savingPlan: false, onBattery: false, batteries: [], gaps: [] })), troubles: reading('troubles', ok({ rows: [], since: 0, partial: [], gaps: [] })), disks: reading('disks', ok([])) },
      settings: { onChange: listen }
    }
  })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('„Do zrobienia”: odczyty, które przychodzą po kolei', () => {
  it('mówi, co jeszcze czyta, i nie przesuwa tego, co już widać, dopóki nie ma wszystkiego', async () => {
    const programs = later<unknown>()
    const bin = later<unknown>()
    gives.programs = programs.promise
    gives.bin = bin.promise
    const { show } = await page()
    await show()
    await wait()
    const first = ['Windows.old na dysku C:', 'Kosz na dysku C:', 'Dysk X zgłasza błąd']
    expect(titles()).toEqual(first)
    expect(at('todo-reading')!.textContent).toBe('Jeszcze czytam: programy, kwarantannę…')
    programs.done(ok(unused))
    await wait()
    // The largest of all, and yet at the end of its group: somebody may be about to click.
    expect(titles()).toEqual(['Windows.old na dysku C:', 'Kosz na dysku C:', 'Nieużywane programy: 1', 'Dysk X zgłasza błąd'])
    expect(at('todo-reading')!.textContent).toBe('Jeszcze czytam: kwarantannę…')
    bin.done(ok(binned))
    await wait()
    expect(titles().map((t) => t!.split(':')[0])).toEqual(['Kwarantanna', 'Nieużywane programy', 'Windows.old na dysku C', 'Kosz na dysku C', 'Dysk X zgłasza błąd'])
    expect(at('todo-reading')).toBeNull()
  })

  it('póki pomocnik dopiero wstaje, nie ustala jeszcze kolejności na dobre', async () => {
    const bin = later<unknown>()
    gives.bin = bin.promise
    const { show, useApp } = await page()
    const agent = (state: string) => act(async () => useApp.setState({ helper: { agent: state, helper: { state: 'ready', installed: '1', bundled: '1', detail: null } } as never }))
    await agent('starting')
    await show()
    await wait()
    expect(at('todo-reading')!.textContent).toBe('Jeszcze czytam: kwarantannę, pomiary szybkości…')
    await agent('running')
    bin.done(ok({ ...binned, items: [{ ...binned.items[0]!, bytes: 90 * GB }] }))
    await wait()
    expect(titles()[0]).toMatch(/^Kwarantanna/)
  })

  it('nieudany odczyt „Czyszczenia” jest powiedziany, a pusta lista nie udaje, że wszystko sprawdzono', async () => {
    const clean = later<unknown>()
    gives.list = [overview([])]
    ;(window as unknown as { rs: { scan: { overview: () => Promise<ScanOverview> } } }).rs.scan.overview = async () => overview([])
    gives.sensors = ok([])
    gives.clean = clean.promise
    const { show } = await page()
    await show()
    await wait()
    expect(at('todo-empty')).toBeNull()
    expect(at('todo-reading')!.textContent).toBe('Jeszcze czytam: czyszczenie…')
    clean.done({ ok: false, error: 'Nie udało się odczytać dysku.' })
    await wait()
    expect(at('todo-unchecked')!.textContent).toContain('Nie udało się sprawdzić, co można wyczyścić. Nie udało się odczytać dysku.')
    expect(at('todo-empty')!.textContent).not.toContain('nic nie wymaga uwagi')
  })
})

describe('„Do zrobienia”: dokąd prowadzi kliknięcie', () => {
  it('Kosz i poprzedni Windows otwierają swoją kategorię „Czyszczenia”', async () => {
    const { show, useNav, useClean } = await page()
    await show()
    await wait()
    await click('Kosz na dysku')
    expect(useNav.getState().page).toBe('clean')
    expect(useClean.getState()).toMatchObject({ shown: 'recycle-bin', led: 'recycle-bin' })
    expect(useClean.getState().open.has('recycle-bin')).toBe(true)
    await click('Windows.old')
    expect(useClean.getState().shown).toBe('windows-old')
  })

  it('„Zeskanuj…” zaczyna skan dysku lokalnego, a sieciowy tylko pokazuje; bez pomocnika nie zaczyna niczego', async () => {
    gives.list = []
    gives.volumes = ok([volume('C'), volume('N', { kind: 'network', method: 'walk', serial: '', drives: [] })])
    const { show, useNav, useDisk, useApp } = await page()
    await show()
    await wait()
    expect(titles()[0]).toBe('Zeskanuj dysk C:')
    await click('Zeskanuj dysk N:')
    expect(useNav.getState().page).toBe('disk')
    expect(started).toEqual([])
    await act(async () => useApp.setState({ helper: { agent: 'running', helper: { state: 'missing', installed: null, bundled: '1', detail: null } } as never }))
    await click('Zeskanuj dysk C:')
    expect(started).toEqual([])
    await act(async () => useApp.setState({ helper: { agent: 'running', helper: { state: 'ready', installed: '1', bundled: '1', detail: null } } as never }))
    await click('Zeskanuj dysk C:')
    expect(started).toEqual(['C:\\'])
    expect(useDisk.getState().progress).toMatchObject([{ volume: 'C:\\' }])
    // Under way already.
    await click('Zeskanuj dysk C:')
    expect(started).toEqual(['C:\\'])
  })

  it('bez pomocnika jest przycisk, a powód stoi raz', async () => {
    const no = { ok: false, code: 'brak', error: 'Pomocnik nie jest zainstalowany.' }
    gives.bin = no
    gives.programs = ok({ ...unused, rows: [], gaps: ['Bez pomocnika nie widać części śladów używania programów.'] })
    gives.sensors = no
    const { show, useApp } = await page()
    useApp.setState({ helper: { agent: 'running', helper: { state: 'missing', installed: null, bundled: '1', detail: null } } as never })
    await show()
    await wait()
    expect([...host.querySelectorAll('button')].map((b) => b.textContent)).toContain('Zainstaluj pomocnika')
    const said = at('todo-unchecked')!.textContent!
    expect(said).toContain('Nie udało się sprawdzić kwarantanny.')
    expect(said).toContain('Nie udało się sprawdzić: stan dysków.')
    expect(said).not.toMatch(/pomocnik/i)
    expect(host.textContent!.match(/Pomocnik nie jest zainstalowany/g)?.length ?? 0).toBeLessThanOrEqual(1)
  })
})

describe('„Do zrobienia”: kolejne wejścia', () => {
  it('pokazują pomiary szybkości od razu, a pytają o nie znowu po kilku minutach albo po zmianie', async () => {
    const { show, leave, useSlow } = await page()
    vi.useFakeTimers({ toFake: ['Date'] })
    await show()
    await wait()
    expect(asked).toHaveLength(7)
    await leave()
    await show()
    expect(titles()).toContain('Dysk X zgłasza błąd')
    await wait()
    expect(asked).toHaveLength(7)
    // A change made on „Co zamula”.
    await leave()
    useSlow.setState((s) => ({ rev: s.rev + 1 }))
    const sensors = later<unknown>()
    gives.sensors = sensors.promise
    await show()
    await wait()
    expect(asked).toHaveLength(14)
    // The last answer stays on view and says that a newer one is coming.
    expect(titles()).toContain('Dysk X zgłasza błąd')
    expect(at('todo-reading')!.textContent).toBe('Odświeżam: pomiary szybkości…')
    sensors.done(ok([]))
    await wait()
    expect(titles()).not.toContain('Dysk X zgłasza błąd')
    expect(at('todo-reading')).toBeNull()
    await leave()
    vi.setSystemTime(Date.now() + 4 * 60_000)
    await show()
    await wait()
    expect(asked).toHaveLength(21)
  })
})
