import { describe, expect, it } from 'vitest'
import { bootWords, effectWords, factWords, momentWords, shortcutRefusal, startupState, unknownFacts, whereToEnable } from '../../src/renderer/features/slow/words'
import type { BootEffect } from '../../src/shared/effect'
import type { Moment } from '../../src/shared/recording'
import type { ChangeEffect, ProcessRow, StartupEntry, SystemFacts } from '../../src/shared/slow'

const GB = 1024 ** 3
const plain = (s: string): string => s.replace(/\u00a0/g, ' ')
const all = (list: string[]): string => plain(list.join(' '))

describe('bootWords', () => {
  const at = new Date(2026, 11, 27, 8, 12).getTime()
  it('gives the newest measured start with its kind', () => {
    expect(plain(bootWords([{ at, ms: 71_400, mainMs: null, kind: 'szybki' }], null))).toBe('Ostatni start Windowsa: 1 min 11 s (szybkie uruchamianie, 27.12.2026, 08:12).')
  })
  it('says „nie wiadomo” and why, never an older number', () => {
    expect(plain(bootWords([{ at, ms: null, mainMs: null, kind: null }, { at: at - 1, ms: 5000, mainMs: null, kind: 'pelny' }], null))).toBe(
      'Ostatni start Windowsa: nie wiadomo. Windows nie zapisał pomiaru startu z 27.12.2026, 08:12.'
    )
    expect(plain(bootWords([], null))).toBe('Ostatni start Windowsa: nie wiadomo. Windows nie ma zapisanego żadnego pomiaru startu.')
    expect(plain(bootWords(null, 'Pomocnik nie jest zainstalowany.'))).toBe('Ostatni start Windowsa: nie wiadomo. Pomocnik nie jest zainstalowany.')
  })
})

describe('factWords', () => {
  const quiet: SystemFacts = { hypervisor: false, coreIsolation: false, fastStartup: false, powerPlan: 'Zrównoważony', memoryTotal: 16 * GB, memoryUsed: 6 * GB, virtualBox: null }
  it('says only what explains something, and names apart what is not known', () => {
    expect(factWords(quiet)).toEqual([])
    expect(unknownFacts(quiet)).toBeNull()
    const none = { ...quiet, hypervisor: null, coreIsolation: null, fastStartup: null, powerPlan: null }
    expect(factWords(none)).toEqual([])
    expect(unknownFacts(none)).toBe('Nie wiadomo, czy działa hipernadzorca, izolacja rdzenia i szybkie uruchamianie: Windows tego nie podał.')
    expect(unknownFacts({ ...quiet, coreIsolation: null })).toBe('Nie wiadomo, czy działa izolacja rdzenia: Windows tego nie podał.')
  })
  it('names the machine of VirtualBox, the hypervisor and little free memory', () => {
    const text = all(factWords({ ...quiet, hypervisor: true, coreIsolation: true, fastStartup: true, memoryUsed: 15 * GB, virtualBox: { running: 2, memoryBytes: 6 * GB } }))
    expect(text).toContain('Działają 2 maszyny VirtualBoxa i trzymają 6,0 GB pamięci.')
    expect(text).toContain('hipernadzorca')
    expect(text).toContain('Izolacja rdzenia')
    expect(text).toContain('Zajęte jest 15,0 GB z 16,0 GB pamięci.')
    expect(text).toContain('szybkie uruchamianie')
    expect(text).not.toContain('%')
  })
  it('leaves the power plan to „Hamulce”, which knows it by more than its name', () => {
    expect(factWords({ ...quiet, powerPlan: 'Oszczędzanie energii' })).toEqual([])
  })
})

describe('startupState', () => {
  const e = { enabled: true, delayMinutes: null, changeId: null } as StartupEntry
  it('tells apart who switched an entry off', () => {
    expect(startupState(e)).toBe('włączony')
    expect(startupState({ ...e, enabled: false, changeId: 'a' })).toBe('wyłączony przez RegulatedSpace')
    expect(startupState({ ...e, enabled: false })).toBe('wyłączony poza programem')
    expect(plain(startupState({ ...e, enabled: false, changeId: 'a', delayMinutes: 3 }))).toBe('opóźniony o 3 min')
    expect(whereToEnable('startup', 'store')).toContain('Ustawieniach Windowsa')
    expect(whereToEnable('startup', 'run-user')).toContain('Menedżerze zadań')
    expect(whereToEnable('task')).toContain('Harmonogramie zadań')
  })
})

describe('effectWords', () => {
  const boot = (o: Partial<BootEffect>): BootEffect => ({ kind: 'pelny', before: { ms: 96_800, count: 3 }, after: { ms: 71_400, count: 2 }, verdict: 'lepiej', together: [], ...o })
  const rest = { at: 1, cpuPercent: 6.4, memoryUsed: 5 * GB, disturbed: null }
  const effect = (b: Partial<BootEffect>, o: Partial<ChangeEffect> = {}): string => all(effectWords({ boot: boot(b), bootError: null, before: null, after: null, ...o }))

  it('starts that could not be read are not starts that were not measured', () => {
    const text = effect({ kind: null, before: null, after: null, verdict: 'za-malo' }, { bootError: 'Dziennik wyłączony.' })
    expect(text).toContain('Nie wiadomo, czy to pomogło, bo nie udało się odczytać czasu startów. Dziennik wyłączony.')
    expect(text).not.toContain('nie zmierzył')
  })
  it('gives before, after and how many starts', () => {
    expect(effect({})).toContain('Start Windowsa (pełny start): przed zmianą 1 min 37 s (liczba startów: 3), po zmianie 1 min 11 s (liczba startów: 2). Po zmianie Windows startuje szybciej.')
    expect(effect({ verdict: 'gorzej' })).toContain('startuje wolniej')
    expect(effect({ verdict: 'bez-zmian' })).toContain('nie widać, żeby zmiana coś dała')
  })
  it('says it is not known yet without both sides, and never a percentage', () => {
    const text = effect({ verdict: 'za-malo', after: null })
    expect(text).toContain('Jeszcze nie wiadomo, czy to pomogło.')
    expect(text).toContain('przed zmianą: 3, po zmianie: 0')
    expect(text).not.toMatch(/szybciej|%/)
    expect(effect({ kind: null, before: null, after: null, verdict: 'za-malo' })).toContain('Jeszcze nie wiadomo')
  })
  it('says when the result belongs to several changes', () => expect(effect({ together: ['x', 'y'] })).toContain('należy do wszystkich razem'))
  it('compares the quiet moments only when both are quiet', () => {
    expect(effect({}, { before: rest, after: { ...rest, cpuPercent: 3, memoryUsed: 4 * GB } })).toContain('W spoczynku przed zmianą: procesor 6%, pamięć 5,0 GB. Po zmianie: procesor 3%, pamięć 4,0 GB.')
    expect(effect({}, { before: rest })).toContain('po zmianie jeszcze nie ma')
    expect(effect({}, { before: { ...rest, disturbed: 'gra.exe' }, after: rest })).toContain('zakłócił program gra.exe')
    expect(effect({})).toContain('Pomiaru w spoczynku nie ma')
  })
})

describe('momentWords', () => {
  const moment = (o: Partial<Moment>): Moment => ({ from: 108_000, to: 111_000, cause: 'procesor', value: 99.2, usual: 40, device: null, culprits: [{ pid: 1, name: 'kopia.exe', value: 58, usual: 1 }], also: [], ...o })
  it('gives when, the cause, the usual value and the culprit', () => {
    const w = momentWords(moment({ also: ['dysk'] }), 119_750)
    expect(plain(w.when)).toBe('od 12 do 9 s przed zachowaniem')
    expect(plain(w.text)).toBe('Procesor był zajęty w 99% (zwykle w tym nagraniu 40%).')
    expect(plain(w.culprit)).toBe('Winny: kopia.exe, 58% procesora (zwykle 1%).')
    expect(plain(w.also!)).toBe('W tej samej chwili u granicy były też: dysk.')
  })
  it('has the unit of each cause and admits when nobody stands out', () => {
    expect(plain(momentWords(moment({ cause: 'dysk', value: 180, usual: 1.2, device: 'C:', culprits: [{ pid: 1, name: 'k.exe', value: 90 * 1024 ** 2, usual: 0 }] }), 119_750).culprit)).toBe(
      'Winny: k.exe, odczyt i zapis 90,0 MB/s (zwykle 0 B/s).'
    )
    expect(plain(momentWords(moment({ cause: 'sterowniki', value: 31, usual: 1, culprits: [] }), 119_750).culprit)).toBe('Nagranie nie mówi, który to sterownik.')
    expect(plain(momentWords(moment({ culprits: [] }), 119_750).culprit)).toBe('Żaden program nie wyróżniał się na tle reszty nagrania.')
    const two = momentWords(moment({ cause: 'pamiec', value: 2300, usual: 3, culprits: [{ pid: 1, name: 'a.exe', value: 90, usual: 0 }, { pid: 2, name: 'b.exe', value: 40, usual: 1 }] }), 111_000)
    expect(plain(two.when)).toBe('od 3 s przed zachowaniem do samego końca')
    expect(plain(two.culprit)).toBe('Winni: a.exe, 90 stron na sekundę (zwykle 0); b.exe, 40 stron na sekundę (zwykle 1).')
  })
})

describe('shortcutRefusal', () => {
  it('says why a shortcut cannot be used, null when it can', () => {
    expect(shortcutRefusal('Ctrl+Shift+F9')).toBeNull()
    expect(shortcutRefusal('Ctrl+Alt+A')).toContain('polskie znaki')
    expect(shortcutRefusal('A')).toContain('zabierają gry')
    expect(shortcutRefusal('Ctrl+A')).toContain('zabierają gry')
    expect(shortcutRefusal('Alt+F4')).toContain('zamyka program')
    expect(shortcutRefusal('Shift+F5')).toContain('Sam Shift')
    expect(shortcutRefusal('F9')).toContain('zabierają gry')
  })
})
