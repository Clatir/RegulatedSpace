/** The journal: what happened, when, from where, how much space it was about and whether it can be taken back. */
import { useCallback, useEffect, useState } from 'react'
import { counted, formatDateTime, formatSize, shownName } from '@shared/format'
import type { JournalEntry } from '@shared/quarantine'
import { cx, EmptyState } from '../../components/ui'
import { VirtualTable, type Column } from '../../components/VirtualTable'
import { keepFocus } from '../../lib/focus'
import { usePagedRows, type PagedRows } from '../../lib/pagedRows'
import { useToastLift } from '../../lib/useToastLift'
import { useHelperInTheWay } from '../scan/HelperBanner'
import { copyPath } from '../scan/store'
import { openSlow } from '../slow/store'
import { restore, useBin } from './store'
import { FAILED, journalNote, journalOutcome, journalRoom, journalUndo, journalWhat } from './words'

export function JournalTab() {
  const changes = useBin((s) => s.changes)
  const [gap, setGap] = useState<string | null>(null)
  const source = useCallback(async (offset: number, limit: number) => {
    const r = await window.rs.bin.journal({ offset, limit })
    if (!r.ok) throw new Error(r.error)
    setGap(r.value.gap ?? null)
    return r.value
  }, [])
  const rows = usePagedRows<JournalEntry>(source, 'journal', changes)
  const noHelper = useHelperInTheWay()
  // Read again when the helper is there: the button of a failed read is not shown without it.
  useEffect(() => void (!noHelper && (rows.error || gap) && rows.reload()), [noHelper])

  if (rows.error && noHelper) return <p className="px-5 py-4 text-muted">Nie wiadomo, co jest w dzienniku.</p>
  if (rows.error)
    return (
      <div className="flex flex-col items-start gap-3 px-5 py-4" role="alert" data-testid="journal-error">
        <p className="text-danger">Nie udało się odczytać dziennika. {rows.error}</p>
        <button type="button" className="btn btn-accent" onClick={rows.reload}>
          Spróbuj ponownie
        </button>
      </div>
    )
  if (rows.total === null) return <p className="px-5 py-4 text-muted">Czytam dziennik…</p>
  if (rows.total === 0 && !gap) return <EmptyState why="Dziennik jest pusty. Pojawią się tu przeniesienia, przywrócenia, usunięcia i zmiany." data-testid="journal-empty" />
  return (
    <>
      {gap && (
        <p className="shrink-0 border-b border-line px-5 py-1.5 leading-snug text-warn" role="status" data-testid="journal-gap">
          {gap}
        </p>
      )}
      {rows.total > 0 && <Entries rows={rows} total={rows.total} />}
    </>
  )
}

function Entries({ rows, total }: { rows: PagedRows<JournalEntry>; total: number }) {
  const items = useBin((s) => s.items)
  // A new entry on top moves the others down: the chosen one is known by its number, not by its place.
  // `id` null: End went to an entry that is still on its way, and it is chosen once it comes.
  const [chosen, setChosen] = useState<{ at: number; id: string | null } | null>(null)
  const bar = useToastLift<HTMLElement>()
  const here = items ? new Set(items.map((i) => i.id)) : null
  const there = chosen ? rows.rowAt(chosen.at)?.id : undefined
  const selected = chosen && (chosen.id === null || there === chosen.id) ? chosen.at : -1
  const row = rows.rowAt(selected)
  useEffect(() => {
    if (chosen?.id === null && there) setChosen({ at: chosen.at, id: there })
  }, [chosen, there])

  const columns: Column<JournalEntry>[] = [
    {
      id: 'at',
      header: 'Kiedy',
      width: '104px',
      cell: (e) => {
        const [date, time] = formatDateTime(e.at).split(/,\s/)
        return (
          <span className="num flex flex-col text-[12px] leading-tight">
            <span>{date}</span>
            <span className="text-muted">{time}</span>
          </span>
        )
      }
    },
    {
      id: 'what',
      header: 'Co',
      width: '172px',
      cell: (e) => (
        <span className="flex min-w-0 flex-col text-[12px] leading-tight">
          <span className="truncate">{journalWhat(e)}</span>
          {!e.ok && <span className={journalOutcome(e) === FAILED ? 'text-danger' : 'text-warn'}>{journalOutcome(e)}</span>}
        </span>
      )
    },
    {
      id: 'path',
      header: 'Skąd albo opis',
      width: 'minmax(0,1fr)',
      cell: (e) => (
        <span className={cx('line-clamp-2 text-[12px] leading-tight whitespace-normal', e.path !== null && 'break-all')} title={e.path ?? e.summary}>
          {shownName(e.path ?? e.summary)}
        </span>
      )
    },
    {
      id: 'bytes',
      header: 'Miejsce',
      width: '116px',
      align: 'right',
      cell: (e) => (
        <span className="flex min-w-0 flex-col items-end text-[12px] leading-tight whitespace-nowrap">
          <span>{journalRoom(e)}</span>
          {e.stayed && <span className="text-muted">zostało {formatSize(e.stayed.bytes)}</span>}
        </span>
      )
    },
    { id: 'undo', header: 'Da się cofnąć?', width: '132px', cell: (e) => <span className="text-[12px]" title={e.away ? (journalNote(e) ?? undefined) : undefined}>{journalUndo(e, here)}</span> }
  ]
  const undo = row?.undo
  const note = row ? journalNote(row) : null
  return (
    <>
      <div className="flex min-h-[160px] flex-1 flex-col">
        <VirtualTable label="Dziennik" data-testid="journal-table" columns={columns} total={total} rowAt={rows.rowAt} onRange={rows.ensure} rowHeight={44} selected={selected} onSelect={(at) => setChosen({ at, id: rows.rowAt(at)?.id ?? null })} />
      </div>
      <section ref={bar} className="flex min-h-[60px] shrink-0 flex-col justify-center gap-1 border-t border-line bg-side px-5 py-1.5" aria-label="Zaznaczony wpis" data-testid="journal-details">
        {row ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="min-w-[320px] flex-1">
              <div className="selectable font-medium break-words">{row.summary}</div>
              {row.path !== null && <div className="selectable text-[12px] break-all">{shownName(row.path)}</div>}
              <div className="num text-[12px] text-muted">
                {[formatDateTime(row.at), journalWhat(row), row.files && !row.stayed ? counted(row.files, 'plik', 'pliki', 'plików') : null, row.mayStay ? `rozmiar: ${formatSize(row.bytes)}` : null, `miejsce: ${journalRoom(row)}`, `da się cofnąć: ${journalUndo(row, here)}`].filter(Boolean).join(' · ')}
              </div>
              {note && (
                <div className="num text-[12px] leading-snug" data-testid="journal-note">
                  {note}
                </div>
              )}
              {row.mayStay && (
                <div className="text-[12px] leading-snug text-muted" data-testid="journal-may-stay">
                  Serwer ma własny Kosz, więc miejsce mogło się nie zwolnić.
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {undo?.kind === 'kwarantanna' && here?.has(undo.id) && (
                <button
                  type="button"
                  className="btn"
                  onClick={(e) => {
                    keepFocus(e.currentTarget)
                    void restore([undo.id])
                  }}
                  data-testid="journal-restore"
                >
                  Przywróć
                </button>
              )}
              {undo?.kind === 'zmiana' && (
                <button type="button" className="btn" onClick={() => openSlow({ tab: 'changes' })}>
                  Przejdź do „Zmian”
                </button>
              )}
              {row.path !== null && (
                <button type="button" className="btn" onClick={() => copyPath(row.path!)}>
                  Kopiuj ścieżkę
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="text-muted">Zaznacz wpis, żeby zobaczyć go w całości.</p>
        )}
      </section>
    </>
  )
}
