import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ProgramEntry, ProgramRow, UsageCoverage, UsageSource, UsageTrace } from '@shared/programs'
import { unusedTotal } from '@shared/todo'
import { ambiguousNames, MONTH_MS, usageOf } from '@shared/usage'
import { NOW } from './dysk'
import { answerFor, unusedSum } from './programy'

const RUNS = 5000
const MONTHS = 6
const LIMIT = NOW - MONTHS * MONTH_MS
const FOLDERS = ['C:\\Program Files\\A', 'C:\\Program Files\\A\\', 'c:\\program files\\a', 'C:\\Program Files\\A\\Dodatek', 'C:\\Program Files\\AB', 'C:\\Users\\Test\\AppData\\Local\\Programs\\C']
const EXES = ['a.exe', 'B.exe', 'b.exe', 'start.exe']
const SOURCES: UsageSource[] = ['userassist', 'prefetch', 'bam', 'srum', 'launcher', 'historia']

/** The limit itself and a moment either way: that is where a mistake would be. */
const moment = fc.constantFrom(LIMIT - 1, LIMIT, LIMIT + 1, LIMIT - 1e10, LIMIT + 1e9, NOW, NOW + 1e9, 0)
const exe = fc.tuple(fc.constantFrom(...FOLDERS, 'C:\\Users\\Test\\Desktop'), fc.constantFrom(...EXES)).map(([d, f]) => `${d.replace(/\\$/, '')}\\${f}`)
const program: fc.Arbitrary<Omit<ProgramEntry, 'id'>> = fc.record({
  name: fc.constant('Program'),
  publisher: fc.constant(null),
  version: fc.constant(null),
  source: fc.constantFrom('windows', 'windows', 'store', 'steam', 'epic'),
  installedAt: fc.oneof({ weight: 1, arbitrary: fc.constant(null) }, { weight: 4, arbitrary: moment.filter((x) => x > 0) }),
  folder: fc.option(fc.constantFrom(...FOLDERS), { nil: null, freq: 5 }),
  executables: fc.array(exe, { maxLength: 2 }),
  claimedBytes: fc.constant(null),
  canUninstall: fc.constant(true),
  builtIn: fc.boolean(),
  essential: fc.constantFrom(null, null, null, 'sterownik', 'zabezpieczenia', 'skladnik', 'w-tle')
})
const programs = fc.array(program, { minLength: 1, maxLength: 4 }).map((list): ProgramEntry[] => list.map((p, i) => ({ ...p, id: `p${i}` })))
const trace: fc.Arbitrary<UsageTrace> = fc.record({ source: fc.constantFrom(...SOURCES), program: fc.oneof(exe, fc.constantFrom(...EXES), exe.map((x) => x.toUpperCase())), at: moment })
const coverage: fc.Arbitrary<UsageCoverage[]> = fc.uniqueArray(fc.record({ source: fc.constantFrom(...SOURCES), since: fc.option(moment.filter((x) => x > 0), { nil: null, freq: 3 }) }), { selector: (c) => c.source })

describe('unused programs against the oracle', () => {
  it('the state follows from the dates and from how far the sources reach', async () => {
    const seen = { uzywany: 0, nieuzywany: 0, 'nie-wiadomo': 0 }
    await fc.assert(
      fc.property(programs, fc.array(trace, { maxLength: 5 }), coverage, (list, traces, cover) => {
        const ambiguous = ambiguousNames(list)
        for (const p of list) {
          const got = usageOf(p, { traces, coverage: cover, ambiguous, now: NOW, months: MONTHS })
          const want = answerFor(p, list, { traces, coverage: cover, now: NOW, thresholdMs: MONTHS * MONTH_MS })
          expect({ at: got.lastUsed?.at ?? null, state: got.state }).toEqual(want)
          // „nie wiadomo” always says why, and the date always comes from a trace that is there.
          if (got.state === 'nie-wiadomo') expect(got.why).toBeTruthy()
          if (got.lastUsed) expect(traces.some((t) => t.at === got.lastUsed!.at && t.source === got.lastUsed!.source)).toBe(true)
          seen[got.state]++
        }
      }),
      { numRuns: RUNS }
    )
    // The generator would be worth nothing if it never came to the answer that matters.
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(50)
  })

  it('„nie wiadomo” whenever no source reaches back over the whole threshold', async () => {
    const short = coverage.map((list) => list.filter((c) => c.since === null || c.since > LIMIT))
    await fc.assert(
      fc.property(programs, fc.array(trace, { maxLength: 5 }), short, (list, traces, cover) => {
        for (const p of list) expect(usageOf(p, { traces, coverage: cover, ambiguous: ambiguousNames(list), now: NOW, months: MONTHS }).state).not.toBe('nieuzywany')
      }),
      { numRuns: 1000 }
    )
  })

  it('the sum of the unused takes every folder once', async () => {
    /** What lies in each folder by itself; the size of a folder is that and everything below it. */
    const own: Record<string, number> = { 'c:\\program files\\a': 100, 'c:\\program files\\a\\dodatek': 20, 'c:\\program files\\ab': 3, 'c:\\users\\test\\appdata\\local\\programs\\c': 7 }
    const sizeOf = (folder: string): number => {
      const at = folder.toLowerCase().replace(/\\$/, '')
      return Object.entries(own).reduce((a, [k, b]) => a + (k === at || k.startsWith(`${at}\\`) ? b : 0), 0)
    }
    const row = fc.record({ p: program, state: fc.constantFrom('nieuzywany', 'nieuzywany', 'uzywany', 'nie-wiadomo', 'zostaw'), scanned: fc.integer({ min: 0, max: 4 }) })
    await fc.assert(
      fc.property(fc.array(row, { maxLength: 6 }), (made) => {
        const rows = made.map(
          (r, i): ProgramRow => ({ ...r.p, id: `p${i}`, lastUsed: null, state: r.state as ProgramRow['state'], why: null, bytes: r.p.folder && r.scanned ? sizeOf(r.p.folder) : null, scan: null, keepReason: null })
        )
        const want = unusedSum(rows)
        if (want.count) expect(unusedTotal(rows)).toEqual(want)
        else expect(unusedTotal(rows).count).toBe(0)
      }),
      { numRuns: RUNS }
    )
  })
})
