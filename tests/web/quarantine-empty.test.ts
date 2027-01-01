// @vitest-environment jsdom
/** „Opróżnij kwarantannę”: always on the page, about everything at once, and it says what it takes along (D57). */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QuarantineItem } from '@shared/quarantine'
import { ContentTab } from '../../src/renderer/features/quarantine/ContentTab'
import { usePurge } from '../../src/renderer/features/quarantine/purge'
import { PurgeDialog } from '../../src/renderer/features/quarantine/PurgeDialog'
import { useBin } from '../../src/renderer/features/quarantine/store'

const world = globalThis as unknown as Record<string, unknown>
world.IS_REACT_ACT_ENVIRONMENT = true

const MB = 1024 ** 2
const thing = (id: string, expired: boolean, mb: number): QuarantineItem => ({ id, path: `C:\\Users\\Test\\${id}.bin`, dir: false, files: 1, bytes: mb * MB, movedAt: 1, expired, reason: 'Usunięte z ekranu „Dysk”' })
const OLD = thing('stary', true, 100)
const NEW = thing('nowy', false, 300)
const purge = vi.fn()
const off = () => (): void => undefined

let root: Root
const at = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`)
const plain = (id: string): string | undefined => at(id)?.textContent?.replaceAll('\u00a0', ' ')
const click = (id: string): Promise<void> => act(async () => at(id)!.click())
const show = (items: QuarantineItem[], search = ''): Promise<void> =>
  act(async () => {
    useBin.setState({ items, error: null, gaps: [], search, ticked: new Set() })
    root.render(h('main', null, h(ContentTab), h(PurgeDialog)))
  })

beforeEach(() => {
  world.ResizeObserver = class {
    observe(): void {}
    disconnect(): void {}
  }
  purge.mockReset().mockReturnValue(new Promise(() => undefined))
  Object.assign(window, { rs: { bin: { purge, onChange: off, onProgress: off, list: async () => ({ ok: true, value: { items: useBin.getState().items, gaps: [] } }) } } })
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.innerHTML = ''
  usePurge.setState({ purge: null })
  useBin.setState({ items: null, search: '', ticked: new Set() })
})

describe('„Opróżnij kwarantannę”', () => {
  it('stands there also when nothing is ready yet, and asks about everything with the numbers of the button', async () => {
    await show([NEW, { ...NEW, id: 'drugi', path: 'C:\\Users\\Test\\drugi.bin' }])
    expect(at('bin-empty-ready')).toBeNull()
    expect(plain('bin-empty-all')).toBe('Opróżnij kwarantannę: 600 MB…')
    await click('bin-empty-all')
    expect(plain('purge-dialog')).toContain('Opróżnić kwarantannę?')
    expect(plain('purge-sum')).toBe('Liczba plików: 2. Rozmiar na dysku: 600 MB.')
    expect(plain('purge-consent')).toContain('Windows zapyta o zgodę.')
    expect(purge).not.toHaveBeenCalled()
    await click('purge-confirm')
    expect(purge).toHaveBeenCalledWith(['nowy', 'drugi'], { files: 2, bytes: 600 * MB })
  })

  it('is beside the one for what is ready, and says what still has its days', async () => {
    await show([OLD, NEW])
    expect(plain('bin-empty-ready')).toBe('Opróżnij gotowe do usunięcia: 100 MB…')
    expect(plain('bin-empty-all')).toBe('Opróżnij kwarantannę: 400 MB…')
    await click('bin-empty-all')
    expect(plain('purge-note')).toBe('Od przeniesienia nie minęło jeszcze 14 dni: 1 pozycja, 300 MB.')
    await act(async () => usePurge.setState({ purge: null }))
    await click('bin-empty-ready')
    expect(at('purge-note')).toBeNull()
  })

  it('is the only one when all of it is ready: two buttons would do the same', async () => {
    await show([OLD])
    expect(at('bin-empty-ready')).toBeNull()
    await click('bin-empty-all')
    expect(at('purge-note')).toBeNull()
  })

  it('takes also what the search covers, and says so', async () => {
    await show([OLD, NEW], 'stary')
    expect(plain('bin-empty-all')).toBe('Opróżnij kwarantannę: 400 MB…')
    await click('bin-empty-all')
    expect(plain('purge-note')).toContain('Zniknie też to, co zasłania szukanie: 1 pozycja.')
    expect(document.querySelectorAll('[data-testid="purge-paths"] [data-testid="path-row"]')).toHaveLength(2)
  })

  it('says first how much of it somebody else has put there', async () => {
    await show([OLD, { ...OLD, id: 'a', foreign: 'obca' }, { ...OLD, id: 'b', foreign: 'obca' }, { ...OLD, id: 'c', foreign: 'nie wiadomo' }])
    await click('bin-empty-all')
    expect(plain('purge-note')).toBe('Przeniesione na innym komputerze albo przez kogoś innego: 2 pozycje. Nie wiadomo, kto przeniósł: 1 pozycja.')
  })

  it('waits while something else is being removed or put back', async () => {
    await show([OLD, NEW])
    await act(async () => useBin.setState({ progress: { what: 'przywrocenie', done: 0, total: 1 } }))
    expect((at('bin-empty-all') as HTMLButtonElement).disabled).toBe(true)
    await act(async () => useBin.setState({ progress: null }))
  })

  it('keeps the note only for the things it was about', async () => {
    purge.mockResolvedValue({ ok: false, code: 'zmienione', error: 'Na dysku jest teraz co innego.', now: { files: 1, bytes: 300 * MB }, left: [{ id: 'stary', path: OLD.path, error: 'Zmieniony.', code: 'zmienione' }] })
    await show([OLD, NEW])
    await click('bin-empty-all')
    await click('purge-confirm')
    expect(plain('purge-error')).toContain('co innego')
    expect(at('purge-note')).toBeNull()
  })

  it.each([true, false])('what may have gone is not said to lie there (the list can be read: %s)', async (readable) => {
    const LOST = { id: 'nowy', path: NEW.path, code: 'nie-wiadomo', error: 'Nie wiadomo, czy ta rzecz została już usunięta. Sprawdź to na ekranie „Kwarantanna”.' }
    window.rs.bin.list = async () => (readable ? { ok: true, value: { items: [], gaps: [] } } : { ok: false, error: 'Pomocnik nie odpowiada.' })
    purge.mockResolvedValue({ ok: true, value: { files: 1, bytes: 100 * MB, left: [LOST] } })
    await show([OLD, NEW])
    await click('bin-empty-all')
    await click('purge-confirm')
    expect(plain('purge-dialog')).toBe(`Sprawdź, gdzie to teraz leżyUsunięto trwale: 1 plik, 100 MB.Nie wiadomo, gdzie to leży: 1 pozycja.${NEW.path}${LOST.error}Zamknij`)
  })
})
