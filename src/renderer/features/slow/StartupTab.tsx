/** What starts with Windows: switch off, start a few minutes later, and back (D19). */
import { useEffect, useState } from 'react'
import { blamedFor, delayGroups, secondsWords, type DelayRow } from '@shared/diagnosis'
import { formatDate, formatNumber, shownName } from '@shared/format'
import { impactOf, impactWords, isOther } from '@shared/slowTodo'
import type { StartupEntry, StartupList } from '@shared/slow'
import { EntryList, Name, Waiting, Why, useChangeBlock } from './parts'
import { change, load, undoChange, useSlow } from './store'
import { cx } from '../../components/ui'
import { isSecurity, NEVER_SECURITY, otherWords, sourceWords, startupState, unknownWho, whereToEnable } from './words'

function Actions({ entry, unknown }: { entry: StartupEntry; unknown?: string }) {
  const block = useChangeBlock()
  const busy = useSlow((s) => s.busy)
  const [minutes, setMinutes] = useState(3)
  const off = block !== null
  if (isOther(entry)) return <Why>{otherWords(entry.source)}</Why>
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

export function StartupTab() {
  const read = useSlow((s) => s.read.startup)
  const impact = useSlow((s) => s.read.impact)
  const delays = useSlow((s) => s.read.delays)
  useEffect(() => void load('startup', 'impact', 'delays'), [])
  if (!read.data) return <Waiting of={read} id="startup" />
  const unknown = read.data.changesUnknown
  const state = (e: StartupEntry) => startupState(e, !unknown)
  const used = (e: StartupEntry) => impactOf(e.program, impact.data ?? [])
  return (
    <>
      <News list={read.data} delays={delays.data?.rows ?? null} />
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
          { id: 'name', header: 'Program', width: 'minmax(0,1fr)', cell: (e) => <Name name={e.name} below={e.publisher ?? 'wydawca nieznany'} tags={[e.isNew ? 'nowy' : null, e.protected && 'chroniony', e.gone ? 'pliku już nie ma' : !e.program && 'bez pliku']} /> },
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
                {e.gone ? ' · pliku, który uruchamia ten wpis, już nie ma na dysku' : !e.program && ' · nie wiadomo, który plik uruchamia ten wpis, albo go nie ma'}
              </p>
              {delayedBy(e.program, delays.data?.rows ?? null) && (
                <p className="text-[12px] leading-snug" data-testid="startup-delayed">
                  {delayedBy(e.program, delays.data?.rows ?? null)}
                </p>
              )}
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
