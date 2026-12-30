// @vitest-environment jsdom
/** „Diagnoza” drawn from readings: what it says when only a disk complained, while it reads again, and about a silent disk. */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DelayRow, DiagnosisFacts, DiskTrend, Troubles } from '../../src/shared/diagnosis'
import type { SystemFacts } from '@shared/slow'
import { DiagnosisTab } from '../../src/renderer/features/slow/DiagnosisTab'
import { useSlow } from '../../src/renderer/features/slow/store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const AT = Date.now() - 60_000
const facts: DiagnosisFacts = { displays: [], memory: null, systemDisk: null, powerMode: null, savingPlan: null, onBattery: null, bios: null, batteries: [], zones: null, cards: null, gaps: [] }
const troubles = (rows: Troubles['rows']): Troubles => ({ rows, since: AT, partial: [], gaps: [] })
const numbers = { used: null, spare: null, errors: null, written: null, moved: null, waiting: null, lost: null }
const system: SystemFacts = { hypervisor: false, coreIsolation: false, fastStartup: false, powerPlan: 'Zrównoważony', memoryTotal: 16, memoryUsed: 6, virtualBox: null }
const ok = (value: unknown) => Promise.resolve({ ok: true, value })

let root: Root
let host: HTMLElement
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})
const part = (id: string): string => host.querySelector(`[data-testid="diagnosis-${id}"]`)!.textContent!

async function open(o: { troubles?: Troubles; disks?: DiskTrend[]; delays?: DelayRow[]; facts?: unknown } = {}) {
  const slow = {
    boots: vi.fn(() => ok([])),
    diagnosis: vi.fn(() => ok(facts)),
    facts: vi.fn(async () => o.facts ?? (await ok(system))),
    delays: vi.fn(() => ok({ rows: o.delays ?? [], gaps: [] })),
    troubles: vi.fn(() => ok(o.troubles ?? troubles([]))),
    disks: vi.fn(() => ok(o.disks ?? []))
  }
  Object.assign(window, { rs: { slow } })
  await act(async () => root.render(h(DiagnosisTab)))
  return slow
}

describe('„Diagnoza”', () => {
  it('does not praise the hardware when a disk has complained', async () => {
    await open({ troubles: troubles([{ at: AT, kind: 'dysk', what: 'powtorka', disk: 1, driver: 'disk' }]) })
    expect(part('crashes')).toContain('Dyski w czasie')
    expect(part('crashes')).not.toContain('nie zgłosił błędów')
    expect(part('disks')).toContain('Windows musiał ponawiać odczyt')
  })

  it('says which sources were read in part, those of the programs and those of the disks', async () => {
    await open({ troubles: { ...troubles([{ at: AT, kind: 'awaria', program: 'a.exe', path: null, module: null }, { at: AT, kind: 'dysk', what: 'reset', disk: null, driver: 'stornvme' }]), partial: [{ id: 'awaria', since: AT }, { id: 'reset', since: AT }] } })
    expect(part('crashes')).toMatch(/Awarie programów są policzone od .*; wcześniejsze zapisy mogły zostać pominięte\./)
    expect(part('disks')).toMatch(/zresetował: co najmniej raz.*Policzone od .*; wcześniejsze zapisy mogły zostać pominięte\./)
  })

  it('says with which reading a disk is compared', async () => {
    await open({ disks: [{ id: 'dysk:0', name: 'Dysk X', health: 'dobry', detail: '', now: { ...numbers, moved: 8 }, before: [{ at: AT - 40 * 86_400_000, ...numbers, moved: 0 }], noHistory: null }] })
    expect(part('disks')).toContain('przybyło uszkodzonych miejsc: było 0, jest 8')
    expect(part('disks')).toContain('od ostatniego odczytu sprzed ponad 30\u00a0dni, a gdy takiego nie ma, od najstarszego')
  })

  it('a disk that did not answer is not one without a serial number', async () => {
    const disk = { id: 'dysk:0', name: 'Dysk X', health: null, detail: 'Dysk nie odpowiada.', now: numbers, before: null }
    await open({ disks: [{ ...disk, noHistory: 'cisza' }, { ...disk, id: 'dysk:1', noHistory: 'bez-numeru' }] })
    const card = (id: string): string => host.querySelector(`[data-testid="disk-${id}"]`)!.textContent!
    expect(card('dysk:0')).toContain('nie odpowiedział')
    expect(card('dysk:0')).not.toContain('nie ma numeru')
    expect(card('dysk:1')).toContain('nie ma numeru seryjnego')
  })

  it('writes out a name that turns its letters', async () => {
    const turned = 'gra\u202Eexe.scr'
    await open({ troubles: troubles([{ at: AT, kind: 'awaria', program: turned, path: null, module: null }]), delays: [{ at: AT, phase: 'start', kind: 'program', name: turned, path: null, totalMs: 1, extraMs: 1 }] })
    for (const id of ['crashes', 'delays']) {
      expect(part(id)).toContain('gra[U+202E]exe.scr')
      expect(part(id)).not.toContain('\u202E')
    }
  })

  it('says that it reads again, and takes no second press meanwhile', async () => {
    const slow = await open()
    const again = (): HTMLButtonElement => host.querySelector('[data-testid="diagnosis-again"]')!
    let answer: (v: unknown) => void = () => undefined
    slow.disks.mockImplementation(() => new Promise((r) => (answer = r)) as never)
    await act(async () => again().click())
    expect([again().textContent, again().disabled]).toEqual(['Czytam…', true])
    await act(async () => again().click())
    expect(slow.disks).toHaveBeenCalledTimes(2)
    await act(async () => answer({ ok: true, value: [] }))
    expect([again().textContent, again().disabled]).toEqual(['Odśwież', false])
  })

  it('describes the system here: what explains something, what is not known, and never silence', async () => {
    await open({ facts: { ok: true, value: { ...system, fastStartup: true, coreIsolation: null } } })
    expect(part('facts')).toContain('Włączone jest szybkie uruchamianie')
    expect(part('facts')).toContain('Nie wiadomo, czy działa izolacja rdzenia')
    await act(async () => root.render(null))
    await open()
    expect(part('facts')).toContain('nic nie tłumaczy wolniejszego działania')
  })

  it('a description that could not be read says so and can be asked for again', async () => {
    useSlow.setState((s) => ({ read: { ...s.read, facts: { data: null, error: null } } }))
    const slow = await open({ facts: { ok: false, error: 'Pomocnik nie odpowiada.' } })
    expect(part('facts')).toContain('Pomocnik nie odpowiada.')
    await act(async () => host.querySelector<HTMLElement>('[data-testid="diagnosis-facts"] button')!.click())
    expect(slow.facts).toHaveBeenCalledTimes(2)
  })
})
