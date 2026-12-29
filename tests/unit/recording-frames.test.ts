/** The frames of a game in a recording (D55): what is a stutter in this very recording, and what was at its limit just then. */
import { describe, expect, it } from 'vitest'
import { findStutters, sawAll, type FrameReport } from '@shared/recording'
import type { Recording, RecordingFrame, RecordingFrames, RecordingSample } from '@shared/slow'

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
/** With what the agent tells besides the frames: who was in front and up to when all frames have come. */
const told = (rows: RecordingFrame[], more: Partial<RecordingFrames> = {}, at?: (t: number) => Look): Recording =>
  recording(rows, at, { frames: { rows, why: null, front: [[0, SECONDS * 1000, GAME]], until: SECONDS * 1000, ...more } })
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
    // Ten frames in a quarter of a second: 40 a second is what comes, though most of them come at the pace of 60.
    expect(Math.abs(f.rate - 40)).toBeLessThan(2)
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

describe('a picture that stands still while the shortcut is pressed', () => {
  it.each([[8000], [1800], [1100], [200]])('is a stutter that lasted at least so long, though its frame never came (%i ms)', (ms) => {
    const f = report(told(frames(steady(16.7), 0, 60_000 - ms)))
    expect(f).toMatchObject({ count: 1, silentMs: null, leftMs: null })
    expect(f.stutters[0]).toMatchObject({ open: true, frames: 1, to: 60_000 })
    expect(f.stutters[0]!.ms).toBeLessThanOrEqual(ms + 20)
    expect(f.stutters[0]!.ms).toBeGreaterThan(ms - 40)
  })

  it('has what was at its limit just then', () => {
    const s = report(told(frames(steady(16.7), 0, 57_000), {}, (t) => (t > 57_000 ? { disks: [{ name: 'C:', queue: 9, busy: 100, msPerIo: 400 }] } : {}))).stutters[0]!
    expect(s).toMatchObject({ open: true, long: true, moment: { cause: 'dysk' } })
  })

  it('that ended just after the shortcut has its whole length', () => {
    const before = frames(steady(16.7), 0, 57_000)
    const f = report(told([...before, [60_400, GAME, 60_400 - before.at(-1)![0], -2]]))
    expect(f.count).toBe(1)
    expect(f.stutters[0]!.open).toBe(false)
    expect(Math.abs(f.stutters[0]!.ms - 3400)).toBeLessThan(20)
  })

  it('is not claimed when it is not known who was in front, or whether its frames have come: only that nobody knows', () => {
    const silent = [recording(frames(steady(16.7), 0, 58_900)), told(frames(steady(16.7), 0, 58_900), { until: 58_900 }), told(frames(steady(16.7), 0, 55_000), { unmeasured: [[55_010, 60_000]] })]
    for (const [i, f] of silent.map(report).entries()) {
      expect(f.count, `${i}`).toBe(0)
      expect(f.silentMs, `${i}`).toBeGreaterThan(1000)
    }
    expect(report(recording(frames(steady(16.7)))).silentMs).toBeNull()
  })

  it('counts up to when the game left the front, and what came after is no silence', () => {
    const left = report(told(frames(steady(16.7), 0, 50_000), { front: [[0, 50_000, GAME], [50_250, 60_000, 0]] }))
    expect(left).toMatchObject({ count: 0, silentMs: null, leftMs: 10_000 })
    const frozen = report(told(frames(steady(16.7), 0, 46_000), { front: [[0, 50_000, GAME], [50_250, 60_000, 0]] }))
    expect(frozen.stutters).toMatchObject([{ open: true, left: true, to: 50_000 }])
    expect(frozen.stutters[0]!.ms).toBeGreaterThan(3900)
  })

  it('of which no more is known did not end because something else came to the front', () => {
    const before = frames(steady(16.7), 0, 50_000)
    // The service gave no answer in time; the measuring broke; and it broke before something else came to the front.
    const cut = [told(before, { until: 57_000 }), told(before, { unmeasured: [[56_000, 60_000]] }), told(before, { unmeasured: [[54_000, 60_000]], front: [[0, 58_000, GAME], [58_250, 60_000, 0]] })]
    expect(cut.map(report).map((f) => [f.stutters[0]!.open, f.stutters[0]!.left, f.stutters[0]!.to])).toEqual([[true, false, 57_000], [true, false, 56_000], [true, false, 54_000]])
    expect(report(told(before)).stutters[0]).toMatchObject({ open: true, left: false, to: 60_000 })
  })

  it('and a silence at the end counts only the time the game was in front again', () => {
    const f = report(told(frames(steady(16.7), 0, 30_000), { front: [[0, 30_000, GAME], [30_250, 50_000, BACKUP], [50_250, 60_000, GAME]] }))
    expect(f.silentMs).toBe(9750)
  })

  it('is of the program in front at the shortcut, also when another one was there longer', () => {
    const f = report(told([...frames(steady(16.7), 0, 45_000, BACKUP), ...frames(steady(16.7), 45_000, 57_000)], { front: [[0, 45_000, BACKUP], [45_000, 60_000, GAME]] }))
    expect(f).toMatchObject({ pid: GAME, count: 1, others: ['kopia'] })
  })
})

describe('frames a second', () => {
  /** The card makes a frame between every two of the game: handed over in pairs, shown evenly. */
  const pairs = (shown: number) => frames((_, i) => (i % 2 ? 16.1 : 0.6)).map(([t, pid, ms]): RecordingFrame => [t, pid, ms, shown])

  it('is how many came, not the length of the middle one', () => {
    for (const cut of [0, 1, 2, 3]) expect(Math.abs(report(recording(pairs(-2).slice(cut))).rate - 120), `${cut}`).toBeLessThan(3)
  })

  it('counts only what reached the screen, where that is known', () => {
    expect(Math.abs(report(recording(pairs(8.35))).rate - 120)).toBeLessThan(3)
    // Two of three frames are dropped: a monitor of 60 Hz and a game that draws 180.
    const dropped = frames(steady(5.56)).map(([t, pid, ms], i): RecordingFrame => [t, pid, ms, i % 3 ? -1 : 16.68])
    expect(Math.abs(report(recording(dropped)).rate - 60)).toBeLessThan(2)
  })

  it('is of a usual second: a loading screen does not bring it down', () => {
    expect(Math.abs(report(recording(frames(steady(16.7, { 20_000: 9000 })))).rate - 60)).toBeLessThan(2)
  })

  /** On the screen each for the same time, but handed over by the game unevenly, `pair` of them at once when the card makes some. */
  const onScreen = (fps: number, from: number, to: number, late: number, pair = 1): RecordingFrame[] => {
    const rows: RecordingFrame[] = []
    const ms = 1000 / fps
    let was = from
    for (let i = 0; from + i * ms < to; i++) {
      const t = from + (i - (i % pair)) * ms + (i % pair ? (i % pair) * 0.5 : late * ((i * 7919) % 101) / 100)
      if (t <= was && i) continue
      rows.push([t, GAME, t - was, ms])
      was = t
    }
    return rows
  }
  const withMenu = (fps: number, late: number, pair: number) => report(told([...onScreen(fps, 0, 30_000, late, pair), ...onScreen(30, 30_000, 33_000, 0), ...onScreen(fps, 33_000, 60_020, late, pair)]))

  it.each([[120, 1, 2], [240, 1, 2], [144, 6, 1], [60, 8, 1]])('is that of the game and not of three seconds of its menu, however unevenly it hands over its frames (%i a second)', (fps, late, pair) => {
    const f = withMenu(fps, late, pair)
    expect(Math.abs(f.rate - fps)).toBeLessThan(fps * 0.03)
    expect(f.rates).toBeNull()
  })

  it('is that of the game also when it stood still for longer than it ran', () => {
    for (const ran of [31_000, 20_000, 10_000]) expect(Math.abs(report(told(frames(steady(16.7), 0, ran))).rate - 60), `${ran}`).toBeLessThan(2)
  })

  it('is two numbers when the pace changed for a good part of the time: the middle one would be the pace of only one half', () => {
    const half = report(told([...onScreen(30, 0, 31_000, 0), ...onScreen(144, 31_000, 60_020, 2)]))
    expect(half.rates![0]).toBeCloseTo(30, -0.5)
    expect(Math.abs(half.rates![1] - 144)).toBeLessThan(4)
    // A little up and down is one pace, and a few seconds are too few to say more.
    expect(report(recording(frames((t) => 1000 / (60 + 8 * Math.sin(t / 3000))))).rates).toBeNull()
    expect(report(told([...frames(steady(33.4), 0, 3000), ...frames(steady(7), 3000, 6000)], { front: [[0, 6000, GAME], [6250, 60_000, 0]] })).rates).toBeNull()
  })

  it('of a program that shows less than one a second is not one a second', () => {
    expect(report(told(frames(() => 1900))).rate).toBeCloseTo(1 / 1.9, 1)
  })

  it('and how long a frame usually took around a stutter tell the same', () => {
    let once = true
    const rows = frames((t, i) => (t > 30_000 && once ? ((once = false), 300) : i % 2 ? 16.1 : 0.6))
    expect(Math.abs(report(recording(rows)).stutters[0]!.usual - 1000 / 120)).toBeLessThan(0.5)
  })
})

describe('what was on the screen', () => {
  const still = (long: number) => frames(() => 16.67).map(([t, pid, ms]): RecordingFrame => [t, pid, ms, t > 40_000 && t < 40_017 ? long : t >= 40_017 && t < 40_000 + long ? -1 : 16.67])

  it('a picture that stands still while the game goes on drawing is a stutter', () => {
    const f = report(recording(still(600)))
    expect(f).toMatchObject({ count: 1, stutters: [{ ms: 600, open: false }] })
    expect(f.stutters[0]!.from).toBeGreaterThan(39_990)
    expect(f.stutters[0]!.to).toBeLessThan(40_620)
  })

  it('counts only while the game was in front: the last picture before it was minimized stood for nobody', () => {
    const rows = still(9000).filter(([t]) => t < 40_017 || t > 49_000)
    expect(report(told(rows, { front: [[0, 40_020, GAME], [40_270, 48_900, 0], [49_000, 60_000, GAME]] })).stutters).toEqual([])
  })

  it('a second place where the same program draws rarely is neither a stutter nor its pace, and does not hide one', () => {
    const both = (shown: (ms: number) => number, slow: Record<number, number> = {}) => [
      ...frames(steady(16.67, slow)).map(([t, p, ms]): RecordingFrame => [t, p, ms, shown(ms), 0]),
      ...frames(() => 100, 3).map(([t, p, ms]): RecordingFrame => [t, p, ms, shown(ms), 1])
    ]
    for (const shown of [() => -2, (ms: number) => ms]) {
      const f = report(recording(both(shown)))
      expect(f.count).toBe(0)
      expect(Math.abs(f.rate - 60)).toBeLessThan(2)
      expect(report(recording(both(shown, { 40_000: 600 }))).count).toBe(1)
    }
  })

  it('a game that makes its place anew (another resolution) goes on in the next one', () => {
    const rows = frames(steady(16.7, { 45_000: 200 })).map(([t, p, ms]): RecordingFrame => [t, p, ms, -2, t < 30_000 ? 0 : 1])
    expect(report(recording(rows))).toMatchObject({ count: 1, stutters: [{ ms: 200 }] })
  })
})

describe('frames that Windows lost', () => {
  it('may look like a stutter, and only the one of that moment is told so', () => {
    const f = report(told(frames(steady(16.7, { 20_000: 300, 40_000: 280 })), { lost: [[39_000, 41_000]] }))
    expect(f.stutters.map((s) => [s.ms, s.lost])).toEqual(expect.arrayContaining([[300, false], [280, true]]))
  })

  it('a stretch without measuring is not a stutter, and it is said how long it was', () => {
    const f = report(told([...frames(steady(16.7), 0, 20_000), ...frames(steady(16.7), 32_000)], { unmeasured: [[20_010, 32_000]] }))
    expect(f).toMatchObject({ count: 0, silentMs: null })
    expect(f.unmeasuredMs).toBeCloseTo(11_990, -1)
  })
})

describe('a hole nobody gave a reason for', () => {
  /** The first frame of a new place does not say how long it took. */
  const anew = (from: number): RecordingFrame[] => frames(steady(16.7), from).map(([t, p, ms], i) => [t, p, i ? ms : 0, -2, 1])

  it('while the game was in front is time not measured: it may have stood still then', () => {
    const f = report(told([...frames(steady(16.7), 0, 30_000), ...anew(36_000)]))
    expect(f.count).toBe(0)
    expect(sawAll(f)).toBe(false)
    expect(Math.abs(f.blankMs - 6000)).toBeLessThan(60)
    expect(f.unmeasuredMs).toBe(f.blankMs)
  })

  it('at the beginning counts once it is longer than the measuring takes to begin', () => {
    const late = report(told(anew(12_000)))
    expect(Math.abs(late.blankMs - 12_000)).toBeLessThan(60)
    expect(sawAll(late)).toBe(false)
    expect(report(told(anew(1500)))).toMatchObject({ blankMs: 0, unmeasuredMs: 0 })
  })

  it('is none where something else was in front, where frames came all the time, or where it is not known who was in front', () => {
    const rows = [...frames(steady(16.7), 0, 30_000), ...anew(36_000)]
    expect(report(told(rows, { front: [[0, 30_000, GAME], [30_250, 35_900, 0], [36_000, 60_000, GAME]] }))).toMatchObject({ blankMs: 0, unmeasuredMs: 0 })
    expect(report(told(frames(steady(16.7, { 20_000: 5000 }))))).toMatchObject({ blankMs: 0, unmeasuredMs: 0 })
    expect(report(recording(rows))).toMatchObject({ blankMs: 0, unmeasuredMs: 0 })
  })

  it('has its reason told elsewhere when the measuring broke or the frames were lost, but is not „none seen” either', () => {
    const rows = [...frames(steady(16.7), 0, 30_000), ...anew(36_000)]
    const broke = report(told(rows, { unmeasured: [[30_000, 35_000]] }))
    expect(broke).toMatchObject({ blankMs: 0, unmeasuredMs: 5000 })
    const lost = report(told(rows, { lost: [[30_000, 36_000]] }))
    expect(lost.blankMs).toBe(0)
    expect(sawAll(lost)).toBe(false)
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
