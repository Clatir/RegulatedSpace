/**
 * The size of one file from its record (helper/src/Common/QuarantineRecord.cs) against the scan of the same disk: the
 * service moves a thing only when both say the same.
 */
import { linkSync, mkdirSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { F } from '@shared/scanFormat'
import { Tool, type Answer } from '../unit/quarantine-tool'
import { zrobObraz } from './obrazy'
import { ATTR, buildCli, Disk, Image, linkData, makeHoles, makeWof, setCompressed, setXattr, TAG } from './parser-obrazy'

interface Facts {
  attributes: number
  record: number
  seq: number
  dir: boolean
  tag: number
  bytes: number
  written: number
  created: number
  names: string[]
}

let tool: Tool
beforeAll(() => {
  buildCli()
  tool = new Tool()
})
afterAll(() => tool?.remove())

function ask(image: Pick<Image, 'file'>, numbers: number[]): Answer {
  const disk = new Disk(image.file)
  const table = disk.mft.map((run) => `${run.lcn}|${run.length}`)
  disk.close()
  return tool.ask({ of: 'records', image: image.file, table, numbers: numbers.map(String) })[0]!
}
const read = (image: Pick<Image, 'file'>, numbers: number[]): (Facts | null)[] => ask(image, numbers).records as (Facts | null)[]

/** Every file and folder of the disk: record, sequence, size on disk and names as in the scan. */
function same(image: Image): number {
  const scan = image.scan()
  const nodes = scan.record.map((_, i) => i).filter((i) => scan.record[i]! >= 16 && !(scan.flags[i]! & F.LINK))
  const facts = read(image, nodes.map((i) => scan.record[i]!))
  const wrong: string[] = []
  nodes.forEach((i, k) => {
    const f = facts[k]
    const names = scan.record.map((r, j) => (r === scan.record[i] ? `${scan.record[scan.parent[j]!]}|${scan.names[j]}` : '')).filter(Boolean).sort()
    if (!f || f.seq !== scan.seq[i] || f.bytes !== scan.alloc[i] || f.dir !== !!(scan.flags[i]! & F.DIR) || f.written !== scan.mtime[i] || f.created !== scan.ctime[i] || JSON.stringify([...f.names].sort()) !== JSON.stringify(names))
      wrong.push(`${scan.paths[i]}: skan ${scan.alloc[i]} ${scan.seq[i]} ${names.join(' ')}, rekord ${JSON.stringify(f)}`)
  })
  expect(wrong).toEqual([])
  return nodes.length
}

describe('what the record says of a cloud', () => {
  it('a file with an extended attribute may go, one kept only in the cloud may not', () => {
    const reader = new Image()
    try {
      for (const [name, top, cloud] of [['atrybuty', '\\Atrybuty', false], ['chmura', '\\Users\\Test\\OneDrive', true]] as const) {
        const file = zrobObraz(name)
        const scan = reader.scanFile(file)
        const nodes = scan.paths.map((_, i) => i).filter((i) => scan.paths[i]!.startsWith(top) && !scan.names[i]!.startsWith('reparse'))
        const facts = read({ file }, nodes.map((i) => scan.record[i]!))
        const why = tool.ask(...facts.map((f, k) => ({ of: 'inside', name: scan.names[nodes[k]!], dir: f!.dir, attributes: f!.attributes, tag: f!.tag }))).map((a) => a.why as string | null)
        expect(nodes.length).toBeGreaterThan(20)
        nodes.forEach((i, k) => (cloud ? expect(why[k], scan.paths[i]).toMatch(/chmur/) : expect(why[k], scan.paths[i]).toBeNull()))
      }
      // OneDrive, „Zwolnij miejsce”: also without its tag the marks alone are enough, and an extended attribute changes nothing.
      for (const attributes of [0x401620, 0x501620, 0x541620]) expect(tool.ask({ of: 'inside', name: 'x.docx', attributes })[0]!.why, attributes.toString(16)).toMatch(/chmur/)
    } finally {
      reader.remove()
    }
  })
})

describe('record of one file', () => {
  it('has the size the scan gives: streams, holes, compression, WOF, links and many names', () => {
    const image = new Image()
    try {
      image.mounted((root) => {
        const at = (...p: string[]): string => join(root, ...p)
        mkdirSync(at('Folder'))
        writeFileSync(at('Folder', 'mały'), 'abc')
        writeFileSync(at('Folder', 'zwykły'), Buffer.alloc(10_000, 1))
        writeFileSync(at('Folder', 'strumienie'), Buffer.alloc(5000, 1))
        writeFileSync(`${at('Folder', 'strumienie')}:drugi`, Buffer.alloc(70_000, 2))
        writeFileSync(`${at('Folder', 'strumienie')}:trzeci`, 'x')
        writeFileSync(at('Folder', 'dziura'), '')
        truncateSync(at('Folder', 'dziura'), 10_000_000)
        makeWof(at('Folder', 'wof'), 500_000, Buffer.alloc(30_000, 3))
        mkdirSync(at('Skompresowane'))
        setCompressed(at('Skompresowane'))
        writeFileSync(at('Skompresowane', 'x'), Buffer.alloc(400_000, 'abcd'))
        writeFileSync(at('Folder', 'dwie nazwy'), Buffer.alloc(9000, 4))
        linkSync(at('Folder', 'dwie nazwy'), at('druga nazwa'))
        mkdirSync(at('skrót'))
        setXattr(at('skrót'), 'system.ntfs_reparse_data', linkData(TAG.junction, '\\??\\C:\\Folder'))
        // Enough names for an index outside of the record, and a folder with a stream of its own.
        mkdirSync(at('Duży'))
        for (let i = 0; i < 400; i++) writeFileSync(at('Duży', `plik o dosyć długiej nazwie ${i}`), '')
        writeFileSync(`${at('Duży')}:opis`, Buffer.alloc(9000, 5))
      })
      expect(same(image)).toBeGreaterThan(400)
    } finally {
      image.remove()
    }
  })

  it('adds up a file in many pieces, whose record needs more records', () => {
    const image = new Image({ bytes: 24 << 20 })
    try {
      image.mounted((root) => {
        makeHoles(root, 4096)
        writeFileSync(join(root, 'w kawałkach'), Buffer.alloc(8 << 20, 6))
      })
      const disk = new Disk(image.file)
      const scan = image.scan()
      const record = scan.record[scan.names.indexOf('w kawałkach')]!
      expect(disk.list(disk.record(record)).some((e) => e.record !== record)).toBe(true)
      disk.close()
      same(image)
    } finally {
      image.remove()
    }
  })

  it('says nothing about a file that is gone and refuses a record that cannot be true', () => {
    const image = new Image()
    try {
      image.mounted((root) => writeFileSync(join(root, 'x'), Buffer.alloc(10_000, 1)))
      const scan = image.scan()
      const record = scan.record[scan.names.indexOf('x')]!
      expect(read(image, [record, record + 5])[1]).toBeNull()
      const disk = new Disk(image.file)
      const before = disk.record(record)
      const data = disk.find(before, ATTR.data)!
      const spoil = (work: (b: Buffer) => void): unknown => {
        const b = Buffer.from(before)
        work(b)
        disk.saveRecord(record, b)
        return ask(image, [record]).error
      }
      // The first byte of the runs: 8 bytes of length, a place beyond the disk, more clusters than there are.
      const runs = data.at + before.readUInt16LE(data.at + 0x20)
      expect(spoil(() => {})).toBeUndefined()
      expect(spoil((b) => (b[runs] = 0x99))).toBeTruthy()
      expect(spoil((b) => b.writeUInt8(0x7f, runs + (b[runs]! & 15) + (b[runs]! >> 4)))).toBeTruthy()
      expect(spoil((b) => b.writeUInt32LE(0x7ffffff8, data.at + 4))).toBeTruthy()
      expect(spoil((b) => b.writeUInt32LE(4, data.at + 4))).toBeTruthy()
      expect(spoil((b) => b.write('BAAD', 0, 'latin1'))).toBeTruthy()
      disk.close()
    } finally {
      image.remove()
    }
  })
})
