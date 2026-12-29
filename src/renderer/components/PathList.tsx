/** Paths in full with what each takes and, where something is wrong with one, what. */
import { shownName } from '@shared/format'

export interface PathRow {
  path: string
  /** Already written, e.g. a size; empty when there is none. */
  amount?: string
  /** A sentence about this path. */
  note?: string
  bad?: boolean
}

/** So many are written out; a longer list says how many more there are. */
const SHOWN = 200

export function PathList({ rows, label, testId, shown = SHOWN }: { rows: readonly PathRow[]; label: string; testId?: string; shown?: number }) {
  return (
    <>
      <ul className="max-h-[200px] low:max-h-none shrink-0 overflow-y-auto rounded-lg border border-line" aria-label={label} tabIndex={0} data-testid={testId}>
        {rows.slice(0, shown).map((r, i) => (
          <li key={`${i} ${r.path}`} className="flex items-start gap-3 border-b border-line px-3 py-1 last:border-b-0" data-testid="path-row">
            <span className="min-w-0 flex-1">
              <span className="selectable block leading-snug break-all">{shownName(r.path)}</span>
              {r.note && <span className={r.bad ? 'block text-[12px] leading-snug text-danger' : 'block text-[12px] leading-snug text-muted'}>{r.note}</span>}
            </span>
            {r.amount && <span className="num shrink-0 text-[12px] text-muted">{r.amount}</span>}
          </li>
        ))}
      </ul>
      {rows.length > shown && <p className="text-[12px] text-muted">I jeszcze {rows.length - shown} więcej.</p>}
    </>
  )
}
