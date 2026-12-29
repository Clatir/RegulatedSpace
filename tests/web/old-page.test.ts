// @vitest-environment jsdom
/** „Stare pliki” on the page: which date counted, and what stays chosen when the list changes. */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { OldPage } from '../../src/renderer/features/old/OldPage'
import { useOld, USUAL } from '../../src/renderer/features/old/store'
import { select, useDisk } from '../../src/renderer/features/scan/store'
import { oldFiles } from '@scan/old'
import { ScanView } from '@scan/view'
import { buildScan } from '../helpers/rsscan'

const GB = 1024 ** 3
const world = globalThis as unknown as Record<string, unknown>
world.IS_REACT_ACT_ENVIRONMENT = true
world.ResizeObserver = class {
  observe(): void {}
  disconnect(): void {}
}
world.matchMedia = () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })
const off = () => (): void => undefined
/** Every question that a test does not answer fails, as it does without a helper. */
const rest = (known: Record<string, unknown> = {}): object => new Proxy(known, { get: (t, k) => t[String(k)] ?? (String(k).startsWith('on') ? off : async () => ({ ok: false, error: 'brak' })) })

let root: Root
let host: HTMLElement
const settle = (ms = 30): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))))
const at = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`)

async function show(lastAccessOn: boolean | null): Promise<ScanView> {
  const v = new ScanView(`C ${lastAccessOn}`, buildScan({ tree: { Filmy: { 'film.mkv': 6 * GB, 'drugi.mkv': 2 * GB } }, header: { lastAccessOn, startedAt: 1, finishedAt: 2 } }))
  world.rs = rest({
    scan: rest({
      volumes: async () => ({ ok: true, value: [{ ...v.summary().volume, usedBytes: 1, freeBytes: 1, method: 'mft', drives: [0] }] }),
      silent: async () => [],
      list: async () => [v.summary()],
      damaged: async () => [],
      progress: async () => [],
      overview: async () => v.overview(),
      old: async (_id: string, o: { minBytes: number; days: number; offset: number; limit: number }) => oldFiles(v, { ...o, now: Date.now(), programs: { folders: [], whole: true } }),
      node: async (_id: string, n: number) => v.row(n)
    }),
    programs: rest(),
    settings: rest(),
    helper: rest(),
    app: rest(),
    files: rest(),
    bin: rest()
  })
  await act(async () => useDisk.setState({ scans: [v.summary()] }))
  await act(async () => root.render(h(OldPage)))
  await settle()
  return v
}

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  useOld.setState({ ...USUAL })
  useDisk.setState({ selected: null, marked: [], menu: null, volumes: null, scans: null })
})

describe('„Stare pliki”', () => {
  it('says which date counted, and that it is not known when it is not', async () => {
    await show(true)
    expect(at('old-date')!.textContent).toContain('data ostatniego otwarcia albo zmiany')
    await act(async () => root.render(null))
    await show(false)
    expect(at('old-date')!.textContent).toContain('Windows na tym komputerze nie zapisuje, kiedy plik był otwarty')
    await act(async () => root.render(null))
    await show(null)
    expect(at('old-date')!.textContent).toContain('Nie wiadomo, czy Windows na tym komputerze zapisuje, kiedy plik był otwarty')
    expect(at('old-date')!.textContent).toContain('liczy się data ostatniej zmiany')
    expect(at('old-date')!.textContent).not.toContain('nie zapisuje')
  })

  it('a filter changed leaves nothing chosen: what was may not be on the new list', async () => {
    const v = await show(false)
    const row = v.search({ text: 'drugi', offset: 0, limit: 1 }).rows[0]!
    for (const change of [{ minBytes: 5 * GB }, { days: 1095 }]) {
      await act(async () => {
        select({ node: row.id })
        useDisk.setState({ marked: [row] })
      })
      expect(useDisk.getState()).toMatchObject({ selected: { node: row.id }, marked: [row] })
      await act(async () => useOld.setState(change))
      expect(useDisk.getState(), JSON.stringify(change)).toMatchObject({ selected: null, marked: [], menu: null })
    }
  })
})
