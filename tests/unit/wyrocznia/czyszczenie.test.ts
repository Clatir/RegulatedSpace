import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { findCategory } from '@scan/catalog'
import { ScanView } from '@scan/view'
import { CATALOG } from '@shared/catalog'
import type { CleanCategory, Places } from '@shared/catalog/types'
import { F } from '@shared/scanFormat'
import { above, around, clusters, link, make, MB, NOW, readDisk, shuffle, total, within, type Made, type Thing } from './dysk'
import { cleanable, namedBy } from './czyszczenie'
import { isCode } from './rodzaje'

const RUNS = 2500
const SID = 'S-1-5-21-1'
const PLACES: Places = {
  LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local',
  APPDATA: 'C:\\Users\\Test\\AppData\\Roaming',
  USERPROFILE: 'C:\\Users\\Test',
  PROGRAMDATA: 'C:\\ProgramData',
  WINDIR: 'C:\\Windows',
  sid: SID
}
const DAYS = 7

function check(made: Made, c: CleanCategory, keep: readonly string[], places = PLACES): void {
  const bytes = make(made)
  const v = new ScanView('x', bytes)
  v.setKeep(keep)
  const got = findCategory(v, c, places, NOW)
  const want = cleanable(readDisk(bytes), c, places, keep, NOW)
  expect(got.items.map((i) => i.path).sort()).toEqual(want.items.map((t) => t.path).sort())
  expect(got.left.map((l) => l.path).sort()).toEqual(want.left.map((l) => l.thing.path).sort())
  for (const l of got.left) expect(want.left.find((x) => x.thing.path === l.path)!.why).toContain(l.why)
  expect({ alloc: got.alloc, files: got.files, count: got.count, tooNew: got.tooNew, leftCount: got.leftCount }).toEqual({
    alloc: want.alloc,
    files: want.files,
    count: want.items.length,
    tooNew: want.tooNew.length,
    leftCount: want.left.length
  })
  expect(total(got.items.map((i) => i.alloc))).toBe(got.alloc)
}

/** Known errors of the engine, shown one by one at the end: a random disk that meets one would only find it again. */
const inRepository = (t: Thing): boolean => t.name === '.git' || above(t).slice(1).some(isCode)
const partlyDated = (t: Thing): boolean => {
  const dated = within(t).filter((x) => !x.dir).map((x) => x.mtime > 0 || x.ctime > 0)
  return dated.includes(true) && dated.includes(false)
}
const meets = (made: Made, c: CleanCategory, known: (t: Thing) => boolean): boolean => namedBy(readDisk(make(made)), c, PLACES).some(known)

const category = (places: string[], minAgeDays: number): CleanCategory => ({ ...CATALOG[0]!, id: 'x', places, minAgeDays })

// ------------------------------------------------------------------ small names, many meetings

const member = fc.constantFrom('a', 'b', 'ab', 'A')
const inUser = fc.array(member, { minLength: 1, maxLength: 4 }).map((x) => ['Users', 'Test', ...x].join('\\'))
const pattern = fc
  .tuple(fc.constantFrom('%USERPROFILE%', '%DRIVE%\\Users\\Test'), fc.array(fc.constantFrom('a', 'b', '*', 'a*'), { minLength: 1, maxLength: 3 }))
  .map(([t, rest]) => [t, ...rest].join('\\'))
const dates = { mtime: around(DAYS), ctime: around(DAYS) }
const oldDate = NOW / 1000 - 1000 * 86_400
const plainFile = fc.record({ path: inUser.map((p) => `${p}.bin`), alloc: clusters, link, mtime: fc.constant(oldDate), ctime: fc.constant(oldDate) })
const plainDir = fc.record({ path: inUser, alloc: clusters, mtime: fc.constant(oldDate), ctime: fc.constant(oldDate) })
const every = inUser.map((p) => p.split('\\').map((_, i, all) => all.slice(0, i + 1).join('\\')))
/** Every folder on the way has a date, as on a real disk: a folder without one is „nie wiadomo”. */
const dated = (made: Made): Made => {
  const paths = new Set([...made.files.map((f) => f.path.split('\\').slice(0, -1)), ...(made.dirs ?? []).map((d) => d.path.split('\\'))].flatMap((p) => p.map((_, i) => p.slice(0, i + 1).join('\\'))))
  return { ...made, dirs: [...[...paths].map((path) => ({ path, mtime: oldDate, ctime: oldDate })), ...(made.dirs ?? [])] }
}

describe('categories against the oracle', () => {
  it('patterns: every member, two patterns over one thing, letter case, sizes and files', async () => {
    await fc.assert(
      fc.property(fc.array(plainFile, { maxLength: 10 }), fc.array(plainDir, { maxLength: 3 }), fc.array(pattern, { minLength: 1, maxLength: 3 }), shuffle, (files, dirs, places, order) =>
        check({ files, dirs, shuffle: order }, category(places, 0), [])
      ),
      { numRuns: RUNS }
    )
  })

  it('age: the latest date of anything in it, to the second', async () => {
    const file = fc.record({ path: inUser.map((p) => `${p}.bin`), alloc: clusters, ...dates })
    const dir = fc.record({ path: inUser, ...dates })
    await fc.assert(
      fc.property(fc.array(file, { maxLength: 6 }), fc.array(dir, { maxLength: 3 }), pattern, (files, dirs, p) => {
        const [made, c] = [dated({ files, dirs }), category([p], DAYS)]
        fc.pre(!meets(made, c, partlyDated))
        check(made, c, [])
      }),
      { numRuns: RUNS }
    )
  })

  it('„nie ruszać”, cloud, code, links and unread folders are left alone with everything around them', async () => {
    const special = fc.oneof(
      fc.record({ path: inUser.map((p) => `${p}\\znak`), flags: fc.constantFrom(F.SURROGATE | F.REPARSE, F.DENIED, F.CLOUD | F.REPARSE) }),
      inUser.map((p) => ({ path: `${p}\\.git`, flags: 0 }))
    )
    const cloudFile = fc.record({ path: inUser.map((p) => `${p}.bin`), alloc: clusters, flags: fc.constantFrom(0, 0, F.CLOUD, F.RECALL, F.SURROGATE | F.REPARSE) })
    const keep = fc.array(every.chain((all) => fc.constantFrom(...all)).map((p) => `C:\\${p}`), { maxLength: 2 })
    await fc.assert(
      fc.property(fc.array(plainFile, { maxLength: 6 }), fc.array(cloudFile, { maxLength: 2 }), fc.array(special, { maxLength: 2 }), keep, pattern, (files, cloud, dirs, kept, p) => {
        const [made, c] = [{ files: [...cloud, ...files], dirs }, category([p], 0)]
        fc.pre(!meets(made, c, inRepository))
        check(made, c, kept)
      }),
      { numRuns: RUNS }
    )
  })

  // ---------------------------------------------------------------- the real catalog

  /** A path that one of the real patterns names, or almost names. */
  const named = fc
    .tuple(fc.constantFrom(...CATALOG.flatMap((c) => c.places)), fc.array(fc.constantFrom('Default', 'Cache', 'Profile 1', 'x'), { minLength: 4, maxLength: 4 }), fc.boolean())
    .map(([p, wild, deeper]) => {
      const base = { '%LOCALAPPDATA%': PLACES.LOCALAPPDATA, '%APPDATA%': PLACES.APPDATA, '%USERPROFILE%': PLACES.USERPROFILE, '%PROGRAMDATA%': PLACES.PROGRAMDATA, '%WINDIR%': PLACES.WINDIR, '%DRIVE%': 'C:', '%BIN%': `C:\\$Recycle.Bin\\${SID}` }
      const [token, ...rest] = p.split('\\')
      const members = rest.map((m, i) => (m === '*' ? wild[i % 4]! : m.replace('*', wild[i % 4]!)))
      return [base[token as keyof typeof base], ...members, ...(deeper ? ['w srodku.bin'] : [])].join('\\').slice(3)
    })
  const real = fc.array(fc.record({ path: named, alloc: clusters, mtime: fc.constantFrom(oldDate, NOW / 1000), ctime: fc.constant(oldDate) }), { maxLength: 12 })

  it('the real catalog finds the same things, and no file is in two categories', async () => {
    await fc.assert(
      fc.property(real, (files) => {
        const made = dated({ files })
        for (const c of CATALOG) check(made, c, [])
        const bytes = make(made)
        const d = readDisk(bytes)
        const v = new ScanView('x', bytes)
        const owner = new Map<number, string>()
        for (const c of CATALOG)
          for (const i of findCategory(v, c, PLACES, NOW).items)
            for (const t of within(d.all[i.node]!)) {
              expect([t.path, owner.get(t.id)]).toEqual([t.path, undefined])
              owner.set(t.id, c.id)
            }
      }),
      { numRuns: 400 }
    )
  })

  it('another disk has only the places of every disk, and without the number of the account there is no bin', () => {
    const files = [
      { path: `$Recycle.Bin\\${SID}\\$R1.txt`, alloc: 4096 },
      { path: '$Recycle.Bin\\S-1-5-21-2\\$R2.txt', alloc: 4096 },
      { path: 'Users\\Test\\AppData\\Local\\D3DSCache\\x', alloc: 4096 },
      { path: 'Windows.old\\x', alloc: 4096 }
    ]
    const header = { volume: { letter: 'D', path: 'D:\\', system: false } }
    for (const c of CATALOG) for (const sid of [SID, null]) for (const h of [undefined, header]) check({ files, header: h }, c, [], { ...PLACES, sid })
  })
  // ---------------------------------------------------------------- errors of the engine, each with its smallest disk

  const real1 = (id: string): CleanCategory => CATALOG.find((c) => c.id === id)!
  const old = { alloc: MB, mtime: oldDate, ctime: oldDate }

  /** catalog.ts:93 looks for `.git` only below the thing, never at the thing itself. */
  it.fails('a repository right in Pobrane: its `.git` is not for cleaning', () => {
    check({ files: [{ path: 'Users\\Test\\Downloads\\.git\\HEAD', ...old }] }, real1('downloads'), [])
  })

  /** The same from the other side: the thing lies in a repository, and nobody looks above it. */
  it.fails('a repository right in Pobrane: its files are not for cleaning', () => {
    const made = { files: [{ path: 'Users\\Test\\Downloads\\program.cs', ...old }], dirs: [{ path: 'Users\\Test\\Downloads\\.git' }] }
    expect(findCategory(new ScanView('x', make(made)), real1('downloads'), PLACES, NOW).items.map((i) => i.path)).not.toContain('C:\\Users\\Test\\Downloads\\program.cs')
  })

  /** catalog.ts:65 knows `.git`, `.hg`, `.svn`; kinds.ts:68 calls a folder with `node_modules` or `.venv` code as well. */
  it.fails('a folder that „Rodzaje” calls code is not for cleaning', () => {
    const bytes = make({ files: [{ path: 'Users\\Test\\Downloads\\strona\\node_modules\\pakiet\\index.js', ...old }] })
    const v = new ScanView('x', bytes)
    const folder = readDisk(bytes).all.find((t) => t.name === 'strona')!
    expect(v.row(folder.id).kind).toBe('kod')
    expect(findCategory(v, real1('downloads'), PLACES, NOW).items).toEqual([])
  })

  /** catalog.ts:90,110 take the latest known date, so a file without one hides behind its neighbour. */
  it.fails('a file without a date makes the age of its folder unknown', () => {
    const files = [
      { path: 'Users\\Test\\Downloads\\x\\a.bin', ...old },
      { path: 'Users\\Test\\Downloads\\x\\b.bin', alloc: MB }
    ]
    check({ files }, real1('downloads'), [])
  })

  /** docs/kontrakty.md 8: one thing of the cloud or of code holds the whole bin; catalog.ts:76 lets both through on purpose. */
  it.fails('code in the bin holds it back, as the contract says', () => {
    check({ files: [{ path: `$Recycle.Bin\\${SID}\\$R1\\.git\\HEAD`, ...old }] }, real1('recycle-bin'), [])
  })
})
