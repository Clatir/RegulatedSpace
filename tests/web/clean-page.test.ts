// @vitest-environment jsdom
/** The parts of „Czyszczenie” that are not only words: the row of a category, the request to close a program, the question. */
import { act, createElement as h, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CATALOG, categoryOf } from '@shared/catalog'
import type { CleanList, CleanReady, CleanRow, CleanStep, RunningApp } from '@shared/clean'
import { CleanPage } from '../../src/renderer/features/clean/CleanPage'
import { ConfirmDialog, ForceDialog } from '../../src/renderer/features/clean/Dialogs'
import { closeApp, useClean } from '../../src/renderer/features/clean/store'
import { useBin } from '../../src/renderer/features/quarantine/store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const WHY = 'Ile się zwolni, wiadomo dopiero po sprzątaniu.'
const row = (id: string, o: Partial<CleanRow> = {}): CleanRow => ({ category: categoryOf(id)!, bytes: 0, files: 0, places: 0, held: { bytes: 0, files: 0, places: 0 }, disks: ['C:'], partial: null, tooNew: 0, date: 'zmiana', special: 0, left: [], leftCount: 0, why: null, running: [], ...o })
const list: CleanList = { rows: CATALOG.map((c) => (c.id === 'component-store' ? row(c.id, { bytes: null, why: WHY }) : row(c.id))), scannedAt: 1, gaps: [] }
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
  useClean.setState({ data: list, ticked: new Set(), force: null, running: false, step: null })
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
    const data = { rows: [...rows, row('recycle-bin')], scannedAt: 2, gaps: [] }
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

describe('pytanie przed czyszczeniem', () => {
  it('mówi, ile rzeczy już sprawdziło, a przy długim liczeniu także od kiedy', async () => {
    Object.assign(window.rs.clean, { measure: () => new Promise(() => undefined) })
    await render(h(ConfirmDialog, { asks: [{ id: 'temp' }], onClose: () => undefined }))
    await act(async () => useClean.setState({ step: { id: 'temp', what: 'sprawdzanie', since: Date.now(), done: 1200, total: 30_000 } }))
    expect(text('clean-measuring').replace(/\u00a0/g, ' ')).toBe('Sprawdzam na dysku, ile tego jest teraz: 1 200 z 30 000.')
    expect(document.querySelector('[data-testid="clean-measuring"] [role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('4')
    await act(async () => useClean.setState({ step: { id: 'temp', what: 'sprawdzanie', since: Date.now() - 65_000, done: 0, total: 1 } }))
    expect(text('clean-measuring')).toMatch(/teraz… Trwa to 1.min/)
  })

  it('zapowiada zgodę Windowsa, a w jej trakcie mówi, o co Windows pyta, i nie obiecuje przerwania', async () => {
    await render(h(ConfirmDialog, { asks: [{ id: 'temp' }], onClose: () => undefined }))
    expect(text('clean-confirm-back')).toContain('Windows zapyta o zgodę na końcu')
    const step: CleanStep = { id: 'temp', what: 'pozwolenie', since: 0 }
    await act(async () => {
      useClean.setState({ running: true, step })
      useBin.setState({ progress: { what: 'pozwolenie', done: 0, total: 2 } })
    })
    expect(text('clean-progress')).toContain('Windows pyta o zgodę na przeniesienie tego, co należy do administratora')
    expect(document.querySelector<HTMLButtonElement>('[data-testid="clean-stop"]')!.disabled).toBe(true)
    await act(async () => useBin.setState({ progress: { what: 'przeniesienie', done: 0, total: 2 } }))
    expect(text('clean-progress')).toMatch(/Miejsca administratora: przenoszę do kwarantanny, 0 z 2/)
    await act(async () => useBin.setState({ progress: null }))
  })
})
