/** The measurement of the next start (D51): the pure parts of the helper through helper/tests/slow-cli, and what the window reads. */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BootRun } from '../../src/shared/bootRun'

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
})

describe.skipIf(!able)('pomiar startu', () => {
  type Step = { t: number; cpu?: number; disk?: number; processes?: number[][] }
  const watch = (steps: Step[], more: Record<string, unknown> = {}) => one<{ fresh: number[]; sawDisk: boolean; result: BootRun }>({ of: 'boot-watch', steps, ...more })
  /** One reading a second, from 2 s after the sign-in. */
  const seconds = (count: number, at: (s: number) => { cpu: number; disk?: number }): Step[] => [{ t: 2000 }, ...Array.from({ length: count }, (_, i) => ({ t: 3000 + i * 1000, ...at(3 + i) }))]

  it('spokój liczy się od początku pierwszych 30 spokojnych sekund', () => {
    expect(watch(seconds(80, (s) => ({ cpu: s <= 22 ? 70 : 4, disk: 1 }))).result).toMatchObject({ calmMs: 22_000, lengthMs: 82_000, firstMs: 2000, cores: 8 })
  })

  it('zajęty dysk też nie jest spokojem', () => {
    expect(watch(seconds(80, (s) => ({ cpu: 2, disk: s <= 42 ? 90 : 0 }))).result.calmMs).toBe(42_000)
  })

  it('jedna zajęta sekunda w spokojnej minucie go nie psuje, zajęte 5 sekund zaczyna od nowa', () => {
    expect(watch(seconds(40, (s) => ({ cpu: s === 20 ? 40 : 1, disk: 0 }))).result.calmMs).toBe(2000)
    expect(watch(seconds(60, (s) => ({ cpu: s > 17 && s <= 22 ? 40 : 1, disk: 0 }))).result.calmMs).toBe(22_000)
  })

  it('bez 30 spokojnych sekund nie wiadomo, kiedy się uspokoił', () => {
    expect(watch(seconds(29, () => ({ cpu: 1, disk: 0 }))).result.calmMs).toBeNull()
    expect(watch(seconds(100, () => ({ cpu: 11, disk: 0 }))).result.calmMs).toBeNull()
  })

  it('dysk, który nie odpowiada, to „nie wiadomo”, a nie zero', () => {
    const { sawDisk, result } = watch(seconds(3, () => ({ cpu: 1 })))
    expect(sawDisk).toBe(false)
    expect(result.points).toEqual([3000, 4000, 5000].map((t) => ({ t, cpu: 1, disk: null })))
  })

  it('proces z tego startu liczy się od swoich narodzin, starszy od pierwszego odczytu', () => {
    const { result } = watch([
      { t: 2000, processes: [[10, 500, 1500, 100, 10, 7], [4, -86_400_000, 900_000, 5000, 5000, 9]] },
      { t: 3000, cpu: 50, disk: 5, processes: [[10, 500, 1800, 300, 10, 5], [4, -86_400_000, 900_400, 5600, 5000, 9]] }
    ])
    expect(result.rows).toEqual([
      { pid: 10, born: '134000000005000000', name: 'p10.exe', program: null, cpuMs: 1800, readBytes: 300, writtenBytes: 10, memory: 7, startedMs: 500, ended: false, services: [] },
      { pid: 4, born: '133999136000000000', name: 'p4.exe', program: null, cpuMs: 400, readBytes: 600, writtenBytes: 0, memory: 9, startedMs: null, ended: false, services: [] }
    ])
  })

  it('proces, który się skończył, zostaje na liście, a jego numer w innych rękach to inny proces', () => {
    const { fresh, result } = watch([
      { t: 2000, processes: [[10, 500, 100, 0, 0, 1]] },
      { t: 3000, cpu: 1, processes: [[10, 500, 900, 0, 0, 1], [11, 2500, 50, 0, 0, 1]] },
      { t: 4000, cpu: 1, processes: [[10, 3500, 200, 0, 0, 1]] }
    ])
    expect(fresh).toEqual([10, 11, 10])
    expect(result.rows.map((r) => [r.pid, r.startedMs, r.cpuMs, r.ended])).toEqual([[10, 500, 900, true], [10, 3500, 200, false], [11, 2500, 50, true]])
  })

  it('kto nic nie zużył, nie zajmuje miejsca; kto tylko czytał z dysku, jest', () => {
    const { result } = watch([{ t: 2000, processes: [[10, 1, 0, 0, 0, 9], [11, 1, 0, 700, 0, 9], [12, 1, 5, 0, 0, 9]] }])
    expect(result.rows.map((r) => r.pid)).toEqual([12, 11])
  })

  it('start Windowsa to ostatni przed tym zalogowaniem, a powrót z hibernacji nim nie jest', () => {
    const boot = (at: string, type: number | null) =>
      `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='Microsoft-Windows-Kernel-Boot'/><EventID>27</EventID><Level>4</Level><TimeCreated SystemTime='${at}'/></System><EventData>${type === null ? '' : `<Data Name='BootType'>${type}</Data>`}</EventData></Event>`
    const started = (signIn: string, ...log: string[]) => watch([{ t: 0 }], { signIn: Date.parse(signIn), log }).result.startedAt
    const log = [boot('2026-11-03T09:00:00Z', 0), boot('2026-11-02T08:00:00Z', 2), boot('2026-11-02T07:00:00Z', 1), boot('2026-11-01T07:00:00Z', 0)]
    expect(started('2026-11-02T08:05:00Z', ...log)).toBe(Date.parse('2026-11-02T07:00:00Z'))
    expect(started('2026-11-03T09:01:00Z', ...log)).toBe(Date.parse('2026-11-03T09:00:00Z'))
    expect(started('2026-10-01T09:01:00Z', ...log)).toBeNull()
    expect(started('2026-11-03T09:01:00Z', boot('2026-11-03T09:00:00Z', null))).toBeNull()
  })
})
