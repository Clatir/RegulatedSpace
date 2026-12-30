/** Over a list that could not be read again: what is on view is from before, so it says from when (docs/specyfikacja.md 3.6). */
import { formatDateTime } from '@shared/format'

export function Stale({ error, at, reading, onRetry, ...rest }: { error: string; at: number | null; reading: boolean; onRetry: () => void; 'data-testid'?: string }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-tint px-5 py-1.5" role="alert" data-testid={rest['data-testid']}>
      <p className="min-w-[200px] flex-1 leading-snug text-warn">
        Nie udało się odświeżyć. {error} Widzisz stan z {formatDateTime(at)}.
      </p>
      <button type="button" className="btn" disabled={reading} aria-busy={reading} onClick={onRetry}>
        Spróbuj ponownie
      </button>
    </div>
  )
}
