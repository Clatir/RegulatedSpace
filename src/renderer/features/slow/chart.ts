/** The lines of a recording's chart. Each measure has its own panel and its own scale: never two on one axis. */
import { formatNumber } from '@shared/format'
import type { Recording, RecordingSample } from '@shared/slow'

const GB = 1024 ** 3

export interface Series {
  id: 'cpu' | 'memory' | 'disk' | 'gpu' | 'interrupts'
  name: string
  /** The name over a narrow column of numbers. */
  short: string
  values: number[]
  /** The top of the panel's scale; it starts at zero. */
  max: number
  write: (value: number) => string
}

const mean = (v: number[]): number => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0)
const percent = (n: number): string => `${formatNumber(Math.round(n))}%`

export function series(r: Recording): Series[] {
  const of = (get: (s: RecordingSample) => number) => r.samples.map(get)
  const disk = of((s) => Math.max(0, ...s.disks.map((d) => d.msPerIo)))
  const interrupts = of((s) => s.interrupts)
  const top = (v: number[], least: number) => v.reduce((a, b) => Math.max(a, b), least)
  const out: Series[] = [
    { id: 'cpu', name: 'Procesor', short: 'Procesor', values: of((s) => mean(s.cpu)), max: 100, write: percent },
    { id: 'memory', name: 'Zajęta pamięć', short: 'Pamięć', values: of((s) => s.memoryUsed / GB), max: r.memoryTotal / GB, write: (n) => `${n.toFixed(1).replace('.', ',')}\u00a0GB` },
    { id: 'disk', name: 'Czas odpowiedzi dysku', short: 'Dysk', values: disk, max: top(disk, 50), write: (n) => `${formatNumber(Math.round(n))}\u00a0ms` },
    { id: 'interrupts', name: 'Przerwania sterowników', short: 'Przerwania', values: interrupts, max: top(interrupts, 20), write: percent }
  ]
  // A card that could not be read has no line rather than a flat zero.
  if (r.samples.some((s) => s.gpuBusy !== null)) out.splice(3, 0, { id: 'gpu', name: 'Karta graficzna', short: 'Karta', values: of((s) => s.gpuBusy ?? 0), max: 100, write: percent })
  return out
}

/** The sample nearest to `t` (ms since the start); the samples come in order. */
export function sampleAt(samples: readonly { t: number }[], t: number): number {
  let lo = 0
  let hi = samples.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (samples[mid]!.t < t) lo = mid + 1
    else hi = mid
  }
  return lo > 0 && t - samples[lo - 1]!.t <= samples[lo]!.t - t ? lo - 1 : lo
}
