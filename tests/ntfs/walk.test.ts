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
    expect(inside.s.header.skipped).toEqual([])
    expect(inside.summary().balance.files).toBe(1 << 30)
    expect(inside.s.flags[find(inside, 'w górę')]! & F.SURROGATE).toBeTruthy()
    // The number of the root itself is not known, so the first of these links is entered once, and the file is still counted once.
    const root = walk([file(film, 1 << 30, { id: 7 }), 'L|w1||3', 'L|w2||3', 'L|w3||3'])
    expect(root.s.n).toBe(1 + 4 + 3 * 4)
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
})
