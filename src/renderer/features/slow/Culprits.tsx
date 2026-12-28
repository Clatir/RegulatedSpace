/** The programs a recording blames, each with what can still be done with it. */
import { useEffect, useState } from 'react'
import type { Moment } from '@shared/recording'
import type { ProcessRow } from '@shared/slow'
import { fileNamed } from '@shared/starters'
import { usePrograms } from '../programs/store'
import { useAsked } from '../scan/useAsked'
import { ProcessCard, subjectOf, useStarterLists, type Subject } from './ProcessCard'
import { openLive, useSlow } from './store'
import { culpritNow, culpritsOf } from './words'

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
  const { startup, tasks, services } = useSlow((s) => s.read)
  const programs = usePrograms((s) => s.data)
  const culprits = culpritsOf(moments)
  if (!culprits.length) return null
  const r = asked.data
  const rows = r?.ok ? r.value.rows : null
  const known = [...(rows ?? []), ...(startup.data?.entries ?? []), ...(tasks.data?.entries ?? []), ...(services.data?.entries ?? [])].map((e) => e.program).concat((programs?.rows ?? []).flatMap((p) => p.executables))
  const reading = !r && !asked.error
  const failed = asked.error ?? (r && !r.ok ? r.error : null)

  const subject = (name: string, row: ProcessRow | null): Subject =>
    row ? subjectOf(row, true) : { name, program: fileNamed(name, known), publisher: rows?.find((p) => p.name === name)?.publisher ?? null, service: null, running: null }
  return (
    <section className="flex flex-col gap-2" aria-label="Co zrobić z winnymi">
      <h3 className="font-medium">Co możesz z tym zrobić</h3>
      <ul className="flex flex-col gap-2">
        {culprits.map((c) => {
          const now = rows ? culpritNow(c, rows) : { row: null, others: 0 }
          return (
            <li key={c.name} className="flex flex-col gap-1.5 rounded-lg border border-line bg-panel px-3 py-2" data-testid="culprit">
              <ProcessCard
                of={subject(c.name, now.row)}
                missing={reading ? 'Sprawdzam, czy jeszcze działa…' : failed ? `Nie wiadomo, czy jeszcze działa. ${failed}` : now.others ? 'Nie wiadomo, który z działających teraz procesów o tej nazwie to ten z nagrania.' : 'Ten program teraz nie działa.'}
              />
              {now.others > 0 && (
                <button type="button" className="self-start text-[12px] text-muted underline hover:text-fg" onClick={() => openLive(c.name)} data-testid="culprit-live">
                  Pokaż wszystkie „{c.name}” w „Na żywo”
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
