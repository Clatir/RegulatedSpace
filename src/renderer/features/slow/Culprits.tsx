/** The programs a recording blames, each with what can still be done with it. */
import { useEffect, useState } from 'react'
import type { Moment } from '@shared/recording'
import type { ProcessRow } from '@shared/slow'
import { useAsked } from '../scan/useAsked'
import { ProcessCard, subjectOf, useStarterLists, type Subject } from './ProcessCard'
import { openLive, useSlow } from './store'
import { blamedKey, culpritNow, culpritsOf, type Blamed } from './words'

/** What runs is asked about anew on every visit. */
let visits = 0

export function Culprits({ id, moments }: { id: string; moments: readonly Moment[] }) {
  useStarterLists()
  const ended = useSlow((s) => s.ended)
  const [looks, setLooks] = useState(0)
  useEffect(() => {
    // Back from the program itself, where it may have been closed.
    const again = () => setLooks((n) => n + 1)
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [])
  const [visit] = useState(() => ++visits)
  const asked = useAsked(`culprits ${id} ${visit}`, ended * 1000 + looks, () => window.rs.slow.processes(500))
  const culprits = culpritsOf(moments)
  if (!culprits.length) return null
  const r = asked.data
  const failed = asked.error ?? (r && !r.ok ? r.error : null)
  const unknown = failed ? `Nie wiadomo, czy jeszcze działa. ${failed}` : r ? null : 'Sprawdzam, czy jeszcze działa…'
  return (
    <section className="flex flex-col gap-2" aria-label="Co zrobić z winnymi">
      <h3 className="font-medium">Co możesz z tym zrobić</h3>
      <ul className="flex flex-col gap-2">
        {culprits.map((c) => (
          <Culprit key={blamedKey(c)} blamed={c} rows={r?.ok ? r.value.rows : []} unknown={unknown} />
        ))}
      </ul>
    </section>
  )
}

/** `unknown`: why nobody knows what runs now, null = `rows` is what runs. */
function Culprit({ blamed, rows, unknown }: { blamed: Blamed; rows: readonly ProcessRow[]; unknown: string | null }) {
  const now = culpritNow(blamed, rows)
  // Once it was found for certain its file is known, also after it ended; and no namesake takes its place under the hand.
  const [found, setFound] = useState<ProcessRow | null>(null)
  if (now.sure && now.row !== found) setFound(now.row)
  const guess = now.row && !now.sure && !found
  const others = now.others || (now.row && !now.sure && found ? 1 : 0)
  const gone =
    unknown ??
    (!others ? 'Ten program teraz nie działa.' : found ? `Ten proces już nie działa, ale ${others === 1 ? 'działa inny' : 'działają inne'} o tej samej nazwie.` : 'Nie wiadomo, który z działających teraz procesów o tej nazwie to ten z nagrania.')
  const subject: Subject = now.row && (now.sure || guess) ? { ...subjectOf(now.row, true), ...(guess && { guess }) } : { ...(found ? subjectOf(found, false) : { name: blamed.name, program: blamed.program, publisher: null, service: null, guarded: null, running: null }), gone }
  return (
    <li className="flex flex-col gap-1.5 rounded-lg border border-line bg-panel px-3 py-2" data-testid="culprit">
      {guess && (
        <p className="text-[12px] leading-snug text-warn" data-testid="culprit-guess">
          To może być ten program: ma tę samą nazwę, ale to inny proces niż w nagraniu.
        </p>
      )}
      <ProcessCard of={subject} />
      {others > 0 && (
        <button type="button" className="self-start text-[12px] text-muted underline hover:text-fg" onClick={() => openLive(blamed.name)} data-testid="culprit-live">
          Pokaż wszystkie „{blamed.name}” w „Na żywo”
        </button>
      )}
    </li>
  )
}
