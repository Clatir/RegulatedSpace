/** What starts with Windows: switch off, start a few minutes later, and back (D19). */
import { useEffect, useState } from 'react'
import { impactOf, impactWords } from '@shared/slowTodo'
import type { StartupEntry } from '@shared/slow'
import { EntryList, Name, Waiting, Why, useChangeBlock } from './parts'
import { change, load, undoChange, useSlow } from './store'
import { cx } from '../../components/ui'
import { isSecurity, NEVER_SECURITY, sourceWords, startupState, unknownWho, whereToEnable } from './words'

function Actions({ entry, unknown }: { entry: StartupEntry; unknown?: string }) {
  const block = useChangeBlock()
  const busy = useSlow((s) => s.busy)
  const [minutes, setMinutes] = useState(3)
  const off = block !== null
  if (entry.changeId)
    return (
      <>
        <button type="button" className="btn btn-accent" disabled={off} onClick={() => void undoChange(entry.changeId!)} data-testid="slow-undo">
          Cofnij
        </button>
        {((block && !busy) || entry.changeTrouble) && <Why>{block && !busy ? block : entry.changeTrouble}</Why>}
      </>
    )
  if (!entry.enabled) return <Why>{unknown ? unknownWho(unknown) : whereToEnable('startup', entry.source)}</Why>
  if (isSecurity(entry)) return <Why>{NEVER_SECURITY}</Why>
  return (
    <>
      <button type="button" className={cx('btn', !entry.protected && 'btn-accent')} disabled={off} onClick={() => change(entry, (ack) => window.rs.slow.setStartup(entry.id, { state: 'off' }, ack))} data-testid="startup-off">
        Wyłącz
      </button>
      <span className="flex items-center gap-1.5">
        <button type="button" className="btn" disabled={off} onClick={() => change(entry, (ack) => window.rs.slow.setStartup(entry.id, { state: 'delay', minutes }, ack))} data-testid="startup-delay">
          Opóźnij o
        </button>
        <select className="input num w-auto" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="O ile minut opóźnić" data-testid="startup-minutes">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n} min
            </option>
          ))}
        </select>
      </span>
      {block && !busy && <Why>{block}</Why>}
    </>
  )
}

export function StartupTab() {
  const read = useSlow((s) => s.read.startup)
  const impact = useSlow((s) => s.read.impact)
  useEffect(() => void load('startup', 'impact'), [])
  if (!read.data) return <Waiting of={read} id="startup" />
  const unknown = read.data.changesUnknown
  const state = (e: StartupEntry) => startupState(e, !unknown)
  const used = (e: StartupEntry) => impactOf(e.program, impact.data ?? [])
  return (
    <>
      <EntryList
        tab="startup"
        label="Programy, które ruszają z Windowsem"
        noun={['wpis', 'wpisy', 'wpisów']}
        entries={read.data.entries}
        gaps={[...read.data.gaps, ...(impact.error ? [`Nie wiadomo, ile co zajmuje przy starcie. ${impact.error}`] : [])]}
        text={(e) => `${e.name} ${e.publisher ?? ''} ${e.command}`}
        first={{ key: 'name', desc: false }}
        by={{
          name: { by: (e) => e.name },
          state: { by: state },
          impact: { by: (e) => used(e)?.cpuMs ?? null, desc: true }
        }}
        empty="Z Windowsem nie rusza żaden program."
        columns={[
          { id: 'name', header: 'Program', width: 'minmax(0,1fr)', cell: (e) => <Name name={e.name} below={e.publisher ?? 'wydawca nieznany'} tags={[e.protected && 'chroniony', !e.program && 'bez pliku']} /> },
          { id: 'state', header: 'Stan', width: '210px', cell: (e) => <span className={e.enabled ? undefined : 'leading-tight whitespace-normal text-muted'}>{state(e)}</span> },
          { id: 'impact', header: 'Przy ostatnim starcie', width: '210px', cell: (e) => <span className={used(e) ? 'num' : 'text-muted'}>{impact.data ? impactWords(used(e)) : 'nie wiadomo'}</span> }
        ]}
        bar={(e) => (
          <>
            <div className="min-w-0">
              <p className="selectable font-medium break-all" data-testid="slow-name">
                {e.name}
              </p>
              <p className="selectable text-[12px] break-all text-muted" data-testid="slow-command">
                {e.command}
              </p>
              <p className="text-[12px] text-muted">
                {sourceWords(e.source)}
                {!e.program && ' · nie wiadomo, który plik uruchamia ten wpis, albo go nie ma'}
              </p>
              {e.protected && <p className="text-[12px] leading-snug text-warn">{e.protected.warning}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Actions key={e.id} entry={e} unknown={unknown} />
            </div>
          </>
        )}
      />
    </>
  )
}
