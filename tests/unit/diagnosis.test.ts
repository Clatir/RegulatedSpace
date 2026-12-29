import { describe, expect, it } from 'vitest'
import { batteryWords, blamedFor, crashGroups, crashWords, delayGroups, diagnosisTodos, diskEvents, diskGrowth, diskLines, findings, noHistoryWords, partialWords, quietWords, sinceWords, troubleLines, type DelayRow, type DiagnosisFacts, type DiskNumbers, type DiskTrend, type Finding, type TroubleRow, type Troubles } from '@shared/diagnosis'
import type { BootRow } from '@shared/slow'

const GB = 1024 ** 3
const DAY = 24 * 60 * 60_000
const NOW = Date.UTC(2026, 11, 28, 12)
const S = '\u00a0'

const FACTS: DiagnosisFacts = {
  displays: [{ id: 'a', name: 'Monitor X', width: 2560, height: 1440, hz: 144, bestHz: 144, dynamic: false }],
  memory: { modules: [1, 2].map((n) => ({ bytes: 8 * GB, declared: 3200, running: 3200, place: `DIMM ${n}` })), slots: 4 },
  systemDisk: { id: 'dysk:0', name: 'Dysk X', spins: false },
  powerMode: 'zrownowazony',
  savingPlan: false,
  onBattery: false,
  bios: { date: '2023-05-14', version: '1.40' },
  batteries: [],
  zones: [{ name: 'tz', percent: 100, heat: false, power: false }],
  cards: null,
  gaps: []
}
const full = (days: number, kind: BootRow['kind'] = 'pelny'): BootRow => ({ at: NOW - days * DAY, ms: null, mainMs: null, kind })
const FRESH = { rows: [full(1)], error: null }
const at = (facts: Partial<DiagnosisFacts>, id: string, boots: { rows: BootRow[] | null; error: string | null } = FRESH): Finding => {
  const f = findings({ ...FACTS, ...facts }, boots, NOW).find((x) => x.id === id)
  if (!f) throw new Error(`nie ma ${id}`)
  return f
}
const display = (hz: number | null, bestHz: number | null, dynamic = false): Finding => at({ displays: [{ id: 'a', name: null, width: 1920, height: 1080, hz, bestHz, dynamic }] }, 'ekran-a')
const memory = (...modules: [number | null, number | null][]): Partial<DiagnosisFacts> => ({ memory: { modules: modules.map(([declared, running]) => ({ bytes: 8 * GB, declared, running, place: null })), slots: 4 } })

describe('hamulce', () => {
  it('a healthy computer: everything measured is „w normie”, the BIOS is only a date', () => {
    const all = findings(FACTS, FRESH, NOW)
    expect(all.filter((f) => f.state === 'norma').map((f) => f.id)).toEqual(['dysk', 'ekran-a', 'pamiec', 'kosci', 'zasilanie', 'restart'])
    // Nothing proves that the processor is not held back.
    expect(all.find((f) => f.id === 'temperatura')?.state).toBe('fakt')
    expect(all.at(-1)).toMatchObject({ id: 'bios', state: 'fakt', title: 'BIOS z 14.05.2023 (wersja 1.40)' })
  })

  it('without an answer each is „nie wiadomo”, never a fault', () => {
    const none: DiagnosisFacts = { displays: null, memory: null, systemDisk: null, powerMode: null, savingPlan: null, onBattery: null, bios: null, batteries: null, zones: null, cards: null, gaps: [] }
    const all = findings(none, { rows: null, error: 'Nie ma pomocnika.' }, NOW)
    expect(all.map((f) => f.state)).toEqual(all.map(() => 'nieznane'))
    expect(all.find((f) => f.id === 'restart')?.meaning).toBe('Nie ma pomocnika.')
    expect(diagnosisTodos({ facts: none, troubles: null, disks: null, now: NOW })).toEqual([])
  })

  it('what needs a look comes first', () => {
    const all = findings({ ...FACTS, powerMode: null, systemDisk: { id: 'dysk:0', name: 'Dysk X', spins: true } }, FRESH, NOW)
    expect(all.slice(0, 2).map((f) => f.id)).toEqual(['dysk', 'zasilanie'])
  })

  it('monitor: below what it can do, the same frequency written in two ways, dynamic, unknown', () => {
    expect(display(60, 144)).toMatchObject({ state: 'uwaga', title: `Monitor: 60${S}Hz, a może 144${S}Hz`, settings: 'ekran' })
    expect(display(59, 60).state).toBe('norma')
    expect(display(143, 144).state).toBe('norma')
    expect(display(60, 144, true).state).toBe('norma')
    expect(display(null, 144).state).toBe('nieznane')
    // The battery is spoken of only where there is one.
    expect(display(60, 144).change).not.toContain('baterii')
  })

  it('memory: slower than it says, two different measures, not all known, one module', () => {
    expect(at(memory([3200, 2133], [3200, 2133]), 'pamiec')).toMatchObject({ state: 'uwaga', title: `Pamięć działa na 2133${S}MT/s, a deklaruje 3200${S}MT/s` })
    expect(at(memory([3200, 1600]), 'pamiec').state).toBe('nieznane')
    expect(at(memory([3200, 3200], [3200, null]), 'pamiec').state).toBe('nieznane')
    // The board rounds: 2667 and 2666 are one speed.
    expect(at(memory([2667, 2666]), 'pamiec').state).toBe('norma')
    // Above the basic speed: not „as much as it says”, and the profile is on.
    const fast = at(memory([2133, 3200], [2133, 3200]), 'pamiec')
    expect(fast).toMatchObject({ state: 'norma', title: `Pamięć działa na 3200${S}MT/s, szybciej niż podstawowe 2133${S}MT/s`, change: null })
    expect(fast.meaning).toContain('włączony')
    expect(fast.meaning).not.toContain('wyłączony')
    expect(at(memory([1600, 3200]), 'pamiec').state).toBe('nieznane')
    expect(findings({ ...FACTS, memory: { modules: [], slots: null } }, FRESH, NOW).filter((f) => f.id === 'pamiec' || f.id === 'kosci')).toMatchObject([{ id: 'pamiec', state: 'nieznane' }])
    // One place for one module: nothing to check and nothing to buy.
    expect(at({ memory: { modules: memory([3200, 3200]).memory!.modules, slots: 1 } }, 'kosci')).toMatchObject({ state: 'fakt', change: null })
    expect(at(memory([3200, 3200]), 'kosci')).toMatchObject({ state: 'uwaga', title: expect.stringContaining('jedna kość') as unknown })
    expect(at(memory([3200, 3200], [3200, 3200]), 'kosci').state).toBe('norma')
  })

  it('power mode: saving on mains is a brake, on the battery it is what it is for', () => {
    expect(at({ powerMode: 'oszczedny' }, 'zasilanie')).toMatchObject({ state: 'uwaga', settings: 'zasilanie' })
    expect(at({ powerMode: 'oszczedny', onBattery: true }, 'zasilanie').state).toBe('fakt')
    expect(at({ powerMode: 'wydajny' }, 'zasilanie').state).toBe('norma')
    // Nobody knows where the power comes from: then it is not said to come from the mains.
    const unsure = at({ powerMode: 'oszczedny', onBattery: null }, 'zasilanie')
    expect(unsure.state).toBe('fakt')
    expect(unsure.meaning).toContain('Nie wiadomo, czy komputer działa teraz z baterii')
    expect(at({ powerMode: 'oszczedzanie-baterii' }, 'zasilanie').change).toBe('Wyłącz je w Ustawieniach.')
  })

  it('power plan: the older switch may save while the mode is balanced', () => {
    expect(at({ savingPlan: true }, 'zasilanie')).toMatchObject({ state: 'uwaga', title: 'Plan zasilania: Oszczędzanie energii' })
    expect(at({ savingPlan: true, onBattery: true }, 'zasilanie').state).toBe('fakt')
    expect(at({ savingPlan: true, powerMode: null }, 'zasilanie').state).toBe('uwaga')
    expect(at({ savingPlan: null }, 'zasilanie').meaning).not.toContain('nie ogranicza')
    // Both at once: changing one of them leaves the other brake on.
    for (const powerMode of ['oszczedny', 'oszczedzanie-baterii'] as const) {
      expect(at({ powerMode, savingPlan: true }, 'zasilanie')).toMatchObject({ state: 'uwaga', settings: 'zasilanie', change: expect.stringMatching(/w Ustawieniach\..*plan „Zrównoważony” w Panelu sterowania/) as unknown })
      expect(at({ powerMode }, 'zasilanie').change).not.toContain('Panelu')
    }
  })

  it('restart: the newest full start counts, not a quick one', () => {
    const of = (...rows: BootRow[]): Finding => at({}, 'restart', { rows, error: null })
    expect(of(full(1, 'szybki'), full(20))).toMatchObject({ state: 'uwaga', title: expect.stringContaining(`20${S}dni temu`) as unknown })
    expect(of(full(1, 'szybki'), full(3)).state).toBe('norma')
    // All the log has are quick ones: the full one was before them, nobody knows how long.
    expect(of(full(1, 'szybki'), full(30, 'szybki'))).toMatchObject({ state: 'uwaga', title: expect.stringContaining('dawniej niż') as unknown })
    expect(of(full(1, 'szybki')).state).toBe('fakt')
    expect(of({ ...full(0, 'szybki'), at: NOW - 60_000 }).title).toBe('Ostatni pełny start Windowsa: dawniej niż 28.12.2026')
    // A newer start of an unknown kind may have been the full one.
    const unsure = of(full(1, null), full(40))
    expect(unsure.state).toBe('nieznane')
    expect(unsure.meaning).toContain('27.12.2026')
    expect(of(full(1, null), full(3)).state).toBe('norma')
    expect(of(full(20), full(40, null)).state).toBe('uwaga')
    expect(of(full(1, 'szybki'), full(10, null), full(20, 'szybki')).state).toBe('nieznane')
    // One before all the quick ones changes nothing: the full one was before them too.
    expect(of(full(1, 'szybki'), full(20, 'szybki'), full(60, null))).toMatchObject({ state: 'uwaga', title: `Ostatni pełny start Windowsa: dawniej niż 20${S}dni temu` })
    const recent = of(full(1, 'szybki'), full(30, null))
    expect(recent.state).toBe('fakt')
    expect(recent.meaning).not.toContain('nie ma już')
    expect(of(full(1, null)).state).toBe('nieznane')
    expect(of().state).toBe('nieznane')
  })

  it('heat: only what is held back now, and no data is no verdict', () => {
    const zone = (o: Partial<{ percent: number; heat: boolean; power: boolean }>): Partial<DiagnosisFacts> => ({ zones: [{ name: 'tz', percent: 100, heat: false, power: false, ...o }], cards: null })
    expect(at(zone({ percent: 60, heat: true }), 'temperatura').state).toBe('uwaga')
    expect(at(zone({ power: true }), 'temperatura').state).toBe('fakt')
    expect(at(zone({ percent: 90 }), 'temperatura').state).toBe('fakt')
    expect(at({ zones: [], cards: null }, 'temperatura').state).toBe('nieznane')
    const card = (o: Partial<{ heat: boolean; power: boolean; slowed: boolean; idle: boolean }>): Finding => at({ zones: null, cards: [{ name: 'Karta X', heat: false, power: false, slowed: false, idle: false, ...o }] }, 'temperatura')
    expect(card({ heat: true }).title).toContain('Karta X')
    // Without the reason nobody may say it was not the heat.
    expect(card({ slowed: true })).toMatchObject({ state: 'fakt', title: 'Karta mocno teraz zwolniła: Karta X' })
    expect(card({ slowed: true }).meaning).toContain('nie wiadomo')
    // The driver itself says that nothing holds a working card back; an idle one proves nothing.
    expect(card({}).state).toBe('norma')
    expect(card({ idle: true }).state).toBe('fakt')
    expect(card({ power: true }).meaning).not.toContain('niczego nie spowalniała')
  })

  it('heat: a zone that is not held back does not speak for the processor', () => {
    const quiet = at({ zones: [{ name: 'tz', percent: 100, heat: false, power: false }], cards: null }, 'temperatura')
    expect(quiet).toMatchObject({ state: 'fakt', title: 'Windows nie ogranicza teraz szybkości z powodu temperatury' })
    expect(quiet.meaning).toContain('Czy procesor zwalnia sam, Windows nie podaje')
    const held = at({ zones: [{ name: 'tz', percent: 100, heat: false, power: false }, { name: 'tz2', percent: 0, heat: false, power: false }], cards: null }, 'temperatura')
    expect(held.title).not.toContain('trochę')
    expect(held.meaning).toContain('0%')
  })
})

const delay = (o: Partial<DelayRow>): DelayRow => ({ at: NOW, phase: 'start', kind: 'program', name: 'Gra', path: 'C:\\Gry\\gra.exe', totalMs: 5000, extraMs: 3000, ...o })
describe('delays', () => {
  it('one file is one culprit, the longest delay first, each phase apart', () => {
    const rows = [delay({}), delay({ at: NOW - DAY, path: 'c:\\gry\\GRA.EXE', name: 'Gra 2', extraMs: 9000 }), delay({ name: 'Inny', path: 'C:\\inny.exe', extraMs: 4000 }), delay({ phase: 'zamykanie' })]
    expect(delayGroups(rows, 'start')).toMatchObject([{ name: 'Gra', count: 2, mostMs: 9000, last: NOW }, { name: 'Inny', count: 1 }])
    expect(delayGroups(rows, 'zamykanie')).toHaveLength(1)
    expect(delayGroups([delay({ extraMs: null })], 'start')[0]!.mostMs).toBeNull()
  })

  it('one driver of two devices is two culprits, each with its own time', () => {
    const usb = (device: string, extraMs: number) => delay({ phase: 'wybudzanie', kind: 'sterownik', path: 'C:\\Windows\\System32\\drivers\\usbccgp.sys', name: `Sterownik USB (${device})`, extraMs })
    expect(delayGroups([usb('Klawiatura', 40), usb('Drukarka', 9000), usb('Klawiatura', 60)], 'wybudzanie').map((g) => [g.name, g.mostMs, g.count])).toEqual([
      ['Sterownik USB (Drukarka)', 9000, 1],
      ['Sterownik USB (Klawiatura)', 60, 2]
    ])
  })

  it('belongs to one start when it lies within three minutes of it', () => {
    const rows = [delay({ extraMs: 1000 }), delay({ name: 'Dłuższy', at: NOW + 60_000, extraMs: 8000 }), delay({ at: NOW - DAY }), delay({ phase: 'zamykanie' })]
    expect(blamedFor(rows, NOW).map((r) => r.name)).toEqual(['Dłuższy', 'Gra'])
  })
})

const crash = (program: string, module: string | null, days = 1): TroubleRow => ({ at: NOW - days * DAY, kind: 'awaria', program, path: null, module })
describe('crashes', () => {
  it('are grouped by program, with the file they happened in and without a verdict', () => {
    const groups = crashGroups([crash('Gra.exe', 'karta.dll'), crash('gra.EXE', 'KARTA.dll', 2), crash('Gra.exe', 'gra.exe', 3), { at: NOW, kind: 'zawieszenie', program: 'Gra.exe', path: 'C:\\gra.exe' }, crash('Inna.exe', null)])
    expect(groups).toHaveLength(2)
    expect(groups[0]).toMatchObject({ program: 'Gra.exe', crashes: 3, hangs: 1, path: 'C:\\gra.exe', last: NOW })
    expect(crashWords(groups[0]!)).toBe(`Zamknął się nagle 3${S}razy, w tym 2${S}razy błąd był w pliku „karta.dll”. Przestał odpowiadać raz.`)
    expect(crashWords(groups[1]!)).toBe('Zamknął się nagle raz.')
    expect(groups.map(crashWords).join(' ')).not.toMatch(/win(ny|a|ien)/)
  })

  it('the same name in two folders is two programs, a new version of one is still one', () => {
    const from = (path: string | null, program = 'setup.exe'): TroubleRow => ({ at: NOW, kind: 'awaria', program, path, module: null })
    expect(crashGroups([from('C:\\A\\setup.exe'), from('D:\\B\\setup.exe'), from('c:\\a\\SETUP.exe'), from(null)]).map((g) => [g.path, g.crashes])).toEqual([
      ['C:\\A\\setup.exe', 2],
      ['D:\\B\\setup.exe', 1],
      [null, 1]
    ])
    expect(crashGroups([from('C:\\Czat\\app-1.0.9001\\czat.exe', 'czat.exe'), from('C:\\Czat\\app-1.0.9002\\czat.exe', 'czat.exe')])).toHaveLength(1)
  })

  it('a name that hides or turns its letters is written out', () => {
    const turned = 'gra\u202Eexe.scr'
    const texts = [crashWords(crashGroups([crash('a.exe', turned)])[0]!), ...troubleLines([{ at: NOW, kind: 'pamiec', programs: [{ name: turned, bytes: null }] }, { at: NOW, kind: 'karta', driver: turned }]).map((l) => l.detail), ...diskEvents([{ at: NOW, kind: 'dysk', what: 'reset', disk: null, driver: turned }], new Map()).map((l) => l.detail)]
    expect(texts).toHaveLength(4)
    for (const t of texts) {
      expect(t).toContain('gra[U+202E]exe.scr')
      expect(t).not.toContain('\u202E')
    }
  })

  it('without crashes the hardware is praised only when no disk complained', () => {
    const t = (rows: TroubleRow[], gaps: string[] = []): Troubles => ({ rows, since: NOW, partial: [], gaps })
    expect(quietWords(t([]))).toBe('Żaden program się nie zawiesił ani nie zamknął nagle, a sprzęt nie zgłosił błędów.')
    const disk = quietWords(t([{ at: NOW, kind: 'dysk', what: 'powtorka', disk: 1, driver: 'disk' }]))
    expect(disk).toContain('Dyski w czasie')
    expect(disk).not.toContain('nie zgłosił błędów')
    expect(quietWords(t([crash('a.exe', null)]))).toBeNull()
    expect(quietWords(t([], ['Nie udało się.']))).toBeNull()
  })

  it('a source with more events than were read says at least how many and since when', () => {
    const flood: TroubleRow[] = Array.from({ length: 500 }, (_, i) => ({ at: NOW - i * 1000, kind: 'sprzet', fixed: true }))
    const partial: Troubles['partial'] = [{ id: 'sprzet-naprawiony', since: NOW - 499_000 }]
    const [line] = troubleLines(flood, partial)
    expect(line!.title).toBe(`Sprzęt sam naprawił błąd: co najmniej 500${S}razy`)
    expect(line!.detail).toMatch(/ Policzone od 28\.12\.2026,\s\d\d:\d\d; wcześniejsze zapisy mogły zostać pominięte\.$/)
    expect(troubleLines(flood)[0]!.detail).not.toContain('Policzone')
    expect(partialWords([{ id: 'awaria', since: NOW - DAY }])).toEqual([expect.stringMatching(/^Awarie programów są policzone od 27\.12\.2026,\s\d\d:\d\d; wcześniejsze zapisy mogły zostać pominięte\.$/)])
    expect(partialWords(partial)).toEqual([])
  })

  it('a source cut by the time is not said to have more', () => {
    // One blue screen came before the log fell silent.
    const rows: TroubleRow[] = [{ at: NOW, kind: 'wylaczenie', stopCode: 0x9f, button: false, sleeping: false }, { at: NOW, kind: 'dysk', what: 'reset', disk: null, driver: 'stornvme' }, { at: NOW, kind: 'dysk', what: 'powtorka', disk: 1, driver: 'disk' }]
    const partial: Troubles['partial'] = (['wylaczenie', 'reset', 'powtorka'] as const).map((id) => ({ id, since: NOW }))
    const lines = [...troubleLines(rows, partial), ...diskEvents(rows, new Map(), partial)]
    expect(lines.map((l) => l.id)).toEqual(['niebieski', 'reset', 'powtorka-1'])
    for (const l of lines) {
      expect(l.title).toMatch(/: co najmniej raz$/)
      expect(l.detail).toMatch(/ Policzone od 28\.12\.2026,\s\d\d:\d\d; wcześniejsze zapisy mogły zostać pominięte\.$/)
      expect(l.detail).not.toContain('więcej')
    }
    expect(diagnosisTodos({ facts: null, troubles: { rows, since: 0, partial, gaps: [] }, disks: null, now: NOW }).map((t) => [t.title, t.detail])).toEqual(expect.arrayContaining(lines.map((l) => [l.title, l.detail])))
  })

  it('the computer: only an error of Windows itself is a blue screen', () => {
    const end = (stopCode: number | null, button: boolean | null = false): TroubleRow => ({ at: NOW, kind: 'wylaczenie', stopCode, button, sleeping: false })
    const lines = troubleLines([end(0x9f), end(0), end(null, true)])
    expect(lines.map((l) => [l.id, l.serious])).toEqual([
      ['niebieski', true],
      ['wylaczenia', false]
    ])
    expect(lines[0]!.detail).toContain('0x9F')
    expect(lines[1]!.detail).toContain('nie wie dlaczego')
    expect(lines[1]!.detail).toContain('przycisk zasilania')
  })

  it('memory names what took most, and what the hardware mended itself is not serious', () => {
    const lines = troubleLines([
      { at: NOW, kind: 'pamiec', programs: [{ name: 'gra.exe', bytes: 9 * GB }, { name: 'inna.exe', bytes: null }] },
      { at: NOW, kind: 'sprzet', fixed: true },
      { at: NOW, kind: 'karta', driver: null }
    ])
    expect(lines.map((l) => [l.id, l.serious])).toEqual([
      ['karta', false],
      ['sprzet-naprawiony', false],
      ['pamiec', true]
    ])
    // The event says that memory was running out, not that it ran out.
    expect(lines[2]!.title).toBe('Kończyła się pamięć: raz')
    expect(lines[2]!.detail).toContain('gra.exe (9,0')
    expect(troubleLines([])).toEqual([])
  })

  it('says since when, also when the log is shorter than a month', () => {
    expect(sinceWords(NOW - 30 * DAY, NOW)).toBe(`z ostatnich 30${S}dni`)
    expect(sinceWords(NOW - 5 * DAY, NOW)).toContain('23.12.2026')
  })
})

const NONE: DiskNumbers = { used: null, spare: null, errors: null, written: null, moved: null, waiting: null, lost: null }
const disk = (now: Partial<DiskNumbers>, before: Partial<DiskNumbers>[] | null): DiskTrend => ({ id: 'dysk:1', name: 'Dysk X', health: 'dobry', detail: '', now: { ...NONE, ...now }, noHistory: before ? null : 'bez-numeru', before: before && before.map((b, i) => ({ ...NONE, ...b, at: NOW - (before.length - i) * DAY })) })
describe('disks over time', () => {
  it('compares with the oldest opening when there is no month yet and warns only of growing errors', () => {
    expect(diskGrowth(disk({ moved: 8 }, [{ moved: 0 }, { moved: 4 }]), NOW)).toBe('przybyło uszkodzonych miejsc: było 0, jest 8 (od 26.12.2026)')
    expect(diskGrowth(disk({ moved: 8 }, [{ moved: 8 }]), NOW)).toBeNull()
    expect(diskGrowth(disk({ used: 9, written: 5e12 }, [{ used: 3, written: 1e12 }]), NOW)).toBeNull()
    expect(diskLines(disk({ used: 9 }, [{ used: 3 }]), NOW)).toEqual([{ id: 'used', name: 'Zużycie według producenta', now: '9%', earlier: { at: NOW - DAY, value: '3%' }, worse: false }])
  })

  it('without an earlier opening or a serial number there is nothing to compare', () => {
    expect(diskLines(disk({ moved: 8 }, []), NOW)[0]).toMatchObject({ earlier: null, worse: false })
    expect(diskGrowth(disk({ moved: 8 }, null), NOW)).toBeNull()
    expect(diskLines(disk({}, []), NOW)).toEqual([])
    // An older entry without this counter does not pass for zero.
    expect(diskLines(disk({ moved: 8 }, [{}, { moved: 8 }]), NOW)[0]!.earlier?.at).toBe(NOW - DAY)
  })

  const days = (now: Partial<DiskNumbers>, ...before: [number, Partial<DiskNumbers>][]): DiskTrend => ({ ...disk(now, []), before: before.map(([ago, n]) => ({ ...NONE, ...n, at: NOW - ago * DAY })) })
  it('what has stood still for a month is not getting worse', () => {
    const still = days({ moved: 8 }, [400, { moved: 0 }], ...[300, 200, 100, 29, 15, 1].map((ago): [number, Partial<DiskNumbers>] => [ago, { moved: 8 }]))
    expect(diskGrowth(still, NOW)).toBeNull()
    expect(diagnosisTodos({ facts: null, troubles: null, disks: [still], now: NOW })).toEqual([])
    expect(diskGrowth(days({ moved: 9 }, [400, { moved: 0 }], [31, { moved: 8 }], [29, { moved: 8 }]), NOW)).toBe('przybyło uszkodzonych miejsc: było 8, jest 9 (od 27.11.2026)')
  })

  it('what grew while the program was not opened for over a month is told, on that day and the next ones', () => {
    const told = 'przybyło uszkodzonych miejsc: było 0, jest 50 (od 22.11.2026)'
    expect(diskGrowth(days({ moved: 50 }, [36, { moved: 0 }]), NOW)).toBe(told)
    expect(diskGrowth(days({ moved: 50 }, [36, { moved: 0 }], [1, { moved: 50 }]), NOW)).toBe(told)
    // One more every 31 days.
    expect(diskGrowth(days({ moved: 3 }, [62, { moved: 1 }], [31, { moved: 2 }]), NOW)).toContain('było 2, jest 3')
    // The last of the older ones counts, not the oldest.
    expect(diskLines(days({ moved: 8, spare: 90 }, [90, { moved: 0, spare: 100 }], [60, { moved: 1 }]), NOW).map((l) => [l.id, l.earlier?.value, l.worse])).toEqual([
      ['moved', '1', true],
      ['spare', '100%', true]
    ])
    expect(diskLines(days({ waiting: 0 }, [60, { waiting: 5 }]), NOW)[0]).toMatchObject({ earlier: { value: '5' }, worse: false })
  })

  it('a day on which the clock stood years back is not taken for the beginning', () => {
    // In the order they were written down in.
    const odd = days({ moved: 8, used: 9 }, [5, { moved: 0, used: 3 }], [4000, { moved: 0, used: 3 }])
    expect(diskLines(odd, NOW).map((l) => [l.id, l.earlier?.at])).toEqual([['moved', NOW - 5 * DAY], ['used', NOW - 5 * DAY]])
  })

  it('a counter that went down begins the comparison anew', () => {
    expect(diskGrowth(days({ waiting: 8 }, [20, { waiting: 8 }], [10, { waiting: 0 }], [1, { waiting: 0 }]), NOW)).toBe('przybyło miejsc, których dysk nie może odczytać: było 0, jest 8 (od 18.12.2026)')
    expect(diskGrowth(days({ waiting: 3 }, [20, { waiting: 0 }], [10, { waiting: 8 }]), NOW)).toBeNull()
    expect(diskGrowth(days({ waiting: 5 }, [20, { waiting: 0 }], [10, { waiting: 8 }], [5, { waiting: 3 }]), NOW)).toContain('było 3, jest 5')
    // The one place that went away is no comfort for the spare cells: these only wear.
    expect(diskLines(days({ spare: 90 }, [20, { spare: 100 }]), NOW)[0]!.worse).toBe(true)
  })

  it('wear and written data are told over the whole history', () => {
    expect(diskLines(days({ used: 9, written: 5e12 }, [400, { used: 3, written: 1e12 }], [5, { used: 9, written: 4e12 }]), NOW).map((l) => [l.earlier?.at, l.worse])).toEqual([[NOW - 400 * DAY, false], [NOW - 400 * DAY, false]])
  })

  it('says why there is nothing to compare with', () => {
    expect(noHistoryWords('bez-numeru')).toContain('nie ma numeru seryjnego')
    expect(noHistoryWords('cisza')).toContain('nie odpowiedział')
    expect(noHistoryWords('cisza')).not.toContain('nie ma numeru')
    expect(noHistoryWords('pomocnik')).toContain('nowszy pomocnik')
  })

  it('resets and repeated reads: which disk only when the log says it', () => {
    const reset: TroubleRow = { at: NOW, kind: 'dysk', what: 'reset', disk: null, driver: 'stornvme' }
    const again: TroubleRow = { at: NOW, kind: 'dysk', what: 'powtorka', disk: 1, driver: 'disk' }
    const lines = diskEvents([reset, reset, again], new Map([['dysk:1', 'Dysk X']]))
    expect(lines.map((l) => l.id)).toEqual(['reset', 'powtorka-1'])
    expect(lines[0]!.detail).toContain('nie mówi, który')
    expect(lines[1]!.detail).toContain('dziś „Dysk X”')
  })
})

describe('the battery', () => {
  const battery = { name: 'BAT', maker: null, designed: 50_000, full: 40_000, milliwattHours: true, cycles: 312 }
  it('says how much of the new one is left, and unknown stays unknown', () => {
    expect(batteryWords(battery)).toEqual({ title: 'BAT', lines: [`Pełna mieści dziś 40,0${S}Wh, a nowa mieściła 50,0${S}Wh, czyli 80% tego, co na początku.`, 'Liczba pełnych ładowań: 312.'] })
    expect(batteryWords({ ...battery, milliwattHours: false }).lines[0]).toBe('Pełna mieści dziś 80% tego, co nowa.')
    const unknown = batteryWords({ ...battery, full: null, cycles: null }).lines
    expect(unknown.every((l) => l.includes('nie wiadomo'))).toBe(true)
  })
})

describe('„Do zrobienia”', () => {
  const troubles = (rows: TroubleRow[]) => ({ rows, since: NOW - 30 * DAY, partial: [], gaps: [] })
  it('gets only the serious and the one-click things', () => {
    const items = diagnosisTodos({
      facts: { ...FACTS, ...memory([3200, 2133]), systemDisk: { id: 'dysk:0', name: 'Dysk X', spins: true }, displays: [{ ...FACTS.displays![0]!, hz: 60 }] },
      troubles: troubles([crash('Gra.exe', null), { at: NOW, kind: 'dysk', what: 'powtorka', disk: 1, driver: 'disk' }, { at: NOW, kind: 'karta', driver: null }]),
      disks: [disk({ moved: 8 }, [{ moved: 0 }])],
      now: NOW
    })
    expect(items.map((i) => i.id)).toEqual(['dysk-rosnie-dysk:1', 'klopot-powtorka-1', 'hamulec-ekran-a'])
    const turned = { ...disk({ moved: 8 }, [{ moved: 0 }]), name: 'Dysk\u202EX' }
    expect(diagnosisTodos({ facts: null, troubles: null, disks: [turned], now: NOW })[0]!.title).toBe('Dysk[U+202E]X: stan się pogarsza')
    expect(items.every((i) => i.page === 'slow' && i.open?.tab === 'diagnosis' && i.seconds === null && i.bytes === null)).toBe(true)
  })

  it('a healthy computer has nothing to do', () => {
    expect(diagnosisTodos({ facts: FACTS, troubles: troubles([]), disks: [disk({ moved: 0 }, [{ moved: 0 }])], now: NOW })).toEqual([])
  })
})
