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
