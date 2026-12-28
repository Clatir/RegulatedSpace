import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { KindId } from '@shared/api'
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
        const used = (o: Partial<Record<KindId, { alloc: number; files: number }>>) => Object.fromEntries(Object.entries(o).filter(([, r]) => r.alloc || r.files))
        expect(used(Object.fromEntries(rows.map((r) => [r.kind, { alloc: r.alloc, files: r.files }])))).toEqual(used(want))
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
})
