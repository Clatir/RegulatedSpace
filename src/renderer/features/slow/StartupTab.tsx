/** What starts with Windows: switch off, start a few minutes later, and back (D19). */
import { useEffect, useState } from 'react'
import { impactOf, impactWords } from '@shared/slowTodo'
import type { StartupEntry } from '@shared/slow'
import { startupOffer } from './offers'
import { EntryBar, EntryList, Name, rowMenu, useNow, Waiting } from './parts'
import { load, useSlow } from './store'
import { sourceWords, startupState } from './words'

function Details({ entry, unknown }: { entry: StartupEntry; unknown?: string }) {
  const now = useNow()
  const [minutes, setMinutes] = useState(3)
  return (
    <EntryBar
      offer={startupOffer(entry, now, minutes, unknown)}
      program={entry.program}
      beside={{
        'startup-delay': (
          <select className="input num w-auto" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="O ile minut opóźnić" data-testid="startup-minutes">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n} min
              </option>
            ))}
          </select>
        )
      }}
    >
      <p className="selectable font-medium break-all" data-testid="slow-name">
        {entry.name}
      </p>
      <p className="selectable text-[12px] break-all text-muted" data-testid="slow-command">
        {entry.command}
      </p>
      <p className="text-[12px] text-muted">
        {sourceWords(entry.source)}
        {!entry.program && ' · nie wiadomo, który plik uruchamia ten wpis, albo go nie ma'}
      </p>
      {entry.protected && <p className="text-[12px] leading-snug text-warn">{entry.protected.warning}</p>}
    </EntryBar>
  )
}

export function StartupTab() {
  const read = useSlow((s) => s.read.startup)
  const impact = useSlow((s) => s.read.impact)
  const now = useNow()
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
        bar={(e) => <Details key={e.id} entry={e} unknown={unknown} />}
        menu={(e) => rowMenu(startupOffer(e, now, 3, unknown), e.program)}
      />
    </>
  )
}
