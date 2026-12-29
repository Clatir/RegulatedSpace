/** What runs now. Read again and again, only while this tab and the window are on view. */
import { useEffect, useState } from 'react'
import { formatDateTime, formatPercent, formatSize } from '@shared/format'
import type { ProcessRef, ProcessRow, ProcessSample } from '@shared/slow'
import { ContextMenu, type Point } from '../../components/ContextMenu'
import { VirtualTable } from '../../components/VirtualTable'
import { errorText } from '../../lib/errors'
import { matches, nextOrder, ordered, type By } from '../../lib/lists'
import { Bar, ListTools, Name, NothingFits } from './parts'
import { ProcessCard, subjectOf, useProcessMenu, useStarterLists } from './ProcessCard'
import { useSlow } from './store'
import { belowProcess } from './words'

/** How long one measurement of the processor lasts. */
const SAMPLE_MS = 2000
/** Never faster than this, whatever answers. */
const LEAST_MS = 1000

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
const shown = () =>
  new Promise<void>((done) => {
    const check = () => {
      if (document.visibilityState !== 'visible') return
      document.removeEventListener('visibilitychange', check)
      done()
    }
    document.addEventListener('visibilitychange', check)
    check()
  })

function useProcesses(): { sample: ProcessSample | null; error: string | null } {
  const [state, setState] = useState<{ sample: ProcessSample | null; error: string | null }>({ sample: null, error: null })
  useEffect(() => {
    let gone = false
    const run = async () => {
      while (!gone) {
        await shown()
        if (gone) return
        const began = Date.now()
        try {
          const r = await window.rs.slow.processes(SAMPLE_MS)
          if (gone) return
          setState((s) => (r.ok ? { sample: r.value, error: null } : { sample: s.sample, error: r.error }))
        } catch (e) {
          if (!gone) setState((s) => ({ sample: s.sample, error: errorText(e) }))
        }
        await sleep(Math.max(0, LEAST_MS - (Date.now() - began)))
      }
    }
    void run()
    return () => void (gone = true)
  }, [])
  return state
}

const BY: Record<string, By<ProcessRow>> = {
  name: { by: (r) => r.name },
  cpu: { by: (r) => r.cpuPercent, desc: true },
  memory: { by: (r) => r.memoryBytes, desc: true },
  disk: { by: (r) => r.readBytesPerSec + r.writeBytesPerSec, desc: true }
}

const percent = (n: number): string => formatPercent(n, 100)
const clock = (ms: number): string => `${formatDateTime(ms).slice(-5)}:${String(new Date(ms).getSeconds()).padStart(2, '0')}`

/** The number alone may belong to another process a moment later. */
const same = (a: ProcessRef, b: ProcessRef | null): boolean => b !== null && a.pid === b.pid && a.born === b.born

/** Stays with the process it was opened for, however the list moves meanwhile. */
function RowMenu({ row, running, at, onClose }: { row: ProcessRow; running: boolean; at: Point; onClose: () => void }) {
  return <ContextMenu label={row.name} heading at={at} items={useProcessMenu(subjectOf(row, running))} onClose={onClose} />
}

export function LiveTab() {
  useStarterLists()
  const { sample, error } = useProcesses()
  const order = useSlow((s) => s.order.live) ?? { key: 'cpu', desc: true }
  const chosen = useSlow((s) => s.process)
  const [menu, setMenu] = useState<{ row: ProcessRow; at: Point } | null>(null)
  const search = useSlow((s) => s.search.live ?? '')
  if (!sample) return <p className={error ? 'px-5 py-4 text-danger' : 'px-5 py-4 text-muted'}>{error ?? 'Mierzę, co teraz działa…'}</p>
  const rows = ordered(
    sample.rows.filter((r) => matches(`${r.name} ${r.program ?? ''} ${r.services?.join(' ') ?? ''}`, search)),
    order,
    BY
  )
  const now = sample.rows.find((r) => same(r, chosen))
  // Hidden by the search it is as on every other list: nothing is chosen that cannot be seen.
  const hidden = now !== undefined && !rows.includes(now)
  return (
    <>
      <div className="num flex shrink-0 flex-wrap items-baseline gap-x-6 gap-y-1 border-b border-line px-5 py-1.5" data-testid="live-totals">
        <span>
          Procesor <b>{percent(sample.cpuPercent)}</b>
        </span>
        <span>
          Pamięć <b>{formatSize(sample.memoryUsed)}</b> z {formatSize(sample.memoryTotal)}
        </span>
        <span className="ml-auto text-[12px] text-muted" data-testid="live-at">
          Odczyt z {clock(sample.at)}
        </span>
      </div>
      {error && <p className="shrink-0 px-5 py-1 text-[12px] text-danger">{error}</p>}
      <ListTools tab="live" shown={rows.length} total={sample.rows.length} noun={['proces', 'procesy', 'procesów']} />
      {!rows.length && <NothingFits tab="live" />}
      <div className={rows.length ? 'flex min-h-[120px] flex-1 flex-col' : 'hidden'}>
        <VirtualTable
          label="Działające programy"
          total={rows.length}
          rowAt={(i) => rows[i]}
          rowHeight={44}
          selected={rows.findIndex((r) => same(r, chosen))}
          onSelect={(i) => useSlow.setState({ process: rows[i]! })}
          onMenu={(i, at) => setMenu({ row: rows[i]!, at })}
          initialScroll={useSlow.getState().scroll.live}
          onScrollTop={(live) => useSlow.setState((s) => ({ scroll: { ...s.scroll, live } }))}
          sort={order}
          onSort={(key) => useSlow.setState((s) => ({ order: { ...s.order, live: nextOrder(order, key, BY) } }))}
          data-testid="live-table"
          columns={[
            { id: 'name', header: 'Program', width: 'minmax(0,1fr)', sortKey: 'name', cell: (r) => <Name name={r.name} below={belowProcess(r)} /> },
            { id: 'cpu', header: 'Procesor', width: '110px', align: 'right', sortKey: 'cpu', cell: (r) => <span className="num">{percent(r.cpuPercent)}</span> },
            { id: 'memory', header: 'Pamięć', width: '110px', align: 'right', sortKey: 'memory', cell: (r) => <span className="num">{formatSize(r.memoryBytes)}</span> },
            { id: 'disk', header: 'Dysk', width: '130px', align: 'right', sortKey: 'disk', cell: (r) => <span className="num">{formatSize(r.readBytesPerSec + r.writeBytesPerSec)}/s</span> }
          ]}
        />
      </div>
      <Bar className="min-h-[136px]">
        {chosen && !hidden ? <ProcessCard key={`${chosen.pid} ${chosen.born}`} of={subjectOf(now ?? chosen, now !== undefined)} /> : <p className="text-muted">Zaznacz program, żeby zobaczyć, co go uruchamia, i móc go zakończyć.</p>}
      </Bar>
      {menu && <RowMenu row={sample.rows.find((r) => same(r, menu.row)) ?? menu.row} running={sample.rows.some((r) => same(r, menu.row))} at={menu.at} onClose={() => setMenu(null)} />}
    </>
  )
}
