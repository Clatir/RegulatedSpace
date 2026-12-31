// @vitest-environment jsdom
/** „Autostart”: from what took the most of the last start (D58), laid out once, and never against the order somebody has chosen. */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StartupEntry, StartupImpactRow } from '@shared/slow'
import { StartupTab } from '../../src/renderer/features/slow/StartupTab'
import { useSlow } from '../../src/renderer/features/slow/store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const exe = (name: string): string => `C:\\Program Files\\${name}\\${name}.exe`
const entry = (name: string): StartupEntry => ({ id: name, name, publisher: null, protected: null, changeId: null, program: exe(name), source: 'run-user', command: exe(name), gone: false, enabled: true, delayMinutes: null })
const took = (name: string, cpuMs: number): StartupImpactRow => ({ program: exe(name), cpuMs, diskBytes: 1024 ** 2 })
const ENTRIES = ['Atlas', 'Bursztyn', 'Czajka', 'Delfin'].map(entry)
const IMPACT = [took('Atlas', 90), took('Czajka', 6200), took('Delfin', 1800)]
const unread = { data: null, error: null }
const impact = vi.fn()

let root: Root
const names = (): (string | null)[] => [...document.querySelectorAll('[data-testid="row-name"]')].map((n) => n.textContent)
const header = (): string | null | undefined => document.querySelector('[aria-sort="ascending"], [aria-sort="descending"]')?.textContent
const open = (): Promise<void> => act(async () => root.render(h(StartupTab)))

beforeEach(() => {
  impact.mockReset().mockResolvedValue({ ok: true, value: IMPACT })
  Object.assign(window, { rs: { slow: { startup: async () => ({ ok: true, value: { entries: ENTRIES, gaps: [], newSince: null } }), impact, delays: async () => ({ ok: true, value: { rows: [], gaps: [] } }) } } })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  useSlow.setState((s) => ({ order: {}, selected: {}, search: {}, read: { ...s.read, startup: unread, impact: unread, delays: unread } }))
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the order of „Autostart”', () => {
  it('begins with what took the most; what was not measured is last, not counted as nothing', async () => {
    await open()
    expect(names()).toEqual(['Czajka', 'Delfin', 'Atlas', 'Bursztyn'])
    expect(header()).toContain('Przy ostatnim starcie')
    expect(useSlow.getState().selected.startup).toBe('Czajka')
  })

  it('leaves the order that somebody has chosen, and does not wait for the measurement then', async () => {
    impact.mockReturnValue(new Promise(() => undefined))
    useSlow.setState({ order: { startup: { key: 'name', desc: true } } })
    await open()
    expect(names()).toEqual(['Delfin', 'Czajka', 'Bursztyn', 'Atlas'])
  })

  it('does not rearrange itself under the hand: it waits for the measurement, and one that is late only fills its column', async () => {
    vi.useFakeTimers()
    let answer: (r: unknown) => void = () => undefined
    impact.mockReturnValue(new Promise((r) => (answer = r)))
    await open()
    expect(names()).toEqual([])
    await act(async () => vi.advanceTimersByTime(3000))
    expect(names()).toEqual(['Atlas', 'Bursztyn', 'Czajka', 'Delfin'])
    expect(header()).toContain('Program')
    await act(async () => answer({ ok: true, value: IMPACT }))
    expect(names()).toEqual(['Atlas', 'Bursztyn', 'Czajka', 'Delfin'])
    expect(document.querySelector('[data-testid="startup-table"]')!.textContent!.replaceAll('\u00a0', ' ')).toContain('procesor 6,2 s')
  })

  it('an error left from before is not the answer of this visit: the helper has been installed since', async () => {
    useSlow.setState((s) => ({ read: { ...s.read, startup: { data: { entries: ENTRIES, gaps: [], newSince: null }, error: null }, impact: { data: null, error: 'Pomocnik nie jest zainstalowany.' } } }))
    let answer: (r: unknown) => void = () => undefined
    impact.mockReturnValue(new Promise((r) => (answer = r)))
    await open()
    expect(names()).toEqual([])
    await act(async () => answer({ ok: true, value: IMPACT }))
    expect(names()).toEqual(['Czajka', 'Delfin', 'Atlas', 'Bursztyn'])
  })

  it('without a measurement goes by the name and says why', async () => {
    impact.mockResolvedValue({ ok: false, error: 'Pomocnik nie jest zainstalowany.' })
    await open()
    expect(names()).toEqual(['Atlas', 'Bursztyn', 'Czajka', 'Delfin'])
    expect(header()).toContain('Program')
    expect(document.querySelector('[data-testid="slow-gaps"]')!.textContent).toContain('Nie wiadomo, ile co zajmuje przy starcie. Pomocnik nie jest zainstalowany.')
  })
})
