// @vitest-environment jsdom
/** „Usuń pomocnika…”: only what is known to lie on the disks of this computer stands in the way. */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { BinContent } from '@shared/bin'
import { HelperSection } from '../../src/renderer/features/settings/HelperSection'
import { useApp } from '../../src/renderer/store/app'

const world = globalThis as unknown as Record<string, unknown>
world.IS_REACT_ACT_ENVIRONMENT = true
const STATE = { agent: 'running', helper: { state: 'error', installed: '1.1.0', bundled: '1.1.0' }, note: null }
let bin: () => Promise<unknown>
let changes: () => Promise<unknown>
let removed: number
let root: Root
let host: HTMLElement
const at = (test: string): HTMLElement | null => document.body.querySelector(`[data-testid="${test}"]`)
const words = (test: string): string => at(test)!.textContent!.replaceAll('\u00a0', ' ')
const thing = (id: string, path: string) => ({ id, path, dir: false, bytes: 1024 ** 3, files: 1, movedAt: 1, expired: false, reason: '' })
const content = (o: Partial<BinContent>) => async () => ({ ok: true, value: { items: [], gaps: [], ...o } })
const ask = async (answer: typeof bin): Promise<void> => {
  bin = answer
  await act(async () => root.render(h(HelperSection)))
  await act(async () => at('helper-remove')!.click())
  await act(async () => void (await new Promise((r) => setTimeout(r, 30))))
}

beforeEach(() => {
  removed = 0
  changes = async () => ({ ok: true, value: { entries: [], gaps: [] } })
  world.rs = {
    bin: { list: () => bin() },
    slow: { changes: () => changes() },
    helper: { remove: async () => (removed++, { ok: true, value: { activeChanges: 0, left: [] } }), status: async () => STATE }
  }
  useApp.setState({ helper: STATE as never })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const LOST = 'Nie udało się sprawdzić, czy coś leży w kwarantannie na dyskach tego komputera. Usługa nie odpowiada. Instalator sprawdzi to jeszcze raz i zostawi pomocnika, jeśli coś tam leży.'

it('a service that does not answer is no reason to keep it: the installer looks once more', async () => {
  const said = 'Nie wiadomo, co leży w kwarantannie na dyskach tego komputera. Usługa nie odpowiada.'
  await ask(content({ items: [thing('siec-1', 'N:\\film.mkv')], gaps: [said], unread: 'Usługa nie odpowiada.' }))
  expect(at('helper-remove-full')).toBeNull()
  expect(words('helper-remove-unread')).toBe(LOST)
  expect(words('helper-remove-network')).toContain('N: leży 1 pozycja')
  await act(async () => at('helper-remove-confirm')!.click())
  expect(removed).toBe(1)
})

it('it is said also when nothing at all could be read', async () => {
  await ask(async () => ({ ok: false, error: 'Usługa nie odpowiada.' }))
  expect(words('helper-remove-unread')).toBe(LOST)
  expect(at('helper-remove-confirm')!.hasAttribute('disabled')).toBe(false)
})

it('things that lie on a disk of this computer, and a part of it that could not be read, still do', async () => {
  await ask(content({ items: [thing('q1', 'C:\\film.mkv')] }))
  expect(words('helper-remove-full')).toContain('W kwarantannie leży 1 pozycja')
  expect(at('helper-remove-confirm')).toBeNull()
  await act(async () => root.render(null))
  await ask(content({ gaps: ['Dysk D: jest zablokowany.'] }))
  expect(words('helper-remove-full')).toContain('Części kwarantanny nie da się teraz odczytać.')
  expect(at('helper-remove-unread')).toBeNull()
})

it('the changes of a monitor are not the helper’s, also when they cannot be read', async () => {
  const change = (what: string) => ({ id: what, at: 1, what, target: what, name: what, summary: '', delayMinutes: null, state: 'active' })
  const lost = 'Zmian odświeżania monitora teraz nie widać: inny program trzyma plik display-changes.json. Odśwież listę za chwilę.'
  changes = async () => ({ ok: true, value: { entries: [change('display')], gaps: [lost], displayGaps: [lost] } })
  await ask(content({}))
  expect(at('helper-remove-changes')).toBeNull()

  await act(async () => root.render(null))
  changes = async () => ({ ok: true, value: { entries: [change('display'), change('power')], gaps: [lost], displayGaps: [lost] } })
  await ask(content({}))
  expect(words('helper-remove-changes')).toMatch(/^Zostaje w mocy 1 zmiana/)
  expect(words('helper-remove-changes')).not.toContain('Nie wiadomo')

  await act(async () => root.render(null))
  changes = async () => ({ ok: true, value: { entries: [], gaps: ['Nie da się odczytać 1 wpisu dziennika zmian.', lost], displayGaps: [lost] } })
  await ask(content({}))
  expect(words('helper-remove-changes')).toContain('Nie wiadomo, czy wszystkie zmiany')
})
