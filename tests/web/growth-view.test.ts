// @vitest-environment jsdom
/** „Co przybyło”: with which older scan the one on view is compared (D14, D39). */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ScanSummary } from '@shared/api'
import { formatDateTime } from '@shared/format'
import { ScanView } from '@scan/view'
import { useDisk } from '../../src/renderer/features/scan/store'
import { GrowthView } from '../../src/renderer/features/scan/views/GrowthView'
import { buildScan } from '../helpers/rsscan'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const DAY = 24 * 60 * 60_000
const NOW = new Date(2026, 11, 28, 12).getTime()
const taken = (id: string, days: number): ScanView => new ScanView(id, buildScan({ tree: { 'film.mkv': 1000 }, header: { startedAt: NOW - days * DAY - 1, finishedAt: NOW - days * DAY } }))

let root: Root
const growth = vi.fn(async (newer: string, older: string) => ({ newer: { id: newer, finishedAt: NOW }, older: { id: older, finishedAt: NOW }, change: 0, files: 0, rows: [], special: [] }))
beforeEach(() => {
  growth.mockClear()
  root = createRoot(document.body.appendChild(document.createElement('div')))
  Object.assign(window, { rs: { scan: { growth } } })
  useDisk.setState({ growthOlder: null })
})
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})

/** Scans so many days older than the one on view, from the newest, as the page gives them. */
async function show(name: string, ...days: number[]): Promise<ScanSummary[]> {
  const older = days.map((d) => taken(`${name}-${d}`, d).summary())
  await act(async () => root.render(h(GrowthView, { overview: taken(name, 0).overview(), older })))
  return older
}
const at = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`)
const list = (): HTMLSelectElement => at('growth-older') as HTMLSelectElement
const radio = (name: string): HTMLElement => Array.from(document.querySelectorAll<HTMLElement>('[role="radio"]')).find((r) => r.textContent === name)!
const checked = (): (string | null)[] => Array.from(document.querySelectorAll('[role="radio"][aria-checked="true"]'), (r) => r.textContent)

it('zaczyna od ostatniego skanu, a „W tym tygodniu” bierze najnowszy starszy o co najmniej 7 dni', async () => {
  await show('a', 2, 9, 30)
  expect(checked()).toEqual(['Od ostatniego skanu'])
  expect(growth.mock.lastCall).toEqual(['a', 'a-2'])
  await act(async () => radio('W tym tygodniu').click())
  expect(growth.mock.lastCall).toEqual(['a', 'a-9'])
  expect([checked(), list().value]).toEqual([['W tym tygodniu'], 'a-9'])
  await act(async () => radio('Od ostatniego skanu').click())
  expect(list().value).toBe('a-2')
})

it('dowolny skan z listy nadal da się wybrać, a do wyboru obok da się wtedy wejść klawiszem Tab', async () => {
  await show('b', 2, 9, 30)
  await act(async () => {
    list().value = 'b-30'
    list().dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(growth.mock.lastCall).toEqual(['b', 'b-30'])
  expect(checked()).toEqual([])
  expect(Array.from(document.querySelectorAll<HTMLElement>('[role="radio"]'), (r) => r.tabIndex)).toEqual([0, -1])
})

it('bez dość starego skanu mówi to jednym zdaniem i podaje, od kiedy porównanie będzie, a nie porównuje z innym', async () => {
  await show('c', 1, 5)
  await act(async () => radio('W tym tygodniu').click())
  expect(checked()).toEqual(['W tym tygodniu'])
  expect(at('growth-no-week')!.textContent).toContain(`starszego od oglądanego o co najmniej 7 dni`)
  expect(at('growth-no-week')!.textContent).toContain(`od ${formatDateTime(NOW + 2 * DAY)}`)
  expect(growth).toHaveBeenCalledTimes(1)
  expect(at('growth-total')).toBeNull()
})
