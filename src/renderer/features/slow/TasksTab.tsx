/** The scheduled tasks. Windows' own are shown on request and never changed. */
import { useEffect } from 'react'
import { formatDateTime } from '@shared/format'
import type { TaskEntry } from '@shared/slow'
import { EntryList, Name, Waiting, Why, useChangeBlock } from './parts'
import { change, load, undoChange, useSlow, type Filters } from './store'
import { cx } from '../../components/ui'
import { isSecurity, NEVER_SECURITY, unknownWho, whereToEnable } from './words'

const state = (t: TaskEntry): string => (t.changeTrouble ? 'zmienione, wymaga uwagi' : !t.enabled ? (t.changeId ? 'wyłączone przez RegulatedSpace' : 'wyłączone') : t.running ? 'działa teraz' : 'włączone')
const when = (ms: number | null): string => (ms === null ? '–' : formatDateTime(ms))

function Actions({ task, unknown }: { task: TaskEntry; unknown?: string }) {
  const block = useChangeBlock()
  const busy = useSlow((s) => s.busy)
  if (task.changeId)
    return (
      <>
        <button type="button" className="btn btn-accent" disabled={block !== null} onClick={() => void undoChange(task.changeId!)} data-testid="slow-undo">
          Cofnij
        </button>
        {((block && !busy) || task.changeTrouble) && <Why>{block && !busy ? block : task.changeTrouble}</Why>}
      </>
    )
  if (!task.enabled) return <Why>{unknown && !task.microsoft ? unknownWho(unknown) : whereToEnable('task')}</Why>
  if (isSecurity(task)) return <Why>{NEVER_SECURITY}</Why>
  const why = task.microsoft ? 'To zadanie Windowsa. Program go nie zmienia.' : busy ? null : block
  return (
    <>
      <button type="button" className={cx('btn', !task.protected && 'btn-accent')} disabled={task.microsoft || block !== null} onClick={() => change(task, (ack) => window.rs.slow.disableTask(task.id, ack))} data-testid="task-off">
        Wyłącz
      </button>
      {why && <Why>{why}</Why>}
    </>
  )
}

export function TasksTab() {
  const read = useSlow((s) => s.read.tasks)
  const { tasksOfWindows: windows, tasksAtStart: atStart } = useSlow((s) => s.filters)
  const filter = (f: Partial<Filters>) => useSlow.setState((s) => ({ filters: { ...s.filters, ...f } }))
  useEffect(() => void load('tasks'), [])
  if (!read.data) return <Waiting of={read} id="tasks" />
  return (
    <>
      <EntryList
        tab="tasks"
        label="Zaplanowane zadania"
        noun={['zadanie', 'zadania', 'zadań']}
        entries={read.data.entries}
        only={(t) => (windows || !t.microsoft) && (!atStart || t.atStart)}
        filters={
          <>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={atStart} onChange={(e) => filter({ tasksAtStart: e.target.checked })} data-testid="tasks-at-start" />
              Tylko te, które ruszają przy logowaniu lub starcie
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={windows} onChange={(e) => filter({ tasksOfWindows: e.target.checked })} data-testid="tasks-windows" />
              Także zadania Windowsa
            </label>
          </>
        }
        gaps={read.data.gaps}
        text={(t) => `${t.path} ${t.publisher ?? ''} ${t.command ?? ''}`}
        first={{ key: 'name', desc: false }}
        by={{ name: { by: (t) => t.path }, state: { by: state }, last: { by: (t) => t.lastRun, desc: true }, next: { by: (t) => t.nextRun } }}
        empty="Nie ma takich zadań."
        columns={[
          { id: 'name', header: 'Zadanie', width: 'minmax(0,1fr)', cell: (t) => <Name name={t.name} below={t.path} tags={[t.protected && 'chronione', t.hidden && 'ukryte']} /> },
          { id: 'state', header: 'Stan', width: '130px', cell: (t) => <span className={t.enabled ? 'whitespace-normal' : 'leading-tight whitespace-normal text-muted'}>{state(t)}</span> },
          { id: 'last', header: 'Ostatnio', width: '140px', cell: (t) => <span className="num text-[12px]">{when(t.lastRun)}</span> },
          { id: 'next', header: 'Następnie', width: '140px', cell: (t) => <span className="num text-[12px]">{when(t.nextRun)}</span> }
        ]}
        bar={(t) => (
          <>
            <div className="min-w-0">
              <p className="selectable font-medium break-all" data-testid="slow-name">
                {t.path}
              </p>
              <p className="selectable text-[12px] break-all text-muted" data-testid="slow-command">
                {t.command ?? 'Nie wiadomo, co uruchamia to zadanie.'}
              </p>
              <p className="text-[12px] text-muted">
                {t.publisher ?? 'wydawca nieznany'} · {t.atStart ? 'rusza przy logowaniu lub starcie' : 'rusza o wyznaczonych porach'}
              </p>
              {t.protected && <p className="text-[12px] leading-snug text-warn">{t.protected.warning}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Actions task={t} unknown={read.data!.changesUnknown} />
            </div>
          </>
        )}
      />
    </>
  )
}
