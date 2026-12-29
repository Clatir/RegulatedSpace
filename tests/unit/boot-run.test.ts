/** The measurement of the next start (D51): the pure parts of the helper through helper/tests/slow-cli, and what the window reads. */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BootRun, BootRunRow } from '../../src/shared/bootRun'
import { bootGroups, calmWords, groupWords, previousWords, sawWords, signInWords } from '../../src/shared/bootRunView'
import { createBootRun } from '../../src/main/slow/bootRun'
import type { HelperReply } from '../../src/shared/protocol'
// @ts-expect-error a script without types
import { PROGRAMS } from '../../scripts/helper-programs.mjs'

// CI always has the .NET SDK; a computer without it can still run the rest of the tests.
const able = !!process.env.CI || spawnSync('dotnet', ['--version']).status === 0

let dir = ''
beforeAll(() => {
  if (!able) return
  dir = mkdtempSync(join(tmpdir(), 'rs-boot-'))
  execFileSync('dotnet', ['build', resolve('helper/tests/slow-cli/slow-cli.csproj'), '-c', 'Release', '-v', 'q', '--nologo', '-o', join(dir, 'bin'), `-p:BaseIntermediateOutputPath=${join(dir, 'obj')}/`], { stdio: 'inherit' })
}, 180_000)
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
})

const one = <T>(q: Record<string, unknown>): T => JSON.parse(execFileSync('dotnet', [join(dir, 'bin', 'slow-cli.dll')], { input: `${JSON.stringify(q)}\n`, encoding: 'utf8' }).trim()) as T

describe.skipIf(!able)('zadanie pomiaru startu', () => {
  const id = '0123456789abcdef0123456789abcdef'
  const task = one.bind(null, { of: 'boot-task', id, program: 'C:\\Program Files\\Regulated & Space\\rs-agent.exe' }) as () => { name: string; xml: string }

  it('dotyczy jednego konta, działa bez podniesienia i na baterii, nie mnoży się i ma koniec', () => {
    const { name, xml } = task()
    expect(name).toBe('Pomiar startu (01234567)')
    expect(xml.match(/<UserId>S-1-5-21-1-2-3-1001<\/UserId>/g)).toHaveLength(2)
    expect(xml).toMatch(/<LogonTrigger>\s*<Enabled>true<\/Enabled>\s*<EndBoundary>2026-10-30T07:05:09Z<\/EndBoundary>\s*<UserId>/)
    expect(xml).toContain('<RunLevel>LeastPrivilege</RunLevel>')
    expect(xml).toContain('<MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>')
    expect(xml).toContain('<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>')
    expect(xml).toContain('<StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>')
    expect(xml).toContain('<DeleteExpiredTaskAfter>PT0S</DeleteExpiredTaskAfter>')
    expect(xml).toContain('<ExecutionTimeLimit>PT10M</ExecutionTimeLimit>')
    // One trigger, and no way to repeat it.
    expect(xml.match(/Trigger>/g)).toHaveLength(2)
    expect(xml).not.toContain('Repetition')
  })

  it('uruchamia tylko pomiar o swoim numerze', () => {
    const { xml } = task()
    expect(xml).toContain('<Command>C:\\Program Files\\Regulated &amp; Space\\rs-agent.exe</Command>')
    expect(xml).toContain(`<Arguments>boot-run ${id}</Arguments>`)
  })
})

describe.skipIf(!able)('co się stało z pomiarem', () => {
  const NEVER = 0x41303
  const fate = (state: number | null, result: number | null, late = false) => one<{ step: string; trouble: string | null }>({ of: 'boot-fate', state, result, late })

  it('czeka na zalogowanie albo właśnie mierzy', () => {
    expect(fate(3, NEVER)).toEqual({ step: 'Waits', trouble: null })
    expect(fate(4, 0x41301)).toEqual({ step: 'Runs', trouble: null })
    expect(fate(2, NEVER)).toEqual({ step: 'Runs', trouble: null })
    // A measurement that started just before its last day still ends in its own time.
    expect(fate(4, 0x41301, true)).toEqual({ step: 'Runs', trouble: null })
  })

  it('skończony bez wiadomości do usługi: wynik jest, więc nie ma o czym mówić', () => {
    expect(fate(3, 0)).toEqual({ step: 'Over', trouble: null })
  })

  it('każdy pomiar bez wyniku mówi, dlaczego go nie ma', () => {
    expect(fate(3, 0x41306)).toMatchObject({ step: 'Over', trouble: expect.stringContaining('urwał się przed końcem') as unknown })
    expect(fate(3, 3)).toMatchObject({ step: 'Over', trouble: expect.stringContaining('urwał się przed końcem') as unknown })
    expect(fate(3, 4)).toMatchObject({ step: 'Over', trouble: expect.stringContaining('nie udało się zapisać') as unknown })
    expect(fate(3, 5)).toMatchObject({ step: 'Over', trouble: expect.stringContaining('przerwał błąd') as unknown })
    expect(fate(1, NEVER)).toMatchObject({ step: 'Over', trouble: expect.stringContaining('wyłączone') as unknown })
    expect(fate(null, null)).toMatchObject({ step: 'Over', trouble: expect.stringContaining('zniknęło') as unknown })
    expect(fate(null, null, true)).toMatchObject({ step: 'Over', trouble: expect.stringContaining('30 dni') as unknown })
    expect(fate(3, NEVER, true)).toMatchObject({ step: 'Over', trouble: expect.stringContaining('30 dni') as unknown })
  })

  it('błąd Windowsa to nie to samo co urwany pomiar', () => {
    // ERROR_FILE_NOT_FOUND, SCHED_E_…: the program never ran.
    expect(fate(3, -2147024894).trouble).toContain('Windows nie uruchomił programu, który mierzy start (0x80070002)')
    // The program was killed by an error of its own; a sign-out closes it with a number that is negative too.
    expect(fate(3, -1073741819).trouble).toContain('przerwał błąd (0xC0000005)')
    expect(fate(3, -1073741510).trouble).toContain('urwał się przed końcem')
  })
})

describe.skipIf(!able)('zamówienie pomiaru startu', () => {
  type Said = { step: string; tasks: number; armed?: boolean; left?: boolean; trouble?: string | null; refused?: string }
  const orders = (...steps: string[]): Said[] => {
    const folder = mkdtempSync(join(dir, 'usluga-'))
    return one<{ said: Said[] }>({ of: 'boot-orders', folder, steps }).said
  }

  it('dopóki Windows nie odda starego zadania, nowe nie powstanie, a gdy je odda, nic po nim nie zostaje', () => {
    const said = orders('arm', 'cut off', 'hold', 'state', 'arm', 'disarm', 'state', 'let go', 'state', 'arm', 'disarm')
    expect(said[3]).toMatchObject({ armed: false, left: true, tasks: 1, trouble: expect.stringContaining('nie udało się usunąć') as unknown })
    expect(said[4]).toMatchObject({ tasks: 1, refused: expect.stringContaining('nie można jeszcze zamówić') as unknown })
    expect(said[5]).toMatchObject({ tasks: 1, refused: expect.stringContaining('Spróbuj jeszcze raz') as unknown })
    expect(said[6]).toMatchObject({ left: true, tasks: 1 })
    expect(said[8]).toMatchObject({ armed: false, left: false, tasks: 0, trouble: expect.stringContaining('urwał się przed końcem') as unknown })
    expect(said[9]).toMatchObject({ armed: true, tasks: 1 })
    expect(said[10]).toMatchObject({ armed: false, left: false, tasks: 0, trouble: null })
  })

  it.each(['zeros', 'bytes'])('po uszkodzonym zapisie (%s) zadanie znika, a powód jest na ekranie', (how) => {
    for (const look of ['state', 'recover']) {
      const said = orders('arm', how, look, 'state', 'arm')
      expect(said[2]).toMatchObject({ tasks: 0 })
      expect(said[3]).toMatchObject({ armed: false, left: false, tasks: 0, trouble: expect.stringContaining('nie da się odczytać') as unknown })
      expect(said[4]).toMatchObject({ armed: true, tasks: 1, trouble: null })
    }
    expect(orders('arm', how, 'disarm').at(-1)).toMatchObject({ armed: false, tasks: 0, trouble: null })
    // While Windows holds it, the damaged file is all that says something is left.
    expect(orders('arm', how, 'hold', 'disarm', 'state', 'let go', 'state').slice(3)).toMatchObject([{ tasks: 1 }, { left: true, tasks: 1 }, {}, { left: false, tasks: 0 }])
  })

  it('„Anuluj” oddaje własne zamówienie, a cudze zadanie, którego Windows nie oddał, dalej widać i da się je usunąć', () => {
    const said = orders('arm', 'stray', 'state', 'disarm', 'state', 'arm', 'disarm', 'let go', 'state', 'arm')
    expect(said[2]).toMatchObject({ armed: true, left: false, trouble: null, tasks: 2 })
    const left = { armed: false, left: true, tasks: 1, trouble: expect.stringContaining('nie udało się usunąć') as unknown }
    expect(said[3]).toMatchObject(left)
    expect(said[3]).not.toHaveProperty('refused')
    expect(said[4]).toMatchObject(left)
    expect(said[5]).toMatchObject({ tasks: 1, refused: expect.stringContaining('nie można jeszcze zamówić') as unknown })
    expect(said[6]).toMatchObject({ tasks: 1, refused: expect.stringContaining('Spróbuj jeszcze raz') as unknown })
    expect(said[8]).toMatchObject({ armed: false, left: false, trouble: null, tasks: 0 })
    expect(said[9]).toMatchObject({ armed: true, tasks: 1 })
  })

  it('powód braku wyniku nie ginie, gdy cudze zadanie na chwilę go zasłania', () => {
    const said = orders('arm', 'cut off', 'state', 'stray', 'state', 'let go', 'state')
    expect(said[4]).toMatchObject({ left: true, trouble: expect.stringContaining('nie udało się usunąć') as unknown })
    expect(said[6]).toMatchObject({ left: false, trouble: said[2]!.trouble })
  })

  it('zadanie, o którym nikt nie pamięta, znika przy starcie usługi, przy zamówieniu i przy „Anuluj”', () => {
    expect(orders('arm', 'no file', 'recover').at(-1)).toMatchObject({ tasks: 0 })
    expect(orders('arm', 'no file', 'arm').at(-1)).toMatchObject({ armed: true, tasks: 1 })
    expect(orders('arm', 'no file', 'disarm').at(-1)).toMatchObject({ armed: false, tasks: 0 })
    expect(orders('arm', 'no file', 'hold', 'arm').at(-1)).toMatchObject({ tasks: 1, refused: expect.stringContaining('nie można jeszcze zamówić') as unknown })
    // One that waits is not taken for one.
    expect(orders('arm', 'recover', 'state').at(-1)).toMatchObject({ armed: true, tasks: 1 })
  })
})

describe.skipIf(!able)('czym kończy się odinstalowanie pomocnika', () => {
  const text = (o: { task?: boolean; files?: boolean; changes?: number }) => one<{ code: number; text: string }>({ of: 'removed', ...o })

  it('zmiany, których nie da się policzyć, „mogły zostać”, a nie „zostają”, cokolwiek jeszcze zostało', () => {
    for (const o of [{}, { files: true }, { task: true }, { task: true, files: true }]) {
      expect(text({ ...o, changes: -1 }).text).toMatch(/mogła zostać w mocy, ale ich zapisu nie da się odczytać\.$/)
      expect(text({ ...o, changes: -1 }).text).not.toContain('cofniesz')
      expect(text({ ...o, changes: 2 }).text).toMatch(/zostają: cofniesz je po ponownej instalacji pomocnika\.$/)
      expect(text({ ...o, changes: 0 }).text).not.toMatch(/Zmian/i)
    }
    expect(text({ task: true, files: true, changes: -1 }).text).toContain('Harmonogramie')
    expect(text({ files: true, changes: -1 }).text).toContain('część jego plików')
  })

  it('każdy koniec ma swój kod, a dawne kody się nie zmieniły', () => {
    const codes = [false, true].flatMap((task) => [false, true].flatMap((files) => [-1, 0, 2].map((changes) => text({ task, files, changes }).code)))
    expect(codes).toEqual([25, 0, 1002, 50, 20, 24, 51, 28, 29, 51, 28, 29])
  })
})

describe.skipIf(!able)('pomiar startu', () => {
  type Step = { t: number; cpu?: number; disks?: (number | null)[]; processes?: number[][] }
  const watch = (steps: Step[], more: Record<string, unknown> = {}) => one<{ fresh: number[]; result: BootRun }>({ of: 'boot-watch', firstMs: 2000, steps, ...more })
  /** One reading a second; the first one 2 s after the sign-in. */
  const seconds = (count: number, at: (s: number) => { cpu: number; disks?: (number | null)[] }): Step[] => Array.from({ length: count }, (_, i) => ({ t: 1000 + i * 1000, disks: [0], ...at(3 + i) }))

  it('spokój liczy się od początku pierwszych 30 spokojnych sekund', () => {
    expect(watch(seconds(80, (s) => ({ cpu: s <= 22 ? 70 : 4, disks: [1] }))).result).toMatchObject({ calmMs: 22_000, lengthMs: 82_000, firstMs: 2000, cores: 8, gaps: [] })
  })

  it('zajęty dysk też nie jest spokojem', () => {
    expect(watch(seconds(80, (s) => ({ cpu: 2, disks: [0, s <= 42 ? 90 : 0] })), { disks: 2 }).result.calmMs).toBe(42_000)
  })

  it('jedna zajęta sekunda w spokojnej minucie go nie psuje, zajęte 5 sekund zaczyna od nowa', () => {
    expect(watch(seconds(40, (s) => ({ cpu: s === 20 ? 40 : 1 }))).result.calmMs).toBe(2000)
    expect(watch(seconds(60, (s) => ({ cpu: s > 17 && s <= 22 ? 40 : 1 }))).result.calmMs).toBe(22_000)
  })

  it('bez 30 spokojnych sekund nie wiadomo, kiedy się uspokoił', () => {
    expect(watch(seconds(29, () => ({ cpu: 1 }))).result.calmMs).toBeNull()
    expect(watch(seconds(100, () => ({ cpu: 11 }))).result.calmMs).toBeNull()
  })

  it('komputer bez odpowiadających dysków: tylko procesor, i to jest powiedziane', () => {
    const { result } = watch(seconds(40, () => ({ cpu: 1, disks: [] })), { disks: 0 })
    expect(result).toMatchObject({ calmMs: 2000, gaps: [expect.stringContaining('tylko spokojny procesor')] })
    expect(result.points[0]).toEqual({ t: 3000, cpu: 1, disk: null })
  })

  it('dysk, który na chwilę zamilkł, to „nie wiadomo”, a nie zero: te sekundy nie są spokojne', () => {
    const { result } = watch(seconds(60, (s) => ({ cpu: 1, disks: [0, s === 20 ? null : 0] })), { disks: 2 })
    expect(result.points.filter((p) => p.disk === null).map((p) => p.t)).toEqual([20_000])
    expect(result).toMatchObject({ calmMs: 22_000, gaps: [expect.stringContaining('nie liczy się jako spokojny')] })
  })

  it('na dysk, który zniknął albo milczy od początku, nikt nie czeka, ale nikt też nie mówi, że był spokojny', () => {
    const { result } = watch(seconds(80, (s) => ({ cpu: 1, disks: [0, s >= 15 ? null : 90] })), { disks: 2 })
    expect(result).toMatchObject({ calmMs: 22_000, gaps: [expect.stringContaining('nie wiadomo, czy też był spokojny')] })
    expect(result.points.at(-1)).toMatchObject({ disk: 0 })
    expect(watch(seconds(3, () => ({ cpu: 1 })), { dumb: 1 }).result.gaps).toEqual([expect.stringContaining('nie wiadomo, czy też był spokojny')])
  })

  it('proces z tego startu liczy się od swoich narodzin, starszy od pierwszego odczytu', () => {
    const { result } = watch([
      { t: 0, processes: [[10, 500, 1500, 100, 10, 7], [4, -86_400_000, 900_000, 5000, 5000, 9]] },
      { t: 1000, cpu: 50, disks: [5], processes: [[10, 500, 1800, 300, 10, 5], [4, -86_400_000, 900_400, 5600, 5000, 9]] }
    ])
    expect(result.rows).toEqual([
      { pid: 10, born: '134000000005000000', name: 'p10.exe', program: null, cpuMs: 1800, readBytes: 300, writtenBytes: 10, memory: 7, startedMs: 500, ended: false, services: [] },
      { pid: 4, born: '133999136000000000', name: 'p4.exe', program: null, cpuMs: 400, readBytes: 600, writtenBytes: 0, memory: 9, startedMs: null, ended: false, services: [] }
    ])
  })

  it('proces, który się skończył, zostaje na liście, a jego numer w innych rękach to inny proces', () => {
    const { fresh, result } = watch([
      { t: 0, processes: [[10, 500, 100, 0, 0, 1]] },
      { t: 1000, cpu: 1, disks: [0], processes: [[10, 500, 900, 0, 0, 1], [11, 2500, 50, 0, 0, 1]] },
      { t: 2000, cpu: 1, disks: [0], processes: [[10, 3500, 200, 0, 0, 1]] }
    ])
    expect(fresh).toEqual([10, 11, 10])
    expect(result.rows.map((r) => [r.pid, r.startedMs, r.cpuMs, r.ended])).toEqual([[10, 500, 900, true], [10, 4000, 200, false], [11, 3000, 50, true]])
  })

  it('gdy zegar cofnął się w trakcie, nowy program dalej jest nowy: jego początek liczy stoper', () => {
    const { result } = watch([
      { t: 0, processes: [[10, 500, 100, 0, 0, 1]] },
      { t: 4000, cpu: 1, disks: [0], processes: [[10, 500, 100, 0, 0, 1], [11, -3_600_000, 700, 0, 0, 1]] }
    ])
    expect(result.rows.find((r) => r.pid === 11)).toMatchObject({ startedMs: 6000, cpuMs: 700 })
  })

  it('bez chwili zalogowania nie ma niczego, co się od niej liczy, a nic nie udaje, że ruszyło po niej', () => {
    const steps: Step[] = [
      { t: 0, processes: [[10, 500, 1500, 0, 0, 7], [4, -9000, 900, 0, 0, 9]] },
      { t: 1000, cpu: 50, disks: [5], processes: [[10, 500, 1800, 0, 0, 5], [4, -9000, 950, 0, 0, 9], [11, 2500, 20, 0, 0, 1]] }
    ]
    // Windows did not say, or its clock was set while it measured.
    for (const why of [{ unknown: true }, { forget: true }]) {
      const { result } = watch(steps, why)
      expect(result).toMatchObject({ at: null, startedAt: null, startKind: null, firstMs: null, lengthMs: 1000, points: [{ t: 1000 }] })
      expect(result.rows.map((r) => [r.pid, r.startedMs, r.cpuMs])).toEqual([[10, null, 300], [4, null, 50], [11, 1000, 20]])
    }
    expect(watch(steps).result).toMatchObject({ firstMs: 2000, lengthMs: 3000, points: [{ t: 3000 }] })
  })

  it('zegar przestawiony o ponad 2 s widać, a zwykłe dostrajanie nie', () => {
    const set = (clockMs: number, passedMs: number) => one<{ set: boolean }>({ of: 'boot-clock', clockMs, passedMs }).set
    expect([set(300_400, 300_000), set(299_000, 300_000)]).toEqual([false, false])
    expect([set(303_000, 300_000), set(-3_300_000, 300_000)]).toEqual([true, true])
  })

  describe('zegar poprawiony między zalogowaniem a pierwszym odczytem', () => {
    const event = (provider: string, id: number, at: string, data: Record<string, string | number>) =>
      `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='Microsoft-Windows-${provider}'/><EventID>${id}</EventID><Level>4</Level><TimeCreated SystemTime='${at}'/></System><EventData>${Object.entries(data)
        .map(([name, value]) => `<Data Name='${name}'>${value}</Data>`)
        .join('')}</EventData></Event>`
    const started = (at: string, type = 0) => event('Kernel-Boot', 27, at, { BootType: type })
    const set = (from: string, to: string) => event('Kernel-General', 1, to, { NewTime: to, OldTime: from, Reason: 1 })
    /** Signed in at 08:00:00 by the clock of that moment; the first reading `firstMs` later by the clock of its own moment. */
    const seen = (firstMs: number, awakeMs: number, log: string[], more = {}) => {
      const { result } = watch([{ t: 0 }, ...seconds(40, () => ({ cpu: 1 }))], { signIn: Date.parse('2026-11-02T08:00:00Z'), firstMs, awakeMs, log, ...more })
      return { at: result.at, firstMs: result.firstMs, calmMs: result.calmMs, why: result.gaps.join(' ') }
    }
    const trusted = (firstMs: number) => ({ at: Date.parse('2026-11-02T08:00:00Z'), firstMs, calmMs: firstMs, why: '' })
    const unknown = (why: string) => ({ at: null, firstMs: null, calmMs: 0, why: expect.stringContaining(why) as unknown })
    const TWO_HOURS = 7_205_000

    it('nie robi z pięciu sekund dwóch godzin: Windows działa krócej, niż minęło od zalogowania', () => {
      expect(seen(TWO_HOURS, 60_000, [])).toEqual(unknown('Od startu Windowsa przestawiono zegar'))
      expect(seen(5000, 60_000, [started('2026-11-02T07:59:20Z')])).toEqual(trusted(5000))
    })

    it('przy szybkim uruchamianiu, gdy Windows działa od dni, mówi to dziennik', () => {
      const days = 5 * 86_400_000
      const boot = started('2026-11-02T07:59:20Z', 1)
      expect(seen(TWO_HOURS, days, [set('2026-11-02T08:00:03Z', '2026-11-02T10:00:03Z'), boot])).toEqual(unknown('Od startu Windowsa przestawiono zegar'))
      // Set back by less than has passed since the sign-in, so nothing else would show it.
      expect(seen(5000, days, [set('2026-11-02T08:00:40Z', '2026-11-02T08:00:02Z'), boot])).toEqual(unknown('przestawiono zegar'))
      // Set right before the sign-in, by less than anybody would see, or before Windows was started.
      expect(seen(5000, days, [set('2026-11-02T05:59:40Z', '2026-11-02T07:59:40Z'), boot])).toEqual(trusted(5000))
      expect(seen(5000, days, [set('2026-11-02T08:00:03.000Z', '2026-11-02T08:00:03.900Z'), boot])).toEqual(trusted(5000))
      expect(seen(5000, days, [boot, set('2026-11-05T08:00:00Z', '2026-11-01T08:00:00Z')])).toEqual(trusted(5000))
      // Waking from hibernation is no start.
      expect(seen(5000, days, [started('2026-11-02T08:00:01Z', 2), set('2026-11-02T08:00:03Z', '2026-11-02T09:00:03Z'), boot])).toEqual(unknown('przestawiono zegar'))
    })

    it('gdy dziennik nie odpowiada albo nie sięga startu, nie wiadomo', () => {
      const boot = started('2026-11-02T07:59:20Z')
      expect(seen(5000, 60_000, [], { failed: true })).toEqual(unknown('Nie da się sprawdzić'))
      expect(seen(5000, 60_000, [], { cut: true })).toEqual(unknown('Nie da się sprawdzić'))
      expect(seen(5000, 60_000, [event('Kernel-General', 1, '2026-11-02T08:00:03Z', {}), boot])).toEqual(unknown('Nie da się sprawdzić'))
      expect(seen(5000, 60_000, [boot], { cut: true })).toEqual(trusted(5000))
    })
  })

  it('przerwa między odczytami kończy pomiar, choćby Windows uważał, że komputer nie spał', () => {
    const why = (passedMs: number, awakeMs: number) => one<{ why: string | null }>({ of: 'boot-broken', passedMs, awakeMs }).why
    expect([why(1000, 1000), why(9000, 9000)]).toEqual([null, null])
    expect(why(9000, 1200)).toContain('zasnął')
    expect(why(14_300, 14_300)).toContain('minęło 14 s')
  })

  it('kto nic nie zużył, nie zajmuje miejsca; kto tylko czytał z dysku, jest', () => {
    const { result } = watch([{ t: 0, processes: [[10, 1, 0, 0, 0, 9], [11, 1, 0, 700, 0, 9], [12, 1, 5, 0, 0, 9]] }])
    expect(result.rows.map((r) => r.pid)).toEqual([12, 11])
  })

  it('start Windowsa to ostatni przed tym zalogowaniem, a powrót z hibernacji nim nie jest', () => {
    const boot = (at: string, type: number | null) =>
      `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='Microsoft-Windows-Kernel-Boot'/><EventID>27</EventID><Level>4</Level><TimeCreated SystemTime='${at}'/></System><EventData>${type === null ? '' : `<Data Name='BootType'>${type}</Data>`}</EventData></Event>`
    const started = (signIn: string, ...log: string[]) => {
      const { at, startedAt, startKind } = watch([{ t: 0 }], { signIn: Date.parse(signIn), log }).result
      expect(at).toBe(Date.parse(signIn))
      return startedAt === null ? startKind : [new Date(startedAt).toISOString().slice(0, 16), startKind]
    }
    const log = [boot('2026-11-03T09:00:00Z', 0), boot('2026-11-02T08:00:00Z', 2), boot('2026-11-02T07:00:00Z', 1), boot('2026-11-01T07:00:00Z', 0)]
    expect(started('2026-11-02T08:05:00Z', ...log)).toEqual(['2026-11-02T07:00', 'szybki'])
    expect(started('2026-11-03T09:01:00Z', ...log)).toEqual(['2026-11-03T09:00', 'pelny'])
    expect(started('2026-10-01T09:01:00Z', ...log)).toBeNull()
    expect(started('2026-11-03T09:01:00Z', boot('2026-11-03T09:00:00Z', null))).toBeNull()
  })
})

describe('co z rs-agent.exe liczy się do wersji pomocnika', () => {
  const SRC = resolve('helper/src')
  const agent = (PROGRAMS as { name: string; dirs: string[]; installed?: string[] }[]).find((p) => p.name === 'rs-agent')!
  /** Without comments and texts: only what the compiler takes for names. */
  const code = (file: string): string => readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"/g, ' ')
  const sources = agent.dirs.filter((d) => d !== 'Common').flatMap((d) => readdirSync(join(SRC, d)).filter((f) => f.endsWith('.cs')).map((f) => `${d}/${f}`))
  const types = new Map<string, string[]>()
  for (const f of sources) for (const [, name] of code(f).matchAll(/^ {4}(?:(?:public|internal|static|sealed|abstract|partial) )*(?:class|struct|enum|interface) (\w+)/gm)) types.set(name!, [...(types.get(name!) ?? []), f])
  /** The files of one program's part: a class in two files counts by the members that are used. */
  const uses = (file: string): string[] => {
    const text = code(file)
    return [...types].flatMap(([type, files]) => {
      if (files.includes(file) || !new RegExp(`\\b${type}\\b`).test(text)) return []
      if (files.length === 1) return files
      const members = [...text.matchAll(new RegExp(`\\b${type}\\.(\\w+)`, 'g'))].map((m) => m[1]!)
      return files.filter((f) => members.some((m) => new RegExp(`^ {8}(?:(?:public|internal|static) )+[\\w<>\\[\\], ]+ ${m}\\(`, 'm').test(code(f))))
    })
  }

  it('to dokładnie te pliki, których używa pomiar startu', () => {
    const start = 'Agent/AgentStart.cs', seen = new Set([start]), queue = [start]
    // The other way AgentStart leads is the window's agent, which is not what gets installed for.
    for (let f = queue.pop(); f; f = queue.pop()) for (const next of uses(f)) if (next !== 'Agent/AgentMain.cs' && !seen.has(next)) (seen.add(next), queue.push(next))
    expect(seen).toContain('Inventory/BootRun.cs')
    expect(agent.installed!.filter((p) => p !== 'Common/').sort()).toEqual([...seen].sort())
    expect(agent.installed).toContain('Common/')
  })
})

const row = (o: Partial<BootRunRow>): BootRunRow => ({ pid: 1, born: '1', name: 'Program', program: 'C:\\Gry\\program.exe', cpuMs: 0, readBytes: 0, writtenBytes: 0, memory: 1, startedMs: 0, ended: false, services: [], ...o })
const run = (o: Partial<BootRun> = {}): BootRun => ({ format: 1, savedAt: Date.parse('2026-11-02T08:03:42'), at: Date.parse('2026-11-02T08:02:00'), startedAt: Date.parse('2026-11-02T08:01:20'), startKind: 'pelny', firstMs: 3000, calmMs: 72_000, lengthMs: 102_000, cores: 8, points: [{ t: 4000, cpu: 50, disk: null }], rows: [row({})], gaps: [], ...o })

describe('wyniki pomiaru startu w folderze danych', () => {
  const id = (c: string): string => c.repeat(32)
  let folder = ''
  const make = (reply: Partial<HelperReply> | ((cmd: string) => Partial<HelperReply>), files: Record<string, unknown> = {}) => {
    folder = join(mkdtempSync(join(tmpdir(), 'rs-boot-wyniki-')), 'boot-run')
    if (Object.keys(files).length) mkdirSync(folder)
    for (const [name, value] of Object.entries(files)) writeFileSync(join(folder, name), typeof value === 'string' ? value : JSON.stringify(value))
    const asked: string[] = [], logged: string[] = []
    const api = createBootRun({ dir: folder, link: { service: async (cmd) => (asked.push(cmd), { re: 1, ok: true, armed: false, armedAt: null, running: false, trouble: null, left: false, ...(typeof reply === 'function' ? reply(cmd) : reply) } as HelperReply) }, log: (_level, msg) => void logged.push(msg) })
    return { api, asked, logged }
  }
  const state = async (m: ReturnType<typeof make>) => {
    const r = await m.api.bootRun()
    if (!r.ok) throw new Error(r.error)
    return r.value
  }

  it('bez pomiaru nie ma wyniku i niczego nie trzeba tłumaczyć', async () => {
    expect(await state(make({}))).toEqual({ armed: false, armedAt: null, running: false, last: null, previous: null, trouble: null, unread: null, left: false })
  })

  it('pokazuje dwa ostatnie, a starsze i pozostałości po przerwanym usuwa', async () => {
    const m = make({}, { [`${id('a')}.json`]: run({ savedAt: 2000 }), [`${id('b')}.json`]: run({ savedAt: 3000, at: null }), [`${id('c')}.json`]: run({ savedAt: 1000, at: 9000 }), [`${id('d')}.json.part`]: '', 'moje.txt': 'x' })
    const s = await state(m)
    // By the time of writing: the clock may have been set since.
    expect([s.last?.savedAt, s.previous?.savedAt]).toEqual([3000, 2000])
    expect(readdirSync(folder).sort()).toEqual([`${id('a')}.json`, `${id('b')}.json`, 'moje.txt'])
  })

  it('póki pomiar czeka, trwa, jego zadanie zostało albo nic nie wiadomo, pliku rozpoczętego nie rusza', async () => {
    for (const reply of [{ armed: true, armedAt: 5 }, { running: true, armedAt: 5 }, { left: true, trouble: 'Zadanie zostało.' }, { ok: false, code: 'blad', error: 'Usługa nie odpowiada.' }] satisfies Partial<HelperReply>[]) {
      await state(make(reply, { [`${id('d')}.json.part`]: '' }))
      expect(existsSync(join(folder, `${id('d')}.json.part`)), JSON.stringify(reply)).toBe(true)
    }
  })

  it('co przerwało pomiar, trafia do dziennika programu, zanim plik zniknie', async () => {
    const m = make({}, { [`${id('d')}.json.part`]: 'System.InvalidOperationException: zmyślony powód', [`${id('e')}.json.part`]: '', [`${id('f')}.json.part`]: '{"format":1,"rows":[{"na' })
    await state(m)
    expect(m.logged).toEqual(['pomiar startu przerwał błąd: System.InvalidOperationException: zmyślony powód'])
    expect(readdirSync(folder)).toEqual([])
  })

  it('bez odpowiedzi pomocnika wynik zostaje na widoku, a czy pomiar czeka, nie wiadomo', async () => {
    const s = await state(make({ ok: false, code: 'brak', error: 'Pomocnik nie jest zainstalowany.' }, { [`${id('a')}.json`]: run() }))
    expect(s).toMatchObject({ armed: false, unread: 'Pomocnik nie jest zainstalowany.' })
    expect(s.last?.calmMs).toBe(72_000)
    expect((await state(make({ ok: false, code: 'nieznane', error: 'Pomocnik nie zna takiego polecenia.' }))).unread).toContain('Zaktualizuj pomocnika')
  })

  it('zepsuty wynik nie udaje braku pomiaru, a następne zamówienie go sprząta', async () => {
    const m = make((cmd) => (cmd === 'bootrun.arm' ? { armed: true, armedAt: 7 } : {}), { [`${id('a')}.json`]: '{"format":1', [`${id('b')}.json`]: { ...run(), points: 'x' }, [`${id('c')}.json`]: run() })
    const s = await state(m)
    expect(s.trouble).toContain('nie da się odczytać')
    expect(s.last?.calmMs).toBe(72_000)
    expect(await m.api.armBootRun(true)).toMatchObject({ ok: true, value: { armed: true, armedAt: 7, trouble: null } })
    expect(readdirSync(folder)).toEqual([`${id('c')}.json`])
    expect(m.asked).toEqual(['bootrun.state', 'bootrun.arm'])
  })

  it('odmowa pomocnika dochodzi do okna bez zmian', async () => {
    const m = make({ ok: false, code: 'zajete', error: 'Pomiar startu właśnie trwa.' })
    expect(await m.api.armBootRun(true)).toEqual({ ok: false, code: 'zajete', error: 'Pomiar startu właśnie trwa.' })
    expect(await m.api.armBootRun(false)).toMatchObject({ ok: false })
    expect(m.asked).toEqual(['bootrun.arm', 'bootrun.disarm'])
  })
})

describe('wynik pomiaru startu słowami', () => {
  const plain = (s: string): string => s.replace(/\u00a0/g, ' ')

  it('mówi, kiedy komputer się uspokoił, i nie zgaduje, gdy tego nie zmierzył', () => {
    expect(plain(calmWords(run()))).toBe('Komputer uspokoił się 1 min 12 s po zalogowaniu.')
    expect(plain(calmWords(run({ calmMs: 3000 })))).toBe('Komputer był spokojny już przy pierwszym odczycie, 3 s po zalogowaniu.')
    expect(plain(calmWords(run({ calmMs: null, lengthMs: 303_400 })))).toBe('Komputer nie uspokoił się w 5 minut.')
    expect(plain(calmWords(run({ calmMs: null, lengthMs: 60_000 })))).toBe('Nie wiadomo, kiedy komputer się uspokoił: pomiar skończył się po 57 s.')
  })

  it('bez chwili zalogowania wszystko liczy się od pierwszego odczytu', () => {
    const r = run({ at: null, startedAt: null, startKind: null, firstMs: null })
    expect(plain(calmWords(r))).toBe('Komputer uspokoił się 1 min 12 s po pierwszym odczycie.')
    expect(plain(calmWords({ ...r, calmMs: 0 }))).toBe('Komputer był spokojny już przy pierwszym odczycie.')
    expect(plain(calmWords({ ...r, calmMs: null, lengthMs: 300_400 }))).toBe('Komputer nie uspokoił się w 5 minut.')
    expect(plain(signInWords(r))).toBe('Pomiar skończył się 02.11.2026, 08:03. Kiedy było zalogowanie, nie wiadomo.')
    expect(plain(sawWords(r))).toBe('Programu, który skończył się przed pierwszym odczytem, tu nie ma, a działające wtedy liczą się od tej chwili.')
    expect(plain(groupWords(bootGroups([row({ startedMs: null })])[0]!, r))).toBe('działał już przy pierwszym odczycie')
    expect(plain(groupWords(bootGroups([row({ startedMs: 4000 })])[0]!, r))).toBe('od 4 s po pierwszym odczycie')
  })

  it('mówi, czego nie widać przed pierwszym odczytem', () => {
    expect(plain(sawWords(run({ firstMs: 12_000 })))).toBe('Pierwszy odczyt był 12 s po zalogowaniu. Programu, który skończył się wcześniej, tu nie ma, a działające przed zalogowaniem liczą się od tej chwili.')
  })

  it('start Windowsa, którego dziennik nie podał, to „nie wiadomo”', () => {
    expect(plain(signInWords(run()))).toBe('Zalogowanie: 02.11.2026, 08:02. Windows zaczął startować 40 s wcześniej (pełny start).')
    expect(plain(signInWords(run({ startKind: 'szybki' })))).toBe('Zalogowanie: 02.11.2026, 08:02. Windows zaczął startować 40 s wcześniej (szybkie uruchamianie).')
    expect(plain(signInWords(run({ startedAt: null, startKind: null })))).toBe('Zalogowanie: 02.11.2026, 08:02. Kiedy zaczął startować Windows, nie wiadomo.')
  })

  it('poprzedni wynik ma te same zastrzeżenia co ostatni i nie obiecuje zysku', () => {
    const before = (o: Partial<BootRun>, last: Partial<BootRun> = {}) => plain(previousWords(run(o), run(last)))
    expect(before({})).toBe('Poprzedni pomiar (02.11.2026, 08:02): komputer uspokoił się 1 min 12 s po zalogowaniu.')
    expect(before({ calmMs: null, lengthMs: 303_400 })).toBe('Poprzedni pomiar (02.11.2026, 08:02): komputer nie uspokoił się w 5 minut.')
    expect(before({ calmMs: null, lengthMs: 60_000 })).toBe('Poprzedni pomiar (02.11.2026, 08:02): nie wiadomo, kiedy komputer się uspokoił: pomiar skończył się po 57 s.')
    expect(before({ firstMs: 45_000, calmMs: 45_000 })).toBe('Poprzedni pomiar (02.11.2026, 08:02): komputer był spokojny już przy pierwszym odczycie, 45 s po zalogowaniu.')
  })

  it('wyników, które powstały inaczej, nie da się porównać', () => {
    const why = (o: Partial<BootRun>, last: Partial<BootRun> = {}) => / Tych wyników nie da się porównać: (.*)\.$/.exec(previousWords(run(o), run(last)))?.[1] ?? null
    expect(why({})).toBeNull()
    expect(why({ startKind: 'szybki' }, { startKind: 'szybki' })).toBeNull()
    expect(why({ startKind: 'szybki' })).toBe('Windows startował za każdym razem inaczej')
    // Signed out and in again two days after the start: nothing of the start was left to do.
    expect(why({}, { startedAt: Date.parse('2026-10-31T08:01:20') })).toBe('Windows startował za każdym razem inaczej')
    expect(why({ gaps: ['Komputer zasnął.'] })).toBe('w jednym z nich czegoś brakuje')
    expect(why({}, { gaps: ['Komputer zasnął.'] })).toBe('w jednym z nich czegoś brakuje')
    expect(why({ startedAt: null, startKind: null })).toBe('nie wiadomo, jak Windows wtedy startował')
  })

  it('procesy jednego programu to jedna pozycja, a każdy host usług osobna', () => {
    const host = { name: 'Host usług', program: 'C:\\Windows\\System32\\svchost.exe' }
    const groups = bootGroups([
      row({ pid: 1, cpuMs: 500, readBytes: 10, startedMs: 9000, ended: true }),
      row({ pid: 2, program: 'c:\\gry\\PROGRAM.exe', cpuMs: 700, readBytes: 5, startedMs: 4000 }),
      row({ pid: 3, ...host, cpuMs: 900, services: ['Usługa A'] }),
      row({ pid: 4, ...host, cpuMs: 100, services: ['Usługa B'], startedMs: null }),
      row({ pid: 5, name: 'nieznany', program: null, cpuMs: 1, readBytes: 900 })
    ])
    expect(groups.map((g) => [g.name, g.count, g.cpuMs, g.readBytes])).toEqual([['Program', 2, 1200, 15], ['Host usług', 1, 900, 0], ['Host usług', 1, 100, 0], ['nieznany', 1, 1, 900]])
    expect(plain(groupWords(groups[0]!, run()))).toBe('2 procesy, od 4 s po zalogowaniu')
    expect(groups[0]!.seen).toEqual([{ pid: 1, born: '1' }, { pid: 2, born: '1' }])
    expect(plain(groupWords(groups[2]!, run()))).toBe('działał już przed zalogowaniem')
    expect(plain(groupWords(bootGroups([row({ startedMs: 0, ended: true })])[0]!, run()))).toBe('od 0 s po zalogowaniu, skończył się w trakcie pomiaru')
  })
})
