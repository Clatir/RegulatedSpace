// @vitest-environment jsdom
/** What is said after Ctrl+Plus and Ctrl+Minus (D52). */
import { beforeEach, expect, it } from 'vitest'
import type { Settings } from '@shared/api'
import { watchZoom } from '../../src/renderer/features/settings/ZoomSection'
import { useApp } from '../../src/renderer/store/app'
import { useNav } from '../../src/renderer/store/nav'
import { useToasts } from '../../src/renderer/store/toasts'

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
