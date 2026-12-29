/**
 * The recording over time: one small panel per measure on a shared time axis, the frames of the game above the rest and
 * taller, the moments shaded, one hairline through all of them that the pointer or the arrow keys move.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Moment, Stutter } from '@shared/recording'
import type { Recording } from '@shared/slow'
import { linePath, readingAt, readingsInSecond, sampleAt, series, standing, type Series } from './chart'

const PANEL = 40
const FRAMES = 64
const LABEL = 16
const GAP = 8
const AXIS = 16

const tall = (p: Series): number => (p.id === 'frames' ? FRAMES : PANEL)

export function RecordingChart({ recording, moments, stutters = [] }: { recording: Recording; moments: Moment[]; stutters?: readonly Stutter[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  /** `step`: how many readings it stands for; the arrows go second by second, the pointer reading by reading. */
  const [at, setAt] = useState<{ index: number; step: number } | null>(null)
  useLayoutEffect(() => {
    const measure = () => setWidth(box.current!.clientWidth || 600)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])
  const { samples, markedAt } = recording
  const panels = useMemo(() => series(recording), [recording])
  const first = samples[0]?.t ?? 0
  const span = Math.max(1, (samples.at(-1)?.t ?? 0) - first)
  const x = (t: number) => ((t - first) / span) * width
  const top = (i: number) => panels.slice(0, i).reduce((sum, p) => sum + LABEL + tall(p) + GAP, 0)
  const height = top(panels.length) - GAP + AXIS
  const before = (t: number) => Math.max(0, Math.round((markedAt - t) / 1000))
  const move = (index: number, step: number) => setAt({ index: Math.max(0, Math.min(samples.length - 1, index)), step })
  const chosen = at && samples[at.index]!
  const second = readingsInSecond(samples)
  const read = (p: Series) => (at ? readingAt(p, at.index, at.step) : null)
  const frames = panels.find((p) => p.id === 'frames')
  const notes = [frames && stutters.length > 0 && 'Kropki na klatkach gry to zacięcia opisane wyżej.', frames?.cut && `Klatki dłuższe niż ${frames.write(frames.max)} sięgają brzegu skali.`].filter(Boolean)

  const plot = (
    <div
      ref={box}
      className="relative outline-none focus-visible:outline-2 focus-visible:outline-accent"
      tabIndex={0}
      role="group"
      aria-label={`Przebieg nagrania. Strzałki w lewo i w prawo przesuwają wskaźnik czasu.${chosen ? ` ${before(chosen.t)} s przed zachowaniem: ${panels.map((p) => `${p.name} ${p.write(read(p))}`).join(', ')}.` : ''}`}
      onPointerMove={(e) => {
        const left = e.currentTarget.getBoundingClientRect().left
        move(sampleAt(samples, first + ((e.clientX - left) / width) * span), 1)
      }}
      onPointerLeave={() => setAt(null)}
      onBlur={() => setAt(null)}
      onKeyDown={(e) => {
        const from = at?.index ?? samples.length - 1
        const to = { ArrowLeft: from - second, ArrowRight: from + second, Home: 0, End: samples.length - 1 }[e.key]
        if (to === undefined) return
        e.preventDefault()
        move(to, second)
      }}
      data-testid="recording-chart"
    >
      <svg width={width} height={height} aria-hidden="true" className="block">
        {moments.map((m) => (
          <rect key={m.from} x={x(m.from)} y={0} width={Math.max(2, x(m.to) - x(m.from))} height={height - AXIS} fill="var(--color-warn)" opacity={0.16} data-moment="" />
        ))}
        {panels.map((p, i) => {
          const y = (v: number) => top(i) + LABEL + tall(p) - (Math.min(v, p.max) / p.max) * tall(p)
          return (
            <g key={p.id}>
              <text x={0} y={top(i) + 11} fontSize={11} fill="var(--color-muted)">
                {p.name}
              </text>
              <text x={width} y={top(i) + 11} fontSize={11} textAnchor="end" fill="var(--color-muted)" className="num">
                skala do {p.write(p.max)}
              </text>
              <line x1={0} x2={width} y1={y(0) + 0.5} y2={y(0) + 0.5} stroke="var(--color-line-strong)" />
              <path d={linePath(p.values, (k) => x(samples[k]!.t), y)} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" data-line={p.id} />
              {p.id === 'frames' &&
                stutters.map((s) => <circle key={s.from} cx={x(Math.max(first, (s.from + s.to) / 2))} cy={y(s.ms)} r={4} fill="var(--color-warn)" stroke="var(--color-bg)" strokeWidth={2} data-stutter="" />)}
              {at && read(p) !== null && <circle cx={x(samples[standing(p, at.index, at.step)]!.t)} cy={y(read(p)!)} r={4} fill="var(--color-accent)" stroke="var(--color-bg)" strokeWidth={2} />}
            </g>
          )
        })}
        {[120, 90, 60, 30, 0].map((s) => {
          const t = markedAt - s * 1000
          if (t < first - 500 || t > first + span + 500) return null
          return (
            <text key={s} x={Math.min(width, Math.max(0, x(t)))} y={height - 3} fontSize={11} fill="var(--color-muted)" textAnchor={x(t) < 30 ? 'start' : x(t) > width - 30 ? 'end' : 'middle'}>
              {s === 0 ? 'skrót' : `${s} s wcześniej`}
            </text>
          )
        })}
        {chosen && <line x1={x(chosen.t)} x2={x(chosen.t)} y1={0} y2={height - AXIS} stroke="var(--color-fg)" opacity={0.5} />}
      </svg>
      {chosen && (
        <div
          className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line-strong bg-raised px-3 py-2 text-[12px] whitespace-nowrap"
          style={x(chosen.t) > width / 2 ? { right: width - x(chosen.t) + 12 } : { left: x(chosen.t) + 12 }}
          data-testid="recording-tip"
        >
          <p className="text-muted">{before(chosen.t)} s przed zachowaniem</p>
          {panels.map((p) => (
            <p key={p.id} className="num flex justify-between gap-4">
              <span className="text-muted">{p.name}</span>
              <b>{p.write(read(p))}</b>
            </p>
          ))}
        </div>
      )}
    </div>
  )
  return (
    <div>
      {plot}
      {/* Under the chart and not in it: text in a drawing does not wrap. */}
      {notes.length > 0 && (
        <p className="num mt-1 text-[12px] leading-snug text-muted" data-testid="recording-chart-note">
          {notes.join(' ')}
        </p>
      )}
    </div>
  )
}
