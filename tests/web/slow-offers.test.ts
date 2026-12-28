/** What each tab of „Co zamula” offers for the chosen thing: an action, or a sentence that says why there is none. */
import { describe, expect, it } from 'vitest'
import type { AddonEntry, ProcessRow, ServiceEntry, StartupEntry, TaskEntry } from '@shared/slow'
import type { Starter } from '@shared/starters'
import type { ProgramRow } from '@shared/programs'
import { addonOffer, offerMenu, processOffer, serviceOffer, startersAction, startupOffer, taskOffer, uninstallActions, type Offer } from '../../src/renderer/features/slow/offers'
import { culpritNow, startersWords, switchBlock } from '../../src/renderer/features/slow/words'

const free = { block: null, told: null }
const base = { program: 'C:\\Gra\\gra.exe', publisher: null, protected: null, changeId: null }
const startup = (o: Partial<StartupEntry> = {}): StartupEntry => ({ ...base, id: 's', name: 'Gra', source: 'run-user', command: 'gra', enabled: true, delayMinutes: null, gone: false, ...o })
const task = (o: Partial<TaskEntry> = {}): TaskEntry => ({ ...base, id: 't', name: 'Gra', path: '\\Gra', command: 'gra', enabled: true, running: false, hidden: false, microsoft: false, atStart: true, lastRun: null, nextRun: null, ...o })
const service = (o: Partial<ServiceEntry> = {}): ServiceEntry => ({ ...base, id: 'u', name: 'Gra', key: 'gra', description: null, start: 'auto', triggered: false, running: true, pid: 1, windows: false, changeable: 'tak', why: null, ...o })
const addon = (o: Partial<AddonEntry> = {}): AddonEntry => ({ id: 'd', where: 'eksplorator', profile: null, name: 'Menu', version: null, enabled: true, program: null, changeable: 'tak', why: null, changeId: null, ...o })
const process = (o: Partial<ProcessRow> = {}): ProcessRow => ({ pid: 7, born: '1', name: 'gra.exe', program: null, publisher: null, protected: null, windows: 1, endable: 'tak', why: null, service: null, services: [], cpuPercent: 0, memoryBytes: 0, readBytesPerSec: 0, writeBytesPerSec: 0, ...o })
const can = (o: Offer): string[] => o.actions.filter((a) => !a.off).map((a) => a.label)
const security = { id: 'zabezpieczenia', warning: 'Bez niej wirusy…' } as const
const argus = { id: 'argus', warning: 'Wentylatory.' } as const

describe('every thing has an action or a reason', () => {
  const offers: [string, Offer][] = [
    ['wyłączony gdzie indziej', startupOffer(startup({ enabled: false }), free, 3)],
    ['autostart zabezpieczeń', startupOffer(startup({ protected: security }), free, 3)],
    ['wpis jednorazowy', startupOffer(startup({ source: 'once-user' }), free, 3)],
    ['wpis administratora', startupOffer(startup({ source: 'policy-machine' }), free, 3)],
    ['zadanie Windowsa', taskOffer(task({ microsoft: true }), free)],
    ['zadanie wyłączone gdzie indziej', taskOffer(task({ enabled: false }), free)],
    ['usługa Windowsa', serviceOffer(service({ changeable: 'nie', why: 'To usługa Windowsa.' }), free)],
    ['usługa wyłączona gdzie indziej', serviceOffer(service({ start: 'disabled', running: false }), free)],
    ['dodatek nieznany', addonOffer(addon({ enabled: null, changeable: 'nie', why: 'Nie wiadomo, czy działa.' }), free)],
    ['dodatek wyłączony gdzie indziej', addonOffer(addon({ enabled: false }), free)],
    ['część Windowsa', processOffer(process({ endable: 'nie', why: 'To część Windowsa.' }), null)],
    ['zabezpieczenia', processOffer(process({ endable: 'nie', protected: security }), null)],
    ['proces, którego już nie ma', processOffer(null, null)],
    ['bez pomocnika', startupOffer(startup(), { block: 'Nie ma pomocnika.', told: 'Nie ma pomocnika.' }, 3)]
  ]
  it.each(offers)('%s', (_, offer) => {
    expect(can(offer)).toEqual([])
    expect(offer.why).toBeTruthy()
    // The menu says the same in its own way.
    expect(offerMenu(offer).every((e) => e.kind !== 'separator' && !!e.disabled)).toBe(true)
  })

  it('what is only shown in „Autostart” cannot be switched off from the list of what starts a program either', () => {
    const entry = startup({ source: 'once-user' })
    expect(switchBlock({ kind: 'startup', entry })).toBe(startupOffer(entry, free, 3).why)
    expect(switchBlock({ kind: 'startup', entry: startup() })).toBeNull()
  })

  it('and what can be done has the same words everywhere', () => {
    expect([startupOffer(startup(), free, 3), taskOffer(task(), free), serviceOffer(service(), free), addonOffer(addon(), free)].map((o) => can(o)[0])).toEqual(['Wyłącz', 'Wyłącz', 'Wyłącz', 'Wyłącz'])
    expect([startupOffer(startup({ changeId: 'c' }), free, 3), taskOffer(task({ changeId: 'c' }), free), serviceOffer(service({ changeId: 'c', running: false }), free), addonOffer(addon({ changeId: 'c' }), free)].map(can)).toEqual([['Cofnij'], ['Cofnij'], ['Cofnij'], ['Cofnij']])
  })
})

describe('services', () => {
  it('four ways, the strongest first, and one that rests is not stopped', () => {
    expect(can(serviceOffer(service(), free))).toEqual(['Wyłącz', 'Zatrzymaj teraz', 'Tylko na żądanie', 'Uruchamiaj z opóźnieniem'])
    expect(can(serviceOffer(service({ start: 'manual', running: false }), free))).toEqual(['Wyłącz'])
    expect(can(serviceOffer(service({ start: 'delayed' }), free))).toEqual(['Wyłącz', 'Zatrzymaj teraz', 'Tylko na żądanie'])
  })
  it('switched off here and still running: why, and one more try to stop it', () => {
    const offer = serviceOffer(service({ start: 'disabled', changeId: 'c', changeTrouble: 'Nie zatrzymała się. Zależy od niej: Skaner.', changeable: 'zgoda' }), free)
    expect(can(offer)).toEqual(['Cofnij', 'Zatrzymaj teraz'])
    expect(offer.why).toBe('Nie zatrzymała się. Zależy od niej: Skaner. Windows zapyta o zgodę.')
  })
})

describe('processes', () => {
  it('a protected one can be asked to close, but only when it has a window', () => {
    const asked = process({ protected: argus, endable: 'nie', why: 'Można go tylko poprosić o zamknięcie.' })
    expect(can(processOffer(asked, null))).toEqual(['Zakończ'])
    expect(processOffer(asked, null).why).toBe('Można go tylko poprosić o zamknięcie.')
    const windowless = processOffer({ ...asked, windows: 0 }, null)
    expect(can(windowless)).toEqual([])
    expect(windowless.why).toContain('nie kończy siłą')
  })
  it('the process of a service leads to the service', () => {
    const offer = processOffer(process({ endable: 'nie', why: 'To proces usługi „Gra”.', service: 'service:gra' }), null)
    expect(can(offer)).toEqual(['Pokaż usługę'])
    expect(offer.why).toBe('To proces usługi „Gra”.')
  })
  it('Windows’ question is announced; while one closes, no other is asked', () => {
    expect(processOffer(process({ endable: 'zgoda' }), null).why).toContain('Windows zapyta o zgodę.')
    expect(can(processOffer(process(), process()))).toEqual([])
    expect(processOffer(process(), process({ born: '2', name: 'inny.exe' })).why).toContain('inny.exe')
  })
  it('the culprit is the process with its number and name, else the only one of the name', () => {
    const rows = [process({ pid: 5 }), process({ pid: 6 }), process({ pid: 9, name: 'inny.exe' })]
    expect(culpritNow({ pid: 6, name: 'gra.exe' }, rows)).toEqual({ row: rows[1], others: 0 })
    expect(culpritNow({ pid: 9, name: 'gra.exe' }, rows)).toEqual({ row: null, others: 2 })
    expect(culpritNow({ pid: 1, name: 'INNY.exe' }, rows)).toEqual({ row: rows[2], others: 0 })
    expect(culpritNow({ pid: 9, name: 'gra.exe' }, [rows[2]!])).toEqual({ row: null, others: 0 })
  })
})

describe('what starts it', () => {
  const s: Starter = { kind: 'startup', how: 'plik', entry: startup() }
  const other: Starter = { kind: 'service', how: 'program', entry: service({ name: 'Pomoc', start: 'manual' }) }
  it('is said with its kind, and the uncertain apart', () => {
    expect(startersWords('x', [s, other], null)).toBe('Uruchamia go: autostart „Gra”. Może go też uruchamiać: usługa „Pomoc” (na żądanie).')
    expect(startersWords('x', [], null)).toContain('ruszył od Ciebie')
    expect(startersWords(null, [], null)).toContain('Nie wiadomo, z którego pliku')
    expect(startersWords('x', [], 'Harmonogram nie odpowiada.')).toBe('Nie wiadomo, co go uruchamia. Harmonogram nie odpowiada.')
  })
  it('has a button only when something is there, off when none of it may be changed', () => {
    const open = () => undefined
    expect(startersAction([], free, open)).toBeNull()
    expect(startersAction([s], free, open)!.off).toBeNull()
    expect(startersAction([{ kind: 'task', how: 'plik', entry: task({ microsoft: true }) }], free, open)!.off).toContain('zadanie Windowsa')
    // A start RegulatedSpace delayed is changed only after „Cofnij”.
    expect(startersAction([{ kind: 'startup', how: 'plik', entry: startup({ changeId: 'c', delayMinutes: 3 }) }], free, open)!.off).toContain('najpierw cofnij')
  })
})

it('several programs in one folder are told apart by name', () => {
  const p = (name: string) => ({ program: { id: name, name } as ProgramRow, why: null })
  const labels = (names: string[]) => uninstallActions(names.map(p), () => undefined).map((a) => a.label)
  expect(labels(['Gra'])).toEqual(['Odinstaluj program'])
  expect(labels(['Gra', 'Edytor'])).toEqual(['Odinstaluj program „Gra”', 'Odinstaluj program „Edytor”'])
})
