// @vitest-environment jsdom
/** „Programy”: how often the list is read, what stays on view when it cannot be, and the way out of an uninstall that does not end. */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Outcome } from '@shared/api'
import type { ProgramRow, ProgramsList, QueueRow, UninstallResult, UninstallStep } from '@shared/programs'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const row = (id: string, o: Partial<ProgramRow> = {}): ProgramRow => ({ id, name: `Program ${id}`, publisher: 'Firma', version: null, source: 'windows', installedAt: null, folder: null, executables: [], claimedBytes: null, canUninstall: true, builtIn: false, essential: null, lastUsed: null, state: 'uzywany', why: null, bytes: null, scan: null, keepReason: null, ...o })
const listed = (rows: ProgramRow[], o: Partial<ProgramsList> = {}): Outcome<ProgramsList> => ({ ok: true, value: { rows, gaps: [], months: 6, historySince: null, profile: null, ...o } })
const left = (path: string) => ({ path, why: 'Nazywa się jak program.', bytes: 4096, files: 1, record: 1, seq: 1 })
const result = (o: Partial<UninstallResult> = {}): Outcome<UninstallResult> => ({ ok: true, value: { gone: true, launcher: false, leftovers: [], gaps: [], ...o } })

type Store = typeof import('../../src/renderer/features/programs/store')
let store: Store
let useApp: (typeof import('../../src/renderer/store/app'))['useApp']
let useToasts: (typeof import('../../src/renderer/store/toasts'))['useToasts']
let root: Root
/** The answers to `list` that somebody waits for, the oldest first. */
let asked: ((r: Outcome<ProgramsList>) => void)[]
let step: (s: UninstallStep) => void
let tellQueue: (rows: QueueRow[]) => void
const calls = { recount: vi.fn(), keep: vi.fn(), uninstall: vi.fn(), leftovers: vi.fn(), stopWaiting: vi.fn(async () => undefined) }

const settle = () => act(async () => new Promise((r) => setTimeout(r, 5)))
const at = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`)
const answer = async (r: Outcome<ProgramsList>, i = 0) => {
  await act(async () => asked.splice(i, 1)[0]!(r))
  await settle()
}
const press = async (el: Element | null | undefined) => {
  if (!(el instanceof HTMLElement)) throw new Error('nie ma czego kliknąć')
  await act(async () => el.click())
  await settle()
}
const helper = (agent: string, state: string) => act(async () => useApp.setState({ helper: { agent, helper: { state } } as never }))
const show = async () => {
  const { ProgramsPage } = await import('../../src/renderer/features/programs/ProgramsPage')
  await act(async () => root.render(h(ProgramsPage)))
  await settle()
}
const focus = async () => {
  await act(async () => void window.dispatchEvent(new Event('focus')))
  await settle()
}
const now = () => store.usePrograms.getState()

/** Every test has a store of its own; the one before it must not hear the window any more. */
const listen = window.addEventListener
let heard: [string, EventListenerOrEventListenerObject][]

beforeEach(async () => {
  vi.resetModules()
  heard = []
  window.addEventListener = (type: string, cb: EventListenerOrEventListenerObject, o?: AddEventListenerOptions | boolean) => (heard.push([type, cb]), listen.call(window, type, cb, o))
  asked = []
  for (const f of Object.values(calls)) f.mockReset()
  calls.stopWaiting.mockResolvedValue(undefined)
  calls.keep.mockResolvedValue({ ok: true, value: undefined })
  const other: unknown = new Proxy({}, { get: (_t, k) => (String(k).startsWith('on') ? () => () => undefined : async () => ({ ok: false, error: 'brak' })) })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  window.rs = {
    programs: { ...calls, list: () => new Promise((r) => asked.push(r)), queue: async () => [], onQueue: (cb: typeof tellQueue) => ((tellQueue = cb), () => undefined), onStep: (cb: typeof step) => ((step = cb), () => undefined) },
    settings: { set: async (s: object) => ({ ...useApp.getState().settings, ...s }) },
    scan: other, slow: other, bin: other, clean: other, files: other, doubles: other
  } as never
  document.body.innerHTML = '<main></main>'
  root = createRoot(document.querySelector('main')!)
  store = await import('../../src/renderer/features/programs/store')
  ;({ useApp } = await import('../../src/renderer/store/app'))
  ;({ useToasts } = await import('../../src/renderer/store/toasts'))
  const { useNav } = await import('../../src/renderer/store/nav')
  useNav.setState({ page: 'programs' })
  useApp.setState({ settings: { keep: [], programs: { months: 6, keep: {} }, zoom: 1 } as never })
})
afterEach(async () => {
  act(() => root.unmount())
  for (const [type, cb] of heard) window.removeEventListener(type, cb)
  window.addEventListener = listen
  document.body.innerHTML = ''
  await settle()
})

describe('odczyt listy', () => {
  it('przy starcie jest jeden, choć w jego trakcie zgłasza się pomocnik i otwiera się druga strona', async () => {
    store.loadPrograms()
    await helper('running', 'unknown')
    await helper('running', 'ready')
    store.loadPrograms()
    expect(asked).toHaveLength(1)
    await answer(listed([row('a')]))
    expect(now()).toMatchObject({ loading: false, data: { rows: [{ id: 'a' }] } })
    expect(asked).toHaveLength(0)
  })

  it('powtarza się po powrocie pomocnika tylko wtedy, gdy bez niego czegoś brakło', async () => {
    store.loadPrograms()
    await helper('running', 'missing')
    await answer(listed([row('a')], { withoutHelper: true }))
    expect(asked).toHaveLength(0)
    await helper('running', 'ready')
    expect(asked).toHaveLength(1)
    await answer(listed([row('a')]))
    await helper('running', 'starting')
    await helper('running', 'ready')
    expect(asked).toHaveLength(0)
    // Without the list there is something to read, also when the helper came while it was failing.
    act(() => void store.reloadPrograms())
    await helper('stopped', 'ready')
    await helper('running', 'ready')
    await answer({ ok: false, error: 'Program pomocniczy nie działa.' })
    expect(asked).toHaveLength(1)
  })

  it('starsza odpowiedź jest pokazana, dopóki nowszej nie ma, i nie zastępuje nowszej', async () => {
    store.loadPrograms()
    act(() => void store.reloadPrograms())
    await answer(listed([row('a')]))
    expect(now()).toMatchObject({ loading: true, data: { rows: [{ id: 'a' }] } })
    act(() => void store.reloadPrograms())
    await answer(listed([row('c')]), 1)
    await answer(listed([row('b')]))
    expect(now()).toMatchObject({ loading: false, data: { rows: [{ id: 'c' }] } })
  })

  it('odpowiedź sprzed odinstalowania nie przywraca programu', async () => {
    store.loadPrograms()
    await answer(listed([row('a'), row('b')]))
    act(() => void store.reloadPrograms())
    calls.uninstall.mockResolvedValue(result())
    await act(async () => void store.uninstall(row('b')))
    expect(asked).toHaveLength(2)
    await answer(listed([row('a'), row('b', { name: 'Stary' })]))
    expect(now().data!.rows.map((r) => r.name)).toEqual(['Program a', 'Program b'])
    await answer(listed([row('a')]))
    expect(now().data!.rows.map((r) => r.id)).toEqual(['a'])
  })

  it('nieudany zostawia ostatnią listę z godziną i zdaniem o błędzie', async () => {
    store.loadPrograms()
    await show()
    await answer(listed([row('a')]))
    const from = now().readAt!
    expect(Date.now() - from).toBeLessThan(5000)
    act(() => void store.reloadPrograms())
    await answer({ ok: false, error: 'Program pomocniczy nie działa.' })
    expect(now()).toMatchObject({ error: 'Program pomocniczy nie działa.', readAt: from, data: { rows: [{ id: 'a' }] } })
    const { formatDateTime } = await import('@shared/format')
    expect(at('programs-error')!.textContent).toContain(`Nie udało się odświeżyć. Program pomocniczy nie działa. Widzisz stan z ${formatDateTime(from)}.`)
    expect(at('programs-search')).not.toBeNull()
    await press(at('programs-error')!.querySelector('button'))
    expect(asked).toHaveLength(1)
    await answer(listed([row('b')]))
    expect(at('programs-error')).toBeNull()
  })

  it('nieudany od początku pokazuje sam błąd', async () => {
    store.loadPrograms()
    await show()
    await answer({ ok: false, error: 'Program pomocniczy nie działa.' })
    expect(at('programs-error')!.textContent).toContain('Nie udało się odczytać listy programów.')
    expect(at('programs-search')).toBeNull()
  })
})

describe('„Zostaw” i liczba miesięcy', () => {
  it('potwierdzenie jest od razu po zapisie, a wiersze liczą się bez odczytu', async () => {
    store.loadPrograms()
    await answer(listed([row('a', { state: 'nieuzywany' })]))
    let give!: (r: Outcome<ProgramsList>) => void
    calls.recount.mockImplementation(() => new Promise((r) => (give = r)))
    await act(async () => void store.keepProgram(row('a'), 'na studia'))
    expect(useToasts.getState().toasts.map((t) => t.text)).toEqual(['Zostawiono „Program a” (na studia).'])
    await act(async () => give(listed([row('a', { state: 'zostaw', keepReason: 'na studia' })])))
    expect(now().data!.rows[0]).toMatchObject({ state: 'zostaw' })
    await act(async () => void store.setMonths(3))
    await act(async () => give(listed([row('a')], { months: 3 })))
    expect(now().data!.months).toBe(3)
    expect(asked).toHaveLength(0)
  })

  it('nieudany zapis nie jest potwierdzony', async () => {
    store.loadPrograms()
    await answer(listed([row('a')]))
    calls.keep.mockResolvedValue({ ok: false, error: 'Nie udało się zapisać ustawień.' })
    await act(async () => store.keepProgram(row('a'), 'na studia'))
    expect(useToasts.getState().toasts.map((t) => t.text)).toEqual(['Nie udało się zapisać ustawień.'])
    expect(calls.recount).not.toHaveBeenCalled()
  })
})

describe('odinstalowanie, które się nie kończy', () => {
  it('najpierw mówi o przygotowaniu, potem ma „Nie czekaj dalej”, a po nim nie udaje, że wie, jak się skończyło', async () => {
    store.loadPrograms()
    await show()
    await answer(listed([row('a'), row('b')]))
    let end!: (r: Outcome<UninstallResult>) => void
    calls.uninstall.mockImplementation(() => new Promise((r) => (end = r)))
    await act(async () => void store.uninstall(row('a')))
    expect(at('uninstalling')!.textContent).toContain('Przygotowuję deinstalator')
    expect(at('stop-waiting')).toBeNull()
    await act(async () => step({ id: 'a', at: 'deinstalator' }))
    expect(at('uninstalling')!.textContent).toContain('dokończ w oknie deinstalatora')
    await press(at('stop-waiting'))
    expect(calls.stopWaiting).toHaveBeenCalledExactlyOnceWith('a')
    await act(async () => end(result({ gone: false, waited: false })))
    await settle()
    expect(at('uninstalling')).toBeNull()
    expect(at('finished-dialog')!.textContent).toContain('Nie wiadomo, czy deinstalator programu „Program a” skończył')
    expect(now().waiting.map((w) => w.id)).toEqual(['a'])
  })

  it('w kolejce też, a przy szukaniu folderów mówi, że programu już nie ma', async () => {
    store.loadPrograms()
    await show()
    await answer(listed([row('a'), row('b')]))
    await act(async () => tellQueue([{ id: 'a', name: 'Program a', source: 'windows', state: 'trwa' }, { id: 'b', name: 'Program b', source: 'windows', state: 'czeka' }]))
    await act(async () => step({ id: 'a', at: 'przygotowanie' }))
    expect(at('uninstalling')!.textContent).toContain('Przygotowuję deinstalator')
    expect(at('stop-waiting')).toBeNull()
    await act(async () => step({ id: 'a', at: 'foldery' }))
    expect(at('uninstalling')!.textContent).toContain('Sprawdzam foldery')
    await press(at('stop-waiting'))
    expect(calls.stopWaiting).toHaveBeenCalledExactlyOnceWith('a')
    // The next one has not told anything yet.
    await act(async () => tellQueue([{ id: 'a', name: 'Program a', source: 'windows', state: 'odinstalowany' }, { id: 'b', name: 'Program b', source: 'windows', state: 'trwa' }]))
    expect(at('uninstalling')!.textContent).not.toContain('Sprawdzam foldery')
  })
})

describe('foldery, których nie zmierzono', () => {
  it('widać bez rozmiaru i bez możliwości usunięcia, a „Zmierz jeszcze raz” je zamienia', async () => {
    store.loadPrograms()
    await show()
    await answer(listed([row('a')]))
    calls.uninstall.mockResolvedValue(result({ unmeasured: [{ path: 'C:\\Dane\\a', why: 'Nazywa się jak program.' }], gaps: ['Nie udało się zmierzyć pozostałych folderów. Dysk nie odpowiada.'], recheck: true }))
    await act(async () => void store.uninstall(row('a')))
    await settle()
    expect(at('leftover-unmeasured')!.textContent).toContain('C:\\Dane\\a')
    expect(at('leftover-unmeasured')!.textContent).toContain('nie wiadomo')
    expect(document.querySelector('[data-testid="finished-dialog"] input')).toBeNull()
    expect(at('leftovers-move')).toBeNull()
    expect(at('finished-dialog')!.textContent).not.toContain('Nie znaleziono folderów')
    calls.leftovers.mockResolvedValue(result({ leftovers: [left('C:\\Dane\\a')] }))
    await press(at('leftovers-recheck'))
    expect(calls.leftovers).toHaveBeenCalledExactlyOnceWith('a')
    expect(at('leftover-unmeasured')).toBeNull()
    expect(at('leftovers-recheck')).toBeNull()
    expect(at('leftover')!.textContent).toContain('C:\\Dane\\a')
    expect(at('leftovers-move')).not.toBeNull()
  })
})

describe('„Zmierz jeszcze raz”', () => {
  const unmeasured = (id: string) => ({ path: `C:\\Dane\\${id}`, why: 'Nazywa się jak program.' })
  const open = async (id: string, o: Partial<UninstallResult>) => {
    calls.uninstall.mockResolvedValue(result(o))
    await act(async () => void store.uninstall(row(id)))
    await settle()
  }

  it('daje nowe liczby także wtedy, gdy ścieżki są te same', async () => {
    store.loadPrograms()
    await show()
    await answer(listed([row('a')]))
    await open('a', { leftovers: [left('C:\\Dane\\a')], unmeasured: [unmeasured('drugi')], recheck: true })
    expect(at('leftover')!.textContent).toMatch(/4,0\sKB/)
    calls.leftovers.mockResolvedValue(result({ leftovers: [{ ...left('C:\\Dane\\a'), bytes: 8192 }], unmeasured: [unmeasured('drugi')], recheck: true }))
    await press(at('leftovers-recheck'))
    expect(at('leftover')!.textContent).toMatch(/8,0\sKB/)
  })

  it('przerwane zostawia to, co było widać, a wynikowi innego programu nie zamyka przycisków', async () => {
    store.loadPrograms()
    await show()
    await answer(listed([row('a'), row('b')]))
    await open('a', { leftovers: [left('C:\\Dane\\a')], unmeasured: [unmeasured('drugi')], recheck: true })
    let end!: (r: Outcome<UninstallResult>) => void
    calls.leftovers.mockImplementation((id: string) => (id === 'a' ? new Promise((r) => (end = r)) : Promise.resolve(result({ gone: false }))))
    await press(at('leftovers-recheck'))
    expect(at('finished-dialog')!.textContent).toContain('Sprawdzam foldery.')
    // The folders of this window are being measured, those of another one are not.
    await act(async () => document.querySelector<HTMLInputElement>('[data-testid="leftover"] input')!.click())
    expect(at('leftovers-move')).toHaveProperty('disabled', true)
    await act(async () => store.closeResult())
    await open('b', { leftovers: [left('C:\\Dane\\b')], unmeasured: [unmeasured('b2')], recheck: true })
    await act(async () => document.querySelector<HTMLInputElement>('[data-testid="leftover"] input')!.click())
    expect(at('leftovers-move')).toHaveProperty('disabled', false)
    expect(at('leftovers-recheck')).toHaveProperty('disabled', true)
    expect(at('finished-dialog')!.textContent).toContain('Trwa sprawdzanie folderów po „Program a”.')
    await press(at('recheck-stop'))
    expect(calls.stopWaiting).toHaveBeenCalledExactlyOnceWith('a')
    await act(async () => end(result({ unmeasured: [unmeasured('a'), unmeasured('drugi')], gaps: ['Pomiar pozostałych folderów został przerwany.'], recheck: true })))
    await settle()
    expect(now().checking).toBeNull()
    expect(at('leftovers-recheck')).toHaveProperty('disabled', false)
  })
})

describe('program, który znika dopiero po chwili', () => {
  const cancelled = async () => {
    store.loadPrograms()
    await show()
    await answer(listed([row('a'), row('b')]))
    calls.uninstall.mockResolvedValue(result({ gone: false }))
    await act(async () => void store.uninstall(row('a')))
    await answer(listed([row('a'), row('b')]))
    calls.leftovers.mockResolvedValue(result({ gone: false }))
    await act(async () => store.closeResult())
    await settle()
  }

  it('jest sprawdzany po powrocie do okna, bez czytania listy, a potem pokazuje swoje foldery', async () => {
    await cancelled()
    calls.leftovers.mockClear()
    await focus()
    expect(calls.leftovers).toHaveBeenCalledExactlyOnceWith('a')
    expect(asked).toHaveLength(0)
    expect(at('finished-dialog')).toBeNull()
    calls.leftovers.mockResolvedValue(result({ leftovers: [left('C:\\Dane\\a')] }))
    await focus()
    await answer(listed([row('b')]))
    expect(at('finished-dialog')!.textContent).toContain('Odinstalowano „Program a”')
    expect(at('leftover')!.textContent).toContain('C:\\Dane\\a')
    expect(now().stayed).toEqual([])
  })

  it('zainstalowany od nowa pod innym wpisem nie jest nazwany odinstalowanym', async () => {
    await cancelled()
    calls.leftovers.mockResolvedValue(result({ leftovers: [left('C:\\Dane\\a')] }))
    await focus()
    await answer(listed([row('a2', { name: 'Program a' }), row('b')]))
    expect(at('finished-dialog')).toBeNull()
    expect(now().stayed).toEqual([])
  })

  it('druga kopia, która była na liście od początku, nie czyni z niego zainstalowanego od nowa', async () => {
    const copy = row('a2', { name: 'Program a' })
    store.loadPrograms()
    await show()
    await answer(listed([row('a'), copy]))
    calls.uninstall.mockResolvedValue(result({ gone: false }))
    calls.leftovers.mockResolvedValue(result({ gone: false }))
    await act(async () => void store.uninstall(row('a')))
    await answer(listed([row('a'), copy]))
    await act(async () => store.closeResult())
    await settle()
    calls.leftovers.mockResolvedValue(result({ leftovers: [left('C:\\Dane\\a')] }))
    await focus()
    await answer(listed([copy]))
    expect(at('finished-dialog')!.textContent).toContain('Odinstalowano „Program a”')
  })

  it('a którego brakuje tylko na niepełnej liście, zostaje w wyniku kolejki zainstalowany i jest dalej sprawdzany', async () => {
    store.loadPrograms()
    await show()
    await answer(listed([row('a'), row('b')]))
    const [a, b] = [{ id: 'a', name: 'Program a', source: 'windows' }, { id: 'b', name: 'Program b', source: 'windows' }] as const
    await act(async () => tellQueue([{ ...a, state: 'trwa' }, { ...b, state: 'czeka' }]))
    calls.leftovers.mockResolvedValue(result({ gone: false }))
    await act(async () => tellQueue([{ ...a, state: 'zostal' }, { ...b, state: 'odinstalowany', result: { gone: true, launcher: false, leftovers: [], gaps: [] } }]))
    await answer(listed([]))
    expect(calls.leftovers).toHaveBeenCalledExactlyOnceWith('a')
    expect(now().queueResult!.map((r) => r.state)).toEqual(['zostal', 'odinstalowany'])
    expect(now().stayed.map((x) => x.id)).toEqual(['a'])
    expect(useToasts.getState().toasts).toEqual([])
  })

  it('odinstalowany za drugim razem do końca nie jest już sprawdzany i nie zgłasza błędu', async () => {
    await cancelled()
    calls.leftovers.mockReset()
    calls.leftovers.mockResolvedValue({ ok: false, code: 'brak', error: 'RegulatedSpace nie odinstalowywał tego programu od ostatniego uruchomienia.' })
    calls.uninstall.mockResolvedValue(result({ leftovers: [left('C:\\Dane\\a')] }))
    await act(async () => void store.uninstall(row('a')))
    await answer(listed([row('b')]))
    expect(at('finished-dialog')!.textContent).toContain('Odinstalowano „Program a”')
    expect(useToasts.getState().toasts).toEqual([])
    expect(calls.leftovers).not.toHaveBeenCalled()
    expect(now()).toMatchObject({ waiting: [], stayed: [] })
  })

  it('ma okno z „Sprawdź foldery” także wtedy, gdy zniknął, a jego folderów nie udało się sprawdzić', async () => {
    await cancelled()
    calls.leftovers.mockResolvedValue({ ok: false, error: 'Program pomocniczy nie działa.' })
    // Nothing is known before the list says it: nothing is said either.
    await focus()
    expect(at('finished-dialog')).toBeNull()
    expect(useToasts.getState().toasts).toEqual([])
    act(() => void store.reloadPrograms())
    await answer(listed([row('b')]))
    expect(useToasts.getState().toasts.map((t) => t.text)).toEqual(['Nie udało się sprawdzić, co zostało po „Program a”. Program pomocniczy nie działa.'])
    expect(at('finished-dialog')!.textContent).toContain('Odinstalowano „Program a”')
    calls.leftovers.mockResolvedValue(result({ leftovers: [left('C:\\Dane\\a')] }))
    await press(at('leftovers-recheck'))
    expect(at('leftover')!.textContent).toContain('C:\\Dane\\a')
    expect(now()).toMatchObject({ waiting: [], stayed: [], checking: null })
  })

  it('jest sprawdzany raz, choć okno wraca na wierzch, gdy trwa sprawdzanie innego', async () => {
    store.loadPrograms()
    await show()
    await answer(listed([row('a'), row('b')]))
    for (const id of ['a', 'b']) {
      calls.uninstall.mockResolvedValue(result({ gone: false }))
      await act(async () => void store.uninstall(row(id)))
      await answer(listed([row('a'), row('b')]))
    }
    const ends: Record<string, (r: Outcome<UninstallResult>) => void> = {}
    calls.leftovers.mockImplementation((id: string) => new Promise((r) => (ends[id] = r)))
    await act(async () => store.closeResult())
    await focus()
    expect(calls.leftovers.mock.calls.map(([id]) => id)).toEqual(['a'])
    await act(async () => ends.a!(result({ gone: false })))
    await focus()
    // The second look has added the first program behind the next one, which is being asked about now.
    expect(calls.leftovers.mock.calls.map(([id]) => id)).toEqual(['a', 'b'])
    await focus()
    await act(async () => ends.b!(result()))
    await answer(listed([row('a')]))
    expect(calls.leftovers.mock.calls.map(([id]) => id)).toEqual(['a', 'b', 'a'])
    await act(async () => ends.a!(result({ gone: false })))
    await settle()
    expect(calls.leftovers).toHaveBeenCalledTimes(3)
    expect(now().stayed.map((w) => w.id)).toEqual(['a'])
    expect(useToasts.getState().toasts).toEqual([])
  })

  it('po utracie pomocnika w kolejce jest sprawdzany tak samo jak odinstalowany osobno', async () => {
    store.loadPrograms()
    await answer(listed([row('a'), row('b')]))
    const [a, b] = [{ id: 'a', name: 'Program a', source: 'windows' }, { id: 'b', name: 'Program b', source: 'windows' }] as const
    await act(async () => tellQueue([{ ...a, state: 'trwa' }, { ...b, state: 'czeka' }]))
    await act(async () => tellQueue([{ ...a, state: 'blad', code: 'agent', error: 'Program pomocniczy przestał działać.' }, { ...b, state: 'pominiety' }]))
    expect(now().stayed.map((x) => x.id)).toEqual(['a'])
  })
})
