/** Time and memory of a scan with more than a million records. Takes minutes, so only on demand: RS_NTFS_POMIAR=1. */
import { linkSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { buildCli, cli, compare, Image, MIB } from './parser-obrazy'

const wanted = process.env.RS_NTFS_POMIAR === '1'

it.runIf(wanted)('ponad milion rekordów na prawdziwym obrazie', { timeout: 1_800_000 }, () => {
  buildCli()
  const disk = new Image({ bytes: 24_000 * MIB })
  try {
    disk.mounted((root) => {
      const data = [Buffer.alloc(0), Buffer.alloc(300, 'a'), Buffer.alloc(3000, 'b'), Buffer.alloc(9000, 'c')]
      for (let folder = 0; folder < 1050; folder++) {
        const path = join(root, `folder numer ${folder}`)
        mkdirSync(path)
        for (let i = 0; i < 1000; i++) writeFileSync(join(path, `plik z nazwą ${(i * 7919) % 1000} ${folder}.dat`), data[i % 4]!)
        for (let i = 0; i < 1000; i += 10) linkSync(join(path, `plik z nazwą ${i} ${folder}.dat`), join(path, `druga nazwa ${i}`))
      }
    })
    const run = cli('bench', disk.file)
    console.log(`obraz: ${run.out}`)
    for (const records of ['1300000', '3000000']) console.log(`${records} zmyślonych rekordów: ${cli('bench', '--records', records).out}`)
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    expect(scan.n).toBe(1 + 1050 * 1101)
    const [, total, memory] = /razem (\d+) ms, pamięć (\d+) MB/.exec(run.out)!.map(Number)
    expect(total).toBeLessThan(15_000)
    expect(memory).toBeLessThan(500)
  } finally {
    disk.remove()
  }
})
