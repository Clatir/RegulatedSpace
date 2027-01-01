/** The walk of folders for disks without a file table (helper/src/Walk), read back by the engine of the window. */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { F } from '@shared/scanFormat'
import { nameOf } from '@scan/scan'
import { ScanView } from '@scan/view'

let dir = ''
let program = ''
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'rs-walk-'))
  execFileSync('dotnet', ['build', resolve('helper/tests/walk-cli/walk-cli.csproj'), '-c', 'Release', '-v', 'q', '--nologo', '-o', join(dir, 'bin'), `-p:BaseIntermediateOutputPath=${join(dir, 'obj')}/`], { stdio: 'inherit' })
  program = join(dir, 'bin', 'walk-cli.dll')
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function walk(lines: string[], fs = 'NTFS'): ScanView {
  const out = join(dir, 'wynik.rss')
  execFileSync('dotnet', [program, out, fs], { input: lines.join('\n') })
  return new ScanView('w', readFileSync(out))
}
const file = (path: string, alloc: number, o: { size?: number; attributes?: number; tag?: number; id?: number } = {}): string =>
  `F|${path}|${alloc}|${o.size ?? alloc}|${(o.attributes ?? 0x20).toString(16)}|${(o.tag ?? 0).toString(16)}|${o.id ?? 0}`
const find = (v: ScanView, name: string): number => Array.from({ length: v.s.n }, (_, i) => i).find((i) => nameOf(v.s, i) === name)!

describe('walk of folders', () => {
  it('gives the same sums as the folders have, and the facts of the disk', () => {
    const v = walk(['D|a', 'D|a\\b', file('a\\b\\x', 8192, { size: 5000 }), file('a\\y', 4096), file('z', 0, { size: 100 }), 'D|pusty'])
    expect(v.summary()).toMatchObject({ files: 3, folders: 3, balance: { files: 12288, complete: true }, volume: { path: 'N:\\', label: 'Dane "wspólne"', kind: 'network' }, startedAt: 1000, finishedAt: 2000 })
    expect(v.row(find(v, 'a'))).toMatchObject({ alloc: 12288, size: 9096, files: 2, path: 'N:\\a' })
    expect(v.s.header.windows).toEqual({ usedBefore: 5, usedAfter: 7, freeAfter: 8 })
    expect(v.row(find(v, 'z')).mtime).toBeGreaterThan(1.6e12)
  })

  it('counts a file with two names once, at the shorter path, but only on NTFS', () => {
    const lines = ['D|dlugi folder', 'D|k', file('dlugi folder\\a', 4096, { id: 7 }), file('k\\a', 4096, { id: 7 })]
    const v = walk(lines)
    expect(v.summary().balance.files).toBe(4096)
    expect(v.row(find(v, 'k')).alloc).toBe(4096)
    expect(v.otherNames(find(v, 'a'))).toHaveLength(1)
    expect(walk(lines, 'exFAT').summary().balance.files).toBe(8192)
  })

  it('on ReFS knows a file by the whole 128 bits of its number, never by a half of it', () => {
    const wide = (path: string, high: number): string => `${file(path, 4096, { id: 7 })}|${high}`
    const lines = ['D|dlugi folder', 'D|k', wide('dlugi folder\\a', 3), wide('k\\a', 3)]
    const v = walk(lines, 'ReFS')
    expect(v.summary().balance.files).toBe(4096)
    expect(v.otherNames(find(v, 'a'))).toHaveLength(1)
    // The lower half repeats in every folder there.
    expect(walk([...lines, wide('k\\b', 4)], 'ReFS').summary().balance.files).toBe(8192)
    // One answer without the whole number: nobody knows which files are one.
    expect(walk([...lines, file('k\\c', 4096, { id: 9 })], 'ReFS').summary().balance.files).toBe(12288)
    expect(walk(lines, 'exFAT').summary().balance.files).toBe(8192)
  })

  it('does not take a number for one file when the sizes differ', () => {
    expect(walk([file('a', 4096, { id: 7 }), file('b', 8192, { id: 7 })]).summary().balance.files).toBe(12288)
  })

  it('does not enter a link and knows what lies only in the cloud', () => {
    const v = walk([file('skrot', 0, { attributes: 0x410, tag: 0xa0000003 }), file('nieznany', 0, { attributes: 0x410 }), file('chmura', 0, { size: 9e9, attributes: 0x400400, tag: 0x9000701a })])
    expect(v.s.header.skipped).toEqual([])
    expect(v.s.flags[find(v, 'skrot')]! & F.SURROGATE).toBeTruthy()
    expect(v.s.flags[find(v, 'chmura')]! & (F.CLOUD | F.RECALL)).toBe(F.CLOUD | F.RECALL)
  })

  it('names each folder it could not read and goes on', () => {
    const v = walk(['D|zakazany', 'E|zakazany\\|denied|0', 'D|obok', file('obok\\x', 4096)])
    expect(v.s.header.skipped).toEqual([{ path: 'N:\\zakazany\\', reason: 'denied', detail: 'powód' }])
    expect(v.summary().balance).toMatchObject({ files: 4096, complete: false })
    expect(v.s.flags[find(v, 'zakazany')]! & F.DENIED).toBeTruthy()
  })

  it('says „nie wiadomo” about every folder it could not read, whatever the reason', () => {
    const reasons = ['denied', 'busy', 'damaged', 'changed']
    const v = walk(reasons.flatMap((r) => [`D|${r}`, `E|${r}\\|${r}|0`]))
    expect(v.s.header.skipped.map((s) => s.reason).sort()).toEqual([...reasons].sort())
    for (const r of reasons) expect(v.s.flags[find(v, r)]! & F.DENIED, r).toBeTruthy()
  })

  it('a disk that went away: every folder is named or counted, and none is said to be empty', () => {
    const v = walk(Array.from({ length: 30 }, (_, i) => [`D|f${i}`, `E|f${i}\\|offline|0`]).flat())
    const skipped = v.s.header.skipped
    const named = skipped.filter((s) => s.path !== 'N:\\').length
    const counted = Number(/nie dotarł: (\d+)\.$/.exec(skipped.at(-1)!.detail)![1])
    expect(named + counted).toBe(30)
    expect(Array.from({ length: 30 }, (_, i) => v.s.flags[find(v, `f${i}`)]! & F.DENIED).every(Boolean)).toBe(true)
  })

  it('does not go round when a server follows links that lead back up', () => {
    const film = 'film'
    const inside = walk(['D|a|5', 'D|a\\b|6', file(`a\\b\\${film}`, 1 << 30, { id: 7 }), 'L|a\\b\\w górę|a|5', 'L|a\\b\\w miejscu|a\\b|6'], 'inny')
    expect(inside.s.n).toBe(6)
    // Nobody went in, so each is told with its reason.
    expect(inside.s.header.skipped.map((x) => `${x.path} ${x.reason}`).sort()).toEqual(['N:\\a\\b\\w górę\\ link', 'N:\\a\\b\\w miejscu\\ link'])
    expect(inside.summary().balance.files).toBe(1 << 30)
    expect(inside.s.flags[find(inside, 'w górę')]! & F.SURROGATE).toBeTruthy()
    // The number of the root itself is not known, so one of these links is entered, and the others are the same folder again.
    const root = walk([file(film, 1 << 30, { id: 7 }), 'L|w1||3', 'L|w2||3', 'L|w3||3'])
    expect(root.s.n).toBe(1 + 4 + 4)
    expect(root.summary().balance.files).toBe(1 << 30)
  })

  it('enters a folder whose number repeats although it is another folder', () => {
    const v = walk(['D|a|5|133000000000000000', 'D|a\\b|5|133100000000000000', file('a\\b\\x', 4096), 'D|c|0', 'D|c\\d|0', file('c\\d\\y', 4096)], 'inny')
    expect(v.summary().balance.files).toBe(8192)
  })

  it('tries again after a break in the network, and says so when the disk is gone', () => {
    const lines = ['D|a', file('a\\x', 4096)]
    expect(walk([...lines, 'E|a\\|offline|2']).s.header.skipped).toEqual([])
    const v = walk([...Array.from({ length: 40 }, (_, i) => [`D|f${i}`, `E|f${i}\\|offline|0`]).flat(), ...lines])
    expect(v.s.header.skipped.at(-1)).toMatchObject({ path: 'N:\\', reason: 'offline' })
    expect(v.s.header.skipped.length).toBeLessThan(8)
    expect(v.summary().balance.reasons).toContain('Dysk sieciowy przestał odpowiadać.')
  })

  describe('asks a server for as many folders at once as it can take (WalkPace)', () => {
    const tree = (folders: number): string[] => Array.from({ length: folders }, (_, i) => [`D|f${i}`, file(`f${i}\\x`, 4096)]).flat()
    /** The scan, and: how many at once at most, how many answers never came, how many of these folders were asked for again at once. */
    const from = (lines: string[]): { v: ScanView; most: number; late: number; again: number } => {
      const out = join(dir, 'kolejka.rss')
      const said = execFileSync('dotnet', [program, out, 'NTFS'], { input: lines.join('\n'), encoding: 'utf8' })
      const [most, late, again] = said.trim().split('|').map(Number)
      return { v: new ScanView('w', readFileSync(out)), most: most!, late: late!, again: again! }
    }

    it('a slow one that answers one after another gives the whole disk, and nobody waits for a minute', () => {
      // 5 seconds of the walk for each answer: the last of 32 would wait for 160 of them.
      const r = from(['Q|100|1|20|0', ...tree(60)])
      expect(r.v.s.header.skipped).toEqual([])
      expect(r.v.summary().balance.files).toBe(60 * 4096)
      expect([r.most, r.late]).toEqual([8, 0])
    })

    it('one so slow that even a few have to wait for a minute is asked for a few again, and gives the whole disk too', () => {
      const r = from(['Q|180|1|20|0', ...tree(40)])
      expect(r.v.s.header.skipped).toEqual([])
      expect(r.v.summary().balance.files).toBe(40 * 4096)
      expect(r.late).toBeGreaterThan(0)
      expect(r.again).toBeLessThanOrEqual(3)
    })

    it('a quick one that gets very slow while it is asked for 32 at once gives the whole disk', () => {
      // 7 seconds of the walk each, and it works on for those who have given up: the few that ask again stand behind all 32.
      const r = from(['Q|0|1|20|0|150|140', ...tree(190)])
      expect(r.v.s.header.skipped).toEqual([])
      expect(r.v.summary().balance.files).toBe(190 * 4096)
      expect(r.late).toBeGreaterThan(8)
      expect(r.again).toBeLessThanOrEqual(3)
    })

    it('a quick one is soon asked for 32 at once', () => {
      const r = from(['Q|4|64|1000|0', ...tree(400)])
      expect(r.v.summary().balance.files).toBe(400 * 4096)
      expect([r.most, r.late]).toEqual([32, 0])
    })

    it('one that is gone in the middle is given up after a few more questions, and every folder is told of', () => {
      const r = from(['Q|1|64|20|100', ...tree(300)])
      const skipped = r.v.s.header.skipped
      expect(skipped.at(-1)).toMatchObject({ path: 'N:\\', reason: 'offline' })
      expect(skipped.length - 1 + Number(/nie dotarł: (\d+)\.$/.exec(skipped.at(-1)!.detail)![1])).toBe(300 - 99)
      // All that were on their way, four more times for three of them, and two that took the place of the first given up.
      expect(r.late).toBeLessThanOrEqual(32 + 4 * 3 + 2)
    })
  })
})

/**
 * Lists as Samba 4.19 sent them (`wide links = yes`), with the links on its side: projekt\\zdjecia → Photos, projekt\\album → a folder
 * outside of the share, wydania\\najnowsze and wydania\\zz → v3 beside them, skrot → Photos, film\\okladka.jpg → a file of Photos.
 * `po`: with projekt, wydania, skrot and film moved, in this order, into a quarantine.
 */
const SAMBA = JSON.parse(readFileSync(resolve('tests/ntfs/samba-lista.json'), 'utf8')) as Record<'przed' | 'po', Record<string, string>>
const samba = (when: 'przed' | 'po'): string[] => Object.entries(SAMBA[when]).map(([path, list]) => `B|${path}|${list}`)
const taken = (n: number): string => `$RegulatedSpace.Quarantine.siec\\${String(n).padStart(32, '0')}\\item`
const ask = (lines: string[]): string[] => execFileSync('dotnet', [program, join(dir, 'wynik.rss'), 'NTFS'], { input: lines.join('\n'), encoding: 'utf8' }).trimEnd().split('\n')

describe('links a server follows by itself (helper/src/Walk/ServerLinks.cs)', () => {
  const linked = (v: ScanView, path: string): boolean => !!(v.s.flags[Array.from({ length: v.s.n }, (_, i) => i).find((i) => v.row(i).path === `N:\\${path}`)!]! & F.SURROGATE)

  it('show in the number of the folder they lie in, in the words of a real server', () => {
    const [root, project, src, photos, album, skrot] = ask([...samba('przed'), ...['', 'projekt\\', 'projekt\\src\\', 'projekt\\zdjecia\\', 'projekt\\album\\', 'skrot\\'].map((p) => `P|${p}`)]).map((l) => l.split('|')) as [string, string, string][]
    expect([project![1], src![1], skrot![1]]).toEqual([root![0], project![0], root![0]])
    // Not in the folder they were found in.
    for (const link of [photos!, album!]) expect(Number(link[1]) > 0 && link[1] !== project![0]).toBe(true)
    expect(photos![1]).toBe(root![0])
  })

  it('are not entered by the scan, so that nothing is counted twice', () => {
    const v = walk(samba('przed'))
    for (const p of ['projekt\\zdjecia', 'projekt\\album', 'skrot', 'wydania\\v3', 'wydania\\zz']) expect(linked(v, p), p).toBe(true)
    for (const p of ['Photos', 'Photos\\2019', 'projekt', 'projekt\\src', 'projekt\\src\\g', 'wydania\\najnowsze', 'wydania\\najnowsze\\x']) expect(linked(v, p), p).toBe(false)
    // Photos, projekt\src, wydania and film; the link to a file is known by the number of the file.
    expect(v.summary().balance).toMatchObject({ files: 7 * 8192, complete: true })
    expect(v.s.header).not.toHaveProperty('serverLinks')
  })

  it.each([
    ['says „in the root” of every folder', 'U|root'],
    ['says of every folder that it lies in itself', 'U|self'],
    ['says nothing', '']
  ])('of a server that %s are not known, and everything is counted as before', (_, line) => {
    const v = walk([...(line ? [line] : []), 'D|a|5', 'D|a\\b|6', 'D|a\\b\\c|7', file('a\\b\\c\\x', 4096), 'D|a\\d|8', file('a\\d\\y', 4096), 'D|e|9', file('e\\z', 4096)])
    expect(v.summary().balance.files).toBe(3 * 4096)
    expect(v.s.header).toMatchObject({ serverLinks: 'unknown' })
  })

  it('stop the way to a thing, so that nothing comes back from the quarantine to another place', () => {
    expect(ask([...samba('przed'), ...['projekt\\zdjecia\\2019', 'projekt\\album', 'projekt\\src\\g', 'Photos\\2019'].map((p) => `V|${p}`)])).toEqual(['zdjecia', 'album', '-', '-'])
    // The numbers of this server prove nothing, and moving takes nobody's files away.
    expect(ask(['U|root', 'D|a|5', 'D|a\\b|6', 'D|a\\b\\c|7', 'V|a\\b\\c'])).toEqual(['-'])
  })

  it('make a second name of what lies beside them, and then nobody knows which of the two is the link', () => {
    const lines = ['U|real', 'D|w|2', 'D|w\\v3|6', 'L|w\\najnowsze|w\\v3|6', 'D|w\\inny|7', file('w\\film', 4096, { id: 8 }), file('w\\skrot', 4096, { id: 8 }), file('w\\sam', 4096, { id: 9 })]
    expect(ask([...lines, 'Y|w\\v3|1', 'Y|w\\najnowsze|1', 'Y|w\\inny|1', 'Y|w\\film|1', 'Y|w\\sam|1'])).toEqual(['najnowsze', 'v3', '-', 'skrot', '-'])
    // Two real names of one file.
    expect(ask([...lines, 'Y|w\\film|2'])).toEqual(['-'])
  })

  it('are told also when the folder itself has nobody to ask, by what the rest of the disk says', () => {
    const lines = ['U|real', 'D|a|5', 'D|a\\b|6', 'D|poza|7', file('poza\\x', 4096), 'L|a\\skrot|poza|7']
    const v = walk(lines)
    expect([linked(v, 'a\\skrot'), v.summary().balance.files]).toEqual([true, 4096])
    // Only folders in the root: „in the root” of all of them proves nothing.
    expect(walk(['U|real', 'D|a|5', 'D|poza|7', 'D|poza\\w|8', file('poza\\w\\x', 4096), 'L|a\\skrot|poza\\w|8']).summary().balance.files).toBe(4096)
  })
})

describe('a server on a disk without lasting numbers, as a NAS with exFAT', () => {
  const tree = Array.from({ length: 30 }, (_, i) => [`D|f${i}|${10 * i + 10}`, `D|f${i}\\g|${10 * i + 11}`, `D|f${i}\\g\\h|${10 * i + 12}`, file(`f${i}\\g\\h\\x`, 4096, { id: 10 * i + 13 })]).flat()

  it.each([1, 2, 7, 40, 500])('is scanned whole when its folders get new numbers after every %i lists', (n) => {
    const v = walk(['U|real', `R|${n}`, ...tree])
    expect(v.summary()).toMatchObject({ files: 30, folders: 90, balance: { files: 30 * 4096 } })
    expect(v.s.header.skipped).toEqual([])
    expect(counted(['U|real', `R|${n}`, ...tree], ['f3\\g'])[0]).toMatchObject({ files: 1, link: '-' })
  })

  it('still shows its links, and names each of them', () => {
    const v = walk(['U|real', 'R|40', ...tree, 'L|f1\\skrot|f2\\g|21', 'L|f3\\obok|f3\\g|41'])
    expect(v.summary().files).toBe(30)
    expect(v.s.header.skipped.map((s) => [s.path, s.reason]).sort()).toEqual([
      ['N:\\f1\\skrot\\', 'link'],
      ['N:\\f3\\obok\\', 'link']
    ])
  })
})

describe('removing for good from a server (helper/src/Files/NetRemoval.cs)', () => {
  const Q = 'q\\1\\item'
  /** A guard outside of the thing: whatever happens, it stays. */
  const GUARD = ['D|poza|20', file('poza\\straznik', 4096), 'D|poza\\w|21', file('poza\\w\\straznik', 4096)]
  const base = (...more: string[]): string[] => ['U|real', ...GUARD, 'D|q|2', 'D|q\\1|3', `D|${Q}|4`, file(`${Q}\\a`, 4096), `D|${Q}\\p|5`, file(`${Q}\\p\\b`, 4096), ...more]
  const remove = (lines: string[], what = `X|${Q}`): [string, string] => ask([...lines, what]) as [string, string]
  const SAFE = 'poza\\straznik,poza\\w\\straznik'

  it('takes everything in the thing and nothing else', () => {
    expect(remove(base())).toEqual(['2|8192|4|', SAFE])
  })

  it('touches nothing when a link in the thing leads out of it, or the thing itself is a link', () => {
    for (const target of ['poza', 'poza\\w']) {
      const [said, left] = remove(base(`L|${Q}\\p\\skrot|${target}|${target === 'poza' ? 20 : 21}`))
      expect(said).toBe('odmowa|„item\\p\\skrot” to na serwerze dowiązanie do innego miejsca. Usuwanie stąd skasowałoby pliki, które tam leżą. Nic nie zostało usunięte. Przywróć tę rzecz i usuń ją na samym serwerze.')
      expect(left).toBe([SAFE, `${Q}\\a`, `${Q}\\p\\b`, `${Q}\\p\\skrot`].sort().join(','))
    }
    const [said, left] = remove(['U|real', ...GUARD, 'D|q|2', 'D|q\\1|3', `L|${Q}|poza|20`])
    expect(said).toMatch(/^odmowa\|„item” to na serwerze dowiązanie/)
    expect(left).toBe(`${SAFE},${Q}`)
  })

  it('takes a folder with two names once, whichever of them is the link, and leaves nothing behind', () => {
    for (const [real, link] of [['v3', 'najnowsze'], ['v3', 'zz']] as const) {
      const lines = base(`D|${Q}\\${real}|6`, file(`${Q}\\${real}\\w`, 4096), `D|${Q}\\${real}\\x|7`, `L|${Q}\\${link}|${Q}\\${real}|6`)
      expect(counted(lines, [Q])[0]).toMatchObject({ files: 3, bytes: 3 * 4096, link: '-', unsure: '-' })
      expect(remove(lines), link).toEqual(['3|12288|8|', SAFE])
    }
    // A link to a link, and one more.
    expect(remove(base(`D|${Q}\\v3|6`, file(`${Q}\\v3\\w`, 4096), `L|${Q}\\a1|${Q}\\v3|6`, `L|${Q}\\b2|${Q}\\a1|6`, `L|${Q}\\zz|${Q}\\a1|6`))).toEqual(['3|12288|9|', SAFE])
  })

  it('says that a link stayed when the server only pretends to remove it, and gives it its name back', () => {
    const [said, left] = remove(base('K', `D|${Q}\\v3|6`, file(`${Q}\\v3\\w`, 4096), `L|${Q}\\zz|${Q}\\v3|6`))
    expect(said).toMatch(/^3\|12288\|4\|Serwer nie potwierdza, że „zz” zniknęło/)
    expect(left).toBe(`${SAFE},${Q}\\zz`)
    // The thing itself.
    expect(remove(['K', 'U|real', ...GUARD, 'D|q|2', 'D|q\\1|3', 'D|q\\2|4', `L|${Q}|q\\2|4`])[1]).toBe(`${SAFE},${Q}`)
  })

  it('stops at a folder that became a link after it was weighed', () => {
    const [said, left] = remove(base(), `X|${Q}|W|poza`)
    expect(said).toBe('1|4096|1|„p” to na serwerze dowiązanie do innego miejsca. Usuwanie stąd skasowałoby pliki, które tam leżą.')
    expect(left).toContain(SAFE)
  })

  it('stops at a folder that became a link after it was opened, though the files behind it look the same', () => {
    const lines = base(file(`${Q}\\p\\c`, 4096, { id: 33 }), file('poza\\c', 4096, { id: 31 }))
    expect(remove(lines)[0]).toBe('3|12288|5|')
    const [said, left] = remove(lines, `X|${Q}|O|poza`)
    // The other files here have no numbers, so nothing more can be asked of them.
    expect(said).toContain('Ta rzecz zmieniła się po ważeniu („p\\c”).')
    expect(left.split(',')).toContain('poza\\c')
  })

  it.each([1, 3, 8, 30])('takes everything also when the server gives new numbers after every %i lists', (n) => {
    const lines = base(`R|${n}`, ...[1, 2, 3, 4, 5, 6].flatMap((i) => [`D|${Q}\\p\\${i}|${40 + i}`, file(`${Q}\\p\\${i}\\x`, 4096, { id: 50 + i }), file(`${Q}\\p\\${i}\\y`, 4096, { id: 60 + i })]))
    const [said, left] = remove(lines)
    // Too often for anybody to tell where a folder lies: then nothing goes.
    if (n === 1) expect(said).toMatch(/^odmowa\|Serwer nie mówi, gdzie naprawdę leży folder|^odmowa\|Ten serwer nie podaje/)
    else expect([said, left]).toEqual(['14|57344|22|', SAFE])
  })

  it('does not enter a folder with another one mounted over it, and removes the rest', () => {
    const lines = base('D|poza\\wspólne|22', file('poza\\wspólne\\umowa', 4096), `M|${Q}\\p\\zamont|poza\\wspólne`)
    // No number tells: it lies where it stands.
    expect(counted(lines, [Q])[0]).toMatchObject({ files: 3, link: '-', unsure: '-' })
    const [said, left] = remove(lines)
    expect(said).toMatch(/^2\|8192\|2\|Serwer nie pozwala zmienić nazwy folderu „p\\zamont”: coś w nim jest otwarte albo to miejsce podłączone/)
    expect(left).toBe([SAFE, 'poza\\wspólne\\umowa', `${Q}\\p\\zamont`].join(','))
  })

  it('does not enter it through a link beside it either, whichever of the two names comes first', () => {
    for (const link of ['a-skrót', 'zz-skrót']) {
      const lines = base('D|poza\\wspólne|22', file('poza\\wspólne\\umowa', 4096), `M|${Q}\\p\\v3|poza\\wspólne`, `L|${Q}\\p\\${link}|${Q}\\p\\v3|22`)
      const [said, left] = remove(lines)
      expect(left.split(','), link).toContain('poza\\wspólne\\umowa')
      expect(said, link).toMatch(/^2\|8192\|\d\|Serwer nie pozwala zmienić nazwy folderu „p\\v3”/)
    }
  })

  it('says that the disk is full when that is why a folder gets no other name', () => {
    const full = remove(base(`D|${Q}\\p\\w|7`, file(`${Q}\\p\\w\\d`, 4096), 'G|w|112'))
    expect(full).toEqual(['2|8192|2|Na dysku sieciowym nie ma miejsca na sprawdzenie folderu „p\\w”, więc został w kwarantannie. Zwolnij na nim trochę miejsca i usuń tę rzecz ponownie.', `${SAFE},${Q}\\p\\w\\d`])
  })

  it('stops when a folder does not get its name back, and the next „Przywróć” gives it', () => {
    const lines = base('Z|p', `D|${Q}\\r|6`, file(`${Q}\\r\\c`, 4096), `D|${Q}\\p\\w|7`, file(`${Q}\\p\\w\\d`, 4096))
    const [said, left] = remove(lines)
    expect(said).toBe('1|4096|1|Usuwanie zostało przerwane: serwer nie pozwolił oddać nazwy folderowi „p”, który nazywa się teraz „p~1a2b3c4d”. „Przywróć” odda mu właściwą.')
    expect(left).toBe([SAFE, `${Q}\\p~1a2b3c4d\\b`, `${Q}\\p~1a2b3c4d\\w\\d`, `${Q}\\r\\c`].join(','))
    expect(ask([...lines, `X|${Q}`, `H|${Q}`])[2]).toBe([SAFE, `${Q}\\p\\b`, `${Q}\\p\\w\\d`, `${Q}\\r\\c`].join(','))
    // Cut off twice, or the removal is repeated before anybody restores: the ending says it as often.
    expect(ask([...base(`D|${Q}\\x~1a2b3c4d~1a2b3c4d|6`, file(`${Q}\\x~1a2b3c4d~1a2b3c4d\\c`, 4096)), `H|${Q}`])[0]).toBe([SAFE, `${Q}\\a`, `${Q}\\p\\b`, `${Q}\\x\\c`].join(','))
    expect(remove(base(`D|${Q}\\x~1a2b3c4d|6`, file(`${Q}\\x~1a2b3c4d\\c`, 4096)))).toEqual(['3|12288|6|', SAFE])
  })

  it('does not count as gone what the server only agreed to remove', () => {
    const lines = base(file(`${Q}\\p\\c`, 8192), `T|${Q}\\p\\b`)
    const [said, left] = remove(lines)
    expect(said).toBe('2|12288|2|Serwer nie potwierdza, że „p\\b” zniknęło, więc to zostało w kwarantannie.')
    expect(left).toBe(`${SAFE},${Q}\\p\\b`)
  })

  it('asks no numbers of a server that marks its links itself, because some of its disks have none', () => {
    const lines = ['S', ...base().slice(1)]
    expect(remove(lines)).toEqual(['2|8192|4|', SAFE])
    expect(walk(lines).s.header).not.toHaveProperty('serverLinks')
    expect(walk(lines.slice(1)).s.header.serverLinks).toBe('unknown')
  })

  it.each([['U|root'], ['U|self'], ['']])('touches nothing on a server whose numbers prove nothing (%s)', (line) => {
    const [said, left] = remove([...base().slice(1), ...(line ? [line] : [])])
    expect(said).toMatch(/^odmowa\|Ten serwer nie podaje prawdziwych numerów folderów, więc nie wiadomo, gdzie naprawdę leży „item(\\p)?”\. .* Nic nie zostało usunięte\./)
    expect(left).toBe(`${SAFE},${Q}\\a,${Q}\\p\\b`)
    // A file is no folder of another place.
    expect(remove([...GUARD, 'D|q|2', 'D|q\\1|3', file(Q, 4096), ...(line ? [line] : [])])[0]).toBe('1|4096|1|')
  })

  it('knows the three kinds of links on a real server, also after the move into the quarantine', () => {
    const said = counted(samba('po'), [1, 2, 3, 4].map(taken)) as Counted[]
    // Leads out of the thing; stands beside its target; the thing itself leads to its former neighbour; no folder at all.
    expect(said.map((c) => [c.files, c.link, c.unsure])).toEqual([[2, '\\zdjecia', '-'], [2, '-', '-'], [0, '', '-'], [1, '-', '-']])
  })
})

/** Files, size on disk, and the two marks. */
interface Counted {
  files: number
  bytes: number
  stamp: string
  content: string
  /** The first link the server follows by itself, and the first folder that may be one; „-” = there is none. */
  link: string
  unsure: string
}
function counted(lines: string[], paths: string[], fs = 'NTFS'): (Counted | string)[] {
  const said = execFileSync('dotnet', [program, join(dir, 'wynik.rss'), fs], { input: [...lines, ...paths.map((p) => `N|${p}`)].join('\n'), encoding: 'utf8' })
  return said.trim().split('\n').map((l) => {
    const [files, bytes, stamp, content, link, unsure] = l.split('|')
    return stamp ? { files: Number(files), bytes: Number(bytes), stamp, content: content!, link: link!, unsure: unsure! } : l
  })
}
const count = (lines: string[], path: string, fs?: string): Counted => counted(lines, [path], fs)[0] as Counted

describe('the count of one thing on a network disk (helper/src/Files/NetContent.cs)', () => {
  const link = { attributes: 0x410, tag: 0xa0000003 }
  const LINES = [
    'D|a|5', 'D|a\\b|6', file('a\\b\\x', 8192, { size: 5000 }), file('a\\y', 4096), file('z', 0, { size: 100 }), 'D|pusty', file('a\\skrót', 4096, link), 'L|a\\b\\w górę|a|5',
    'D|k', file('k\\jeden', 4096, { id: 7 }), file('k\\drugi', 4096, { id: 7 }), file('k\\trzeci', 4096, { id: 8 }), file('k\\inny', 8192, { id: 8 }), 'D|k\\@eaDir', file('k\\@eaDir\\mini.jpg', 4096)
  ]

  it.each(['NTFS', 'inny'])('is the same as in the scan of the whole disk (%s)', (fs) => {
    const v = walk(LINES, fs)
    const nodes = Array.from({ length: v.s.n - 1 }, (_, i) => v.row(i + 1))
    const numbers = counted(LINES, nodes.map((r) => r.path.slice(3)), fs) as Counted[]
    expect(numbers).toHaveLength(nodes.length)
    for (const [i, r] of nodes.entries()) {
      // The scan keeps a file with two names at one of them, and nobody asks for the other one alone.
      if (r.path === 'N:\\k\\drugi' || r.path === 'N:\\k\\jeden') continue
      expect({ files: numbers[i]!.files, bytes: numbers[i]!.bytes }, r.path).toEqual({ files: r.files, bytes: r.alloc })
    }
  })

  it('has another mark after any change of a name, a size, an attribute or the date of a file, and the same after a rename of the thing', () => {
    const base = count(LINES, 'a')
    const change = (from: string, to: string): Counted => count(LINES.map((l) => l.replace(from, to)), 'a')
    expect(change('a\\y|4096|4096', 'a\\y|4096|4095').stamp).not.toBe(base.stamp)
    expect(change('a\\y|4096|4096|20', 'a\\y|4096|4096|22').stamp).not.toBe(base.stamp)
    expect(change('a\\y|', 'a\\Y|').stamp).not.toBe(base.stamp)
    // Samba keeps no date of coming to be and makes it up from that of the last reading, so it is another one after every look.
    expect(change('D|a\\b|6', 'D|a\\b|6|133000000000000001').stamp).toBe(base.stamp)
    // NTFS writes the date of a folder into the list it stands in only when somebody opens the folder, as counting it does.
    expect(change('D|a\\b|6', 'D|a\\b|6|0|133000000000000001').stamp).toBe(change('D|a\\b|6', 'D|a\\b|6|0|133000000000000002').stamp)
    // „Archive” comes with a rename.
    expect(change('a\\y|4096|4096|20', 'a\\y|4096|4096|80').stamp).toBe(base.stamp)
    expect(count(LINES.map((l) => l.replace(/\|a(\\|\|)/g, '|nowa$1')), 'nowa')).toEqual(base)
  })

  it('tells a file somebody put there from what the server added by itself', () => {
    const base = count(LINES, 'k')
    const server = count([...LINES, file('k\\@eaDir\\nowa.jpg', 4096)], 'k')
    expect(server.stamp).not.toBe(base.stamp)
    expect(server.content).toBe(base.content)
    expect(count([...LINES, file('k\\nowy', 4096)], 'k').content).not.toBe(base.content)
  })

  it('refuses for what lies inside, by the same rules as the quarantine of this computer', () => {
    const ask = (line: string[], path = 'a'): string => {
      const said = execFileSync('dotnet', [program, join(dir, 'wynik.rss'), 'NTFS'], { input: [...LINES, ...line, `N|${path}|tak`].join('\n'), encoding: 'utf8' }).trim()
      return said
    }
    expect(ask([])).toMatch(/^2\|/)
    expect(ask(['D|a\\b\\.git'])).toBe('odmowa|To repozytorium albo folder w repozytorium kodu. Program nigdy ich nie rusza. (a\\b\\.git)')
    expect(ask(['D|a\\b\\objects', 'D|a\\b\\refs', file('a\\b\\HEAD', 0)])).toMatch(/^odmowa\|To repozytorium.*\(a\\b\)$/)
    expect(ask([file('a\\chmura', 0, { attributes: 0x400400, tag: 0x9000701a })])).toMatch(/^odmowa\|To plik z chmury/)
    expect(ask(['D|a\\$RegulatedSpace.Quarantine'])).toMatch(/^odmowa\|To kwarantanna/)
    // What a server keeps for itself goes with its folder.
    expect(ask([], 'k')).toMatch(/^4\|/)
  })

  it('says why a folder in it could not be read, and never counts it as empty', () => {
    const ask = (why: string): string => execFileSync('dotnet', [program, join(dir, 'wynik.rss'), 'NTFS'], { input: ['D|a', 'D|a\\b', `E|a\\b\\|${why}|0`, 'N|a'].join('\n'), encoding: 'utf8' }).trim()
    expect(ask('denied')).toBe('odmowa|Serwer nie pozwala zajrzeć do folderu „a\\b”, więc nie wiadomo, co w nim jest.')
    expect(ask('busy')).toMatch(/^uzywane\|/)
    expect(ask('offline')).toBe('blad|Połączenie z dyskiem sieciowym zostało przerwane (powód).')
    expect(ask('changed')).toMatch(/^zmienione\|/)
  })
})
