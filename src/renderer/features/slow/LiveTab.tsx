/** What runs now. Read again and again, only while this tab and the window are on view. */
import { useEffect, useState } from 'react'
import { formatDateTime, formatPercent, formatSize } from '@shared/format'
import type { ProcessSample } from '@shared/slow'
import { VirtualTable } from '../../components/VirtualTable'
import { errorText } from '../../lib/errors'
import { Name } from './parts'
import { sortProcesses, type ProcessSort } from './words'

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

const percent = (n: number): string => formatPercent(n, 100)
const clock = (ms: number): string => `${formatDateTime(ms).slice(-5)}:${String(new Date(ms).getSeconds()).padStart(2, '0')}`

export function LiveTab() {
  const { sample, error } = useProcesses()
  const [sort, setSort] = useState<ProcessSort>('cpu')
  const [pid, setPid] = useState<number | null>(null)
  if (!sample) return <p className={error ? 'px-5 py-4 text-danger' : 'px-5 py-4 text-muted'}>{error ?? 'Mierzę, co teraz działa…'}</p>
  const rows = sortProcesses(sample.rows, sort)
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
      <div className="flex min-h-[120px] flex-1 flex-col">
        <VirtualTable
          label="Działające programy"
          total={rows.length}
          rowAt={(i) => rows[i]}
          rowHeight={44}
          selected={rows.findIndex((r) => r.pid === pid)}
          onSelect={(i) => setPid(rows[i]!.pid)}
          sort={{ key: sort, desc: true }}
          onSort={(key) => setSort(key as ProcessSort)}
          data-testid="live-table"
          columns={[
            { id: 'name', header: 'Program', width: 'minmax(0,1fr)', cell: (r) => <Name name={r.name} below={r.program ?? 'nie wiadomo, z którego pliku'} /> },
            { id: 'cpu', header: 'Procesor', width: '110px', align: 'right', sortKey: 'cpu', cell: (r) => <span className="num">{percent(r.cpuPercent)}</span> },
            { id: 'memory', header: 'Pamięć', width: '110px', align: 'right', sortKey: 'memory', cell: (r) => <span className="num">{formatSize(r.memoryBytes)}</span> },
            { id: 'disk', header: 'Dysk', width: '130px', align: 'right', sortKey: 'disk', cell: (r) => <span className="num">{formatSize(r.readBytesPerSec + r.writeBytesPerSec)}/s</span> }
          ]}
        />
      </div>
    </>
  )
}
