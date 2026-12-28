import { describe, expect, it } from 'vitest'
import { findMoments } from '@shared/recording'
import type { Recording, RecordingSample } from '@shared/slow'

const GB = 1024 ** 3
const quiet = (t: number): RecordingSample => ({
  t,
  late: 5,
  cpu: [40, 40, 40, 40],
  interrupts: 1,
  memoryUsed: 8 * GB,
  hardFaults: 3,
  disks: [{ name: 'C:', queue: 0.1, busy: 4, msPerIo: 1 }],
  gpuBusy: 80,
  gpuMemoryUsed: GB,
  top: [
    [10, 35, 4 * GB, 1e5, 0, 0, 78],
    [20, 1, GB, 0, 0, 0, 0],
    [30, 2, GB, 1e4, 1e4, 1, 0]
  ]
})
const record = (change: (s: RecordingSample) => void, from = 90_000, to = 92_000): Recording => ({
  format: 1,
  startedAt: 0,
  markedAt: 97_000,
  memoryTotal: 16 * GB,
  cores: 4,
  gpu: 'Karta',
  processes: { 10: 'gra.exe', 20: 'indeks.exe', 30: 'przegladarka.exe' },
  samples: Array.from({ length: 480 }, (_, i) => {
    const s = quiet(i * 250)
    if (s.t >= from && s.t < to) change(s)
    return s
  })
})

describe('findMoments', () => {
  it('says nothing when nothing was at its limit', () => expect(findMoments(record(() => undefined))).toEqual([]))
  it('says nothing about an empty recording', () => expect(findMoments({ ...record(() => undefined), samples: [] })).toEqual([]))

  it('blames the process that took the processor, not the game that always takes much', () => {
    const [m, ...rest] = findMoments(
      record((s) => {
        s.cpu = [100, 100, 100, 100]
        s.top[1]![1] = 60
      })
    )
    expect(rest).toEqual([])
    expect(m).toMatchObject({ cause: 'procesor', from: 89_750, to: 91_750, value: 100, usual: 40 })
    expect(m!.culprits.map((c) => c.name)).toEqual(['indeks.exe'])
    expect(m!.culprits[0]).toMatchObject({ value: 60, usual: 1 })
  })

  it('the culprit carries when it was made and its file, as far as the recording knows them', () => {
    const busy = record((s) => {
      s.top[1]![1] = 60
      s.cpu = [100, 100, 100, 100]
    })
    const known = { born: '133', program: 'C:\\Program Files\\Indeks\\indeks.exe' }
    const culprit = (origins?: Recording['origins']) => findMoments({ ...busy, ...(origins && { origins }) })[0]!.culprits[0]
    expect(culprit({ 20: known, 10: { born: '1' } })).toMatchObject({ pid: 20, name: 'indeks.exe', ...known })
    expect(culprit({ 20: { born: '133' } })).not.toHaveProperty('program')
    // A recording of an older version.
    expect(culprit()).not.toHaveProperty('born')
  })

  it('tells a disk from a processor and names the disk', () => {
    const [m] = findMoments(
      record((s) => {
        s.disks = [{ name: 'C:', queue: 0, busy: 1, msPerIo: 1 }, { name: 'D:', queue: 30, busy: 100, msPerIo: 220 }]
        s.top[2]![4] = 3e8
      })
    )
    expect(m).toMatchObject({ cause: 'dysk', device: 'D:', value: 220 })
    expect(m!.culprits.map((c) => c.name)).toEqual(['przegladarka.exe'])
  })

  it('sees that the disk is busy because the memory ran out', () => {
    const [m] = findMoments(
      record((s) => {
        s.memoryUsed = 15.6 * GB
        s.hardFaults = 9000
        s.disks[0] = { name: 'C:', queue: 20, busy: 100, msPerIo: 90 }
        s.top[2]![5] = 8000
      })
    )
    expect(m).toMatchObject({ cause: 'pamiec', also: ['dysk'] })
    expect(m!.culprits[0]!.name).toBe('przegladarka.exe')
  })

  it('names no process for the time of drivers', () => {
    const [m] = findMoments(record((s) => (s.interrupts = 60)))
    expect(m).toMatchObject({ cause: 'sterowniki', culprits: [], value: 60, usual: 1 })
  })

  it('knows a card at its limit and a computer that stood still', () => {
    expect(findMoments(record((s) => (s.gpuBusy = 100)))[0]).toMatchObject({ cause: 'karta', device: 'Karta' })
    expect(findMoments(record((s) => (s.late = 900)))[0]).toMatchObject({ cause: 'zatrzymanie' })
  })

  it('without a reading of the card does not blame it', () => {
    const r = record((s) => (s.cpu = [100, 100, 100, 100]))
    for (const s of r.samples) s.gpuBusy = null
    expect(findMoments(r)[0]).toMatchObject({ cause: 'procesor', also: [] })
  })

  it('puts the moment just before the shortcut first, even when an earlier one was longer', () => {
    const r = record((s) => (s.cpu = [100, 100, 100, 100]))
    for (const s of r.samples) if (s.t >= 10_000 && s.t < 14_000) s.interrupts = 20
    expect(findMoments(r).map((m) => m.cause)).toEqual(['procesor', 'sterowniki'])
  })
})
