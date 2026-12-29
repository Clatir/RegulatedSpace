/** The frames of a game in a recording (D55): what is a stutter in this very recording, and what was at its limit just then. */
import { describe, expect, it } from 'vitest'
import { findStutters, type FrameReport } from '@shared/recording'
import type { Recording, RecordingFrame, RecordingSample } from '@shared/slow'

const GAME = 7
const BACKUP = 9
const SECONDS = 60

type Look = Partial<Omit<RecordingSample, 't' | 'top'>> & { backup?: number }
/** A minute of readings; `at` says what was different in the reading at `t`. */
function recording(rows: RecordingFrame[], at: (t: number) => Look = () => ({}), more: Partial<Recording> = {}): Recording {
  return {
    format: 1, startedAt: 0, markedAt: SECONDS * 1000, memoryTotal: 16e9, cores: 2, gpu: 'Karta', processes: { [GAME]: 'gra', [BACKUP]: 'kopia' },
    samples: Array.from({ length: SECONDS * 4 + 1 }, (_, i) => {
      const { backup = 0, ...look } = at(i * 250)
      return { t: i * 250, late: 0, cpu: [40, 40], interrupts: 0, memoryUsed: 8e9, hardFaults: 0, disks: [], gpuBusy: 60, gpuMemoryUsed: 1e9, top: [[GAME, 35, 1e9, 0, 0, 0, 60], [BACKUP, backup, 1e8, 0, 0, 0, 0]], ...look } as RecordingSample
    }),
    frames: { rows, why: null },
    ...more
  }
}
/** Frames one after another; `step` = how long after the one before the next comes. */
function frames(step: (t: number, i: number) => number, from = 0, to = SECONDS * 1000, pid = GAME): RecordingFrame[] {
  const rows: RecordingFrame[] = []
  for (let t = from, i = 0; ; i++) {
    const ms = step(t, i)
    t += ms
    if (t > to) return rows
    rows.push([t, pid, ms, -2])
  }
}
/** The same pace, a little uneven as it always is; one frame each at these times takes so long. */
const steady = (ms: number, slow: Record<number, number> = {}) => {
  const left = Object.entries(slow).map(([t, long]) => ({ t: Number(t), long }))
  return (t: number, i: number): number => {
    if (left.length && t >= left[0]!.t) return left.shift()!.long
    return ms * (1 + ((i * 7) % 11 - 5) / 50)
  }
}
const report = (r: Recording): FrameReport => {
  const f = findStutters(r)
  expect(f).not.toBeNull()
  return f!
}

describe('how a game ran', () => {
  it.each([[60], [144], [30]])('a steady %i frames a second has no stutter', (fps) => {
    const f = report(recording(frames(steady(1000 / fps))))
    expect(f).toMatchObject({ pid: GAME, name: 'gra', stutters: [], count: 0 })
    expect(Math.abs(f.rate - fps)).toBeLessThan(fps * 0.03)
    expect(f.slowest).toBeLessThan((1000 / fps) * 1.2)
  })

  it('one long frame is a stutter at every pace, and one skipped refresh is not', () => {
    for (const fps of [30, 60, 144]) {
      const usual = 1000 / fps
      const f = report(recording(frames(steady(usual, { 20_000: 2 * usual, 40_000: 180 }))))
      expect(f.count, `${fps}`).toBe(1)
      expect(f.stutters[0], `${fps}`).toMatchObject({ ms: 180, frames: 1 })
      expect(f.stutters[0]!.from, `${fps}`).toBeGreaterThanOrEqual(40_000)
      expect(f.stutters[0]!.to - f.stutters[0]!.from, `${fps}`).toBeCloseTo(180, 5)
      expect(Math.abs(f.stutters[0]!.usual - usual), `${fps}`).toBeLessThan(usual * 0.1)
    }
  })

  it('a changing pace (variable refresh, an easier and a harder place) is not a stutter, one inside it is', () => {
    const wave = (t: number) => 1000 / (96 + 48 * Math.sin(t / 4000))
    expect(report(recording(frames(wave))).stutters).toEqual([])
    // From 144 to 40 frames a second at once, for good: a harder place, not a stutter.
    expect(report(recording(frames((t) => (t < 30_000 ? 7 : 25)))).stutters).toEqual([])
    let once = true
    const f = report(recording(frames((t) => (t > 30_000 && once ? ((once = false), 120) : wave(t)))))
    expect(f.stutters.map((s) => s.ms)).toEqual([120])
  })

  it('several long frames in a row are one stutter with the worst of them', () => {
    const f = report(recording(frames(steady(16.7, { 30_000: 90, 30_300: 140, 30_600: 70, 50_000: 100 }))))
    expect(f.count).toBe(2)
    expect(f.stutters.find((s) => s.ms === 140)).toMatchObject({ frames: 3 })
  })

  it('a game that keeps stuttering does not get used to it', () => {
    const f = report(recording(frames((_, i) => (i % 10 === 9 ? 100 : 16.7))))
    expect(f.rate).toBeGreaterThan(55)
    expect(f.count).toBeGreaterThan(0)
    expect(f.stutters[0]!.ms).toBe(100)
  })

  it('a program that draws only when something changes does not stutter whenever nothing does', () => {
    const f = report(recording(frames((t, i) => (i % 40 === 39 ? 1500 + (i % 7) * 100 : 16.7))))
    expect(f.stutters).toEqual([])
  })

  it('a long still picture is said to be long: loading looks the same', () => {
    const f = report(recording(frames(steady(16.7, { 20_000: 3200, 45_000: 300 }))))
    expect(f.stutters.map((s) => [s.ms, s.long])).toEqual(expect.arrayContaining([[3200, true], [300, false]]))
  })

  it('a game that was minimized or behind another window did not stutter then', () => {
    // The agent keeps no frames of what is not in front, and counts the first one after from when it came back.
    const back: RecordingFrame = [45_020, GAME, 20, -2]
    expect(report(recording([...frames(steady(16.7), 0, 20_000), back, ...frames(steady(16.7), 45_020)])).stutters).toEqual([])
  })

  it('a game that stopped showing frames before the end is told of, as its long frame never came', () => {
    expect(report(recording(frames(steady(16.7)))).silentMs).toBe(null)
    const f = report(recording(frames(steady(16.7), 0, 52_000)))
    expect(f.silentMs).toBeGreaterThan(7900)
    expect(f.silentMs).toBeLessThan(8100)
  })

  it('is about the program that was in front the longest', () => {
    const f = report(recording([...frames(steady(16.7, { 5000: 400 }), 0, 10_000, BACKUP), ...frames(steady(16.7), 10_000)]))
    expect(f).toMatchObject({ pid: GAME, stutters: [], others: ['kopia'] })
  })

  it('without frames, or with too few to say what is usual, there is nothing to say', () => {
    expect(findStutters(recording([]))).toBeNull()
    expect(findStutters(recording(frames(steady(16.7), 0, 300)))).toBeNull()
    const { frames: _, ...older } = recording([])
    expect(findStutters(older)).toBeNull()
  })

  it('at most three are shown, the ones just before the shortcut first, and all are counted', () => {
    const f = report(recording(frames(steady(16.7, { 5000: 200, 10_000: 210, 15_000: 220, 20_000: 230, 55_000: 150 }))))
    expect(f.count).toBe(5)
    expect(f.stutters.map((s) => s.ms)).toEqual([150, 230, 220])
  })
})

describe('what was at its limit when a game stuttered', () => {
  const slow = frames(steady(16.7, { 40_000: 180 }))
  const near = (t: number) => t > 40_000 && t <= 40_250

  it('is the processor, with who took it', () => {
    const s = report(recording(slow, (t) => (near(t) ? { cpu: [99, 99], backup: 60 } : {}))).stutters[0]!
    expect(s.moment).toMatchObject({ cause: 'procesor', culprits: [{ pid: BACKUP, name: 'kopia', value: 60, usual: 0 }] })
    expect(s.always).toEqual([])
  })

  it('is nothing when nothing was, also when something was a second later', () => {
    const s = report(recording(slow, (t) => (t >= 41_500 && t < 43_000 ? { cpu: [100, 100], backup: 70 } : {}))).stutters[0]!
    expect(s).toMatchObject({ moment: null, always: [] })
  })

  it('is not what was at its limit all the time: a game may keep the card busy without a stutter', () => {
    const s = report(recording(slow, () => ({ gpuBusy: 99 }))).stutters[0]!
    expect(s).toMatchObject({ moment: null, always: ['karta'] })
    const both = report(recording(slow, (t) => ({ gpuBusy: 99, ...(near(t) && { disks: [{ name: 'C:', queue: 9, busy: 100, msPerIo: 200 }] }) }))).stutters[0]!
    expect(both).toMatchObject({ moment: { cause: 'dysk', device: 'C:', also: [] }, always: ['karta'] })
  })

  it('says when the card could not be read, so „nothing” is not said of it', () => {
    expect(report(recording(slow, () => ({ gpuBusy: null }))).stutters[0]!.cardRead).toBe(false)
    expect(report(recording(slow)).stutters[0]!.cardRead).toBe(true)
  })
})
