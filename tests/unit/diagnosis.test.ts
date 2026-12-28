import { describe, expect, it } from 'vitest'
import { batteryWords, blamedFor, crashGroups, crashWords, delayGroups, diagnosisTodos, diskEvents, diskGrowth, diskLines, findings, sinceWords, troubleLines, type DelayRow, type DiagnosisFacts, type DiskNumbers, type DiskTrend, type Finding, type TroubleRow } from '@shared/diagnosis'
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
    expect(all.filter((f) => f.state === 'norma').map((f) => f.id)).toEqual(['dysk', 'ekran-a', 'pamiec', 'kosci', 'zasilanie', 'temperatura', 'restart'])
    expect(all.at(-1)).toMatchObject({ id: 'bios', state: 'fakt', title: 'BIOS z 14.05.2023 (wersja 1.40)' })
  })

  it('without an answer each is „nie wiadomo”, never a fault', () => {
    const none: DiagnosisFacts = { displays: null, memory: null, systemDisk: null, powerMode: null, onBattery: null, bios: null, batteries: null, zones: null, cards: null, gaps: [] }
    const all = findings(none, { rows: null, error: 'Nie ma pomocnika.' }, NOW)
    expect(all.map((f) => f.state)).toEqual(all.map(() => 'nieznane'))
    expect(all.find((f) => f.id === 'restart')?.meaning).toBe('Nie ma pomocnika.')
    expect(diagnosisTodos({ facts: none, troubles: null, disks: null })).toEqual([])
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
    expect(at(memory([3200, 3200]), 'kosci')).toMatchObject({ state: 'uwaga', title: expect.stringContaining('jedna kość') as unknown })
    expect(at(memory([3200, 3200], [3200, 3200]), 'kosci').state).toBe('norma')
  })

  it('power mode: saving on mains is a brake, on the battery it is what it is for', () => {
    expect(at({ powerMode: 'oszczedny' }, 'zasilanie')).toMatchObject({ state: 'uwaga', settings: 'zasilanie' })
    expect(at({ powerMode: 'oszczedny', onBattery: true }, 'zasilanie').state).toBe('fakt')
    expect(at({ powerMode: 'wydajny' }, 'zasilanie').state).toBe('norma')
  })

  it('restart: the newest full start counts, not a quick one', () => {
    const of = (...rows: BootRow[]): Finding => at({}, 'restart', { rows, error: null })
    expect(of(full(1, 'szybki'), full(20))).toMatchObject({ state: 'uwaga', title: expect.stringContaining(`20${S}dni temu`) as unknown })
    expect(of(full(1, 'szybki'), full(3)).state).toBe('norma')
    // All the log has are quick ones: the full one was before them, nobody knows how long.
    expect(of(full(1, 'szybki'), full(30, 'szybki'))).toMatchObject({ state: 'uwaga', title: expect.stringContaining('dawniej niż') as unknown })
    expect(of(full(1, 'szybki')).state).toBe('fakt')
    expect(of(full(1, null)).state).toBe('nieznane')
    expect(of().state).toBe('nieznane')
  })

  it('heat: only what is held back now, and no data is no verdict', () => {
    const zone = (o: Partial<{ percent: number; heat: boolean; power: boolean }>): Partial<DiagnosisFacts> => ({ zones: [{ name: 'tz', percent: 100, heat: false, power: false, ...o }], cards: null })
    expect(at(zone({ percent: 60, heat: true }), 'temperatura').state).toBe('uwaga')
    expect(at(zone({ power: true }), 'temperatura').state).toBe('fakt')
    expect(at(zone({ percent: 90 }), 'temperatura').state).toBe('fakt')
    expect(at({ zones: [], cards: null }, 'temperatura').state).toBe('nieznane')
    expect(at({ zones: null, cards: [{ name: 'Karta X', heat: true, power: false, idle: false }] }, 'temperatura').title).toContain('Karta X')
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
    expect(lines[2]!.detail).toContain('gra.exe (9,0')
    expect(troubleLines([])).toEqual([])
  })

  it('says since when, also when the log is shorter than a month', () => {
    expect(sinceWords(NOW - 30 * DAY, NOW)).toBe(`z ostatnich 30${S}dni`)
    expect(sinceWords(NOW - 5 * DAY, NOW)).toContain('23.12.2026')
  })
})

const NONE: DiskNumbers = { used: null, spare: null, errors: null, written: null, moved: null, waiting: null, lost: null }
const disk = (now: Partial<DiskNumbers>, before: Partial<DiskNumbers>[] | null): DiskTrend => ({ id: 'dysk:1', name: 'Dysk X', health: 'dobry', detail: '', now: { ...NONE, ...now }, before: before && before.map((b, i) => ({ ...NONE, ...b, at: NOW - (before.length - i) * DAY })) })
describe('disks over time', () => {
  it('compares with the oldest saved opening and warns only of growing errors', () => {
    expect(diskGrowth(disk({ moved: 8 }, [{ moved: 0 }, { moved: 4 }]))).toBe('przybyło uszkodzonych miejsc: było 0, jest 8 (od 26.12.2026)')
    expect(diskGrowth(disk({ moved: 8 }, [{ moved: 8 }]))).toBeNull()
    expect(diskGrowth(disk({ used: 9, written: 5e12 }, [{ used: 3, written: 1e12 }]))).toBeNull()
    expect(diskLines(disk({ used: 9 }, [{ used: 3 }]))).toEqual([{ id: 'used', name: 'Zużycie według producenta', now: '9%', earlier: { at: NOW - DAY, value: '3%' }, worse: false }])
  })

  it('without an earlier opening or a serial number there is nothing to compare', () => {
    expect(diskLines(disk({ moved: 8 }, []))[0]).toMatchObject({ earlier: null, worse: false })
    expect(diskGrowth(disk({ moved: 8 }, null))).toBeNull()
    expect(diskLines(disk({}, []))).toEqual([])
    // An older entry without this counter does not pass for zero.
    expect(diskLines(disk({ moved: 8 }, [{}, { moved: 8 }]))[0]!.earlier?.at).toBe(NOW - DAY)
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
  const troubles = (rows: TroubleRow[]) => ({ rows, since: NOW - 30 * DAY, gaps: [] })
  it('gets only the serious and the one-click things', () => {
    const items = diagnosisTodos({
      facts: { ...FACTS, ...memory([3200, 2133]), systemDisk: { id: 'dysk:0', name: 'Dysk X', spins: true }, displays: [{ ...FACTS.displays![0]!, hz: 60 }] },
      troubles: troubles([crash('Gra.exe', null), { at: NOW, kind: 'dysk', what: 'powtorka', disk: 1, driver: 'disk' }, { at: NOW, kind: 'karta', driver: null }]),
      disks: [disk({ moved: 8 }, [{ moved: 0 }])]
    })
    expect(items.map((i) => i.id)).toEqual(['dysk-rosnie-dysk:1', 'klopot-powtorka-1', 'hamulec-ekran-a'])
    expect(items.every((i) => i.page === 'slow' && i.open?.tab === 'diagnosis' && i.seconds === null && i.bytes === null)).toBe(true)
  })

  it('a healthy computer has nothing to do', () => {
    expect(diagnosisTodos({ facts: FACTS, troubles: troubles([]), disks: [disk({ moved: 0 }, [{ moved: 0 }])] })).toEqual([])
  })
})
