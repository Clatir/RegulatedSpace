// @vitest-environment jsdom
/** What is said after Ctrl+Plus and Ctrl+Minus (D52), and the buttons of the same size in the settings. */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, expect, it } from 'vitest'
import type { Settings } from '@shared/api'
import { watchZoom, ZoomSection } from '../../src/renderer/features/settings/ZoomSection'
import { useApp } from '../../src/renderer/store/app'
import { useNav } from '../../src/renderer/store/nav'
import { useToasts } from '../../src/renderer/store/toasts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const size = (zoom: number, o: object = {}) => useApp.setState({ settings: { zoom, keep: [], ...o } as unknown as Settings })
const said = () => useToasts.getState().toasts.map((t) => t.text)

let watched = false
beforeEach(() => {
  size(1)
  if (!watched) watchZoom()
  watched = true
  useToasts.setState({ toasts: [] })
})

it('nieudany zapis jest powiedziany na każdym ekranie, także w Ustawieniach', () => {
  useNav.setState({ page: 'disk' })
  size(1.1, { zoomUnsaved: true })
  expect(said()).toEqual([expect.stringContaining('Nie udało się jej zapisać')])
  useNav.setState({ page: 'settings' })
  size(1.25, { zoomUnsaved: true })
  expect(said()).toEqual([expect.stringMatching(/125%.*Nie udało się jej zapisać/)])
})

it('zapisana wielkość ma krótkie słowo, a w Ustawieniach żadnego', () => {
  useNav.setState({ page: 'disk' })
  size(1.1)
  expect(said()).toEqual(['Wielkość interfejsu: 110%.'])
  useToasts.setState({ toasts: [] })
  useNav.setState({ page: 'settings' })
  size(1.25)
  expect(said()).toEqual([])
})

it('szybkie naciśnięcia liczą się po kolei, także gdy dysk jest zajęty i liczba na ekranie się spóźnia', async () => {
  const asked: number[] = []
  let written: Promise<unknown> = Promise.resolve()
  const waiting: (() => void)[] = []
  const set = ({ zoom }: { zoom: number }): Promise<Settings> => {
    asked.push(zoom)
    const mine = written.then(() => new Promise<void>((done) => waiting.push(done))).then(() => ({ zoom, keep: [] }) as unknown as Settings)
    written = mine
    return mine
  }
  Object.assign(window, { rs: { settings: { set } } })
  const write = () => act(async () => void waiting.shift()!())
  size(1.25)
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => root.render(h(ZoomSection)))
  const press = (...ids: string[]) => act(async () => ids.forEach((id) => document.querySelector<HTMLElement>(`[data-testid="zoom-${id}"]`)!.click()))
  const shown = () => document.querySelector('[data-testid="zoom-value"]')!.textContent

  await press('in', 'out')
  await write()
  // The first one is written and shown, the second one is not yet.
  expect(shown()).toBe('150%')
  await press('in')
  await write()
  await write()
  expect(asked).toEqual([1.5, 1.25, 1.5])
  expect(shown()).toBe('150%')

  await press('reset')
  await write()
  await press('in', 'reset')
  await write()
  await write()
  expect(asked.slice(3)).toEqual([1, 1.1, 1])
  expect(shown()).toBe('100%')
  act(() => root.unmount())
})
