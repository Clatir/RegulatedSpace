import { describe, expect, it } from 'vitest'
import type { ProgramEntry, UsageCoverage, UsageTrace } from '@shared/programs'
import { ambiguousNames, MONTH_MS, usageOf } from '@shared/usage'

const NOW = 2e12
const ago = (months: number): number => NOW - months * MONTH_MS
const program = (o: Partial<ProgramEntry> = {}): ProgramEntry => ({
  id: 'p',
  name: 'Edytor',
  publisher: null,
  version: null,
  source: 'windows',
  installedAt: ago(20),
  folder: 'C:\\Program Files\\Edytor',
  executables: ['C:\\Program Files\\Edytor\\edytor.exe'],
  claimedBytes: null,
  canUninstall: true,
  builtIn: false,
  essential: null,
  ...o
})
const long: UsageCoverage[] = [{ source: 'prefetch', since: ago(12) }]
const run = (traces: UsageTrace[], o: { p?: ProgramEntry; coverage?: UsageCoverage[]; ambiguous?: Set<string>; months?: number } = {}) =>
  usageOf(o.p ?? program(), { traces, coverage: o.coverage ?? long, ambiguous: o.ambiguous ?? new Set(), now: NOW, months: o.months ?? 6 })
const seen = (at: number, o: Partial<UsageTrace> = {}): UsageTrace => ({ source: 'userassist', program: 'c:\\program files\\edytor\\EDYTOR.EXE', at, ...o })

describe('usageOf', () => {
  it('takes the latest trace and names its source', () => {
    expect(run([seen(ago(9)), seen(ago(1), { source: 'bam' }), seen(ago(3))])).toEqual({ lastUsed: { at: ago(1), source: 'bam' }, state: 'uzywany', why: null })
  })
  it('calls unused only what has a date, an old installation and traces that reach far enough', () => {
    expect(run([seen(ago(9))]).state).toBe('nieuzywany')
    expect(run([seen(ago(9))], { months: 12 }).state).toBe('uzywany')
  })
  it.each([
    ['no trace at all', [], {}],
    ['installed lately', [seen(ago(9))], { p: program({ installedAt: ago(2) }) }],
    ['no date of installation', [seen(ago(9))], { p: program({ installedAt: null }) }],
    ['traces too short', [seen(ago(9))], { coverage: [{ source: 'srum', since: ago(2) }] as UsageCoverage[] }],
    ['a source that could not be read', [seen(ago(9))], { coverage: [{ source: 'prefetch', since: null }] as UsageCoverage[] }],
    ['only a source that misses some starts', [seen(ago(9))], { coverage: [{ source: 'userassist', since: ago(20) }] as UsageCoverage[] }],
    ['a driver', [seen(ago(9))], { p: program({ essential: 'sterownik' }) }],
    ['a trace from the future', [seen(NOW + 1)], {}]
  ])('says „nie wiadomo” with a reason: %s', (_, traces, o) => {
    const r = run(traces, o)
    expect(r.state).toBe('nie-wiadomo')
    expect(r.why).toMatch(/\.$/)
  })
  it('trusts a library of games about its own games', () => {
    expect(run([seen(ago(9), { source: 'launcher' })], { coverage: [{ source: 'launcher', since: 0 }] }).state).toBe('nieuzywany')
  })
  it('matches a bare name only when one program has it', () => {
    const t = [seen(ago(1), { program: 'EDYTOR.EXE', source: 'prefetch' })]
    expect(run(t).state).toBe('uzywany')
    expect(run(t, { ambiguous: ambiguousNames([program(), program({ id: 'q', executables: ['D:\\Inny\\edytor.exe'] })]) }).lastUsed).toBeNull()
  })
  it('a folder right under the root of a disk is a folder of a program like any other', () => {
    const t = [seen(ago(9), { program: 'C:\\Gra\\start.exe' }), seen(ago(1), { program: 'C:\\Gra\\wersja 2\\gra.exe' })]
    expect(run(t, { p: program({ folder: 'C:\\Gra', executables: ['C:\\Gra\\start.exe'] }) }).state).toBe('uzywany')
    for (const folder of ['C:\\', 'C:', 'C:\\Program Files (x86)', 'C:\\Program Files\\Common Files\\', 'C:\\ProgramData', 'C:\\Users', 'C:\\Users\\Test', 'C:\\Windows']) {
      expect(run([seen(ago(1), { program: `${folder.replace(/\\$/, '')}\\Inny\\inny.exe` })], { p: program({ folder, executables: [] }) }).lastUsed, folder).toBeNull()
    }
  })

  it('counts any program in its folder, but never a folder as wide as Program Files', () => {
    const t = [seen(ago(1), { program: 'C:\\Program Files\\Edytor\\bin\\inny.exe' })]
    expect(run(t).state).toBe('uzywany')
    expect(run(t, { p: program({ folder: 'C:\\Program Files\\', executables: [] }) }).lastUsed).toBeNull()
    expect(run([seen(ago(1), { program: 'C:\\Program Files\\Edytor 2\\edytor.exe' })]).lastUsed).toBeNull()
  })
})
