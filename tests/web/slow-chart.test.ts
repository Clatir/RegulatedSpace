import { describe, expect, it } from 'vitest'
import type { Recording } from '@shared/slow'
import { linePath, series } from '../../src/renderer/features/slow/chart'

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
})
