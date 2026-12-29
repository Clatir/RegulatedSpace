import { describe, expect, it } from 'vitest'
import type { Recording, RecordingFrame } from '@shared/slow'
import { linePath, longestFrames, series } from '../../src/renderer/features/slow/chart'

const sample = (t: number, gpuBusy: number | null): Recording['samples'][number] => ({ t, late: 0, cpu: [10], interrupts: 0, memoryUsed: 1, hardFaults: 0, disks: [], gpuBusy, gpuMemoryUsed: null, top: [] })
const recording = (busy: (number | null)[]): Recording => ({ format: 1, startedAt: 0, markedAt: 1000, memoryTotal: 2, cores: 1, gpu: 'Karta', processes: {}, samples: busy.map((b, i) => sample(i * 250, b)) })

describe('the chart of a recording', () => {
  it('a reading of the card that failed is a gap and „nie wiadomo”, never 0%', () => {
    const card = series(recording([50, null, 40])).find((s) => s.id === 'gpu')!
    expect(card.values).toEqual([50, null, 40])
    expect(card.values.map(card.write)).toEqual(['50%', 'nie wiadomo', '40%'])
    expect(linePath(card.values, (i) => i * 10, (v) => v)).toBe('M0.0 50.0M20.0 40.0')
    expect(linePath([1, 2], (i) => i, (v) => v)).toBe('M0.0 1.0L1.0 2.0')
    expect(series(recording([null, null])).some((s) => s.id === 'gpu')).toBe(false)
  })

  it('a long frame counts in every reading it lasts through, and where nobody showed frames is a gap', () => {
    const samples = [0, 250, 500, 750, 1000, 1250].map((t) => ({ t }))
    const rows: RecordingFrame[] = [[100, 1, 16, -2], [200, 1, 17, -2], [820, 1, 620, -2]]
    expect(longestFrames(samples, rows)).toEqual([null, 620, 620, 620, 620, null])
    expect(longestFrames([], rows)).toEqual([])
  })

  it('the frames are the first panel with a scale of their own, only in a recording that has them', () => {
    expect(series(recording([50, 50])).map((s) => s.id)).toEqual(['cpu', 'memory', 'disk', 'gpu', 'interrupts'])
    expect(series({ ...recording([50, 50]), frames: { rows: [], why: 'Bez klatek.' } }).map((s) => s.id)).not.toContain('frames')
    const of = (ms: number) => series({ ...recording([50, 50]), frames: { rows: [[200, 1, ms, -2]], why: null } })[0]!
    expect(of(17)).toMatchObject({ id: 'frames', values: [null, 17], max: 50 })
    expect(of(17)).not.toHaveProperty('cut')
    // A loading screen does not press the rest flat, and the panel says that it is cut.
    expect(of(4000)).toMatchObject({ max: 250, cut: true })
    expect(of(17).write(null)).toBe('brak')
  })
})
