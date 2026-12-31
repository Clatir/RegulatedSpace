/** Every change the program made, each with its way back and with what was measured before and after it (D17). */
import { useEffect, useState } from 'react'
import { formatDateTime } from '@shared/format'
import type { Change } from '@shared/slow'
import { cx } from '../../components/ui'
import { useAsked } from '../scan/useAsked'
import { Gaps, StaleReading, Waiting, useChangeBlock, useChanging } from './parts'
import { load, undoChange, useSlow, watched } from './store'
import { ADDON_WHEN, effectWords } from './words'

const WHAT = { startup: 'Autostart', task: 'Zadanie', service: 'Usługa', stop: 'Zatrzymana usługa', addon: 'Dodatek', power: 'Zasilanie', hibernation: 'Hibernacja', wake: 'Budzenie komputera', display: 'Monitor' } as const
const STATE = { active: 'obowiązuje', undone: 'cofnięta', 'changed-elsewhere': 'potem zmieniona poza programem' } as const

/** A measurement may have been added since the tab was last on view, so each visit asks again. */
let visits = 0

function Effect({ id }: { id: string }) {
  const rev = useSlow((s) => s.rev)
  const [visit] = useState(() => ++visits)
  const asked = useAsked(`effect ${id} ${visit}`, rev, () => window.rs.slow.effect(id))
  const r = asked.data
  if (!r) return <p className="text-[12px] text-muted">{asked.error ?? 'Czytam pomiary…'}</p>
  if (!r.ok) return <p className="text-[12px] text-danger">{r.error}</p>
  return (
    <div className="flex flex-col gap-1 text-[12px] leading-snug" data-testid="change-effect">
      {effectWords(r.value).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  )
}

/** `which`: the number of the device in Windows, when another card has the same name on another device. */
function Card({ change, which }: { change: Change; which: string | null }) {
  const helper = useChangeBlock()
  const changing = useChanging()
  // The agent alone puts a monitor back.
  const block = change.what !== 'display' ? helper : changing
  const active = change.state === 'active'
  // „Cofnij” has put everything back but could not start the service: asked again, it does only that.
  const stands = change.state === 'undone' && change.trouble !== undefined && (change.what === 'service' || change.what === 'stop')
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line bg-panel px-4 py-3" data-testid="change">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
        <div className="min-w-[280px] flex-1">
          <p className="font-medium">{change.summary}</p>
          <p className="num text-[12px] text-muted">
            {WHAT[change.what]} · {formatDateTime(change.at)} · <span className={cx(active && 'text-fg')}>{STATE[change.state]}</span>
          </p>
          {which && <p className="text-[12px] break-all text-muted">{which}</p>}
          {active && change.what === 'addon' && <p className="mt-1 text-[12px] leading-snug text-muted">{ADDON_WHEN}</p>}
          {change.trouble && (
            <p className="mt-1 text-[12px] leading-snug text-warn" data-testid="change-trouble">
              {change.trouble}
            </p>
          )}
        </div>
        {active && (
          <button type="button" className="btn" disabled={block !== null} title={block ?? undefined} onClick={() => void undoChange(change.id)} aria-label={`Cofnij: ${change.summary}`} data-testid="change-undo">
            Cofnij
          </button>
        )}
        {stands && (
          <button type="button" className="btn" disabled={block !== null} title={block ?? undefined} onClick={() => void undoChange(change.id)} aria-label={`Uruchom: ${change.name}`} data-testid="change-start">
            Uruchom
          </button>
        )}
      </div>
      {active && !['stop', 'wake', 'display'].includes(change.what) && <Effect id={change.id} />}
    </li>
  )
}

export function ChangesTab() {
  const read = useSlow((s) => s.read.changes)
  useEffect(() => {
    void load('changes')
    return watched('changes')
  }, [])
  if (!read.data) return <Waiting of={read} id="changes" />
  const { entries, gaps } = read.data
  const which = (c: Change): string | null =>
    (c.what === 'wake' || c.what === 'display') && entries.some((x) => x.what === c.what && x.name === c.name && x.target !== c.target) ? c.target.slice(c.what.length + 1) : null
  return (
    <>
      <StaleReading id="changes" />
      <Gaps gaps={gaps} />
      {!entries.length && !gaps.length && <p className="px-5 py-4 text-muted">RegulatedSpace niczego jeszcze nie zmienił.</p>}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-20">
        <ul className="flex max-w-[860px] flex-col gap-3">
          {entries.map((c) => (
            <Card key={c.id} change={c} which={which(c)} />
          ))}
        </ul>
      </div>
    </>
  )
}
