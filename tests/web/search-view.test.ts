// @vitest-environment jsdom
/** „Szukaj” on the page: what the sum says about further names, and what lies in the quarantine. */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { SearchQuery } from '@shared/api'
import { ScanView } from '@scan/view'
import { SearchView } from '../../src/renderer/features/scan/views/SearchView'
import { NO_SEARCH, useDisk } from '../../src/renderer/features/scan/store'
import { buildScan } from '../helpers/rsscan'

const GB = 1024 ** 3
const world = globalThis as unknown as Record<string, unknown>
world.IS_REACT_ACT_ENVIRONMENT = true
world.ResizeObserver = class {
  observe(): void {}
  disconnect(): void {}
}

const v = new ScanView(
  's',
  buildScan({
    tree: {
      Praca: { 'umowa.pdf': { alloc: GB, link: 'u' }, 'zlecenie.pdf': 2 * GB, 'zlecenie 2.pdf': { alloc: GB, link: 'z' } },
      'Stare rzeczy': { 'kopia-umowy.pdf': { link: 'u' }, 'zlecenie dawne.pdf': { link: 'z' }, 'zlecenie dawniejsze.pdf': { link: 'z' } },
      '$RegulatedSpace.Quarantine': { '{1}': { item: 5 * GB } }
    }
  })
)
let root: Root
let host: HTMLElement
const at = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`)
const plain = (el: HTMLElement | null): string => el!.textContent!.replaceAll('\u00a0', ' ')
const find = async (text: string): Promise<void> => {
  await act(async () => root.render(null))
  useDisk.setState({ search: { ...NO_SEARCH, text } })
  await act(async () => root.render(h(SearchView, { overview: v.overview(), kinds: v.kindRows() })))
  await act(async () => void (await new Promise((r) => setTimeout(r, 30))))
}

beforeEach(() => {
  world.rs = { scan: { search: async (_: string, q: SearchQuery) => v.search(q) } }
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  useDisk.setState({ search: NO_SEARCH })
})

it('a file found only by its further name is not „0 pozycji”, and the sum says where its size counts', async () => {
  await find('kopia')
  expect(plain(at('search-sum'))).toBe('1 dalsza nazwa, razem na dysku 0 B. Miejsce liczy się przy głównej nazwie pliku.')
})

it('further names of files found or not are said apart from what is counted', async () => {
  await find('zlecenie')
  expect(plain(at('search-sum'))).toBe('2 pozycje i 2 dalsze nazwy, razem na dysku 3,0 GB. Miejsce dalszych nazw liczy się przy głównej nazwie pliku.')
  await find('umowa')
  expect(plain(at('search-sum'))).toBe('1 pozycja, razem na dysku 1,0 GB.')
})

it('what lies in the quarantine says so: its name there is only „item”', async () => {
  await find('item')
  expect(plain(at('search-table'))).toContain('zobaczysz na ekranie „Kwarantanna”')
})
