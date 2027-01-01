/** What did not go as asked: what stayed, and apart from it what nobody knows the place of. */
import type { PutResult } from '@shared/quarantine'
import { PathList } from '../../components/PathList'
import { apartFromLost, refusal } from './words'

export function NotMoved({ rows, testId, otherwise }: { rows: readonly PutResult[]; testId: string; otherwise?: string }) {
  const [refused, lost] = apartFromLost(rows)
  const list = (of: readonly PutResult[]) => of.map((r) => ({ path: r.path, note: refusal(r, otherwise), bad: true }))
  return (
    <>
      {lost.length > 0 && (
        <>
          <p className="leading-snug">Nie wiadomo, czy to leży na swoim miejscu, czy w kwarantannie:</p>
          <PathList label="O czym nie wiadomo, gdzie leży" testId="unsure-paths" rows={list(lost)} />
        </>
      )}
      {refused.length > 0 && (
        <>
          {lost.length > 0 && <p className="leading-snug">Tego nie udało się usunąć:</p>}
          <PathList label="Czego nie udało się usunąć" testId={testId} rows={list(refused)} />
        </>
      )}
    </>
  )
}
