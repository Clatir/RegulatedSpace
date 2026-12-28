import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { oldFiles } from '@scan/old'
import { ScanView } from '@scan/view'
import { around, DAY_S, link, make, MB, NOW, NOW_S, readDisk, shuffle, type Made } from './dysk'
import { oldOnes, type OldAsked } from './stare'

const RUNS = 2000
const DAYS = 365
const FOLDERS = [
  'Users\\Test\\Documents',
  'Users\\Test\\Downloads',
  'Users\\Test\\Videos\\wakacje',
  'Dane',
  'Windows\\Temp',
  'Program Files\\Program',
  'SteamLibrary\\steamapps\\common\\Gra',
  'Users\\Test\\projekt\\src',
  'Users\\Test\\projekt\\.git',
  '$Recycle.Bin\\S-1-5-21-1'
]
const NAMES = ['film.mp4', 'kopia.zip', 'maszyna.vdi', 'dane.xyz', 'list.pdf', 'zdjecie.jpg']
const PAGE = 3

const disk = fc.record({
  files: fc.array(
    fc.record({
      path: fc.tuple(fc.constantFrom(...FOLDERS), fc.constantFrom(...NAMES)).map((x) => x.join('\\')),
      // Few sizes, so that many are the same; a sparse or packed file is longer than what it takes.
      alloc: fc.constantFrom(0, 99 * MB, 100 * MB, 100 * MB, 101 * MB, 500 * MB),
      size: fc.constantFrom(0, 100 * MB, 900 * MB),
      mtime: around(DAYS),
      atime: around(DAYS),
      ctime: around(DAYS),
      link
    }),
    { maxLength: 16 }
  ),
  shuffle
})

/** All pages one after another, as the window asks for them. */
function engine(made: Made, lastAccessOn: boolean | null, o: OldAsked) {
  const bytes = make({ ...made, header: { lastAccessOn } })
  const v = new ScanView('x', bytes)
  v.setKeep(o.keep ?? [])
  const pages = []
  for (let offset = 0; offset === 0 || pages.at(-1)!.rows.length; offset += PAGE) pages.push(oldFiles(v, { ...o, offset, limit: PAGE }))
  return { disk: readDisk(bytes), pages, rows: pages.flatMap((p) => p.rows) }
}

function check(made: Made, lastAccessOn: boolean | null, o: OldAsked): void {
  const { disk: d, pages, rows } = engine(made, lastAccessOn, o)
  const want = oldOnes(d, o)
  expect(rows.map((r) => r.path).sort()).toEqual(want.things.map((t) => t.path).sort())
  expect(rows.map((r) => r.alloc)).toEqual(want.things.map((t) => t.alloc))
  for (const p of pages) expect({ total: p.total, alloc: p.alloc, date: p.date }).toEqual({ total: want.things.length, alloc: want.alloc, date: want.date })
}

describe('old files against the oracle', () => {
  it('when Windows keeps the dates of opening', async () => {
    await fc.assert(
      fc.property(disk, fc.constantFrom(0, 1, 100 * MB), (made, minBytes) => check(made, true, { minBytes, days: DAYS, now: NOW })),
      { numRuns: RUNS }
    )
  })

  it('when it does not, or nobody knows', async () => {
    await fc.assert(
      fc.property(disk, fc.constantFrom(false, null), (made, on) => check(made, on, { minBytes: 100 * MB, days: DAYS, now: NOW })),
      { numRuns: RUNS }
    )
  })

  it('leaves out what is „nie ruszać”', () => {
    const files = [{ path: 'Users\\Test\\Videos\\film.mp4', alloc: 200 * MB, mtime: NOW_S - 900 * DAY_S }]
    check({ files }, true, { minBytes: MB, days: DAYS, now: NOW, keep: ['C:\\Users\\Test\\Videos'] })
  })

  /**
   * An error of the engine (old.ts:32,34): the number and the sum are those of the 5000 largest, though they stand on the page and in
   * „Do zrobienia” as the whole.
   */
  it.fails('counts all of them, also those far beyond what a list can hold', () => {
    const files = Array.from({ length: 6000 }, (_, i) => ({ path: `Dane\\${i}.xyz`, alloc: (1 + (i % 7)) * MB, mtime: NOW_S - 900 * DAY_S }))
    const bytes = make({ files })
    const want = oldOnes(readDisk(bytes), { minBytes: MB, days: DAYS, now: NOW })
    const got = oldFiles(new ScanView('x', bytes), { minBytes: MB, days: DAYS, now: NOW, offset: 0, limit: 500 })
    expect({ total: got.total, alloc: got.alloc, rows: got.rows.length }).toEqual({ total: 6000, alloc: want.alloc, rows: 500 })
  })
  /**
   * An error of the engine (old.ts:16,26): „programs” are left out by kind, and the kind of a lone file comes from its ending. So the
   * old installer in Pobrane or a large export of data is missing from the list without a word, as if it belonged to a program.
   */
  it.fails.each(['sterownik.exe', 'eksport.json'])('an old %s of the user is on the list', (name) => {
    check({ files: [{ path: `Users\\Test\\Downloads\\${name}`, alloc: 3000 * MB, mtime: NOW_S - 900 * DAY_S }] }, true, { minBytes: 100 * MB, days: DAYS, now: NOW })
  })
})
