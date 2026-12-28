/**
 * The engine of the program against the second scanner, on every image: each account, the sum of every folder, every name of every file.
 * The engine runs as the console program helper/tests/ntfs-cli: `ntfs-cli scan <image> <result.rss>`.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { drugiSkaner, porownaj } from './drugi'
import { OBRAZY, zrobObraz } from './obrazy'

/** RS_NTFS_CLI: another folder with the project. */
const projekt = process.env.RS_NTFS_CLI ?? join(import.meta.dirname, '../../helper/tests/ntfs-cli')
const jest = existsSync(projekt)
if (!jest) console.warn(`Porównanie dwóch skanerów POMINIĘTE: nie ma jeszcze projektu ${projekt}. Uruchom ponownie po połączeniu gałęzi.`)

const dotnet = (...argumenty: string[]) => spawnSync('dotnet', argumenty, { encoding: 'utf8', maxBuffer: 1 << 26 })
const naglowek = (rss: string) => {
  const b = readFileSync(rss)
  return JSON.parse(b.subarray(24, 24 + b.readUInt32LE(8)).toString('utf8').replace(/\0+$/, ''))
}

describe.skipIf(!jest)('główny skaner i drugi skaner', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'rs-zgodnosc-'))
  afterAll(() => rmSync(tmp, { recursive: true, force: true }))
  beforeAll(() => {
    const p = dotnet('build', projekt, '-c', 'Release', '--nologo', '-v', 'quiet')
    if (p.status !== 0) throw new Error(`ntfs-cli się nie kompiluje:\n${p.stdout}${p.stderr}`)
  })

  it.each(OBRAZY.map((o) => ({ ...o, tytul: o.nazwa + (o.niejednoznaczny ? ' (kontrakt do rozstrzygnięcia)' : '') })))('$tytul', ({ nazwa, uszkodzony }) => {
    const obraz = zrobObraz(nazwa)
    const [rss, json] = [join(tmp, `${nazwa}.rss`), join(tmp, `${nazwa}.json`)]
    const p = dotnet('run', '--project', projekt, '-c', 'Release', '--no-build', '--', 'scan', obraz, rss)
    expect({ kod: p.status, bledy: p.stderr }).toEqual({ kod: 0, bledy: '' })
    const drugi = drugiSkaner(obraz, json)
    expect(porownaj(rss, json)).toEqual({ kod: 0, tekst: expect.stringContaining('Zgodne') })
    // One unreadable record, one entry with its reason; a healthy volume has none, or the scan would call itself incomplete.
    expect(naglowek(rss).skipped.map((s: { reason: string }) => s.reason)).toEqual(uszkodzony ? drugi.bledy.map(() => 'damaged') : [])
  })
})
