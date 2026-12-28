import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ProgramEntry, ProgramRow, UsageCoverage, UsageSource, UsageTrace } from '@shared/programs'
import { unusedTotal } from '@shared/todo'
import { ambiguousNames, MONTH_MS, usageOf } from '@shared/usage'
import { createHistory } from '../../../src/main/programs/history'
import { NOW } from './dysk'
import { answerFor, historyReach, unusedSum, type Reading } from './programy'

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
  // Not the very limit: whether „older than” takes it in is a matter of a millisecond, and the entry knows only the day.
  installedAt: fc.oneof({ weight: 1, arbitrary: fc.constant(null) }, { weight: 2, arbitrary: moment.filter((x) => x > 0 && x !== LIMIT) }, { weight: 4, arbitrary: fc.constantFrom(LIMIT - 1, LIMIT - 1e10) }),
  folder: fc.option(fc.constantFrom(...FOLDERS), { nil: null, freq: 5 }),
  executables: fc.array(exe, { maxLength: 2 }),
  claimedBytes: fc.constant(null),
  canUninstall: fc.constant(true),
  builtIn: fc.boolean(),
  essential: fc.constantFrom(null, null, null, 'sterownik', 'zabezpieczenia', 'skladnik', 'w-tle')
})
const programs = fc.array(program, { minLength: 1, maxLength: 4 }).map((list): ProgramEntry[] => list.map((p, i) => ({ ...p, id: `p${i}` })))
const trace: fc.Arbitrary<UsageTrace> = fc.record({
  source: fc.constantFrom(...SOURCES),
  program: fc.oneof(exe, fc.constantFrom(...EXES), exe.map((x) => x.toUpperCase())),
  at: fc.oneof({ weight: 1, arbitrary: moment }, { weight: 2, arbitrary: fc.constantFrom(LIMIT - 1, LIMIT - 1e10) })
})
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
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(300)
  })

  /**
   * An error of the engine (usage.ts:37): a folder right under the root of a disk (`C:\\Gra`) is taken for one as wide as
   * `Program Files`, so a trace of a program in it that is not on the list (too deep, or gone with an update) is lost and a program
   * used yesterday is „nieużywany”.
   */
  it.fails('a program in a folder right under the root of a disk, used yesterday, is used', () => {
    const p: ProgramEntry = { id: 'p0', name: 'Gra', publisher: null, version: null, source: 'windows', installedAt: LIMIT - 1e10, folder: 'C:\\Gra', executables: ['C:\\Gra\\start.exe'], claimedBytes: null, canUninstall: true, builtIn: false, essential: null }
    const o = {
      traces: [
        { source: 'prefetch', program: 'C:\\Gra\\start.exe', at: LIMIT - 1e9 },
        { source: 'prefetch', program: 'C:\\Gra\\wersja 2\\gra.exe', at: NOW - 86_400_000 }
      ] satisfies UsageTrace[],
      coverage: [{ source: 'prefetch', since: LIMIT - 1e10 }] satisfies UsageCoverage[],
      now: NOW
    }
    const want = answerFor(p, [p], { ...o, thresholdMs: MONTHS * MONTH_MS })
    expect(want.state).toBe('uzywany')
    expect(usageOf(p, { ...o, ambiguous: ambiguousNames([p]), months: MONTHS }).state).toBe(want.state)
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

describe('the reach of the own history against the oracle', () => {
  let folder = ''
  let files = 0
  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'rs-wyrocznia-'))
  })
  afterAll(() => rmSync(folder, { recursive: true, force: true }))
  const DAY = 86_400_000

  /** The history opened anew each time, as with every start of the program. */
  async function compare(readings: readonly Reading[]): Promise<void> {
    const file = join(folder, `${files++}.json`)
    for (const [i, r] of readings.entries()) {
      const { coverage: got } = await createHistory({ file, log: () => {} }).take([], [{ source: 'prefetch', since: r.since }], r.at)
      if (r.since !== null) expect([i, got.since]).toEqual([i, historyReach(readings.slice(0, i + 1))])
    }
  }

  it('readings that touch add up, a hole begins it anew', async () => {
    const steps = fc.array(fc.record({ later: fc.integer({ min: 1, max: 30 }), back: fc.integer({ min: 0, max: 40 }) }), { minLength: 1, maxLength: 6 })
    await fc.assert(
      fc.asyncProperty(steps, async (list) => {
        let at = NOW
        // Prefetch only forgets: a later reading never reaches further back than the one before it.
        let since = 0
        await compare(list.map((s) => ({ at: (at += s.later * DAY), since: (since = Math.max(since, at - s.back * DAY)) })))
      }),
      { numRuns: 200 }
    )
  })

  /**
   * An error of the engine (history.ts:34,42): one opening without the helper writes „from never” over the reach, and the next one
   * starts from what Prefetch holds that day. It errs to the safe side, but the history D27 asks for never grows long enough.
   */
  it.fails('one opening without the helper does not take the history away', async () => {
    await compare([
      { at: NOW, since: NOW - 30 * DAY },
      { at: NOW + 20 * DAY, since: NOW - 10 * DAY },
      { at: NOW + 21 * DAY, since: null },
      { at: NOW + 22 * DAY, since: NOW - 5 * DAY }
    ])
  })
})
