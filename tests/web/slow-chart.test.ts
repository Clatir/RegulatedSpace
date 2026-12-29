import { describe, expect, it } from 'vitest'
import type { Recording, RecordingFrame } from '@shared/slow'
import { linePath, longestFrames, readingAt, series } from '../../src/renderer/features/slow/chart'

const sample = (t: number, gpuBusy: number | null): Recording['samples'][number] => ({ t, late: 0, cpu: [10], interrupts: 0, memoryUsed: 1, hardFaults: 0, disks: [], gpuBusy, gpuMemoryUsed: null, top: [] })
const recording = (busy: (number | null)[]): Recording => ({ format: 1, startedAt: 0, markedAt: 1000, memoryTotal: 2, cores: 1, gpu: 'Karta', processes: {}, samples: busy.map((b, i) => sample(i * 250, b)) })

describe('the chart of a recording', () => {
  it('a reading of the card that failed is a gap and „nie wiadomo”, never 0%', () => {
    const card = series(recording([50, null, 40])).find((s) => s.id === 'gpu')!
    expect(card.values).toEqual([50, null, 40])
    expect(card.values.map(card.write)).toEqual(['50%', 'nie wiadomo', '40%'])
    expect(linePath(card.values, (i) => i * 10, (v) => v)).toBe('M0.0 50.0h0M20.0 40.0h0')
    expect(linePath([1, 2], (i) => i, (v) => v)).toBe('M0.0 1.0L1.0 2.0')
    expect(series(recording([null, null])).some((s) => s.id === 'gpu')).toBe(false)
  })

  it('a long frame counts in every reading it lasts through, and where nobody showed frames is a gap', () => {
    const samples = [0, 250, 500, 750, 1000, 1250].map((t) => ({ t }))
    expect(longestFrames(samples, [{ from: 84, to: 100, ms: 16 }, { from: 183, to: 200, ms: 17 }, { from: 200, to: 820, ms: 620 }])).toEqual([null, 620, 620, 620, 620, null])
    expect(longestFrames([], [{ from: 0, to: 16, ms: 16 }])).toEqual([])
  })

  /** 60 frames a second for 20 s, one of them long. */
  const game = (long: number, at = 10_000, more: Partial<NonNullable<Recording['frames']>> = {}): Recording => {
    const rows: RecordingFrame[] = []
    for (let t = 0; t < 20_000; ) {
      const ms = t >= at && t - at < 16.7 ? long : 16.7
      t += ms
      rows.push([t, 1, ms, -2])
    }
    return { ...recording(Array.from({ length: 81 }, () => 50)), markedAt: 20_000, frames: { rows, why: null, ...more } }
  }
  const frames = (r: Recording) => series(r).find((s) => s.id === 'frames')!

  it('the frames are the first panel with a scale of their own, only in a recording that has them', () => {
    expect(series(recording([50, 50])).map((s) => s.id)).toEqual(['cpu', 'memory', 'disk', 'gpu', 'interrupts'])
    expect(series({ ...recording([50, 50]), frames: { rows: [], why: 'Bez klatek.' } }).map((s) => s.id)).not.toContain('frames')
    expect(series(game(17))[0]).toMatchObject({ id: 'frames', max: 50 })
    expect(frames(game(17))).not.toHaveProperty('cut')
    // A loading screen does not press the rest flat, and the panel says that it is cut.
    expect(frames(game(4000))).toMatchObject({ max: 250, cut: true })
    expect(frames(game(17)).write(null)).toBe('brak')
  })

  it('is drawn from the same frames the words are about', () => {
    // The first frame after a sleep of an hour, a second place that draws once a second, another program in front for a moment.
    const r = game(16.7)
    r.frames!.rows.unshift([-100, 1, 3_600_000, -2])
    r.frames!.rows.push(...Array.from({ length: 19 }, (_, i): RecordingFrame => [i * 1000 + 1003, 1, 1000, -2, 1]), [500, 2, 400, -2], [900, 2, 400, -2])
    expect(Math.max(...frames(r).values.map((v) => v ?? 0))).toBeLessThan(18)
    // A picture that still stood at the shortcut is a plateau up to the end.
    const still = game(16.7, 0, { front: [[0, 20_000, 1]], until: 20_000 })
    still.frames!.rows = still.frames!.rows.filter(([t]) => t < 17_000)
    expect(frames(still).values.slice(-10).every((v) => v! > 2900)).toBe(true)
  })

  it('a stutter is under every step of the arrows and in every table, wherever in the second it was', () => {
    for (let at = 10_000; at < 11_000; at += 50) {
      const p = frames(game(180, at))
      const seen: (number | null)[] = []
      for (let i = 80; i >= 0; i -= 4) seen.push(readingAt(p, i, 4))
      expect(Math.max(...seen.map((v) => v ?? 0)), `${at}`).toBe(180)
    }
    // Everything else is read as it is.
    const card = series(game(17)).find((s) => s.id === 'gpu')!
    expect(readingAt({ ...card, values: [90, 10, 20] }, 2, 3)).toBe(20)
    expect(readingAt({ ...frames(game(17)), values: [null, null] }, 1, 2)).toBeNull()
  })
})
