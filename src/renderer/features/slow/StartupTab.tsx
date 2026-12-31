/** What starts with Windows: switch off, start a few minutes later, and back (D19). */
import { useEffect, useState } from 'react'
import { blamedFor, delayGroups, secondsWords, type DelayRow } from '@shared/diagnosis'
import { formatDate, formatNumber, shownName } from '@shared/format'
import { impactOf, impactWords } from '@shared/slowTodo'
import type { StartupEntry, StartupList } from '@shared/slow'
import type { Order } from '../../lib/lists'
import { startupOffer } from './offers'
import { EntryBar, EntryList, Name, Reading, rowMenu, StaleReading, useNow, Waiting } from './parts'
import { load, useSlow } from './store'
import { guardTag, sourceWords, staleWords, startupState } from './words'

function Details({ entry, delayed, unknown }: { entry: StartupEntry; delayed: string | null; unknown?: string }) {
  const now = useNow()
  const [minutes, setMinutes] = useState(3)
  return (
    <EntryBar
      offer={startupOffer(entry, now, minutes, unknown)}
      program={entry.program}
      guarded={entry.protected}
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
        {entry.gone ? ' · pliku, który uruchamia ten wpis, już nie ma na dysku' : !entry.program && ' · nie wiadomo, który plik uruchamia ten wpis, albo go nie ma'}
      </p>
      {delayed && (
        <p className="text-[12px] leading-snug" data-testid="startup-delayed">
          {delayed}
        </p>
      )}
    </EntryBar>
  )
}

/** Names enough for a line; the marks in the list show the rest. */
const MOST_NAMED = 4
const named = (all: readonly string[]): string => `${all.slice(0, MOST_NAMED).join(', ')}${all.length > MOST_NAMED ? ` i jeszcze ${formatNumber(all.length - MOST_NAMED)}` : ''}`

/** What is new since the last opening and what Windows blames for the last start: above the list, or not there at all. */
function News({ list, delays }: { list: StartupList; delays: readonly DelayRow[] | null }) {
  const last = useSlow((s) => s.read.boots.data?.[0])
  const fresh = list.entries.filter((e) => e.isNew)
  const blamed = last && delays ? blamedFor(delays, last.at) : []
  if (!fresh.length && !blamed.length) return null
  return (
    <div className="flex shrink-0 flex-col gap-0.5 border-b border-line px-5 py-1.5 text-[12px] leading-snug">
      {fresh.length > 0 && list.newSince !== null && (
        <p data-testid="startup-new">
          Nowe od {formatDate(list.newSince)}, gdy program był ostatnio otwarty: <b className="font-medium">{named(fresh.map((e) => shownName(e.name)))}</b>.
        </p>
      )}
      {blamed.length > 0 && (
        <p data-testid="startup-blamed">
          Windows zapisał, że ostatni start trwał dłużej przez: <b className="num font-medium">{named(blamed.map((b) => (b.extraMs === null ? shownName(b.name) : `${shownName(b.name)} (o ${secondsWords(b.extraMs)})`)))}</b>.
        </p>
      )}
    </div>
  )
}

/** What Windows wrote about this program's own delays, null when it wrote nothing. */
function delayedBy(program: string | null, rows: readonly DelayRow[] | null): string | null {
  if (!program || !rows) return null
  const g = delayGroups(
    rows.filter((r) => r.path?.toLowerCase() === program.toLowerCase()),
    'start'
  )[0]
  if (!g) return null
  const most = g.mostMs === null ? '' : `, ${g.count > 1 ? 'najdłużej ' : ''}o ${secondsWords(g.mostMs)}`
  return `Windows zapisał, że ten program opóźnił start: ${g.count === 1 ? 'raz' : `${formatNumber(g.count)}\u00a0razy`}${most}, ostatnio ${formatDate(g.last)}.`
}

const BY_IMPACT: Order = { key: 'impact', desc: true }
const BY_NAME: Order = { key: 'name', desc: false }

/** The list is laid out once, on opening: a measurement that comes later fills its column and moves no row from under the hand. */
function Programs({ list }: { list: StartupList }) {
  const impact = useSlow((s) => s.read.impact)
  const delays = useSlow((s) => s.read.delays)
  const now = useNow()
  const [first] = useState(impact.data ? BY_IMPACT : BY_NAME)
  const unknown = list.changesUnknown
  const state = (e: StartupEntry) => startupState(e, !unknown)
  const used = (e: StartupEntry) => impactOf(e.program, impact.data ?? [])
  return (
    <>
      <StaleReading id="startup" />
      <News list={list} delays={delays.data?.rows ?? null} />
      <EntryList
        tab="startup"
        label="Programy, które ruszają z Windowsem"
        noun={['wpis', 'wpisy', 'wpisów']}
        entries={list.entries}
        gaps={[...list.gaps, ...(impact.error ? [staleWords(impact) ?? `Nie wiadomo, ile co zajmuje przy starcie. ${impact.error}`] : [])]}
        text={(e) => `${e.name} ${e.publisher ?? ''} ${e.command}`}
        first={first}
        by={{
          name: { by: (e) => e.name },
          state: { by: state },
          impact: { by: (e) => used(e)?.cpuMs ?? null, desc: true }
        }}
        empty="Z Windowsem nie rusza żaden program."
        columns={[
          { id: 'name', header: 'Program', width: 'minmax(0,1fr)', cell: (e) => <Name name={e.name} below={e.publisher ?? 'wydawca: nie wiadomo'} tags={[e.isNew ? 'nowy' : null, guardTag(e, 'chroniony'), e.gone ? 'pliku już nie ma' : !e.program && 'bez pliku']} /> },
          { id: 'state', header: 'Stan', width: '210px', cell: (e) => <span className={e.enabled ? undefined : 'leading-tight whitespace-normal text-muted'}>{state(e)}</span> },
          { id: 'impact', header: 'Przy ostatnim starcie', width: '210px', cell: (e) => <span className={used(e) ? 'num' : 'text-muted'}>{impact.data ? impactWords(used(e)) : 'nie wiadomo'}</span> }
        ]}
        bar={(e) => <Details key={e.id} entry={e} delayed={delayedBy(e.program, delays.data?.rows ?? null)} unknown={unknown} />}
        menu={(e) => rowMenu(startupOffer(e, now, 3, unknown), e.program, e.protected)}
      />
    </>
  )
}

/** For the measurement of the last start, before the list goes by the name. */
const MOST_WAIT_MS = 3000

export function StartupTab() {
  const read = useSlow((s) => s.read.startup)
  const measured = useSlow((s) => s.read.impact.data !== null)
  const chosen = useSlow((s) => s.order.startup)
  // An error in the store may be from before the helper was installed: only the reading of this visit answers.
  const [answered, setAnswered] = useState(false)
  const [late, setLate] = useState(false)
  useEffect(() => {
    void load('startup', 'delays')
    void load('impact').then(() => setAnswered(true))
  }, [])
  useEffect(() => {
    const t = setTimeout(() => setLate(true), MOST_WAIT_MS)
    return () => clearTimeout(t)
  }, [])
  if (!read.data) return <Waiting of={read} id="startup" />
  if (!measured && !answered && !late && (chosen ?? BY_IMPACT).key === BY_IMPACT.key)
    return (
      <p className="px-5 py-4 text-muted">
        <Reading id="impact" />
      </p>
    )
  return <Programs list={read.data} />
}
