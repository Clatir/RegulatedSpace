/** The scheduled tasks. Windows' own are shown on request and never changed. */
import { useEffect } from 'react'
import { formatDateTime, UNKNOWN } from '@shared/format'
import type { TaskEntry } from '@shared/slow'
import { taskOffer } from './offers'
import { EntryBar, EntryList, Name, rowMenu, StaleReading, useNow, Waiting } from './parts'
import { load, useSlow, type Filters } from './store'
import { guardTag } from './words'

const state = (t: TaskEntry): string => (t.changeTrouble ? 'zmienione, wymaga uwagi' : !t.enabled ? (t.changeId ? 'wyłączone przez RegulatedSpace' : 'wyłączone') : t.running ? 'działa teraz' : 'włączone')
const when = (ms: number | null): string => (ms === null ? UNKNOWN : formatDateTime(ms))

export function TasksTab() {
  const read = useSlow((s) => s.read.tasks)
  const { tasksOfWindows: windows, tasksAtStart: atStart } = useSlow((s) => s.filters)
  const filter = (f: Partial<Filters>) => useSlow.setState((s) => ({ filters: { ...s.filters, ...f } }))
  const now = useNow()
  useEffect(() => void load('tasks'), [])
  if (!read.data) return <Waiting of={read} id="tasks" />
  const unknown = read.data.changesUnknown
  return (
    <>
      <StaleReading id="tasks" />
      <EntryList
        tab="tasks"
        label="Zaplanowane zadania"
        noun={['zadanie', 'zadania', 'zadań']}
        entries={read.data.entries}
        only={(t) => (windows || !t.microsoft) && (!atStart || t.atStart)}
        filters={
          <>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" className="accent-accent" checked={atStart} onChange={(e) => filter({ tasksAtStart: e.target.checked })} data-testid="tasks-at-start" />
              Tylko te, które ruszają przy logowaniu lub starcie
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" className="accent-accent" checked={windows} onChange={(e) => filter({ tasksOfWindows: e.target.checked })} data-testid="tasks-windows" />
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
          { id: 'name', header: 'Zadanie', width: 'minmax(0,1fr)', cell: (t) => <Name name={t.name} below={t.path} tags={[guardTag(t, 'chronione'), t.hidden && 'ukryte']} /> },
          { id: 'state', header: 'Stan', width: '130px', cell: (t) => <span className={t.enabled ? 'whitespace-normal' : 'leading-tight whitespace-normal text-muted'}>{state(t)}</span> },
          { id: 'last', header: 'Ostatnio', width: '140px', cell: (t) => <span className="num text-[12px]">{when(t.lastRun)}</span> },
          { id: 'next', header: 'Następnie', width: '140px', cell: (t) => <span className="num text-[12px]">{when(t.nextRun)}</span> }
        ]}
        bar={(t) => (
          <EntryBar offer={taskOffer(t, now, unknown)} program={t.program} guarded={t.protected}>
            <p className="selectable font-medium break-all" data-testid="slow-name">
              {t.path}
            </p>
            <p className="selectable text-[12px] break-all text-muted" data-testid="slow-command">
              {t.command ?? 'Nie wiadomo, co uruchamia to zadanie.'}
            </p>
            <p className="text-[12px] text-muted">
              {t.publisher ?? 'wydawca: nie wiadomo'} · {t.atStart ? 'rusza przy logowaniu lub starcie' : 'rusza o wyznaczonych porach'}
            </p>
          </EntryBar>
        )}
        menu={(t) => rowMenu(taskOffer(t, now, unknown), t.program, t.protected)}
      />
    </>
  )
}
