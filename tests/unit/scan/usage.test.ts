import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { diskKey } from '@shared/scanFormat'
import type { VolumeInfo } from '@shared/protocol'
import { createUsageLog } from '../../../src/main/scan/usage'

const DAY = 24 * 60 * 60_000
const noon = new Date(2026, 2, 1, 12).getTime()
const disk = (used: number, o: Partial<VolumeInfo> = {}): VolumeInfo => ({ letter: 'C', path: 'C:\\', label: '', fs: 'NTFS', serial: 's1', clusterBytes: 4096, totalBytes: 100, usedBytes: used, freeBytes: 100 - used, kind: 'internal', system: true, method: 'mft', drives: [0], ...o })
let dir = ''
let now = noon
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'rs-zajetosc-'))
  now = noon
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const open = () => createUsageLog({ file: join(dir, 'zajetosc.json'), log: () => undefined, now: () => now })

describe('how full the disk was', () => {
  it('keeps one point a day, the last one, after a restart too', async () => {
    await open().note([disk(10)])
    now += 60_000
    await open().note([disk(12)])
    now += DAY
    const log = open()
    await log.note([disk(12), disk(5, { letter: 'D', path: 'D:\\', serial: 's2' })])
    expect(log.of(diskKey(disk(0))).map((p) => [p.at - noon, p.used])).toEqual([
      [60_000, 12],
      [60_000 + DAY, 12]
    ])
    expect(log.of(diskKey(disk(0, { path: 'D:\\', serial: 's2' })))).toHaveLength(1)
  })
  it('a network disk has a history too', async () => {
    const net = (used: number) => disk(used, { kind: 'network', letter: 'Z', path: 'Z:\\', serial: '', fs: 'ext4', method: 'walk' })
    await open().note([net(5)])
    now += DAY
    await open().note([net(7)])
    expect(open().of(diskKey(net(0))).map((p) => p.used)).toEqual([5, 7])
  })
  it('a disk that gives no size has no history; a clock set back leaves the order', async () => {
    const log = open()
    await log.note([disk(0, { totalBytes: 0, serial: 'x' })])
    expect(log.of(diskKey(disk(0, { serial: 'x' })))).toEqual([])
    await log.note([disk(10)])
    now -= 3 * DAY
    await log.note([disk(11)])
    const at = log.of(diskKey(disk(0))).map((p) => p.at)
    expect(at).toEqual([...at].sort((a, b) => a - b))
  })
  it('a damaged file starts anew instead of stopping the list of disks', async () => {
    writeFileSync(join(dir, 'zajetosc.json'), '{"x":1}')
    const log = open()
    await log.note([disk(10)])
    expect(log.of(diskKey(disk(0)))).toHaveLength(1)
  })

  it('a clock set back takes no earlier point away, and years back it says nothing at all', async () => {
    const log = open()
    for (let k = 0; k < 5; k++) {
      await log.note([disk(10 + k)])
      now += DAY
    }
    now = noon + 1.5 * DAY
    await log.note([disk(50)])
    now = Date.UTC(2015, 0, 1)
    await log.note([disk(60)])
    expect(log.of(diskKey(disk(0))).map((p) => p.used)).toEqual(expect.arrayContaining([10, 50, 13, 14]))
    const at = log.of(diskKey(disk(0))).map((p) => p.at)
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect(Math.min(...at)).toBe(noon)
  })

  it('a point from the future waits in the file: it is not shown and does not make every look at the disks a write', async () => {
    now = noon + 400 * DAY
    await open().note([disk(90)])
    now = noon
    const log = open()
    await log.note([disk(10)])
    const used = (): number[] => log.of(diskKey(disk(0))).map((p) => p.used)
    expect(used()).toEqual([10])
    const text = readFileSync(join(dir, 'zajetosc.json'), 'utf8')
    now += 60_000
    await log.note([disk(10)])
    expect(readFileSync(join(dir, 'zajetosc.json'), 'utf8')).toBe(text)
    await log.note([disk(11)])
    expect(used()).toEqual([11])
    now = noon + 401 * DAY
    expect(used()).toEqual([11, 90])
  })
})
