/** The services. Programs' own can be changed, Windows' only from a short approved list (D20). */
import { useEffect } from 'react'
import type { ServiceEntry } from '@shared/slow'
import { Segmented } from '../../components/ui'
import { serviceOffer } from './offers'
import { EntryBar, EntryList, Name, rowMenu, useNow, Waiting } from './parts'
import { load, useSlow, type Filters } from './store'
import { changeableWords, serviceStartWords } from './words'

const FILTERS = [
  { value: 'programs', label: 'Programów' },
  { value: 'windows', label: 'Windowsa' },
  { value: 'all', label: 'Wszystkie' }
] as const

export function ServicesTab() {
  const read = useSlow((s) => s.read.services)
  const filter = useSlow((s) => s.filters.services)
  const setFilter = (services: Filters['services']) => useSlow.setState((s) => ({ filters: { ...s.filters, services } }))
  const now = useNow()
  useEffect(() => void load('services'), [])
  if (!read.data) return <Waiting of={read} id="services" />
  const unknown = read.data.changesUnknown
  return (
    <>
      <EntryList
        tab="services"
        label="Usługi"
        noun={['usługa', 'usługi', 'usług']}
        entries={read.data.entries}
        only={(s) => filter === 'all' || s.windows === (filter === 'windows')}
        filters={<Segmented aria-label="Które usługi" value={filter} options={FILTERS} onChange={setFilter} data-testid="services-filter" />}
        gaps={read.data.gaps}
        text={(s) => `${s.name} ${s.key} ${s.publisher ?? ''} ${s.program ?? ''}`}
        first={{ key: 'name', desc: false }}
        by={{ name: { by: (s) => s.name }, running: { by: (s) => (s.running ? 0 : 1) }, start: { by: serviceStartWords }, change: { by: (s) => ['tak', 'zgoda', 'nie'].indexOf(s.changeable) } }}
        empty="Nie ma takich usług."
        columns={[
          { id: 'name', header: 'Usługa', width: 'minmax(0,1fr)', cell: (s) => <Name name={s.name} below={s.key} tags={[s.protected && 'chroniona']} /> },
          { id: 'running', header: 'Teraz', width: '90px', cell: (s) => <span className={s.running ? undefined : 'text-muted'}>{s.running ? 'działa' : 'stoi'}</span> },
          { id: 'start', header: 'Rusza', width: '170px', cell: (s) => <span className="leading-tight whitespace-normal">{serviceStartWords(s)}</span> },
          { id: 'change', header: 'Zmiana', width: '150px', cell: (s) => <span className={s.changeable === 'nie' ? 'text-muted' : undefined}>{changeableWords(s.changeable)}</span> }
        ]}
        bar={(s) => (
          <EntryBar offer={serviceOffer(s, now, unknown)} program={s.program}>
            <p className="selectable font-medium break-all" data-testid="slow-name">
              {s.name} <span className="font-normal text-muted">({s.key})</span>
            </p>
            <p className="selectable text-[12px] break-all text-muted" data-testid="slow-command">
              {s.program ?? 'Nie wiadomo, który program to uruchamia.'}
            </p>
            <p className="text-[12px] text-muted">{[s.publisher ?? 'wydawca: nie wiadomo', s.description].filter(Boolean).join(' · ')}</p>
            {s.protected && s.protected.warning !== (s.changeable === 'nie' ? s.why : null) && <p className="text-[12px] leading-snug text-warn">{s.protected.warning}</p>}
          </EntryBar>
        )}
        menu={(s) => rowMenu(serviceOffer(s, now, unknown), s.program)}
      />
    </>
  )
}
