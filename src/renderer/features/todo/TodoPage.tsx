/** „Do zrobienia”: what the last scan of each disk says is worth a look, the largest first, space and speed apart. */
import { useEffect, useRef } from 'react'
import type { ScanOverview } from '@shared/api'
import { errorText } from '../../lib/errors'
import { formatDuration } from '@shared/format'
import { binTodos, cleanTodos, oldTodos, programTodos, scanTodos, scanWords, seenElsewhere, sortTodos, steady, takesNow, type OldTodoInput, type TodoItem } from '@shared/todo'
import { Size } from '../../components/Size'
import { EmptyState, PageFrame, Section } from '../../components/ui'
import { useApp } from '../../store/app'
import { go } from '../../store/nav'
import { diskList } from '../scan/disks'
import { HelperBanner, useHelperInTheWay } from '../scan/HelperBanner'
import { loadDisk, openTodo, reloadScans, useDisk } from '../scan/store'
import { useAsked } from '../scan/useAsked'
import { openSlow, useSlow } from '../slow/store'
import { loadPrograms, usePrograms } from '../programs/store'
import { loadClean, showCategory, useClean } from '../clean/store'
import { LeftCopies } from '../move/LeftCopies'
import { USUAL } from '../old/store'
import { loadBin, useBin } from '../quarantine/store'
import { loadSpeed, useSpeed } from './speed'

const GROUPS = [
  { id: 'miejsce', name: 'Miejsce' },
  { id: 'szybkosc', name: 'Szybkość' }
] as const

function follow(item: TodoItem): void {
  if (item.page === 'slow') openSlow(item.open)
  else if (item.open?.category) showCategory(item.open.category)
  else openTodo(item)
}

/** The helper's own words for its absence stand in the banner; here stays what was not checked because of it. */
const withoutHelper = (text: string): string =>
  text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !/pomocnik/i.test(s))
    .join(' ')

function Item({ item, path }: { item: TodoItem; path: string | null }) {
  const amount = item.bytes !== null ? <Size bytes={item.bytes} /> : item.seconds !== null ? formatDuration(item.seconds * 1000) : null
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" className="flex w-full items-center gap-4 px-4 py-2.5 text-left hover:bg-hover" onClick={() => follow(item)} data-testid="todo-item">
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
            <span className="block text-[11px] text-muted">{item.bytes === null ? 'ostatni start' : takesNow(item) ? 'zajmuje teraz' : scanWords(item)}</span>
          </span>
        )}
        <span aria-hidden="true" className="shrink-0 text-muted">
          ›
        </span>
      </button>
    </li>
  )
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
  const twice = ready ? seenElsewhere(volumes, scans) : null
  const disks = ready ? diskList(volumes, scans).flatMap((d) => (d.volume && d.last && !(d.volume.letter && twice!.has(d.volume.letter)) ? [{ letter: d.volume.letter, last: d.last }] : [])) : []
  const latest = disks.map((d) => d.last.id)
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
      disks: got.flatMap((r, i) => (r.status === 'fulfilled' ? [{ volume: overviews![i]!.volume, scanId: overviews![i]!.id, scannedAt: overviews![i]!.finishedAt, total: r.value.total, bytes: r.value.alloc, date: r.value.date }] : [])),
      gaps: got.flatMap((r) => (r.status === 'rejected' ? [errorText(r.reason)] : []))
    }
  })
  const helper = useApp((s) => s.helper?.helper?.state)
  const inTheWay = useHelperInTheWay()
  const changes = useSlow((s) => s.rev)
  const fast = useSpeed()
  useEffect(() => {
    if (agent === 'running') void loadSpeed(`${helper ?? ''} ${changes}`)
  }, [agent, helper, changes])
  const programs = usePrograms((s) => s.data)
  const readingPrograms = usePrograms((s) => s.loading)
  const noPrograms = usePrograms((s) => s.error)
  const binned = useBin((s) => s.items)
  const clean = useClean((s) => s.data)
  const noClean = useClean((s) => s.error)
  const readingClean = useClean((s) => s.loading)
  const noBin = useBin((s) => s.error)
  const hidden = useBin((s) => s.gaps)
  // The list of places does not wait for the measurements or the programs; they join it when they come.
  const space = ready && asked.data ? sortTodos([...scanTodos({ volumes, scans, silent, ...asked.data, settings: problem, now: Date.now() }), ...binTodos(binned ?? []), ...(programs ? programTodos(programs) : []), ...(clean ? cleanTodos(clean.rows, new Map(disks.map((d) => [`${d.letter}:`, d.last.finishedAt]))) : []), ...oldTodos(aged.data?.disks ?? [])]) : null
  const sorted = space ? [...space, ...(fast.data?.todos ?? [])] : null
  const sources = [
    { name: 'programy', here: programs !== null || noPrograms !== null, again: readingPrograms },
    { name: 'kwarantannę', here: binned !== null || noBin !== null, again: false },
    { name: 'czyszczenie', here: clean !== null || noClean !== null, again: readingClean },
    { name: 'stare pliki', here: !overviews?.length || aged.data !== null || aged.error !== null, again: false },
    { name: 'pomiary szybkości', here: fast.data !== null || fast.error !== null, again: fast.loading }
  ]
  // Without the agent nothing more is coming.
  const off = agent !== undefined && agent !== 'running'
  const missing = off ? [] : sources.filter((s) => !s.here).map((s) => s.name)
  const again = off ? [] : sources.filter((s) => s.here && s.again).map((s) => s.name)
  const settled = missing.length === 0
  // Put in order once, when all is here; until then, and after it, nothing moves away from under the cursor.
  const placed = useRef<{ ids: string[]; sorted: boolean }>({ ids: [], sorted: false })
  const items = sorted && (settled && !placed.current.sorted ? sorted : steady(placed.current.ids, sorted))
  useEffect(() => {
    placed.current = items ? { ids: items.map((i) => i.id), sorted: placed.current.sorted || settled } : { ids: [], sorted: false }
  })
  const pathOf = (item: TodoItem): string | null => overviews?.find((o) => o.id === item.open?.scanId)?.places.find((p) => p.id === item.open?.node)?.path ?? null
  const unchecked = [
    fast.error,
    ...(fast.data?.unchecked ?? []),
    aged.data?.gaps.length ? `Nie udało się sprawdzić starych plików. ${aged.data.gaps.join(' ')}` : null,
    noPrograms && `Nie udało się sprawdzić programów. ${noPrograms}`,
    programs?.gaps.length ? `Lista programów może być niepełna. ${programs.gaps.join(' ')}` : null,
    noBin && `Nie udało się sprawdzić kwarantanny. ${noBin}`,
    hidden.length ? `Nie widać całej kwarantanny. ${hidden.join(' ')}` : null,
    noClean && `Nie udało się sprawdzić, co można wyczyścić. ${noClean}`,
    clean?.gaps.length ? `„Czyszczenie” może być niepełne. ${clean.gaps.join(' ')}` : null
  ]
    .map((x) => (x && inTheWay ? withoutHelper(x) : x))
    .filter((x): x is string => !!x)
  const toDisk = { label: 'Przejdź do Dysku', run: () => go('disk') }

  return (
    <PageFrame
      title="Do zrobienia"
      actions={
        items !== null && (missing.length > 0 || again.length > 0) && (
          <p className="text-[12px] text-muted" role="status" data-testid="todo-reading">
            {missing.length > 0 ? `Jeszcze czytam: ${missing.join(', ')}…` : `Odświeżam: ${again.join(', ')}…`}
          </p>
        )
      }
    >
      <div className="-mx-5 -mt-2 empty:hidden">
        <HelperBanner why="Pełny skan dysku, kwarantanna i zmiany w autostarcie potrzebują pomocnika: małej usługi Windowsa. Windows zapyta raz o zgodę na jej instalację." />
      </div>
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
          why={scanning ? 'Trwa skan. Lista pojawi się, gdy się skończy.' : unchecked.length ? 'Dyski są zeskanowane i nie ma na nich nic do zrobienia.' : 'Dyski są zeskanowane i nic nie wymaga uwagi.'}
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
