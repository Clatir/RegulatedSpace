/** The first minutes after the sign-in: the processor and the disk, each on a panel of its own over one axis of time. */
import { useLayoutEffect, useRef, useState } from 'react'
import type { BootRun } from '@shared/bootRun'
import { sinceWords } from '@shared/bootRunView'
import { formatDuration, formatNumber } from '@shared/format'
import { linePath, sampleAt } from './chart'

const PANEL = 48
const LABEL = 16
const GAP = 8
const AXIS = 16
/** A sign-in much earlier than the first reading would leave most of the picture empty. */
const FROM_SIGN_IN_MS = 60_000

const percent = (n: number | null): string => (n === null ? 'nie wiadomo' : `${formatNumber(Math.round(n))}%`)

/** Marks at a round distance, five or six of them. */
export function ticks(from: number, to: number): number[] {
  const step = [5000, 10_000, 15_000, 30_000, 60_000].find((s) => (to - from) / s <= 6) ?? 60_000
  const first = Math.ceil(from / step) * step
  return Array.from({ length: Math.max(0, Math.floor((to - first) / step) + 1) }, (_, i) => first + i * step)
}

export function BootRunChart({ run }: { run: BootRun }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  const [at, setAt] = useState<number | null>(null)
  useLayoutEffect(() => {
    const measure = () => setWidth(box.current!.clientWidth || 600)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])
  const { points, calmMs } = run
  const panels = [
    { id: 'cpu', name: 'Procesor', values: points.map((p) => p.cpu as number | null) },
    // A disk nobody could read has no line rather than a flat zero.
    ...(points.some((p) => p.disk !== null) ? [{ id: 'disk', name: 'Najbardziej zajęty dysk', values: points.map((p) => p.disk) }] : [])
  ]
  const start = run.firstMs ?? 0
  const first = start <= FROM_SIGN_IN_MS ? 0 : start
  const span = Math.max(1, run.lengthMs - first)
  const x = (t: number) => ((t - first) / span) * width
  const top = (i: number) => i * (LABEL + PANEL + GAP)
  const height = top(panels.length) - GAP + AXIS
  const move = (index: number) => setAt(Math.max(0, Math.min(points.length - 1, index)))
  const chosen = at === null ? null : (points[at] ?? null)
  const when = (t: number) => `${formatDuration(t)} ${sinceWords(run)}`

  return (
    <div
      ref={box}
      className="relative outline-none focus-visible:outline-2 focus-visible:outline-accent"
      tabIndex={0}
      role="group"
      aria-label={`Procesor i dysk ${sinceWords(run)}. Strzałki w lewo i w prawo przesuwają wskaźnik czasu.${chosen ? ` ${when(chosen.t)}: ${panels.map((p) => `${p.name} ${percent(p.values[at!] ?? null)}`).join(', ')}.` : ''}`}
      onPointerMove={(e) => {
        const left = e.currentTarget.getBoundingClientRect().left
        move(sampleAt(points, first + ((e.clientX - left) / width) * span))
      }}
      onPointerLeave={() => setAt(null)}
      onBlur={() => setAt(null)}
      onKeyDown={(e) => {
        const from = at ?? 0
        const to = { ArrowLeft: from - 1, ArrowRight: at === null ? 0 : from + 1, Home: 0, End: points.length - 1 }[e.key]
        if (to === undefined) return
        e.preventDefault()
        move(to)
      }}
      data-testid="boot-run-chart"
    >
      <svg width={width} height={height} aria-hidden="true" className="block">
        {panels.map((p, i) => {
          const y = (v: number) => top(i) + LABEL + PANEL - (Math.min(v, 100) / 100) * PANEL
          return (
            <g key={p.id}>
              <text x={0} y={top(i) + 11} fontSize={11} fill="var(--color-muted)">
                {p.name}
              </text>
              <text x={width} y={top(i) + 11} fontSize={11} textAnchor="end" fill="var(--color-muted)" className="num">
                skala do 100%
              </text>
              <line x1={0} x2={width} y1={y(0) + 0.5} y2={y(0) + 0.5} stroke="var(--color-line-strong)" />
              <path d={linePath(p.values, (k) => x(points[k]!.t), y)} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" data-line={p.id} />
              {chosen && p.values[at!] !== null && <circle cx={x(chosen.t)} cy={y(p.values[at!]!)} r={4} fill="var(--color-accent)" stroke="var(--color-bg)" strokeWidth={2} />}
            </g>
          )
        })}
        {calmMs !== null && calmMs > first && (
          <g data-calm="">
            <line x1={x(calmMs)} x2={x(calmMs)} y1={0} y2={height - AXIS} stroke="var(--color-muted)" strokeDasharray="4 3" />
            <text x={x(calmMs) + (x(calmMs) > width - 60 ? -5 : 5)} y={LABEL + 9} fontSize={11} textAnchor={x(calmMs) > width - 60 ? 'end' : 'start'} fill="var(--color-fg)">
              spokój
            </text>
          </g>
        )}
        {ticks(first, run.lengthMs).map((t) => (
          <text key={t} x={Math.min(width, Math.max(0, x(t)))} y={height - 3} fontSize={11} fill="var(--color-muted)" textAnchor={x(t) < 40 ? 'start' : x(t) > width - 30 ? 'end' : 'middle'}>
            {t === 0 ? (run.at === null ? 'pierwszy odczyt' : 'zalogowanie') : formatDuration(t)}
          </text>
        ))}
        {chosen && <line x1={x(chosen.t)} x2={x(chosen.t)} y1={0} y2={height - AXIS} stroke="var(--color-fg)" opacity={0.5} />}
      </svg>
      {chosen && (
        <div
          className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line-strong bg-raised px-3 py-2 text-[12px] whitespace-nowrap"
          style={x(chosen.t) > width / 2 ? { right: width - x(chosen.t) + 12 } : { left: x(chosen.t) + 12 }}
          data-testid="boot-run-tip"
        >
          <p className="text-muted">{when(chosen.t)}</p>
          {panels.map((p) => (
            <p key={p.id} className="num flex justify-between gap-4">
              <span className="text-muted">{p.name}</span>
              <b>{percent(p.values[at!] ?? null)}</b>
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
