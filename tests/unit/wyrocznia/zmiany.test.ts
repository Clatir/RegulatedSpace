import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compareScans, ROW_FROM } from '@scan/growth'
import { ScanView } from '@scan/view'
import { F } from '@shared/scanFormat'
import { allocOf, clusters, link, make, MB, readDisk, shuffle, type Made, type MadeFile } from './dysk'
import { judge } from './zmiany'

const RUNS = 2500
const compare = (older: Made, newer: Made) => {
  const [a, b] = [make(older), make(newer)]
  return { older: readDisk(a), newer: readDisk(b), ...compareScans(new ScanView('a', a), new ScanView('b', b)) }
}

/** Files have an ending and folders have none, so that a file never turns into a folder here. */
const folder = fc.array(fc.constantFrom('a', 'b', 'c'), { maxLength: 3 }).map((x) => ['Users', 'Test', ...x].join('\\'))
const file = fc.record({ path: fc.tuple(folder, fc.constantFrom('1.bin', '2.bin', '3.bin')).map((x) => x.join('\\')), alloc: clusters, link })
type Change = { what: 'usun' | 'zmien' | 'przenies' | 'wielkosc liter'; which: number; to: string; alloc: number }
const change: fc.Arbitrary<Change> = fc.record({ what: fc.constantFrom('usun', 'zmien', 'przenies', 'wielkosc liter'), which: fc.nat(), to: folder, alloc: clusters })
const folders = fc.array(fc.record({ path: folder, alloc: clusters }), { maxLength: 2 })
/** Unread folders are empty in the scan and have names of their own, so that nothing is ever put into them. */
const unread = fc.array(folder.map((p) => `${p}\\zamkniety`), { maxLength: 2 })

function changed(files: readonly MadeFile[], changes: readonly Change[], more: readonly MadeFile[]): MadeFile[] {
  const out = [...files]
  for (const c of changes) {
    if (!out.length) break
    const i = c.which % out.length
    const f = out[i]!
    if (c.what === 'usun') out.splice(i, 1)
    else if (c.what === 'zmien') out[i] = { ...f, alloc: c.alloc }
    else if (c.what === 'przenies') out[i] = { ...f, path: `${c.to}\\${f.path.split('\\').at(-1)}` }
    else out[i] = { ...f, path: f.path.replace('Test\\a', 'Test\\A').replace('.bin', '.BIN') }
  }
  return [...out, ...more]
}

describe('two scans against the oracle', () => {
  it('new, gone, changed, moved, renamed only in letter case: the rows tell the truth and the whole of it', async () => {
    await fc.assert(
      fc.property(fc.array(file, { maxLength: 10 }), fc.array(change, { maxLength: 6 }), fc.array(file, { maxLength: 4 }), folders, folders, shuffle, shuffle, (files, changes, more, dirsA, dirsB, sa, sb) => {
        const r = compare({ files, dirs: dirsA, shuffle: sa }, { files: changed(files, changes, more), dirs: dirsB, shuffle: sb })
        expect(r.files).toBe(allocOf(r.newer.root) - allocOf(r.older.root))
        expect(judge(r.older, r.newer, r.rows, ROW_FROM)).toEqual([])
      }),
      { numRuns: RUNS }
    )
  })

  it('a folder that one scan could not read is „nie wiadomo”, never new or gone', async () => {
    const denied = (list: string[]) => list.map((path) => ({ path, flags: F.DENIED }))
    const inIt = fc.array(fc.record({ path: folder.map((p) => `${p}\\zamkniety\\x.bin`), alloc: clusters }), { maxLength: 3 })
    await fc.assert(
      fc.property(fc.array(file, { maxLength: 5 }), fc.array(file, { maxLength: 5 }), inIt, inIt, unread, unread, (a, b, inA, inB, ua, ub) => {
        const open = (files: readonly MadeFile[], shut: readonly string[]) => files.filter((f) => !shut.some((u) => f.path.startsWith(`${u}\\`)))
        const r = compare({ files: open([...a, ...inA], ua), dirs: denied(ua) }, { files: open([...b, ...inB], ub), dirs: denied(ub) })
        expect(judge(r.older, r.newer, r.rows, ROW_FROM)).toEqual([])
      }),
      { numRuns: RUNS }
    )
  })

  it('a folder with thousands of small files, and more changes than there may be rows', () => {
    const many = (n: number, alloc: number, folders: number): MadeFile[] => Array.from({ length: n }, (_, i) => ({ path: `Users\\Test\\${i % folders}\\${i}.bin`, alloc }))
    for (const [n, was, is, folders] of [
      [5000, 4096, 8192, 1],
      [3000, 4096, 2 * MB, 2],
      [1500, 0, 3 * MB, 1500]
    ] as const) {
      const r = compare({ files: many(n, was, folders) }, { files: many(n, is, folders) })
      expect(r.files).toBe(n * (is - was))
      expect(judge(r.older, r.newer, r.rows, ROW_FROM, true)).toEqual([])
    }
  })
})
