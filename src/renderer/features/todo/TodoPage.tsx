/** „Do zrobienia”: what the last scan of each disk says is worth a look, the largest first, space and speed apart. */
import { useEffect, useState } from 'react'
import type { ScanOverview } from '@shared/api'
import { errorText } from '../../lib/errors'
import { formatDuration } from '@shared/format'
import { diagnosisTodos } from '@shared/diagnosis'
import { slowTodos, uncheckedWords } from '@shared/slowTodo'
import { binTodos, cleanTodos, oldTodos, type OldTodoInput, programTodos, scanTodos, sortTodos, type TodoItem } from '@shared/todo'
import { Size } from '../../components/Size'
import { EmptyState, PageFrame, Section } from '../../components/ui'
import { useApp } from '../../store/app'
import { go } from '../../store/nav'
import { diskList } from '../scan/disks'
import { loadDisk, openTodo, reloadScans, useDisk } from '../scan/store'
import { useAsked } from '../scan/useAsked'
import { openSlow } from '../slow/store'
import { loadPrograms, usePrograms } from '../programs/store'
import { loadClean, useClean } from '../clean/store'
import { LeftCopies } from '../move/LeftCopies'
import { USUAL } from '../old/store'
import { loadBin, useBin } from '../quarantine/store'

let visits = 0

const GROUPS = [
  { id: 'miejsce', name: 'Miejsce' },
  { id: 'szybkosc', name: 'Szybkość' }
] as const

function Item({ item, path }: { item: TodoItem; path: string | null }) {
  const amount = item.bytes !== null ? <Size bytes={item.bytes} /> : item.seconds !== null ? formatDuration(item.seconds * 1000) : null
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" className="flex w-full items-center gap-4 px-4 py-2.5 text-left hover:bg-hover" onClick={() => (item.page === 'slow' ? openSlow(item.open) : openTodo(item))} data-testid="todo-item">
        <span className="min-w-0 flex-1">
          <span className="block font-medium" data-testid="todo-title">
            {item.title}
          </span>
          {path && path !== item.detail && <span className="block text-[12px] break-all">{path}</span>}
          <span className="block text-[12px] leading-snug text-muted">{item.detail}</span>
        </span>
        {amount && (
          <span className="shrink-0 text-right">
            <span className="num block text-[15px] font-semibold" data-testid="todo-amount">
              {amount}
            </span>
            <span className="block text-[11px] text-muted">{item.bytes !== null ? 'zajmuje teraz' : 'ostatni start'}</span>
          </span>
        )}
        <span aria-hidden="true" className="shrink-0 text-muted">
          ›
        </span>
      </button>
    </li>
  )
}

/** What the helper measured about speed. A reading that fails gives no item, so the page has to say that it was not checked. */
interface Speed {
  todos: TodoItem[]
  /** What could not be checked, and why. */
  unchecked: string | null
}

async function speed(): Promise<Speed> {
  const slow = window.rs.slow
  const [boots, impact, startup, sensors, facts, troubles, disks] = await Promise.all([slow.boots(), slow.impact(), slow.startup(), slow.sensors(), slow.diagnosis(), slow.troubles(), slow.disks()])
  const old = slowTodos({ boots: boots.ok ? boots.value : [], impact: impact.ok ? impact.value : [], startup: startup.ok ? startup.value.entries : [], sensors: sensors.ok ? sensors.value : [] })
  return {
    todos: [...old, ...diagnosisTodos({ facts: facts.ok ? facts.value : null, troubles: troubles.ok ? troubles.value : null, disks: disks.ok ? disks.value : null })],
    unchecked: uncheckedWords({ boots, impact, startup, sensors, facts, troubles })
  }
}

export function TodoPage() {
  useEffect(loadDisk, [])
  // Asked on every visit, which also lets the program's own history of starts grow (D27).
  useEffect(loadPrograms, [])
  useEffect(loadClean, [])
  useEffect(loadBin, [])
  const volumes = useDisk((s) => s.volumes)
  const scans = useDisk((s) => s.scans)
  const error = useDisk((s) => s.volumesError)
  const lost = useDisk((s) => s.scansError)
  const silent = useDisk((s) => s.silent)
  const rev = useDisk((s) => s.rev)
  const scanning = useDisk((s) => s.progress.length > 0)
  const agent = useApp((s) => s.helper?.agent)
  const problem = useApp((s) => s.settings?.problem)

  const ready = volumes !== null && scans !== null
  const latest = ready ? diskList(volumes, scans).flatMap((d) => (d.volume && d.last ? [d.last.id] : [])) : []
  const asked = useAsked<{ overviews: ScanOverview[]; unopened: { id: string; error: string }[] }>(ready ? `todo ${latest.join(' ')}` : null, rev, async () => {
    const got = await Promise.allSettled(latest.map((id) => window.rs.scan.overview(id)))
    return {
      overviews: got.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])),
      unopened: got.flatMap((r, i) => (r.status === 'rejected' ? [{ id: latest[i]!, error: errorText(r.reason) }] : []))
    }
  })
  const overviews = asked.data?.overviews
  // On its own: it waits for the list of programs, whose files are nobody's old files.
  const aged = useAsked<{ disks: OldTodoInput[]; gaps: string[] }>(overviews?.length ? `todo old ${latest.join(' ')}` : null, rev, async () => {
    const got = await Promise.allSettled(overviews!.map((o) => window.rs.scan.old(o.id, { ...USUAL, offset: 0, limit: 1 })))
    return {
      disks: got.flatMap((r, i) => (r.status === 'fulfilled' ? [{ volume: overviews![i]!.volume, scanId: overviews![i]!.id, total: r.value.total, bytes: r.value.alloc, date: r.value.date }] : [])),
      gaps: got.flatMap((r) => (r.status === 'rejected' ? [errorText(r.reason)] : []))
    }
  })
  const helper = useApp((s) => s.helper?.helper?.state)
  // Asked on every visit: what starts with Windows may have been changed on its page.
  const [visit] = useState(() => ++visits)
  const fast = useAsked<Speed>(agent === 'running' ? `todo speed ${visit} ${helper ?? ''}` : null, 0, speed)
  const programs = usePrograms((s) => s.data)
  const noPrograms = usePrograms((s) => s.error)
  const binned = useBin((s) => s.items)
  const clean = useClean((s) => s.data)
  const noBin = useBin((s) => s.error)
  const hidden = useBin((s) => s.gaps)
  // The list of places does not wait for the measurements or the programs; they join it when they come.
  const space = ready && asked.data ? sortTodos([...scanTodos({ volumes, scans, silent, ...asked.data, settings: problem, now: Date.now() }), ...binTodos(binned ?? []), ...(programs ? programTodos(programs) : []), ...(clean ? cleanTodos(clean.rows) : []), ...oldTodos(aged.data?.disks ?? [])]) : null
  const items = space ? [...space, ...(fast.data?.todos ?? [])] : null
  // Without the agent nothing more is coming.
  const settled = ((fast.data !== null || fast.error !== null) && (programs !== null || noPrograms !== null) && (binned !== null || noBin !== null) && (!overviews?.length || aged.data !== null || aged.error !== null)) || (agent !== undefined && agent !== 'running')
  const pathOf = (item: TodoItem): string | null => overviews?.find((o) => o.id === item.open?.scanId)?.places.find((p) => p.id === item.open?.node)?.path ?? null
  const unchecked = [
    fast.error ?? fast.data?.unchecked,
    aged.data?.gaps.length ? `Nie udało się sprawdzić starych plików. ${aged.data.gaps.join(' ')}` : null,
    noPrograms && `Nie udało się sprawdzić programów. ${noPrograms}`,
    programs?.gaps.length ? `Lista programów może być niepełna. ${programs.gaps.join(' ')}` : null,
    noBin && `Nie udało się sprawdzić kwarantanny. ${noBin}`,
    hidden.length ? `Nie widać całej kwarantanny. ${hidden.join(' ')}` : null
  ].filter((x): x is string => !!x)
  const toDisk = { label: 'Przejdź do Dysku', run: () => go('disk') }

  return (
    <PageFrame title="Do zrobienia">
      <LeftCopies />
      {items === null ? (
        <p className="text-muted">Czytam listę dysków i ostatnie skany…</p>
      ) : error || (agent && agent !== 'running' && agent !== 'starting') ? (
        <EmptyState why={`Nie udało się odczytać listy dysków, więc nie wiadomo, co jest do zrobienia. ${error ?? ''}`} action={toDisk} />
      ) : lost ? (
        <EmptyState why={`Nie udało się odczytać historii skanów, więc nie wiadomo, co jest do zrobienia. ${lost}`} action={{ label: 'Spróbuj ponownie', run: () => void reloadScans() }} />
      ) : items.length === 0 && !settled ? (
        <p className="text-muted">Czytam pomiary startu, listę programów i kwarantannę…</p>
      ) : items.length === 0 ? (
        <EmptyState
          why={scanning ? 'Trwa skan. Lista pojawi się, gdy się skończy.' : unchecked.length ? 'Dyski wewnętrzne są zeskanowane i nie ma na nich nic do zrobienia.' : 'Dyski wewnętrzne są zeskanowane i nic nie wymaga uwagi.'}
          action={toDisk}
          data-testid="todo-empty"
        />
      ) : (
        GROUPS.map((group) => {
          const mine = items.filter((i) => i.group === group.id)
          if (!mine.length) return null
          return (
            <Section key={group.id} title={group.name} data-testid={`todo-${group.id}`}>
              <ul className="-mx-4 -my-3">
                {mine.map((item) => (
                  <Item key={item.id} item={item} path={pathOf(item)} />
                ))}
              </ul>
            </Section>
          )
        })
      )}
      {items !== null && unchecked.length > 0 && (
        <div className="mt-3 flex flex-col gap-1 leading-snug break-words text-warn" data-testid="todo-unchecked">
          {unchecked.map((u) => (
            <p key={u}>{u}</p>
          ))}
        </div>
      )}
    </PageFrame>
  )
}
