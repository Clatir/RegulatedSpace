import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { KINDS } from '@scan/kinds'
import { ScanView } from '@scan/view'
import { clusters, link, make, readDisk, shuffle, total } from './dysk'
import { kindOf, kindTotals } from './rodzaje'

const RUNS = 1500
const FOLDERS = [
  'Users\\Test\\Documents',
  'Users\\Test\\Downloads\\stare',
  'Users\\Test\\Videos',
  'Windows\\System32',
  'Program Files\\Program',
  'Program Files\\Epic Games\\Gra',
  'Program Files (x86)\\Steam\\steamapps\\common\\Gra\\dane',
  'SteamLibrary\\steamapps\\common\\Druga',
  'Moje\\biblioteka\\steamapps\\common\\Piata',
  'XboxGames\\Trzecia\\Content',
  'Riot Games\\Czwarta',
  '$Recycle.Bin\\S-1-5-21-1\\$RABC',
  'System Volume Information',
  'Users\\Test\\projekt',
  'Users\\Test\\projekt\\.git',
  'Users\\Test\\projekt\\src',
  'Users\\Test\\strona\\node_modules\\pakiet'
]
const NAMES = ['film.mp4', 'FILM.MKV', 'zdjecie.jpg', 'obraz.png', 'utwor.mp3', 'glos.wav', 'list.docx', 'umowa.PDF', 'notatki.txt', 'paczka.zip', 'kopia.7z', 'maszyna.vdi', 'dysk.vhdx', 'dane.xyz', 'bez rozszerzenia']

const disk = fc.record({
  files: fc.array(
    fc.record({ path: fc.tuple(fc.constantFrom(...FOLDERS), fc.constantFrom(...NAMES)).map((x) => x.join('\\')), alloc: clusters, link }),
    { maxLength: 14 }
  ),
  dirs: fc.array(fc.record({ path: fc.constantFrom(...FOLDERS), alloc: clusters }), { maxLength: 3 }),
  shuffle
})

describe('kinds against the oracle', () => {
  it('every file has the kind the documents give it, and the kinds are the whole scan', async () => {
    await fc.assert(
      fc.property(disk, (made) => {
        const bytes = make(made)
        const d = readDisk(bytes)
        const v = new ScanView('x', bytes)
        for (const t of d.all) if (!t.dir) expect([t.path, KINDS[v.kinds.kind[t.id]!]]).toEqual([t.path, kindOf(t)])
        const rows = v.kindRows()
        expect(total(rows.map((r) => r.alloc))).toBe(total(d.all.map((t) => t.alloc)))
        const want = kindTotals(d)
        let free = 0
        for (const kind of KINDS) {
          const [got, least] = [rows.find((r) => r.kind === kind), want.kinds[kind]]
          expect([kind, got?.files ?? 0]).toEqual([kind, least?.files ?? 0])
          const more = (got?.alloc ?? 0) - (least?.alloc ?? 0)
          expect(more).toBeGreaterThanOrEqual(0)
          free += more
        }
        expect(free).toBe(want.free)
      }),
      { numRuns: RUNS }
    )
  })

  it('the largest places of a kind do not lie in each other and never add up to more than the kind', async () => {
    await fc.assert(
      fc.property(disk, (made) => {
        for (const r of new ScanView('x', make(made)).kindRows()) {
          expect(total(r.top.map((x) => x.alloc))).toBeLessThanOrEqual(r.alloc)
          for (const a of r.top) for (const b of r.top) if (a !== b) expect(b.path.startsWith(`${a.path}\\`)).toBe(false)
        }
      }),
      { numRuns: 300 }
    )
  })
  /**
   * An error of the engine (kinds.ts:68,115): cleaning knows a repository also by `.hg`, `.svn` and by a `.git` that is a file
   * (a worktree, a submodule), the kinds do not. The same folder is code on one screen and films on another.
   */
  it.fails.each([
    ['a worktree', { files: [{ path: 'Users\\Test\\drzewo\\.git', alloc: 0 }] }],
    ['Mercurial', { files: [], dirs: [{ path: 'Users\\Test\\drzewo\\.hg' }] }]
  ])('a repository is code: %s', (_, mark) => {
    const bytes = make({ ...mark, files: [...mark.files, { path: 'Users\\Test\\drzewo\\film.mp4', alloc: 4096 }] })
    const film = readDisk(bytes).all.find((t) => t.name === 'film.mp4')!
    expect(new ScanView('x', bytes).row(film.id).kind).toBe('kod')
  })
})
