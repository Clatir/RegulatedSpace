/** How the game ran in a recording (D55): its pace, and each stutter with what was at its limit in the same moment. */
import type { FrameReport } from '@shared/recording'
import { framesWords, stutterWords } from './frameWords'

export function Frames({ report, why, markedAt }: { report: FrameReport | null; why: string | null; markedAt: number }) {
  const w = report && framesWords(report)
  return (
    <section className="flex flex-col gap-2" aria-label="Klatki gry" data-testid="frames">
      <h3 className="font-medium">Klatki gry</h3>
      {w && (
        <p className="num selectable leading-snug" data-testid="frames-summary">
          {w.summary}
        </p>
      )}
      {[...(w?.notes ?? []), ...(why ? [why] : [])].map((n) => (
        <p key={n} className="num text-[12px] leading-snug text-muted" data-testid="frames-note">
          {n}
        </p>
      ))}
      {report && report.stutters.length > 0 && (
        <ol className="flex flex-col gap-2">
          {report.stutters.map((s) => {
            const t = stutterWords(s, report.name, markedAt)
            return (
              <li key={s.from} className="num rounded-lg border border-warn/50 bg-panel px-3 py-2 leading-snug" data-testid="stutter">
                <p>
                  <b>{t.title}</b> <span className="text-[12px] text-muted">{t.when}</span>
                </p>
                <p className="selectable">{t.text}</p>
                {t.culprit && <p className="selectable">{t.culprit}</p>}
                {t.more.map((m) => (
                  <p key={m} className="text-[12px] text-muted">
                    {m}
                  </p>
                ))}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
