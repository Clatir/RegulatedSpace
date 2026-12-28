/** The scan engine on images made by mkntfs and ntfs-3g: the sum of the clusters has to match the allocation map to a cluster. */
import { appendFileSync, linkSync, mkdirSync, symlinkSync, truncateSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { nodeOf, view } from './czytnik'
import { ATTR, compare, Disk, buildCli, Image, LISTED, MIB, reparseData, setCompressed, setXattr, type ImageOptions } from './parser-obrazy'

const images: Image[] = []
const image = (options?: ImageOptions): Image => {
  const made = new Image(options)
  images.push(made)
  return made
}

beforeAll(buildCli)
afterEach(() => {
  images.splice(0).forEach((i) => i.remove())
  LISTED.clear()
})

/** A bit of everything, small enough for every size of a cluster. */
function fill(root: string): void {
  mkdirSync(join(root, 'Windows/WinSxS/amd64_x'), { recursive: true })
  mkdirSync(join(root, 'Windows/System32'), { recursive: true })
  writeFileSync(join(root, 'Windows/WinSxS/amd64_x/a.dll'), randomBytes(123_456))
  linkSync(join(root, 'Windows/WinSxS/amd64_x/a.dll'), join(root, 'Windows/System32/a.dll'))
  mkdirSync(join(root, 'Dokumenty'))
  for (let i = 0; i < 300; i++) writeFileSync(join(root, `Dokumenty/plik numer ${i}.txt`), randomBytes((i * 97) % 5000))
  writeFileSync(join(root, 'pusty'), '')
  writeFileSync(join(root, 'mały'), 'abc')
  writeFileSync(join(root, 'mały:strumień'), randomBytes(200_000))
  truncateSync(join(root, 'pusty'), 0)
  writeFileSync(join(root, 'rzadki'), '')
  truncateSync(join(root, 'rzadki'), 9_000_000)
  appendFileSync(join(root, 'rzadki'), randomBytes(70_000))
}

describe('rozmiary klastrów, sektorów i rekordów', () => {
  const sizes: [string, ImageOptions][] = [
    ['klaster 512 B', { cluster: 512 }],
    ['klaster 1 KB', { cluster: 1024 }],
    ['klaster 2 KB', { cluster: 2048 }],
    ['klaster 4 KB', { cluster: 4096 }],
    ['klaster 16 KB', { cluster: 16384 }],
    ['klaster 64 KB', { cluster: 65536, bytes: 300 * MIB }],
    ['klaster 128 KB', { cluster: 131072, bytes: 600 * MIB }],
    ['klaster 2 MB', { cluster: 2 * MIB, bytes: 8192 * MIB }],
    ['sektor 4 KB, rekord 4 KB', { sector: 4096, cluster: 4096 }],
    ['sektor 4 KB, klaster 64 KB', { sector: 4096, cluster: 65536, bytes: 300 * MIB }]
  ]
  it.each(sizes)('%s', (_, options) => {
    const disk = image(options)
    disk.mounted(fill)
    const { scan, problems } = compare(disk)
    expect(problems).toEqual([])
    expect(scan.header.volume.clusterBytes).toBe(options.cluster)
    expect(scan.header.volume.serial).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
  })
})
