/** What each tab of „Co zamula” offers for the chosen thing: an action, or a sentence that says why there is none. */
import { describe, expect, it } from 'vitest'
import type { AddonEntry, ProcessRow, ServiceEntry, StartupEntry, TaskEntry } from '@shared/slow'
import type { Starter } from '@shared/starters'
import type { ProgramRow } from '@shared/programs'
import type { Moment } from '@shared/recording'
import { addonOffer, offerMenu, processOffer, nothingToChange, serviceOffer, startersAction, startupOffer, taskOffer, uninstallActions, type Offer } from '../../src/renderer/features/slow/offers'
import { culpritNow, culpritsOf, startersWords, switchBlock, unreadWords, type Blamed } from '../../src/renderer/features/slow/words'

const free = { block: null, told: null }
const base = { program: 'C:\\Gra\\gra.exe', publisher: null, protected: null, changeId: null }
const startup = (o: Partial<StartupEntry> = {}): StartupEntry => ({ ...base, id: 's', name: 'Gra', source: 'run-user', command: 'gra', enabled: true, delayMinutes: null, gone: false, ...o })
const task = (o: Partial<TaskEntry> = {}): TaskEntry => ({ ...base, id: 't', name: 'Gra', path: '\\Gra', command: 'gra', enabled: true, running: false, hidden: false, microsoft: false, atStart: true, lastRun: null, nextRun: null, ...o })
const service = (o: Partial<ServiceEntry> = {}): ServiceEntry => ({ ...base, id: 'u', name: 'Gra', key: 'gra', description: null, start: 'auto', triggered: false, running: true, pid: 1, windows: false, changeable: 'tak', why: null, ...o })
const addon = (o: Partial<AddonEntry> = {}): AddonEntry => ({ id: 'd', where: 'eksplorator', profile: null, name: 'Menu', version: null, enabled: true, program: null, changeable: 'tak', why: null, protected: null, changeId: null, ...o })
const process = (o: Partial<ProcessRow> = {}): ProcessRow => ({ pid: 7, born: '1', name: 'gra.exe', program: null, publisher: null, protected: null, unread: false, windows: 1, endable: 'tak', why: null, service: null, services: [], cpuPercent: 0, memoryBytes: 0, readBytesPerSec: 0, writeBytesPerSec: 0, ...o })
const can = (o: Offer): string[] => o.actions.filter((a) => !a.off).map((a) => a.label)
const security = { id: 'zabezpieczenia', warning: 'Bez niej wirusy…' } as const
const unread = { id: 'nie-wiadomo', warning: 'Nie udało się odczytać pliku tego programu.' } as const
const argus = { id: 'argus', warning: 'Wentylatory.' } as const

/** A process that runs. */
const live = (o: Partial<ProcessRow> = {}, closing: ProcessRow | null = null) => {
  const running = process(o)
  return processOffer({ running, service: running.service }, closing)
}

describe('every thing has an action or a reason', () => {
  const offers: [string, Offer][] = [
    ['wyłączony gdzie indziej', startupOffer(startup({ enabled: false }), free, 3)],
    ['autostart zabezpieczeń', startupOffer(startup({ protected: security }), free, 3)],
    ['wpis jednorazowy', startupOffer(startup({ source: 'once-user' }), free, 3)],
    ['wpis administratora', startupOffer(startup({ source: 'policy-machine' }), free, 3)],
    ['autostart, którego pliku nie dało się odczytać', startupOffer(startup({ protected: unread }), free, 3)],
    ['zadanie, którego pliku nie dało się odczytać', taskOffer(task({ protected: unread }), free)],
    ['proces z oknem, którego pliku nie dało się odczytać', live({ endable: 'nie', protected: unread })],
    ['zadanie Windowsa', taskOffer(task({ microsoft: true }), free)],
    ['zadanie wyłączone gdzie indziej', taskOffer(task({ enabled: false }), free)],
    ['usługa Windowsa', serviceOffer(service({ changeable: 'nie', why: 'To usługa Windowsa.' }), free)],
    ['usługa wyłączona gdzie indziej', serviceOffer(service({ start: 'disabled', running: false }), free)],
    ['dodatek nieznany', addonOffer(addon({ enabled: null, changeable: 'nie', why: 'Nie wiadomo, czy działa.' }), free)],
    ['dodatek wyłączony gdzie indziej', addonOffer(addon({ enabled: false }), free)],
    ['część Windowsa', live({ endable: 'nie', why: 'To część Windowsa.' })],
    ['zabezpieczenia', live({ endable: 'nie', protected: security })],
    ['proces, którego już nie ma', processOffer({ running: null, service: null }, null)],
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

describe('an approved service of Windows', () => {
  // As the helper's list gives it (`approved: true` in WindowsServices.cs, D56).
  const effect = 'Wyszukiwanie ruszy kilka minut po starcie. Do tego czasu znajdzie mniej.'
  const search = (o: Partial<ServiceEntry> = {}) => service({ windows: true, changeable: 'zgoda', why: effect, only: 'delayed', ...o })

  it('offers the one change that was checked, with its effect, and nothing else', () => {
    const offer = serviceOffer(search(), free)
    expect(offer.actions.map((a) => [a.label, a.off, a.note])).toEqual([['Uruchamiaj z opóźnieniem', null, effect]])
    expect(offer.why).toBe(`${effect} Zmiana działa po „Uruchom ponownie”. Samo „Zamknij” może nie wystarczyć. Windows zapyta o zgodę.`)
    expect(serviceOffer(search({ only: 'manual' }), free).actions.map((a) => a.label)).toEqual(['Tylko na żądanie'])
  })
  it('has nothing to do when it already starts so, and only „Cofnij” when it was changed here', () => {
    expect(serviceOffer(search({ start: 'delayed' }), free)).toMatchObject({ actions: [{ off: 'Ta usługa już rusza z opóźnieniem.' }], why: 'Ta usługa już rusza z opóźnieniem.' })
    expect(can(serviceOffer(search({ start: 'manual' }), free))).toEqual([])
    expect([{}, { start: 'delayed' }, { start: 'manual' }, { start: 'delayed', changeId: 'c' }, { start: 'disabled' }].map((o) => nothingToChange(search(o as Partial<ServiceEntry>)))).toEqual([false, true, true, false, false])
    const changed = serviceOffer(search({ start: 'delayed', changeId: 'c' }), free)
    expect(can(changed)).toEqual(['Cofnij'])
    // Whoever cannot print a month later finds the reason here.
    expect(changed.why).toBe(`${effect} Windows zapyta o zgodę.`)
    expect(can(serviceOffer(search({ start: 'disabled' }), free))).toEqual([])
  })
  it('is not switched off as what starts a program', () => expect(switchBlock({ kind: 'service', entry: search() })).toContain('w zakładce „Usługi”'))
})

describe('processes', () => {
  it('a protected one can be asked to close, but only when it has a window', () => {
    const asked = { protected: argus, endable: 'nie', why: 'Można go tylko poprosić o zamknięcie.' } as const
    expect(can(live(asked))).toEqual(['Zakończ'])
    expect(live(asked).why).toBe('Można go tylko poprosić o zamknięcie.')
    const windowless = live({ ...asked, windows: 0 })
    expect(can(windowless)).toEqual([])
    expect(windowless.why).toContain('nie kończy siłą')
  })
  it('the process of a service leads to the service', () => {
    const offer = live({ endable: 'nie', why: 'To proces usługi „Gra”.', service: 'service:gra' })
    expect(can(offer)).toEqual(['Pokaż usługę'])
    expect(offer.why).toBe('To proces usługi „Gra”.')
  })
  it('Windows’ question is announced; while one closes, no other is asked', () => {
    expect(live({ endable: 'zgoda' }).why).toContain('Windows zapyta o zgodę.')
    expect(can(live({}, process()))).toEqual([])
    expect(live({}, process({ born: '2', name: 'inny.exe' })).why).toContain('inny.exe')
  })
  it('one that ended keeps its place: „Zakończ” is off there, and nothing moves under the next click', () => {
    const offer = processOffer({ running: null, service: 'service:gra' }, null)
    expect(offer.actions.map((a) => [a.label, a.off])).toEqual([['Zakończ', 'Ten proces już nie działa.'], ['Pokaż usługę', null]])
    expect(offer.actions.map((a) => a.testId)).toEqual(live({ endable: 'nie', service: 'service:gra' }).actions.map((a) => a.testId))
    expect(processOffer({ running: null, service: null }, null, 'Sprawdzam…')).toMatchObject({ actions: [{ off: 'Sprawdzam…' }], why: 'Sprawdzam…' })
  })
})

describe('the culprit of a recording among what runs', () => {
  const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  const blamed = (pid: number, name: string, o: { born?: string; program?: string } = {}): Blamed => ({ name, program: o.program ?? null, seen: [{ pid, ...(o.born && { born: o.born }) }] })
  const chrome = process({ pid: 640, name: 'Google Chrome', program: CHROME })
  const sure = (row: ProcessRow) => ({ row, sure: true, others: 0 })

  it('is found by its file, though the recording and the list call it differently', () => {
    expect(culpritNow(blamed(640, 'chrome'), [chrome])).toEqual(sure(chrome))
    expect(culpritNow(blamed(640, 'chrome', { born: '1', program: CHROME.toUpperCase() }), [chrome])).toEqual(sure(chrome))
    const system = process({ pid: 4, name: 'System' })
    expect(culpritNow(blamed(4, 'System'), [chrome, system])).toEqual(sure(system))
  })

  it('the same number is not enough: neither another file nor another time of birth is it', () => {
    expect(culpritNow(blamed(640, 'gra'), [chrome])).toEqual({ row: null, sure: false, others: 0 })
    expect(culpritNow(blamed(640, 'chrome', { born: '2' }), [chrome])).toEqual({ row: chrome, sure: false, others: 0 })
  })

  it('the only one of the name is a guess, of several nobody knows which', () => {
    const update = process({ pid: 90, name: 'Update', program: 'C:\\Users\\Test\\AppData\\Local\\Inny\\Update.exe' })
    expect(culpritNow(blamed(5, 'Update'), [update])).toEqual({ row: update, sure: false, others: 0 })
    expect(culpritNow(blamed(5, 'Update'), [update, { ...update, pid: 91 }])).toEqual({ row: null, sure: false, others: 2 })
    // With its file in the recording it is known not to be it.
    expect(culpritNow(blamed(5, 'Update', { program: 'C:\\Users\\Test\\AppData\\Local\\Gra\\Update.exe' }), [update])).toEqual({ row: null, sure: false, others: 0 })
  })

  it('blamed twice under two numbers, the one that still runs is found', () => {
    const moment = (pid: number, o: { born?: string; program?: string } = {}) => ({ culprits: [{ pid, name: 'chrome', value: 1, usual: 0, ...o }] }) as unknown as Moment
    const both = culpritsOf([moment(1), moment(640), moment(640)])
    expect(both).toEqual([{ name: 'chrome', program: null, seen: [{ pid: 1 }, { pid: 640 }] }])
    expect(culpritNow(both[0]!, [chrome, { ...chrome, pid: 700 }])).toEqual(sure(chrome))
    // Two files of one name are two programs.
    expect(culpritsOf([moment(1, { born: '1', program: 'C:\\A\\chrome.exe' }), moment(2, { born: '2', program: CHROME })])).toHaveLength(2)
  })
})

describe('what starts it', () => {
  const s: Starter = { kind: 'startup', how: 'plik', entry: startup() }
  const other: Starter = { kind: 'service', how: 'program', entry: service({ name: 'Pomoc', start: 'manual' }) }
  it('is said with its kind, and the uncertain apart', () => {
    expect(startersWords('x', [s, other], null)).toBe('Uruchamia go: autostart „Gra”. Może go też uruchamiać: usługa „Pomoc” (na żądanie).')
    expect(startersWords('x', [], null)).toMatch(/^Nie znaleziono wpisu.*Mógł ruszyć od Ciebie/)
    expect(startersWords(null, [], null)).toContain('Nie wiadomo, z którego pliku')
    expect(startersWords('x', [], 'Harmonogram nie odpowiada.')).toBe('Nie wiadomo, co go uruchamia. Harmonogram nie odpowiada.')
  })
  it('a gap in a list counts as what was not read; many gaps are counted, not all said', () => {
    const list = (...gaps: string[]) => ({ data: { gaps }, error: null })
    expect(unreadWords([list(), list(), list()])).toBeNull()
    expect(unreadWords([list('A.'), { data: null, error: 'B.' }, list('A.')])).toBe('A. B.')
    expect(unreadWords([list('A.', 'B.', 'C.'), list('D.')])).toBe('A. B. Takich braków jest jeszcze 2: są nad listami „Autostart”, „Zadania” i „Usługi”.')
  })
  it('the task behind „Opóźnij” is taken back as a change, not switched off as a task', () => {
    expect(switchBlock({ kind: 'task', entry: task({ path: '\\RegulatedSpace\\Gra (01234567)' }) })).toContain('Cofniesz go w zakładce „Zmiany”')
    expect(can(taskOffer(task({ path: '\\RegulatedSpace\\Gra (01234567)' }), free))).toEqual([])
    expect(switchBlock({ kind: 'task', entry: task() })).toBeNull()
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
