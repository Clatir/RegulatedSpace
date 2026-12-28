import { describe, expect, it } from 'vitest'
import { impactWords, slowTodos, uncheckedWords } from '@shared/slowTodo'
import type { BootRow, SensorRow, StartupEntry, StartupImpactRow } from '@shared/slow'

const MB = 1024 ** 2
const boot = (ms: number | null, at = Date.UTC(2026, 11, 27, 12), kind: BootRow['kind'] = 'pelny'): BootRow => ({ at, ms, mainMs: null, kind })
const entry = (name: string, extra: Partial<StartupEntry> = {}): StartupEntry => ({
  id: `run-user:${name}`,
  name,
  program: `C:\\Program Files\\${name}\\${name}.exe`,
  publisher: null,
  protected: null,
  changeId: null,
  source: 'run-user',
  command: name,
  enabled: true,
  delayMinutes: null,
  gone: false,
  ...extra
})
const cost = (name: string, cpuMs: number, diskBytes = MB): StartupImpactRow => ({ program: `c:\\program files\\${name}\\${name}.EXE`, cpuMs, diskBytes })
const nothing = { boots: [], impact: [], startup: [], sensors: [] }

describe('slowTodos', () => {
  it('says nothing without a measurement', () => {
    expect(slowTodos({ ...nothing, startup: [entry('Gra')] })).toEqual([])
    expect(slowTodos({ ...nothing, boots: [boot(null)] })).toEqual([])
  })

  it('gives the seconds of the newest measured start only, never of an older one', () => {
    expect(slowTodos({ ...nothing, boots: [boot(81_400)] })).toMatchObject([{ group: 'szybkosc', seconds: 81, bytes: null, page: 'slow', title: 'Start Windowsa trwał 1\u00a0min 21\u00a0s', open: { tab: 'startup' } }])
    expect(slowTodos({ ...nothing, boots: [boot(null, Date.UTC(2026, 11, 28)), boot(200_000, Date.UTC(2026, 11, 1))] })).toEqual([])
    // Under a minute is not something to do.
    expect(slowTodos({ ...nothing, boots: [boot(45_000)] })).toEqual([])
  })

  it('names the programs that cost most at the start, without promising seconds', () => {
    const items = slowTodos({
      ...nothing,
      startup: [entry('Mała'), entry('Średnia'), entry('Duża'), entry('Czwarta'), entry('Dysk')],
      impact: [cost('Mała', 200), cost('Średnia', 2000), cost('Duża', 6200, 310 * MB), cost('Czwarta', 1500), cost('Dysk', 100, 200 * MB)]
    })
    expect(items.map((i) => i.title)).toEqual(['Duża rusza razem z Windowsem', 'Średnia rusza razem z Windowsem', 'Czwarta rusza razem z Windowsem'])
    expect(items.every((i) => i.seconds === null && i.bytes === null)).toBe(true)
    expect(items[0]!.detail).toContain('procesor 6,2\u00a0s, dysk 310\u00a0MB')
    expect(items[0]!.open).toEqual({ tab: 'startup', entry: 'run-user:Duża' })
  })

  it('leaves out what is already off, delayed, protected or not measured', () => {
    const items = slowTodos({
      ...nothing,
      startup: [entry('Wyłączona', { enabled: false }), entry('Chroniona', { protected: { id: 'onedrive', warning: 'Uwaga.' } }), entry('Bezpliku', { program: null }), entry('Zasady', { source: 'policy-machine' })],
      impact: [cost('Wyłączona', 9000), cost('Chroniona', 9000), cost('Zasady', 9000)]
    })
    expect(items).toEqual([])
  })

  it('puts a disk that complains first', () => {
    const sensor = (id: string, health: SensorRow['health']): SensorRow => ({ id, kind: 'dysk', name: `Dysk ${id}`, celsius: null, health, detail: 'Trzy sektory.' })
    const items = slowTodos({ ...nothing, boots: [boot(90_000)], sensors: [sensor('a', 'dobry'), sensor('b', 'uwaga'), sensor('c', null), sensor('d', 'zly')] })
    expect(items.map((i) => i.title)).toEqual(['Dysk d zgłasza błąd', 'Dysk b wymaga uwagi', 'Start Windowsa trwał 1\u00a0min 30\u00a0s'])
    expect(items[0]!.open).toEqual({ tab: 'sensors' })
  })
})

describe('impactWords', () => {
  it('is „nie zmierzono” without a row', () => {
    expect(impactWords(undefined)).toBe('nie zmierzono')
    expect(impactWords(cost('x', 90, 3 * MB))).toBe('procesor 0,1\u00a0s, dysk 3,0\u00a0MB')
  })
})

describe('what was not checked', () => {
  const ok = <T,>(value: T) => ({ ok: true as const, value })
  const no = (error: string) => ({ ok: false as const, error })
  const disk = (health: 'dobry' | null) => ({ id: 'dysk:0', kind: 'dysk' as const, name: 'Dysk', celsius: null, health, detail: '' })
  it('is named with its reason, and nothing is said when all was read', () => {
    expect(uncheckedWords({ boots: ok([]), impact: ok([]), startup: ok([]), sensors: ok([disk('dobry')]), facts: ok({}), troubles: ok({}) })).toBeNull()
    expect(uncheckedWords({ boots: no('Nie ma pomocnika.'), impact: ok([]), startup: ok([]), sensors: ok([disk(null)]), facts: ok({}), troubles: ok({}) })).toBe('Nie udało się sprawdzić: stan dysków, czas startu Windowsa. Nie ma pomocnika.')
    expect(uncheckedWords({ boots: ok([]), impact: ok([]), startup: no('Rejestr nie odpowiada.'), sensors: ok([]), facts: ok({}), troubles: ok({}) })).toBe('Nie udało się sprawdzić: programy, które ruszają z Windowsem. Rejestr nie odpowiada.')
    expect(uncheckedWords({ boots: ok([]), impact: ok([]), startup: ok([]), sensors: ok([]), facts: ok({}), troubles: no('Dziennik jest zajęty.') })).toBe('Nie udało się sprawdzić: awarie z dziennika Windowsa. Dziennik jest zajęty.')
  })
})
