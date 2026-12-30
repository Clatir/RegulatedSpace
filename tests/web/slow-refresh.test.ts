// @vitest-environment jsdom
/** „Co zamula”: what the buttons wait for after a change, and what stays on view when a list cannot be read again. */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Outcome } from '@shared/api'
import type { Change, ServiceEntry, StartupEntry } from '@shared/slow'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const change = (o: Partial<Change> = {}): Change => ({ id: 'c1', at: 1, what: 'startup', target: 'run-user:A', name: 'A', summary: 'Wyłączono „A” z autostartu.', delayMinutes: null, state: 'active', ...o })
const startup = (name: string): StartupEntry => ({ id: `run-user:${name}`, name, program: null, publisher: null, protected: null, changeId: null, source: 'run-user', command: name, enabled: true, delayMinutes: null, gone: false })
const list = (entries: unknown[] = []): Outcome<never> => ({ ok: true, value: { entries, gaps: [] } as never })

type Store = typeof import('../../src/renderer/features/slow/store')
let store: Store
let root: Root
let toasts: (typeof import('../../src/renderer/store/toasts'))['useToasts']
let press: (typeof import('../../src/renderer/store/toasts'))['pressToast']
/** The questions nobody has answered yet, in their order. */
let open: { id: string; answer: (r: Outcome<never>) => void }[]
const asked = (): string[] => open.map((o) => o.id)
const calls = { setStartup: vi.fn(), undo: vi.fn(), tryRefresh: vi.fn() }

const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)))
const answer = async (id: string, r: Outcome<never> = list()) => {
  const at = open.findIndex((o) => o.id === id)
  if (at < 0) throw new Error(`nikt nie pyta o ${id}`)
  const [one] = open.splice(at, 1)
  await act(async () => one!.answer(r))
  await settle()
}
const at = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`)
const now = () => store.useSlow.getState()
/** Everything is on view once. */
const read = async (...ids: Parameters<Store['load']>) => {
  void store.load(...ids)
  for (const id of ids) await answer(id)
}

beforeEach(async () => {
  vi.resetModules()
  open = []
  for (const f of Object.values(calls)) f.mockReset()
  calls.setStartup.mockResolvedValue({ ok: true, value: change() })
  calls.undo.mockResolvedValue({ ok: true, value: { trouble: null } })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  const other: unknown = new Proxy({}, { get: (_t, k) => (String(k).startsWith('on') ? () => () => undefined : async () => ({ ok: false, error: 'brak' })) })
  const slow = new Proxy(calls as Record<string, unknown>, { get: (t, k) => t[String(k)] ?? (String(k).startsWith('on') ? () => () => undefined : () => new Promise((r) => open.push({ id: String(k), answer: r }))) })
  window.rs = { slow, programs: other, scan: other, bin: other, clean: other, files: other, doubles: other } as never
  document.body.innerHTML = '<main></main>'
  root = createRoot(document.querySelector('main')!)
  store = await import('../../src/renderer/features/slow/store')
  ;({ useToasts: toasts, pressToast: press } = await import('../../src/renderer/store/toasts'))
  const { useApp } = await import('../../src/renderer/store/app')
  useApp.setState({ helper: { agent: 'running', helper: { state: 'ready' } } as never })
})
afterEach(() => {
  vi.useRealTimers()
  act(() => root.unmount())
  document.body.innerHTML = ''
})

const entry = { name: 'A', protected: null }
const off = () => window.rs.slow.setStartup('run-user:A', { state: 'off' }, false)

describe('po zmianie', () => {
  it('przyciski czekają tylko na zmienioną listę i dziennik zmian, a reszta czyta się potem w tle', async () => {
    await read('startup', 'services', 'tasks')
    store.change(entry, 'startup', off)
    await settle()
    expect(asked().sort()).toEqual(['changes', 'startup'])
    expect(now().busy).toBe(true)
    await answer('changes')
    expect(now().busy).toBe(true)
    await answer('startup')
    expect(now()).toMatchObject({ busy: false, changing: null })
    // The add-ons and the settings of Windows were never looked at.
    expect(asked().sort()).toEqual(['services', 'tasks'])
  })

  it('kilka zmian po kolei: lista w tle czyta się raz, na końcu', async () => {
    await read('startup', 'services')
    store.change(entry, 'startup', off)
    const back = store.undoChange('c9', { name: 'B', what: 'startup' })
    await settle()
    for (const id of ['changes', 'startup', 'changes', 'startup']) await answer(id)
    await back
    expect(asked()).toEqual(['services'])
  })

  it('„Cofnij” z komunikatu wie, której listy dotyczy, zanim dziennik zmian się przeczyta', async () => {
    await read('startup', 'services')
    store.change(entry, 'startup', off)
    await settle()
    await act(async () => press(toasts.getState().toasts[0]!.id))
    await settle()
    expect(calls.undo).toHaveBeenCalledExactlyOnceWith('c1')
    expect(now().changing).toEqual({ name: 'A', done: true })
    expect(asked()).not.toContain('services')
  })

  it('cofnięcie zmiany, której nie ma na liście, czyta wszystko, co było oglądane', async () => {
    await read('startup', 'services', 'addons')
    void store.undoChange('nieznana')
    await settle()
    expect(asked().sort()).toEqual(['addons', 'changes', 'services', 'startup'])
  })

  it('próba odświeżania niczego jeszcze nie zmienia, więc niczego nie czyta', async () => {
    await read('startup', 'system')
    calls.tryRefresh.mockResolvedValue({ ok: false, error: 'Nie.' })
    await act(async () => store.tryRefresh('d1', 144))
    expect([now().busy, asked()]).toEqual([false, []])
  })

  it('przy zablokowanych przyciskach widać, co trwa', async () => {
    const { StartupTab } = await import('../../src/renderer/features/slow/StartupTab')
    await act(async () => root.render(h(StartupTab)))
    await answer('startup', list([startup('A')]))
    await answer('impact', { ok: false, error: 'brak' })
    let end!: (r: Outcome<Change>) => void
    calls.setStartup.mockImplementation(() => new Promise((r) => (end = r)))
    await act(async () => at('startup-off')!.click())
    await settle()
    expect((at('startup-off') as HTMLButtonElement).disabled).toBe(true)
    expect(at('slow-why')!.textContent).toBe('Trwa zmiana: „A”.')
    await act(async () => end({ ok: true, value: change() }))
    await settle()
    expect(at('slow-why')!.textContent).toBe('Sprawdzam stan po zmianie: „A”.')
    await answer('changes')
    await answer('startup', list([{ ...startup('A'), enabled: false, changeId: 'c1' }]))
    expect((at('slow-undo') as HTMLButtonElement).disabled).toBe(false)
  })

  it('w „Zmianach”, gdzie paska nie ma, mówi o tym wiersz u góry strony', async () => {
    const { SlowPage } = await import('../../src/renderer/features/slow/SlowPage')
    act(() => store.useSlow.setState({ tab: 'changes' }))
    await act(async () => root.render(h(SlowPage)))
    await answer('changes', list([change()]))
    let end!: (r: Outcome<unknown>) => void
    calls.undo.mockImplementation(() => new Promise((r) => (end = r)))
    await act(async () => at('change-undo')!.click())
    await settle()
    expect(at('slow-changing')!.textContent).toBe('Trwa zmiana: „A”.')
    expect(at('change-undo')!.title).toBe('Trwa zmiana: „A”.')
    await act(async () => end({ ok: true, value: { trouble: null } }))
    await settle()
    await answer('changes', list([change({ state: 'undone' })]))
    await answer('startup')
    expect(at('slow-changing')!.textContent).toBe('')
  })
})

describe('nieudane odświeżenie', () => {
  const service = { id: 'service:a', key: 'a', name: 'Usługa A', program: null, publisher: null, description: null, start: 'auto', running: true, windows: false, changeable: 'tak', why: null, protected: null, changeId: null } as unknown as ServiceEntry

  it('zostawia listę i mówi, z kiedy jest', async () => {
    const { ServicesTab } = await import('../../src/renderer/features/slow/ServicesTab')
    await act(async () => root.render(h(ServicesTab)))
    await answer('services', list([service]))
    const from = now().read.services.readAt!
    expect(Date.now() - from).toBeLessThan(5000)
    void store.load('services')
    await answer('services', { ok: false, error: 'Program pomocniczy nie odpowiedział na czas.' })
    expect(now().read.services).toMatchObject({ readAt: from, error: 'Program pomocniczy nie odpowiedział na czas.', data: { entries: [{ id: 'service:a' }] } })
    const { formatDateTime } = await import('@shared/format')
    expect(at('slow-stale')!.textContent).toContain(`Nie udało się odświeżyć. Program pomocniczy nie odpowiedział na czas. Widzisz stan z ${formatDateTime(from)}.`)
    expect(at('list-count')!.textContent).toBe('1 usługa')
    await act(async () => at('slow-stale')!.querySelector('button')!.click())
    expect(asked()).toEqual(['services'])
    await answer('services', list([service]))
    expect(at('slow-stale')).toBeNull()
  })

  it('bez wcześniejszej listy zostaje sam błąd', async () => {
    const { ServicesTab } = await import('../../src/renderer/features/slow/ServicesTab')
    await act(async () => root.render(h(ServicesTab)))
    await answer('services', { ok: false, error: 'Nie da się.' })
    expect(at('slow-error')!.textContent).toContain('Nie da się.')
    expect(at('slow-stale')).toBeNull()
  })
})

it('długi odczyt mówi, ile już trwa, także po powrocie na kartę', async () => {
  vi.useFakeTimers()
  const { ServicesTab } = await import('../../src/renderer/features/slow/ServicesTab')
  await act(async () => root.render(h(ServicesTab)))
  const text = () => document.querySelector('main')!.textContent
  expect(text()).toBe('Czytam…')
  await act(async () => vi.advanceTimersByTimeAsync(12_000))
  expect(text()).toBe('Czytam… 12\u00a0s. Zaraz po włączeniu komputera trwa to dłużej.')
  act(() => root.render(null))
  await act(async () => vi.advanceTimersByTimeAsync(8000))
  await act(async () => root.render(h(ServicesTab)))
  expect(text()).toContain('Czytam… 20\u00a0s.')
})
