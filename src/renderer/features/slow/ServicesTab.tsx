/** The services. Programs' own can be changed, Windows' only from a short approved list (D20). */
import { useEffect } from 'react'
import type { ServiceEntry } from '@shared/slow'
import { Segmented } from '../../components/ui'
import { EntryList, Name, Waiting, Why, useChangeBlock } from './parts'
import { change, load, undoChange, useSlow, type Filters } from './store'
import { changeableWords, serviceStartWords, unknownWho, whereToEnable } from './words'

const FILTERS = [
  { value: 'programs', label: 'Programów' },
  { value: 'windows', label: 'Windowsa' },
  { value: 'all', label: 'Wszystkie' }
] as const

function Actions({ service, unknown }: { service: ServiceEntry; unknown?: string }) {
  const block = useChangeBlock()
  const busy = useSlow((s) => s.busy)
  if (service.changeId)
    return (
      <>
        <button type="button" className="btn btn-accent" disabled={block !== null} onClick={() => void undoChange(service.changeId!)} data-testid="slow-undo">
          Cofnij
        </button>
        {(block && !busy) || service.changeTrouble || service.changeable === 'zgoda' ? <Why>{block && !busy ? block : (service.changeTrouble ?? 'Windows zapyta o zgodę.')}</Why> : null}
      </>
    )
  const still = service.start === 'manual' || service.start === 'disabled'
  const no = service.changeable === 'nie'
  const set = (start: 'delayed' | 'manual') => change(service, (ack) => window.rs.slow.setService(service.id, start, false, ack))
  const why = no
    ? service.why
    : service.start === 'disabled'
      ? unknown
        ? unknownWho(unknown)
        : `Ta usługa jest wyłączona poza programem. ${whereToEnable('service')}`
      : still
        ? 'Ta usługa nie rusza sama przy starcie, więc nie ma czego zmieniać.'
        : block && !busy
          ? block
          : service.changeable === 'zgoda'
            ? 'Windows zapyta o zgodę. Zmiana działa od następnego startu.'
            : 'Zmiana działa od następnego startu Windowsa.'
  return (
    <>
      <button type="button" className="btn btn-accent" disabled={no || still || service.start === 'delayed' || block !== null} onClick={() => set('delayed')} data-testid="service-delayed">
        Uruchamiaj z opóźnieniem
      </button>
      <button type="button" className="btn" disabled={no || still || block !== null} onClick={() => set('manual')} data-testid="service-manual">
        Tylko na żądanie
      </button>
      <Why>{why}</Why>
    </>
  )
}

export function ServicesTab() {
  const read = useSlow((s) => s.read.services)
  const filter = useSlow((s) => s.filters.services)
  const setFilter = (services: Filters['services']) => useSlow.setState((s) => ({ filters: { ...s.filters, services } }))
  useEffect(() => void load('services'), [])
  if (!read.data) return <Waiting of={read} id="services" />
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
          <>
            <div className="min-w-0">
              <p className="selectable font-medium break-all" data-testid="slow-name">
                {s.name} <span className="font-normal text-muted">({s.key})</span>
              </p>
              <p className="selectable text-[12px] break-all text-muted" data-testid="slow-command">
                {s.program ?? 'Nie wiadomo, który program to uruchamia.'}
              </p>
              <p className="text-[12px] text-muted">{[s.publisher ?? 'wydawca nieznany', s.description].filter(Boolean).join(' · ')}</p>
              {s.protected && s.protected.warning !== s.why && <p className="text-[12px] leading-snug text-warn">{s.protected.warning}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Actions service={s} unknown={read.data!.changesUnknown} />
            </div>
          </>
        )}
      />
    </>
  )
}
