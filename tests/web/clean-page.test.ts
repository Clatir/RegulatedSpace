// @vitest-environment jsdom
/** The parts of „Czyszczenie” that are not only words: the row of a category, the request to close a program, the question. */
import { act, createElement as h, Fragment, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CATALOG, categoryOf } from '@shared/catalog'
import type { CleanDone, CleanList, CleanReady, CleanRow, CleanStep, RunningApp } from '@shared/clean'
import { CleanPage } from '../../src/renderer/features/clean/CleanPage'
import { ConfirmDialog, DoneDialog, ForceDialog } from '../../src/renderer/features/clean/Dialogs'
import { askClean, closeApp, loadClean, reloadClean, useClean } from '../../src/renderer/features/clean/store'
import { useBin } from '../../src/renderer/features/quarantine/store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const WHY = 'Ile się zwolni, wiadomo dopiero po sprzątaniu.'
const row = (id: string, o: Partial<CleanRow> = {}): CleanRow => ({ category: categoryOf(id)!, bytes: 0, files: 0, places: 0, held: { bytes: 0, files: 0, places: 0 }, disks: ['C:'], partial: null, tooNew: 0, date: 'zmiana', special: 0, left: [], leftCount: 0, why: null, running: [], ...o })
const list: CleanList = { rows: CATALOG.map((c) => (c.id === 'component-store' ? row(c.id, { bytes: null, why: WHY }) : row(c.id))), scannedAt: [1], gaps: [] }
const ready: CleanReady = { id: 'temp', bytes: 5, files: 1, places: 1, disks: ['C:'], where: [{ path: 'C:\\Users\\Test\\AppData\\Local\\Temp\\a', places: 1, bytes: 5 }], items: [], dropped: [], droppedCount: 0, waiting: null, special: 0, skipped: null }

let root: Root
let host: HTMLElement
const close = vi.fn(async (_app: unknown, force: boolean) => ({ ok: true, value: force ? 'zamknięty' : 'otwarty' }))
beforeEach(() => {
  close.mockClear()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const off = () => () => undefined
  const none = async () => ({ ok: true, value: [] })
  Object.assign(window, { rs: { clean: { close, list: async () => ({ ok: true, value: list }), measure: async () => ({ ok: true, value: [ready] }), places: none, onStep: off }, bin: { list: async () => ({ ok: true, value: { items: [], gaps: [] } }), onChange: off, onProgress: off }, scan: { list: async () => [], onProgress: off, onChange: off } } })
  useClean.setState({ data: list, readAt: 1, readDays: useClean.getState().days, error: null, ticked: new Set(), picked: new Map(), force: null, question: null, finished: null, asked: [], away: false, running: false, step: null })
})
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})
const render = (node: ReactNode) => act(async () => root.render(node))
const text = (id: string): string => document.querySelector(`[data-testid="${id}"]`)?.textContent ?? ''

describe('wiersz kategorii', () => {
  it('„nie wiadomo” ma powód także tam, gdzie kategorię da się zaznaczyć', async () => {
    await render(h(CleanPage))
    expect(text('clean-component-store')).toContain(WHY)
    const box = document.querySelector<HTMLInputElement>('[data-testid="clean-component-store-box"]')!
    expect(box.disabled).toBe(false)
  })
})

describe('data skanów (Z3)', () => {
  const day = (d: number, h = 2, m = 21) => new Date(2026, 11, d, h, m).getTime()
  const says = async (...scannedAt: number[]) => {
    await render(null)
    useClean.setState({ data: { ...list, scannedAt } })
    await render(h(CleanPage))
    return text('clean-scans').replace(/\u00a0/g, ' ')
  }
  it('przy jednym skanie jest jego data, przy kilku od której do której, a nie sama najstarsza', async () => {
    Object.assign(window.rs.clean, { list: () => new Promise(() => undefined) })
    expect(await says(day(28))).toContain('Liczby są ze skanu z 28.12.2026, 02:21.')
    expect(await says(day(28, 2, 28), day(28))).toContain('Liczby są ze skanów od 28.12.2026, 02:21 do 28.12.2026, 02:28.')
    expect(await says(day(28), day(20), day(25))).toContain('Liczby są ze skanów od 20.12.2026, 02:21 do 28.12.2026, 02:21.')
  })
})

describe('gdzie to leży', () => {
  const place = (path: string, bytes: number) => ({ scanId: 's', node: 1, path, dir: false, bytes, files: 1, used: null })
  const PLACES: Record<string, unknown> = {
    'windows-old': { ok: true, value: [place('C:\\Windows.old', 9)] },
    temp: { ok: true, value: [place('C:\\Windows\\Temp\\a.tmp', 1), place('C:\\Windows\\Temp\\b.tmp', 7), place('C:\\Windows\\Temp\\c.tmp', 2)] },
    'chrome-cache': { ok: false, error: 'Lista dysków nie odpowiada.' }
  }
  it('ścieżka stoi pod nazwą bez otwierania szczegółów, a przy kilku pierwsza z listy i ile jest dalszych', async () => {
    const asked: string[] = []
    let open = 0
    Object.assign(window.rs.clean, {
      places: async (id: string) => {
        asked.push(id)
        expect(++open).toBe(1)
        await new Promise((r) => setTimeout(r, 1))
        open--
        return PLACES[id]
      }
    })
    const rows = Object.keys(PLACES).map((id, i) => row(id, { bytes: 10 + i, places: id === 'temp' ? 3 : 1 }))
    const data = { rows: [...rows, row('recycle-bin')], scannedAt: [2], gaps: [] }
    Object.assign(window.rs.clean, { list: async () => ({ ok: true, value: data }) })
    useClean.setState({ data })
    await render(h(CleanPage))
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))))
    expect(document.querySelector('[data-testid^="clean-details-"]')).toBeNull()
    expect(text('clean-windows-old-where')).toBe('C:\\Windows.old')
    expect(text('clean-temp-where')).toBe('C:\\Windows\\Temp 3\u00a0rzeczy w tym folderze')
    expect(text('clean-chrome-cache-where')).toBe('Nie udało się odczytać, gdzie to leży. Lista dysków nie odpowiada.')
    // Nothing is there, so there is nothing to ask about.
    expect([...asked].sort()).toEqual(Object.keys(PLACES).sort())
  })
})

describe('„Nie ruszać”', () => {
  it('jest grupą jak inne: co i dlaczego, bez pól wyboru', async () => {
    await render(h(CleanPage))
    const shelf = document.querySelector('[data-testid="shelf-nie-ruszac"]')!
    expect(shelf.querySelector('h2')!.textContent).toBe('Nie ruszać')
    expect(shelf.querySelectorAll('input, button')).toHaveLength(0)
    const all = Array.from(shelf.querySelectorAll('li'), (li) => li.textContent!)
    for (const what of ['Repozytoria i foldery z kodem', 'Pliki z chmury', 'oznaczysz „nie ruszać”', 'Pamięci podręczne narzędzi programisty', 'WinSxS', 'Prefetch']) expect(all.filter((t) => t.includes(what)), what).toHaveLength(1)
    expect(shelf.textContent).toContain('Tylko Kosz znika w całości')
  })
})

describe('zamykanie programu', () => {
  const app = (o: Partial<RunningApp>): RunningApp => ({ pid: 1, born: '1', name: 'chrome', title: null, windows: 1, guarded: false, ...o })
  it('okno bez tytułu też najpierw dostaje prośbę, a pytanie o wymuszenie nie mówi, że okna nie ma', async () => {
    await act(async () => closeApp(app({}), false))
    expect(close.mock.calls.map(([, force]) => force)).toEqual([false])
    await render(h(ForceDialog))
    expect(text('clean-force')).toContain('nie zamknął się po prośbie')
    // The same question as on „Co zamula”, by the same words.
    expect(document.querySelector('[data-testid="clean-force"] h2')!.textContent).toBe('Zakończyć siłą „Chrome”?')
    expect(Array.from(document.querySelectorAll('[data-testid="clean-force"] button'), (b) => b.textContent)).toEqual(['Zostaw go', 'Zakończ siłą'])
  })
  it('bez okna nie ma kogo prosić', async () => {
    await act(async () => closeApp(app({ windows: 0 }), false))
    expect(close).not.toHaveBeenCalled()
    await render(h(ForceDialog))
    expect(text('clean-force')).toContain('działa bez okna')
  })
})

const button = (id: string): HTMLButtonElement | null => document.querySelector(`[data-testid="${id}"]`)
const press = (id: string): Promise<void> => act(async () => button(id)!.click())
/** The question as it opens from the page, with the windows that stand beside the pages. */
const ask = async (...ids: string[]): Promise<void> => {
  await render(h(Fragment, null, h(CleanPage), h(ConfirmDialog), h(DoneDialog)))
  await act(async () => void askClean((ids.length ? ids : ['temp']).map((id) => ({ id }))))
}
const done = (id: string, o: Partial<CleanDone> = {}): CleanDone => ({ id, moved: { files: 0, bytes: 0 }, removed: { files: 0, bytes: 0, places: 0 }, ids: [], refused: [], skipped: null, going: null, freed: null, shared: false, ...o })

describe('długa praca nie zasłania programu', () => {
  it('okno da się schować, pasek mówi, co się dzieje, a wynik przychodzi sam i nie zabiera klawiszy', async () => {
    let finish: (r: unknown) => void = () => undefined
    const stop = vi.fn(async () => undefined)
    Object.assign(window.rs.clean, { run: () => new Promise((r) => (finish = r)) })
    Object.assign(window.rs.bin, { stop })
    await ask()
    await press('clean-confirm-go')
    await act(async () => useClean.setState({ step: { id: 'temp', what: 'przeniesienie', since: 0 } }))
    expect(document.querySelector('[data-testid="clean-confirm"] h2')!.textContent).toBe('Trwa czyszczenie')
    await press('clean-hide')
    expect(button('clean-confirm')).toBeNull()
    expect(text('clean-strip')).toContain('przenoszę do kwarantanny')
    // One at a time: the page asks about nothing new meanwhile.
    expect(button('clean-go')!.disabled).toBe(true)
    await press('clean-show')
    await press('clean-stop')
    expect(stop).toHaveBeenCalledTimes(1)
    await press('clean-hide')
    await press('clean-show')
    expect(button('clean-stop')).toMatchObject({ disabled: true, textContent: 'Kończę bieżącą część…' })
    await press('clean-hide')
    await act(async () => finish({ ok: true, value: [done('temp', { moved: { files: 1, bytes: 5 }, ids: ['q1'] })] }))
    expect(text('clean-done')).toContain('Do kwarantanny trafiło')
    expect(document.activeElement?.tagName).not.toBe('BUTTON')
    expect(button('clean-strip')).toBeNull()
  })

  it('czekanie na pomocnika ma swoje zdanie i działające „Przerwij”, także gdy raz już było kliknięte', async () => {
    const LOOKING = 'Pomocnik przerwał pracę. Trwa sprawdzanie, co już zostało zrobione.'
    const stop = vi.fn(async () => undefined)
    Object.assign(window.rs.clean, { run: () => new Promise(() => undefined) })
    Object.assign(window.rs.bin, { stop })
    await ask()
    await press('clean-confirm-go')
    for (const what of ['przeniesienie', 'pozwolenie'] as const) {
      await act(async () => {
        useClean.setState({ step: { id: 'temp', what, since: 0 } })
        useBin.setState({ progress: { what: 'przeniesienie', done: 200, total: 900 } })
      })
      expect(text('clean-progress')).not.toContain(LOOKING)
      if (what === 'przeniesienie') await press('clean-stop')
      await act(async () => useBin.setState({ progress: { what: 'przeniesienie', done: 200, total: 900, note: LOOKING } }))
      expect(text('clean-progress')).toMatch(/przenoszę do kwarantanny, 200 z 900/)
      expect(text('clean-progress')).toContain(LOOKING)
      expect(button('clean-stop'), what).toMatchObject({ disabled: false, textContent: 'Przerwij' })
      stop.mockClear()
      await press('clean-stop')
      expect(stop).toHaveBeenCalledTimes(1)
      await act(async () => useBin.setState({ progress: null }))
    }
    await press('clean-hide')
    await act(async () => useBin.setState({ progress: { what: 'przywrocenie', done: 0, total: 1, note: LOOKING } }))
    expect(text('clean-strip')).toContain(LOOKING)
    await act(async () => useBin.setState({ progress: null }))
  })

  it('liczenie też: pytanie wraca, gdy jest gotowe, a „Anuluj” je przerywa', async () => {
    let finish: (r: unknown) => void = () => undefined
    const measured: unknown[] = []
    Object.assign(window.rs.clean, { measure: (asks: unknown[]) => (measured.push(asks), asks.length ? new Promise((r) => (finish = r)) : Promise.resolve({ ok: true, value: [] })) })
    await ask()
    await press('clean-hide')
    await act(async () => useClean.setState({ step: { id: 'temp', what: 'sprawdzanie', since: Date.now(), done: 3, total: 9 } }))
    expect(text('clean-strip')).toContain('3 z 9')
    await act(async () => finish({ ok: true, value: [ready] }))
    expect(button('clean-confirm-go')!.disabled).toBe(false)
    expect(document.activeElement?.tagName).not.toBe('BUTTON')
    await act(async () => void (Array.from(document.querySelectorAll('[data-testid="clean-confirm"] button')).find((b) => b.textContent === 'Anuluj') as HTMLElement).click())
    expect(button('clean-confirm')).toBeNull()
    expect(measured.at(-1)).toEqual([])
    // An answer that comes after that opens nothing.
    await act(async () => finish({ ok: true, value: [ready] }))
    expect(button('clean-confirm')).toBeNull()
  })

  it('w trakcie narzędzia Windowsa można nie zaczynać następnych, a przy ostatnim nie ma czego obiecywać', async () => {
    const windows = ['windows-old', 'recycle-bin'].map((id): CleanReady => ({ ...ready, id }))
    Object.assign(window.rs.clean, { measure: async () => ({ ok: true, value: windows }), run: () => new Promise(() => undefined) })
    Object.assign(window.rs.bin, { stop: async () => undefined })
    await ask('windows-old', 'recycle-bin')
    expect(text('clean-confirm-gone')).toContain('o każdą z tych rzeczy osobno')
    await press('clean-confirm-go')
    await act(async () => useClean.setState({ step: { id: 'windows-old', what: 'windows', since: 0 } }))
    expect(button('clean-stop')).toMatchObject({ disabled: false, textContent: 'Nie zaczynaj następnych' })
    await press('clean-stop')
    expect(button('clean-stop')).toMatchObject({ disabled: true, textContent: 'Następne się nie zaczną' })
    await act(async () => useClean.setState({ step: { id: 'recycle-bin', what: 'windows', since: 0 }, question: { ...useClean.getState().question!, stopping: false } }))
    expect(button('clean-stop')).toMatchObject({ disabled: true, textContent: 'Przerwij' })
  })
})

describe('po „Nie” w oknie Windowsa', () => {
  it('nic nie jest czerwone, zaznaczenie zostaje, a „Spróbuj jeszcze raz” mierzy to samo od nowa', async () => {
    const asked: unknown[] = []
    Object.assign(window.rs.clean, {
      measure: async (asks: { id: string }[]) => (asked.push(asks), { ok: true, value: asks.map((a) => ({ ...ready, id: a.id })) }),
      run: async () => ({ ok: true, value: [done('temp', { skipped: 'Nie wyrażono zgody. Pliki wróciły na swoje miejsce.', why: 'zgoda' }), done('chrome-cache', { skipped: 'Przerwano, zanim przyszła na to kolej.', why: 'przerwane' })] })
    })
    useClean.setState({ ticked: new Set(['temp', 'chrome-cache']) })
    await ask('temp', 'chrome-cache')
    await press('clean-confirm-erase')
    expect(document.querySelector('[data-testid="clean-done"] h2')!.textContent).toBe('Nic nie zostało usunięte')
    expect(document.querySelectorAll('[data-testid="clean-done"] .text-danger')).toHaveLength(0)
    expect([...useClean.getState().ticked]).toEqual(['temp', 'chrome-cache'])
    await press('clean-again')
    expect(asked.at(-1)).toEqual([{ id: 'temp' }, { id: 'chrome-cache' }])
    expect(button('clean-confirm')).not.toBeNull()
  })

  it('awaria zostaje czerwona, zaznaczone zostaje tylko to, co jest na miejscu, a z pojedynczych rzeczy te, które nie poszły', async () => {
    const place = (path: string) => ({ scanId: 's', node: 1, path, dir: false, bytes: 1, files: 1, used: null })
    Object.assign(window.rs.clean, {
      measure: async () => ({ ok: true, value: [ready, { ...ready, id: 'chrome-cache' }, { ...ready, id: 'downloads', items: ['C:\\a', 'C:\\b'].map((path) => ({ path, bytes: 1, files: 1 })) }] }),
      run: async () => ({ ok: true, value: [done('temp', { moved: { files: 1, bytes: 5 }, ids: ['q1'] }), done('chrome-cache', { skipped: 'Kwarantanna nie odpowiada.' }), done('downloads', { moved: { files: 1, bytes: 1 }, ids: ['q2'], refused: [{ path: 'C:\\b', code: 'przerwane', error: 'Przerwano, zanim przyszła na to kolej.' }] })] })
    })
    useClean.setState({ ticked: new Set(['temp', 'chrome-cache']), picked: new Map(['C:\\a', 'C:\\b'].map((p) => [p, place(p)])) })
    await render(h(Fragment, null, h(ConfirmDialog), h(DoneDialog)))
    await act(async () => void askClean([{ id: 'temp' }, { id: 'chrome-cache' }, { id: 'downloads', only: ['C:\\a', 'C:\\b'] }]))
    await press('clean-confirm-go')
    expect(document.querySelectorAll('[data-testid="clean-done-rows"] .text-danger').length).toBeGreaterThan(0)
    expect(document.querySelectorAll('[data-testid="clean-done-refused"] .text-danger')).toHaveLength(0)
    expect([...useClean.getState().ticked]).toEqual(['chrome-cache'])
    expect([...useClean.getState().picked.keys()]).toEqual(['C:\\b'])
    const measure = vi.spyOn(window.rs.clean, 'measure')
    await press('clean-again')
    expect(measure.mock.calls[0]![0]).toEqual([{ id: 'downloads', only: ['C:\\b'] }])
  })
})

describe('co zostaje do zrobienia', () => {
  const place = (path: string) => ({ scanId: 's', node: 1, path, dir: false, bytes: 1, files: 1, used: null })
  const [A, B, C] = ['C:\\a', 'C:\\b', 'C:\\c']
  /** „Usuń trwale” for the files a, b and c of „Pobrane”, with this answer. */
  const erase = async (result: Partial<CleanDone>, measured: Partial<CleanReady> = {}): Promise<void> => {
    Object.assign(window.rs.clean, { measure: async () => ({ ok: true, value: [{ ...ready, id: 'downloads', items: [A, B, C].map((path) => ({ path, bytes: 1, files: 1 })), ...measured }] }), run: async () => ({ ok: true, value: [done('downloads', result)] }) })
    useClean.setState({ picked: new Map([A, B, C].map((p) => [p, place(p)])) })
    await render(h(Fragment, null, h(ConfirmDialog), h(DoneDialog)))
    await act(async () => void askClean([{ id: 'downloads', only: [A, B, C] }]))
    await press('clean-confirm-erase')
  }
  const again = async (): Promise<unknown> => {
    const measure = vi.spyOn(window.rs.clean, 'measure')
    await press('clean-again')
    return measure.mock.calls[0]![0]
  }
  const back = { skipped: 'Nie wyrażono zgody. Pliki wróciły na swoje miejsce.', why: 'zgoda' } as const

  it('po „Nie” są to wszystkie pliki na swoim miejscu, nie tylko ten, którego nie dało się ruszyć', async () => {
    await erase({ ...back, refused: [{ path: A, code: 'zajete', error: 'Plik jest otwarty.' }] })
    expect([...useClean.getState().picked.keys()]).toEqual([A, B, C])
    expect(await again()).toEqual([{ id: 'downloads', only: [A, B, C] }])
  })

  it('a bez tego, co zmieniło się po drodze i leży w kwarantannie', async () => {
    await erase({ ...back, ids: ['q1'], refused: [{ path: A, id: 'q1', code: 'zmienione', error: 'Zmienił się po drodze.' }] })
    expect([...useClean.getState().picked.keys()]).toEqual([B, C])
    expect(await again()).toEqual([{ id: 'downloads', only: [B, C] }])
  })

  it('gdy wszystko leży w kwarantannie, nie ma o co pytać drugi raz', async () => {
    await erase({ ...back, ids: ['q1', 'q2', 'q3'], refused: [A, B, C].map((path, i) => ({ path, id: `q${i + 1}`, code: 'zmienione', error: 'Zmienił się po drodze.' })) })
    expect(button('clean-again')).toBeNull()
  })

  const lost = (path: string) => ({ path, code: 'nie-wiadomo', error: 'Pomocnik przestał odpowiadać.' })
  it('o czym nie wiadomo, gdzie leży, to nie jest do zrobienia ani pozostawione na miejscu', async () => {
    await erase({ refused: [lost(A), lost(B)], moved: { files: 1, bytes: 1 }, ids: ['q1'] })
    expect(useClean.getState().picked.size).toBe(0)
    expect(text('clean-done')).not.toMatch(/Zostało na/)
    expect(text('clean-done-lost')).toMatch(/^Nie wiadomo, czy to leży na swoim miejscu, czy w kwarantannie: 2.pozycje\.$/)
    expect(button('clean-again')).toBeNull()
  })

  it('a z tego, co jest na miejscu, wraca do pytania tylko to', async () => {
    await erase({ skipped: 'Przerwano.', why: 'przerwane', refused: [lost(A)] })
    expect([...useClean.getState().picked.keys()]).toEqual([B, C])
    expect(await again()).toEqual([{ id: 'downloads', only: [B, C] }])
  })

  it('gdy nie wiadomo o niczym, okno prowadzi do Kwarantanny, a zwykła kategoria nie zostaje zaznaczona', async () => {
    Object.assign(window.rs.clean, { run: async () => ({ ok: true, value: [done('temp', { refused: [lost(A)] })] }) })
    useClean.setState({ ticked: new Set(['temp']) })
    await ask()
    await press('clean-confirm-go')
    expect(useClean.getState().ticked.size).toBe(0)
    expect(button('clean-to-bin')).not.toBeNull()
  })

  it('plik pominięty przy sprawdzaniu zostaje zaznaczony, bo dalej tam leży', async () => {
    await erase({ removed: { files: 2, bytes: 2, places: 2 } }, { items: [A, C].map((path) => ({ path, bytes: 1, files: 1 })), dropped: [{ path: B, why: 'Nie udało się zmierzyć.' }], droppedCount: 1 })
    expect([...useClean.getState().picked.keys()]).toEqual([B])
  })

  it('po usuwaniu urwanym w połowie okno nie mówi, że nic nie zniknęło, i prowadzi do Kwarantanny', async () => {
    await erase({ unsure: true, skipped: 'Nie wszystko dało się usunąć. Usunięto trwale: 1 pozycja z 3. Reszta leży w kwarantannie.' })
    expect(document.querySelector('[data-testid="clean-done"] h2')!.textContent).toBe('Sprawdź, co zostało usunięte')
    expect(button('clean-to-bin')).not.toBeNull()
    expect(button('clean-again')).toBeNull()
    expect(useClean.getState().picked.size).toBe(0)
  })
})

describe('nieudane odświeżenie', () => {
  it('zostawia listę i zaznaczenie, mówi, z kiedy to stan, a przy innym wieku plików nie udaje, że to one', async () => {
    let answer: unknown = { ok: true, value: list }
    Object.assign(window.rs.clean, { list: async () => answer })
    loadClean()
    await render(h(CleanPage))
    await act(async () => useClean.setState({ ticked: new Set(['temp']) }))
    answer = { ok: false, error: 'Program pomocniczy uruchamia się od nowa.' }
    await act(async () => reloadClean())
    expect(useClean.getState()).toMatchObject({ data: list, error: 'Program pomocniczy uruchamia się od nowa.' })
    expect(text('clean-old')).toMatch(/Nie udało się odświeżyć listy.*To stan z .*Program pomocniczy uruchamia się od nowa\./)
    expect(button('clean-component-store')).not.toBeNull()
    expect([...useClean.getState().ticked]).toEqual(['temp'])
    answer = { ok: true, value: list }
    await act(async () => reloadClean())
    expect(button('clean-old')).toBeNull()
    answer = { ok: false, error: 'Nie.' }
    await act(async () => {
      useClean.setState({ days: 30 })
      await reloadClean()
    })
    expect(useClean.getState().data).toBeNull()
    expect(text('clean-error')).toContain('Nie.')
    await act(async () => useClean.setState({ days: 90 }))
  })
})

describe('pytanie przed czyszczeniem', () => {
  it('przy zbyt wielu rzeczach „Usuń trwale” jest od razu niedostępne, z powodem i wyjściem', async () => {
    const why = 'Trwale usuniesz naraz najwyżej 200 000 rzeczy, a tu jest ich 230 000. Zaznacz mniej albo przenieś wszystko do kwarantanny i opróżnij ją częściami.'
    Object.assign(window.rs.clean, { measure: async () => ({ ok: true, value: [{ ...ready, noErase: why }] }) })
    await ask()
    expect(button('clean-confirm-erase')!.disabled).toBe(true)
    expect(text('clean-confirm-for-good')).toBe(`„Usuń trwale” jest teraz niedostępne. ${why}`)
    expect(button('clean-confirm-go')!.disabled).toBe(false)
  })

  it('mówi, ile rzeczy już sprawdziło, a przy długim liczeniu także od kiedy', async () => {
    Object.assign(window.rs.clean, { measure: () => new Promise(() => undefined) })
    await ask()
    await act(async () => useClean.setState({ step: { id: 'temp', what: 'sprawdzanie', since: Date.now(), done: 1200, total: 30_000 } }))
    expect(text('clean-measuring').replace(/\u00a0/g, ' ')).toBe('Sprawdzam na dysku, ile tego jest teraz: 1 200 z 30 000.')
    expect(document.querySelector('[data-testid="clean-measuring"] [role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('4')
    await act(async () => useClean.setState({ step: { id: 'temp', what: 'sprawdzanie', since: Date.now() - 65_000, done: 0, total: 1 } }))
    expect(text('clean-measuring')).toMatch(/teraz… Trwa to 1.min/)
  })

  it('zapowiada zgodę Windowsa, a w jej trakcie mówi, o co Windows pyta, i nie obiecuje przerwania', async () => {
    await ask()
    expect(text('clean-confirm-back')).toContain('Windows zapyta o zgodę na końcu')
    // More than one question may come of it, so one is not promised.
    expect(text('clean-confirm-back').replace(/\u00a0/g, ' ')).toContain('obejmuje najwyżej 2 000 rzeczy, więc może być ich kilka.')
    const step: CleanStep = { id: 'temp', what: 'pozwolenie', since: 0, total: 5200 }
    await act(async () => {
      useClean.setState({ running: true, step })
      useBin.setState({ progress: { what: 'pozwolenie', done: 0, total: 2 } })
    })
    expect(text('clean-progress').replace(/\u00a0/g, ' ')).toContain('Windows pyta o zgodę na przeniesienie tego, co należy do administratora komputera, ze wszystkich kategorii razem: 5 200 rzeczy. Zapyta co najmniej 3 razy')
    expect(document.querySelector<HTMLButtonElement>('[data-testid="clean-stop"]')!.disabled).toBe(true)
    await act(async () => useBin.setState({ progress: { what: 'przeniesienie', done: 0, total: 2 } }))
    expect(text('clean-progress')).toMatch(/Miejsca administratora: przenoszę do kwarantanny, 0 z 2/)
    await act(async () => useBin.setState({ progress: null }))
  })
})
