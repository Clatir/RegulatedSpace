// @vitest-environment jsdom
/** The queue of uninstallers on the page: what is ticked, the strip while it works, and the windows with what became of it (D53). */
import { act, createElement as h, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Outcome } from '@shared/api'
import { OWN_KEY, type ProgramRow, type ProgramsList, type QueueRow, type UninstallResult } from '@shared/programs'
import { FinishedDialog, QueueDialog, UninstallDialog } from '../../src/renderer/features/programs/Dialogs'
import { ProgramsPage } from '../../src/renderer/features/programs/ProgramsPage'
import { loadPrograms, reloadPrograms, tick, tickRange, untick, usePrograms } from '../../src/renderer/features/programs/store'
import { queueWords, tickBlock } from '../../src/renderer/features/programs/words'
import { installEscape } from '../../src/renderer/lib/escape'
import { useApp } from '../../src/renderer/store/app'
import { useNav } from '../../src/renderer/store/nav'
import { useToasts } from '../../src/renderer/store/toasts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const row = (id: string, o: Partial<ProgramRow> = {}): ProgramRow => ({ id, name: `Program ${id}`, publisher: null, version: null, source: 'windows', installedAt: null, folder: null, executables: [], claimedBytes: null, canUninstall: true, builtIn: false, essential: null, lastUsed: null, state: 'uzywany', why: null, bytes: null, scan: null, keepReason: null, ...o })
const left = (path: string) => ({ path, why: 'Nazywa się jak program.', bytes: 1, files: 1, record: 1, seq: 1 })
const gone = (path: string): UninstallResult => ({ gone: true, launcher: true, leftovers: [left(path)], gaps: [] })
const queued = (id: string, state: QueueRow['state'], o: Partial<QueueRow> = {}): QueueRow => ({ id, name: `Program ${id}`, source: 'windows', state, ...o })

let rows: ProgramRow[]
let listWorks: boolean
let tell: (rows: QueueRow[]) => void
let kept: QueueRow[]
const calls = { leftovers: vi.fn(), stopQueue: vi.fn(async () => undefined), skipInQueue: vi.fn(async () => undefined), uninstallMany: vi.fn() }
let root: Root
let removeEscape: () => void

const other: unknown = new Proxy({}, { get: (_t, k) => (String(k).startsWith('on') ? () => () => undefined : async () => ({ ok: false, error: 'brak' })) })
const list = async (): Promise<Outcome<ProgramsList>> => (listWorks ? { ok: true, value: { rows, gaps: [], months: 6, historySince: null, profile: null } } : { ok: false, error: 'Program pomocniczy nie działa.' })
const settle = () => act(async () => new Promise((r) => setTimeout(r, 20)))
const at = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`)
const show = async (what: ReactNode) => {
  await act(async () => root.render(what))
  await settle()
}
const press = async (el: Element | null | undefined) => {
  if (!(el instanceof HTMLElement)) throw new Error('nie ma czego kliknąć')
  el.focus()
  await act(async () => el.click())
  await settle()
}
const queue = async (...now: QueueRow[]) => {
  await act(async () => tell(now))
  await settle()
}

beforeEach(async () => {
  rows = [row('a'), row('b'), row('c'), row('d')]
  listWorks = true
  kept = []
  for (const f of Object.values(calls)) f.mockClear()
  calls.leftovers.mockImplementation(async (id: string) => ({ ok: true, value: gone(`C:\\Dane\\${id}`) }))
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  window.rs = { programs: { list, ...calls, queue: async () => kept, onQueue: (cb: typeof tell) => ((tell = cb), () => undefined), onStep: () => () => undefined }, scan: other, slow: other, bin: other, clean: other, files: other, doubles: other } as never
  usePrograms.setState(usePrograms.getInitialState(), true)
  useApp.setState({ settings: { keep: [], programs: { months: 6, keep: {} }, zoom: 1 } as never })
  useNav.setState({ page: 'programs' })
  useToasts.setState({ toasts: [] })
  document.body.innerHTML = '<main></main>'
  removeEscape = installEscape()
  root = createRoot(document.querySelector('main')!)
  loadPrograms()
  await settle()
})
afterEach(async () => {
  act(() => root.unmount())
  removeEscape()
  // `keepFocus` still watches the page: it has to see it go before the document does.
  document.body.innerHTML = ''
  await settle()
})

describe('zaznaczanie', () => {
  it('następny zakres zastępuje poprzedni, a to, co zaznaczono pojedynczo, zostaje', () => {
    tick(rows[3]!)
    tickRange(rows.slice(0, 3), 'a')
    tickRange(rows.slice(0, 1), 'a')
    expect(usePrograms.getState().ticked).toEqual(['d', 'a'])
    // A box pressed by hand closes the range: the next one starts from there.
    tick(rows[1]!)
    tickRange(rows.slice(1, 3), 'b')
    expect(usePrograms.getState().ticked).toEqual(['d', 'a', 'b', 'c'])
    tickRange(rows.slice(1, 2), 'b')
    expect(usePrograms.getState().ticked).toEqual(['d', 'a', 'b'])
    // What another filter showed is not on view, so a range here does not take it away.
    untick()
    tickRange(rows.slice(0, 2), 'a')
    usePrograms.setState({ filter: 'nieuzywane' })
    tickRange(rows.slice(2, 3), 'a')
    expect(usePrograms.getState().ticked).toEqual(['a', 'b', 'c'])
  })

  it('zakres zaczęty w innym miejscu dokłada się do poprzedniego', () => {
    tickRange(rows.slice(0, 2), 'a')
    // A click on a row empties nothing here, it only says where the next range starts.
    tickRange(rows.slice(2, 4), 'c')
    expect(usePrograms.getState().ticked).toEqual(['a', 'b', 'c', 'd'])
    tickRange(rows.slice(2, 3), 'c')
    expect(usePrograms.getState().ticked).toEqual(['a', 'b', 'c'])
  })

  it('własnego wpisu nie da się zaznaczyć, a pole mówi dlaczego', async () => {
    rows = [row('a'), row(`hkcu:${OWN_KEY}`, { name: 'RegulatedSpace' })]
    await act(async () => reloadPrograms())
    tick(rows[1]!)
    tickRange(rows, rows[0]!.id)
    expect(usePrograms.getState().ticked).toEqual(['a'])
    // On its own it goes as before.
    usePrograms.setState({ selected: rows[1]!.id })
    await show(h(ProgramsPage))
    expect(at('program-uninstall')).toHaveProperty('disabled', false)
    expect(tickBlock(rows[1]!)).toContain('osobno')
    expect(tickBlock(rows[0]!)).toBeNull()
    expect(tickBlock(row('x', { canUninstall: false }))).toContain('nie ma deinstalatora')
  })
})

describe('pytanie', () => {
  it('stawia gry z bibliotek na końcu i mówi przy każdej, czyje okno się otworzy', async () => {
    const chosen = [row('g', { source: 'steam' }), row('a'), row('u', { source: 'ubisoft' })]
    await show(h(QueueDialog, { rows: chosen, onClose: () => undefined }))
    const items = [...document.querySelectorAll('[data-testid="queue-item"]')].map((x) => x.textContent)
    expect(items.map((x) => /Program (.)/.exec(x!)![1])).toEqual(['a', 'g', 'u'])
    expect(items[0]).not.toContain('okno')
    expect(items[1]).toContain('Otworzy okno programu Steam')
    expect(items[2]).toContain('Może otworzyć okno programu Ubisoft')
    expect(at('queue-dialog')!.textContent).toContain('„Dalej”')
    calls.uninstallMany.mockResolvedValue({ ok: true, value: [] })
    await press(at('queue-confirm'))
    expect(calls.uninstallMany).toHaveBeenCalledExactlyOnceWith(['a', 'g', 'u'])
  })
})

describe('pasek kolejki', () => {
  it('przy otwartej bibliotece ma „Dalej”, a fokus nie wypada, gdy przycisk znika', async () => {
    await show(h(ProgramsPage))
    await queue(queued('a', 'trwa'), queued('g', 'czeka', { source: 'steam' }))
    expect(at('queue-next')).toBeNull()
    await queue(queued('a', 'odinstalowany'), queued('g', 'trwa', { source: 'steam', inLibrary: true }), queued('h', 'czeka', { source: 'steam' }))
    expect(at('uninstalling')!.textContent).toContain('oknie programu Steam')
    await press(at('queue-next'))
    expect(calls.skipInQueue).toHaveBeenCalledOnce()
    await queue(queued('a', 'odinstalowany'), queued('g', 'biblioteka', { source: 'steam' }), queued('h', 'trwa', { source: 'steam' }))
    expect(at('queue-next')).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
  })

  it('„Zatrzymaj” i „Odznacz” też oddają fokus', async () => {
    await show(h(ProgramsPage))
    await queue(queued('a', 'trwa'), queued('b', 'czeka'))
    await press(at('queue-stop'))
    expect(calls.stopQueue).toHaveBeenCalledOnce()
    await queue(queued('a', 'trwa'), queued('b', 'pominiety'))
    expect(at('queue-stop')).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
    act(() => tick(rows[2]!))
    await press(at('programs-untick'))
    expect(at('programs-untick')).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
  })

  it('zostaje z „Zatrzymaj”, gdy listy nie da się odczytać', async () => {
    await show(h(ProgramsPage))
    await queue(queued('a', 'trwa'), queued('b', 'czeka'))
    listWorks = false
    await act(async () => reloadPrograms())
    await settle()
    expect(at('programs-error')).not.toBeNull()
    expect(at('queue-strip')).not.toBeNull()
    expect(at('queue-stop')).not.toBeNull()
  })
})

describe('wynik', () => {
  it('okno, które samo wyskakuje, ma fokus na sobie, a nie na „Zamknij” ani na polu', async () => {
    await show(h(ProgramsPage))
    at('programs-search')!.focus()
    await queue(queued('a', 'odinstalowany', { result: gone('C:\\Dane\\a') }))
    expect(at('leftover')).not.toBeNull()
    expect(document.activeElement).toBe(at('finished-dialog'))
  })

  it('program, który zniknął po końcu kolejki, zmienia otwarte okno z wynikiem, a nie otwiera drugiego', async () => {
    await show(h(FinishedDialog))
    const stays = { gone: false, launcher: false, leftovers: [], gaps: [] }
    await queue(queued('a', 'zostal', { result: stays }), queued('b', 'zostal', { result: stays }))
    expect(at('queue-result')!.textContent).toContain('Program a')
    calls.leftovers.mockImplementation(async (id: string) => ({ ok: true, value: id === 'a' ? gone('C:\\Dane\\a') : stays }))
    rows = rows.filter((r) => r.id !== 'a')
    window.dispatchEvent(new Event('focus'))
    await settle()
    expect(usePrograms.getState().queueResult).toMatchObject([{ id: 'a', state: 'odinstalowany', result: { leftovers: [{ path: 'C:\\Dane\\a' }] } }, { id: 'b', state: 'zostal' }])
    expect(at('leftover')!.textContent).toContain('C:\\Dane\\a')
    await press([...document.querySelectorAll('button')].find((b) => b.textContent === 'Zamknij'))
    expect(usePrograms.getState()).toMatchObject({ finished: null, queueResult: null })
  })

  describe('a program z tej kolejki znika z listy, gdy okno jest otwarte', () => {
    const stays = { gone: false, launcher: false, leftovers: [], gaps: [] }
    const folders = () => [...document.querySelectorAll('[data-testid="leftover"]')].map((x) => ({ path: /C:\\Dane\\[ab]/.exec(x.textContent!)![0], checked: x.querySelector('input')!.checked, disabled: x.querySelector('input')!.disabled }))
    const button = () => at('leftovers-move') as HTMLButtonElement
    let end: (v: unknown) => void
    const back = async () => {
      rows = rows.filter((r) => r.id !== 'b')
      window.dispatchEvent(new Event('focus'))
      await settle()
    }
    beforeEach(async () => {
      window.rs = { ...window.rs, bin: new Proxy({ putMeasured: () => new Promise((r) => (end = r)) }, { get: (t, k) => t[k as never] ?? (other as Record<string, unknown>)[k as string] }) } as never
      await show(h(FinishedDialog))
      await queue(queued('a', 'odinstalowany', { result: gone('C:\\Dane\\a') }), queued('b', 'zostal', { result: stays }))
      await press(at('leftover')!.querySelector('input'))
    })

    it('jego foldery są dopisane, a to, co było zaznaczone, zostaje zaznaczone', async () => {
      await back()
      expect(folders()).toEqual([{ path: 'C:\\Dane\\a', checked: true, disabled: false }, { path: 'C:\\Dane\\b', checked: false, disabled: false }])
      expect(button().disabled).toBe(false)
    })

    it('trwającego przenoszenia nie da się zacząć drugi raz, a jego odmowę widać', async () => {
      await press(button())
      await back()
      expect(folders().map((f) => f.disabled)).toEqual([true, true])
      expect(button().disabled).toBe(true)
      await act(async () => end({ ok: true, value: [{ path: 'C:\\Dane\\a', error: 'Plik zajęty.', code: 'zajete' }] }))
      await settle()
      expect(at('leftovers-refused')!.textContent).toContain('Plik zajęty.')
      expect(folders().map((f) => f.path)).toEqual(['C:\\Dane\\a', 'C:\\Dane\\b'])
    })

    it('udane przenoszenie nie zamyka okna, w którym są foldery, których nikt jeszcze nie widział', async () => {
      await press(button())
      await back()
      await act(async () => end({ ok: true, value: [{ path: 'C:\\Dane\\a', id: 'q1' }] }))
      await settle()
      expect(folders()).toEqual([{ path: 'C:\\Dane\\b', checked: false, disabled: false }])
    })

    it('okno mówi to od razu po odczycie listy, a mierzenie jego folderów nie blokuje reszty', async () => {
      let measured!: (r: unknown) => void
      calls.leftovers.mockImplementation(() => new Promise((r) => (measured = r)))
      rows = rows.filter((r) => r.id !== 'b')
      await act(async () => void reloadPrograms())
      await settle()
      expect([...document.querySelectorAll('[data-testid="queue-row"]')].map((x) => x.textContent)).toEqual([expect.stringContaining('odinstalowany'), expect.stringMatching(/Program b.*odinstalowany/)])
      expect(at('finished-dialog')!.textContent).toContain('Sprawdzam foldery.')
      expect(at('recheck-stop')).not.toBeNull()
      expect(button().disabled).toBe(false)
      await act(async () => measured({ ok: true, value: gone('C:\\Dane\\b') }))
      await settle()
      expect(folders()).toEqual([{ path: 'C:\\Dane\\a', checked: true, disabled: false }, { path: 'C:\\Dane\\b', checked: false, disabled: false }])
      expect(calls.leftovers).toHaveBeenCalledOnce()
      expect(at('recheck-stop')).toBeNull()
    })

    it('zamknięte w trakcie mierzenia wraca z jego folderami', async () => {
      let measured!: (r: unknown) => void
      calls.leftovers.mockImplementation(() => new Promise((r) => (measured = r)))
      rows = rows.filter((r) => r.id !== 'b')
      await act(async () => void reloadPrograms())
      await settle()
      await press([...document.querySelectorAll('button')].find((b) => b.textContent === 'Zamknij'))
      expect(at('finished-dialog')).toBeNull()
      await act(async () => measured({ ok: true, value: gone('C:\\Dane\\b') }))
      await settle()
      expect(at('finished-dialog')!.textContent).toContain('Odinstalowano „Program b”')
      expect(folders().map((f) => f.path)).toEqual(['C:\\Dane\\b'])
    })
  })

  it('zamknięty da się pokazać jeszcze raz, aż zacznie się następna kolejka', async () => {
    await show(h(ProgramsPage))
    expect(at('queue-last')).toBeNull()
    await queue(queued('a', 'odinstalowany', { result: gone('C:\\Dane\\a') }), queued('b', 'pominiety', { error: 'Deinstalator programu „Program a” nadal działa.' }))
    await press([...document.querySelectorAll('button')].find((b) => b.textContent === 'Zamknij'))
    expect(at('finished-dialog')).toBeNull()
    await press(at('queue-last'))
    expect(at('queue-result')!.textContent).toContain('Deinstalator programu „Program a” nadal działa.')
    await press([...document.querySelectorAll('button')].find((b) => b.textContent === 'Zamknij'))
    await queue(queued('c', 'trwa'))
    expect(at('queue-last')).toBeNull()
  })

  it('folder przeniesiony z tego okna nie wraca z ostatnim wynikiem', async () => {
    await show(h(ProgramsPage))
    ;(window.rs as unknown as { bin: unknown }).bin = { putMeasured: async (items: { path: string }[]) => ({ ok: true, value: items.map((i) => ({ path: i.path, id: 'q1' })) }) }
    await queue(queued('a', 'odinstalowany', { result: { ...gone('C:\\Dane\\a'), leftovers: [left('C:\\Dane\\a'), left('C:\\Dane\\a2')] } }))
    await press(at('leftover')!.querySelector('input'))
    await press(at('leftovers-move'))
    await press(at('queue-last'))
    expect([...document.querySelectorAll('[data-testid="leftover"]')].map((x) => x.textContent)).toEqual([expect.stringContaining('C:\\Dane\\a2')])
  })

  it('po odświeżeniu okna ostatni wynik czeka pod przyciskiem i nie wyskakuje drugi raz', async () => {
    vi.resetModules()
    const first = tell
    kept = [queued('a', 'odinstalowany')]
    const store = await import('../../src/renderer/features/programs/store')
    store.loadPrograms()
    await settle()
    expect(store.usePrograms.getState()).toMatchObject({ queueResult: null, lastQueue: [{ id: 'a' }] })
    tell = first
  })

  it('po kilku grach pokazuje foldery każdej: następną po zamknięciu poprzedniej', async () => {
    rows = ['a', 'b', 'c'].map((id) => row(id, { source: 'steam' }))
    await act(async () => reloadPrograms())
    await show(h(FinishedDialog))
    await queue(...rows.map((r) => queued(r.id, 'biblioteka', { source: 'steam' })))
    // All three are removed in Steam, and the person comes back.
    rows = []
    const close = () => press([...document.querySelectorAll('button')].find((b) => b.textContent === 'Zamknij'))
    await close()
    const seen: (string | null | undefined)[] = []
    for (let k = 0; k < 3; k++) {
      seen.push(at('leftover')?.textContent)
      await close()
    }
    expect(seen).toEqual(['a', 'b', 'c'].map((id) => expect.stringContaining(`C:\\Dane\\${id}`)))
    expect(at('finished-dialog')).toBeNull()
    // The last result knows it as well.
    expect(usePrograms.getState().lastQueue!.map((r) => r.state)).toEqual(['odinstalowany', 'odinstalowany', 'odinstalowany'])
  })

  const nothing = { gone: true, launcher: false, leftovers: [], gaps: [] }
  it('gdy nic nie znaleziono, nie mówi, że nic nie zostało (Z9)', async () => {
    usePrograms.setState({ finished: { program: row('a'), result: nothing } })
    await show(h(FinishedDialog))
    expect(at('finished-dialog')!.textContent).toContain('Nie znaleziono folderów, o których wiadomo, że zostały po nim. Jego dane mogły zostać pod inną nazwą albo w folderze wydawcy.')
    usePrograms.setState({ finished: null, queueResult: [queued('a', 'odinstalowany', { result: nothing }), queued('b', 'odinstalowany', { result: nothing })] })
    await settle()
    expect(at('finished-dialog')!.textContent).toContain('Nie znaleziono folderów, o których wiadomo, że zostały po nich. Ich dane mogły zostać pod inną nazwą albo w folderze wydawcy.')
  })

  it('przed odinstalowaniem obiecuje tylko foldery, o których wiadomo', async () => {
    await show(h(UninstallDialog, { program: row('a'), onClose: () => undefined }))
    expect(at('uninstall-dialog')!.textContent).toContain('Potem RegulatedSpace pokaże foldery, o których wiadomo, że zostały po nim.')
    await show(h(UninstallDialog, { program: row('a', { source: 'steam' }), onClose: () => undefined }))
    expect(at('uninstall-dialog')!.textContent).toContain('pokaże foldery, o których wiadomo, że zostały po niej.')
    await show(h(QueueDialog, { rows: [row('a'), row('b')], onClose: () => undefined }))
    expect(at('queue-dialog')!.textContent).toContain('co się stało z każdym, i foldery, o których wiadomo, że zostały po nich.')
    expect(queueWords(queued('a', 'biblioteka')).note).toContain('o których wiadomo, że zostały po niej.')
  })

  it('profil przeglądarki: nic nie jest zaznaczone, hasła są nazwane przy wierszu i w pytaniu przed „Usuń trwale”, a do kwarantanny idzie od razu (D59)', async () => {
    const putMeasured = vi.fn(async (items: { path: string }[]) => ({ ok: true, value: items.map((i) => ({ path: i.path, id: 'q1' })) }))
    const eraseMeasured = vi.fn(async () => ({ ok: false, code: 'zgoda', error: 'Nie wyrażono zgody.' }))
    ;(window.rs as unknown as { bin: unknown }).bin = { putMeasured, eraseMeasured }
    const profile = { ...left('C:\\Users\\Test\\AppData\\Roaming\\Mozilla\\Firefox'), personal: 'przegladarka' as const }
    const words = 'hasła, historia i zakładki'
    await show(h(ProgramsPage))
    await queue(queued('a', 'odinstalowany', { result: { ...nothing, leftovers: [profile, left('C:\\Dane\\a')], unmeasured: [{ path: 'C:\\b', why: 'x', personal: 'przegladarka' }], recheck: true } }))
    const [browser, plain] = [...document.querySelectorAll<HTMLElement>('[data-testid="leftover"]')]
    for (const box of document.querySelectorAll<HTMLInputElement>('[data-testid="leftover"] input')) expect(box.checked).toBe(false)
    expect(browser!.textContent).toContain(words)
    expect(plain!.textContent).not.toContain(words)
    expect(at('leftover-unmeasured')!.textContent).toContain(words)

    await press(browser!.querySelector('input'))
    await press(at('leftovers-erase'))
    expect(eraseMeasured).not.toHaveBeenCalled()
    expect(at('browser-dialog')!.textContent).toContain(words)
    expect(at('browser-dialog')!.textContent).toContain('Tego nie da się cofnąć.')
    expect(document.activeElement!.textContent).toBe('Anuluj')
    await press([...at('browser-dialog')!.querySelectorAll('button')].find((b) => b.textContent === 'Anuluj'))
    expect(eraseMeasured).not.toHaveBeenCalled()
    await press(at('leftovers-erase'))
    await press(at('browser-confirm'))
    expect(eraseMeasured).toHaveBeenCalledOnce()
    expect(at('browser-dialog')).toBeNull()

    await press(at('leftovers-move'))
    expect(at('browser-dialog')).toBeNull()
    expect(putMeasured).toHaveBeenCalledOnce()
    expect(putMeasured.mock.calls[0]![0].map((i) => i.path)).toEqual([profile.path])
    // The other folder goes as it always did.
    await press(at('queue-last'))
    await press(at('leftover')!.querySelector('input'))
    await press(at('leftovers-move'))
    expect(putMeasured).toHaveBeenCalledTimes(2)
  })

  it('folder o nieznanym losie znika z listy do usunięcia i ma własny wiersz', async () => {
    const [lost, held, other] = ['C:\\Dane\\los', 'C:\\Dane\\zajety', 'C:\\Dane\\inny']
    ;(window.rs as unknown as { bin: unknown }).bin = { putMeasured: async () => ({ ok: true, value: [{ path: lost, code: 'nie-wiadomo', error: 'Pomocnik przestał odpowiadać.' }, { path: held, code: 'uzywane', error: 'Inny program ma to otwarte.' }] }) }
    usePrograms.setState({ finished: { program: row('a'), result: { gone: true, launcher: false, leftovers: [left(lost!), left(held!), left(other!)], gaps: [] } } })
    await show(h(FinishedDialog))
    for (const box of [...document.querySelectorAll('[data-testid="leftover"] input')].slice(0, 2)) await press(box)
    await press(at('leftovers-move'))
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="leftover"]')].map((r) => r.textContent)
    expect(rows).toHaveLength(2)
    expect(rows.join()).not.toContain(lost)
    expect(at('unsure-paths')!.textContent).toBe(`${lost}Pomocnik przestał odpowiadać.`)
    expect(at('leftovers-refused')!.textContent).toBe(`${held}Inny program ma to otwarte.`)
  })

  it('po usuwaniu, którego końca nie widać, na liście zostaje tylko to, co nie opuściło swojego miejsca', async () => {
    const [gone, lies, lost, held] = ['C:\\Dane\\usuniety', 'C:\\Dane\\lezy', 'D:\\Dane\\los', 'C:\\Dane\\zajety']
    for (const code of ['blad', undefined]) {
      ;(window.rs as unknown as { bin: unknown }).bin = { eraseMeasured: async () => ({ ok: false, code, error: 'Usunięto trwale: 1 pozycja z 3.', unsure: true, nowhere: [lost], stayed: [held] }) }
      usePrograms.setState({ finished: { program: row('a'), result: { gone: true, launcher: false, leftovers: [gone, lies, lost, held].map((p) => left(p!)), gaps: [] } } })
      await show(h(FinishedDialog))
      for (const box of document.querySelectorAll('[data-testid="leftover"] input')) await press(box)
      await press(at('leftovers-erase'))
      const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="leftover"]')]
      expect(rows.map((r) => [r.textContent!.includes(held!), r.querySelector('input')!.checked]), code).toEqual([[true, false]])
      await show(null)
    }
  })

  it('po nieudanym „Usuń trwale” folder o nieznanym losie też schodzi z listy, a reszta zostaje zaznaczona', async () => {
    const [lost, back] = ['C:\\Dane\\los', 'C:\\Dane\\wrocil']
    for (const code of ['przerwane', 'zgoda']) {
      ;(window.rs as unknown as { bin: unknown }).bin = { eraseMeasured: async () => ({ ok: false, code, error: 'Nic nie zostało usunięte.', nowhere: [lost] }) }
      const result: UninstallResult = { gone: true, launcher: false, leftovers: [left(lost!), left(back!)], gaps: [] }
      usePrograms.setState({ finished: { program: row('a'), result }, lastQueue: [queued('a', 'odinstalowany', { result })] })
      await show(h(FinishedDialog))
      for (const box of document.querySelectorAll('[data-testid="leftover"] input')) await press(box)
      await press(at('leftovers-erase'))
      const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="leftover"]')]
      expect(rows.map((r) => [r.textContent!.includes(back!), r.querySelector('input')!.checked]), code).toEqual([[true, true]])
      expect(at('unsure-paths')!.textContent, code).toContain(lost)
      expect(at('unsure-paths')!.textContent, code).not.toContain('Nie udało się')
      expect(at('finished-dialog')!.textContent, code).toContain('Nic nie zostało usunięte.')
      expect(at('finished-dialog')!.textContent, code).toMatch(/Nie wiadomo, gdzie to leży: 1.pozycja/)
      // The result of the queue, opened again, does not offer it either.
      expect(usePrograms.getState().lastQueue![0]!.result!.leftovers.map((l) => l.path), code).toEqual([back])
      await show(null)
    }
  })

  it('gdy nie wiadomo, czy coś zostało usunięte, wiersz mówi także o tej możliwości', async () => {
    const lost = 'C:\\Dane\\los'
    for (const unsure of [true, undefined]) {
      ;(window.rs as unknown as { bin: unknown }).bin = { eraseMeasured: async () => ({ ok: false, code: 'blad', error: 'Nie wiadomo, czy coś zostało usunięte.', nowhere: [lost], ...(unsure && { unsure }) }) }
      usePrograms.setState({ finished: { program: row('a'), result: { gone: true, launcher: false, leftovers: [left(lost)], gaps: [] } } })
      await show(h(FinishedDialog))
      for (const box of document.querySelectorAll('[data-testid="leftover"] input')) await press(box)
      await press(at('leftovers-erase'))
      expect(at('unsure-paths')!.textContent!.includes('mogło już zostać usunięte na stałe')).toBe(!!unsure)
      await show(null)
    }
  })

  it('deinstalator, na który nie doczekano się końca, nie jest nazwany zamkniętym', async () => {
    usePrograms.setState({ finished: { program: row('a'), result: { gone: false, launcher: false, waited: false, leftovers: [], gaps: [] } } })
    await show(h(FinishedDialog))
    expect(at('finished-dialog')!.textContent).toContain('przestał na niego czekać')
    // The window may stay open until long after it ended.
    expect(at('finished-dialog')!.textContent).not.toMatch(/został zamknięty|nadal działa/)
  })
})
