/** How full the disk was over time: one line, a hairline the pointer or the arrow keys move, and every measured day a dot. */
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ScanSummary, UsagePoint } from '@shared/api'
import { formatDate, formatSize, formatSizeChange } from '@shared/format'
import { diskKey } from '@shared/scanFormat'
import { scansOf } from './disks'
import { linePath } from '../slow/chart'
import { useDisk } from './store'
import { useAsked } from './useAsked'

const HEIGHT = 64
const TOP = 6
const DAY = 24 * 60 * 60_000

/** The program's own points and those of the kept scans, one a day, oldest first. */
export function usagePoints(kept: readonly UsagePoint[], scans: readonly ScanSummary[]): { at: number; used: number }[] {
  const days = new Map<string, { at: number; used: number }>()
  for (const p of [...kept.map(({ at, used }) => ({ at, used })), ...scans.map((s) => ({ at: s.finishedAt, used: s.balance.usedByWindows }))].sort((a, b) => a.at - b.at)) days.set(new Date(p.at).toDateString(), p)
  return [...days.values()]
}

export function useUsage(scan: ScanSummary, scans: ScanSummary[] | null): { at: number; used: number }[] {
  const rev = useDisk((s) => s.rev)
  const key = diskKey(scan.volume)
  const kept = useAsked<UsagePoint[]>(`usage ${key}`, rev, () => window.rs.scan.usage(key)).data
  return useMemo(() => usagePoints(kept ?? [], scansOf(scans ?? [], key)), [kept, scans, key])
}

export function UsageChart({ points }: { points: { at: number; used: number }[] }) {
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
  const first = points[0]!
  const last = points.at(-1)!
  const low = Math.min(...points.map((p) => p.used))
  const high = Math.max(...points.map((p) => p.used))
  const x = (t: number) => 5 + ((t - first.at) / Math.max(1, last.at - first.at)) * (width - 10)
  // The scale does not start at zero, so its two ends are written beside it.
  const y = (v: number) => TOP + (high === low ? HEIGHT / 2 : HEIGHT - ((v - low) / (high - low)) * HEIGHT)
  const move = (i: number) => setAt(Math.max(0, Math.min(points.length - 1, i)))
  const nearest = (t: number) => points.reduce((best, p, i) => (Math.abs(p.at - t) < Math.abs(points[best]!.at - t) ? i : best), 0)
  const chosen = at === null ? null : (points[at] ?? null)
  return (
    <div className="shrink-0 border-b border-line px-5 py-2" data-testid="usage">
      <p className="num mb-1 text-[12px] text-muted">
        Zajęte miejsce od {formatDate(first.at)} do {formatDate(last.at)}: najmniej {formatSize(low)}, najwięcej {formatSize(high)}. Punkty pochodzą z dni, w których program był otwarty.
      </p>
      <div
        ref={box}
        className="relative outline-none focus-visible:outline-2 focus-visible:outline-accent"
        tabIndex={0}
        role="group"
        aria-label={`Zajęte miejsce w czasie. Strzałki w lewo i w prawo przechodzą po dniach.${chosen ? ` ${formatDate(chosen.at)}: ${formatSize(chosen.used)}.` : ''}`}
        onPointerMove={(e) => move(nearest(first.at + ((e.clientX - e.currentTarget.getBoundingClientRect().left - 5) / (width - 10)) * (last.at - first.at)))}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const from = at ?? points.length
          const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: points.length - 1 }[e.key]
          if (to === undefined) return
          e.preventDefault()
          move(to)
        }}
        data-testid="usage-chart"
      >
        <svg width={width} height={HEIGHT + 2 * TOP} aria-hidden="true" className="block">
          <line x1={0} x2={width} y1={HEIGHT + 2 * TOP - 0.5} y2={HEIGHT + 2 * TOP - 0.5} stroke="var(--color-line-strong)" />
          <path d={linePath(points.map((p) => p.used), (i) => x(points[i]!.at), y)} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" />
          {points.length <= 60 && points.map((p) => <circle key={p.at} cx={x(p.at)} cy={y(p.used)} r={3} fill="var(--color-accent)" stroke="var(--color-bg)" strokeWidth={1.5} />)}
          {chosen && (
            <>
              <line x1={x(chosen.at)} x2={x(chosen.at)} y1={0} y2={HEIGHT + 2 * TOP} stroke="var(--color-fg)" opacity={0.5} />
              <circle cx={x(chosen.at)} cy={y(chosen.used)} r={4.5} fill="var(--color-accent)" stroke="var(--color-bg)" strokeWidth={2} />
            </>
          )}
        </svg>
        {chosen && (
          <div
            className="num pointer-events-none absolute top-0 z-10 rounded-lg border border-line-strong bg-raised px-3 py-1.5 text-[12px] whitespace-nowrap"
            style={x(chosen.at) > width / 2 ? { right: width - x(chosen.at) + 12 } : { left: x(chosen.at) + 12 }}
            data-testid="usage-tip"
          >
            <span className="text-muted">{formatDate(chosen.at)}</span> <b>{formatSize(chosen.used)}</b>
            {at! > 0 && <span className="text-muted"> · od {formatDate(points[at! - 1]!.at)} {chosen.used === points[at! - 1]!.used ? 'bez zmian' : formatSizeChange(chosen.used - points[at! - 1]!.used)}</span>}
          </div>
        )}
      </div>
    </div>
  )
}

/** Two days at least: one point is no change. */
export const worthChart = (points: readonly { at: number }[]): boolean => points.length > 1 && points.at(-1)!.at - points[0]!.at >= DAY / 2
