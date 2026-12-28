/** „Czyszczenie” (D32–D37): the categories to be ticked, each with its effect, and what stands in the way of it. */
import { useEffect, useRef, useState } from 'react'
import type { CleanRow } from '@shared/clean'
import { counted, formatDateTime, formatSize } from '@shared/format'
import { EmptyState, PageFrame, cx } from '../../components/ui'
import { PathList } from '../../components/PathList'
import { useToastLift } from '../../lib/useToastLift'
import { go } from '../../store/nav'
import { useAsked } from '../scan/useAsked'
import { ConfirmDialog, DoneDialog, ForceDialog } from './Dialogs'
import { closeApp, loadClean, reloadClean, setTicked, tick, toggleOpen, useClean } from './store'
import { amountWords, chosenOf, isEmpty, leftWords, runningWords, SHELVES, shelfOf, whyNot } from './words'

const places = (n: number): string => counted(n, 'miejsce', 'miejsca', 'miejsc')

/** What the category would take, asked when somebody wants to see it. */
function Places({ row, at }: { row: CleanRow; at: number | null }) {
  const asked = useAsked(`clean places ${row.category.id} ${at} ${row.bytes}`, 0, () => window.rs.clean.places(row.category.id))
  const r = asked.data
  if (!r) return <p className="text-muted">{asked.error ?? 'Czytam listę miejsc…'}</p>
  if (!r.ok) return <p className="text-danger">{r.error}</p>
  if (!r.value.length) return null
  return <PathList label={`Miejsca: ${row.category.name}`} testId="clean-places" rows={[...r.value].sort((a, b) => b.bytes - a.bytes).map((p) => ({ path: p.path, amount: formatSize(p.bytes) }))} />
}

function Details({ row, at }: { row: CleanRow; at: number | null }) {
  const c = row.category
  return (
    <div className="flex flex-col gap-2 pt-1 text-[12px] leading-snug" data-testid={`clean-details-${c.id}`}>
      <p>
        <span className="text-muted">Jak wraca: </span>
        {c.back}
      </p>
      <p>
        <span className="text-muted">Skąd wiadomo: </span>
        {c.source ? (
          <span className="selectable break-all">
            {c.source.title}, {c.source.url}
          </span>
        ) : (
          'producent o tym nie pisze, dlatego jest to „do przejrzenia”.'
        )}
      </p>
      {row.tooNew > 0 && (
        <p>
          Pominięte, bo zmienione w ostatnich {counted(c.minAgeDays, 'dniu', 'dniach', 'dniach')}: {places(row.tooNew)}.
        </p>
      )}
      {row.leftCount > 0 && (
        <div>
          <p>Zostaje na miejscu: {places(row.leftCount)}.</p>
          <PathList label="Co zostaje" testId="clean-left" rows={row.left.map((l) => ({ path: l.path, note: leftWords(l) }))} />
        </div>
      )}
      {c.how !== 'component-cleanup' && row.places > 0 && <Places row={row} at={at} />}
    </div>
  )
}

function Row({ row, at }: { row: CleanRow; at: number | null }) {
  const c = row.category
  const ticked = useClean((s) => s.ticked.has(c.id))
  const open = useClean((s) => s.open.has(c.id))
  const busy = useClean((s) => s.running)
  const [closing, setClosing] = useState(false)
  const no = whyNot(row)
  const running = no ? null : runningWords(row)
  const asks = (row.running ?? []).filter((a) => !a.guarded)
  const id = `clean-${c.id}`
  return (
    <li className="flex flex-col gap-1 border-b border-line px-4 py-2.5 last:border-b-0" data-testid={id}>
      <div className="flex items-start gap-3">
        <input id={id} type="checkbox" className="mt-1 accent-accent" checked={ticked && !no} disabled={no !== null || busy} onChange={() => tick(c.id)} aria-describedby={`${id}-effect`} data-testid={`${id}-box`} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <label htmlFor={id} className="font-medium">
              {c.name}
            </label>
            {!c.undo && <span className="text-[12px] text-warn">bez cofnięcia, za zgodą Windowsa</span>}
          </div>
          <p id={`${id}-effect`} className="text-[12px] leading-snug text-muted">
            {c.effect}
          </p>
          {no && row.bytes === null && <p className="text-[12px] leading-snug text-muted">{no}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end">
          <span className="num font-medium" data-testid={`${id}-size`}>
            {row.bytes === null ? <span className="font-normal text-muted">nie wiadomo</span> : formatSize(row.bytes)}
          </span>
          <button type="button" className="text-[12px] text-muted underline underline-offset-2 hover:text-fg" aria-expanded={open} onClick={() => toggleOpen(c.id)} aria-label={`Szczegóły: ${c.name}`} data-testid={`${id}-more`}>
            {open ? 'Zwiń' : 'Szczegóły'}
          </button>
        </div>
      </div>
      {running && (
        <div className="ml-[25px] flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-snug text-warn" data-testid={`${id}-running`}>
          <span className="min-w-[240px] flex-1">{running}</span>
          {asks.map((a) => (
            <button
              key={a.pid}
              type="button"
              className="btn text-fg"
              disabled={closing || busy}
              onClick={() => {
                setClosing(true)
                void closeApp(a, false).finally(() => setClosing(false))
              }}
              data-testid={`${id}-close`}
            >
              {closing ? 'Zamykam…' : `Zamknij ${a.title ? `„${a.title}”` : a.name}`}
            </button>
          ))}
          {(row.running ?? []).some((a) => a.guarded) && <span className="text-muted">To program chroniony: zamknij go samodzielnie.</span>}
        </div>
      )}
      {open && (
        <div className="ml-[25px]">
          <Details row={row} at={at} />
        </div>
      )}
    </li>
  )
}

function ShelfBox({ rows, name }: { rows: CleanRow[]; name: string }) {
  const box = useRef<HTMLInputElement>(null)
  const ticked = useClean((s) => s.ticked)
  const busy = useClean((s) => s.running)
  const can = rows.filter((r) => !whyNot(r)).map((r) => r.category.id)
  const on = can.filter((id) => ticked.has(id)).length
  useEffect(() => void (box.current && (box.current.indeterminate = on > 0 && on < can.length)), [on, can.length])
  if (!can.length) return null
  return (
    <label className="ml-auto flex items-center gap-2 text-[12px] font-normal">
      <input ref={box} type="checkbox" className="accent-accent" checked={on === can.length} disabled={busy} onChange={(e) => setTicked(can, e.target.checked)} aria-label={`Zaznacz wszystkie: ${name}`} data-testid="clean-all-safe" />
      Zaznacz wszystkie
    </label>
  )
}

function ChosenBar({ chosen, onGo }: { chosen: CleanRow[]; onGo: () => void }) {
  const bar = useToastLift<HTMLElement>()
  const running = useClean((s) => s.running)
  const sum = chosenOf(chosen)
  return (
    <section ref={bar} className="flex min-h-[56px] shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-side px-5 py-2" aria-label="Zaznaczone kategorie" data-testid="clean-bar">
      <p className={cx('num flex-1', !chosen.length && 'text-muted')} data-testid="clean-chosen">
        {chosen.length ? `Zaznaczone: ${counted(sum.count, 'kategoria', 'kategorie', 'kategorii')}, ${amountWords(sum)}` : 'Zaznacz kategorie, które chcesz wyczyścić.'}
      </p>
      <button type="button" className="btn btn-accent" disabled={!chosen.length || running} onClick={onGo} data-testid="clean-go">
        Wyczyść…
      </button>
    </section>
  )
}

export function CleanPage() {
  useEffect(loadClean, [])
  const { data, error, loading, ticked, showEmpty, running } = useClean()
  const [asking, setAsking] = useState(false)
  const rows = data?.rows ?? []
  const chosen = rows.filter((r) => ticked.has(r.category.id) && !whyNot(r))
  const empty = rows.filter(isEmpty).length
  const never = data !== null && data.scannedAt === null

  return (
    <PageFrame
      title="Czyszczenie"
      fill
      actions={
        <button type="button" className="btn" onClick={() => void reloadClean()} disabled={loading || running} data-testid="clean-reload">
          {loading ? 'Czytam…' : 'Odśwież'}
        </button>
      }
    >
      {error ? (
        <div className="px-5 pt-4">
          <EmptyState why={`Nie udało się odczytać listy, więc nie wiadomo, co można wyczyścić. ${error}`} action={{ label: 'Spróbuj ponownie', run: () => void reloadClean() }} data-testid="clean-error" />
        </div>
      ) : !data ? (
        <p className="px-5 py-4 text-muted">Liczę, co można wyczyścić…</p>
      ) : never ? (
        <div className="px-5 pt-4">
          <EmptyState why="Czyszczenie liczy pliki z ostatniego skanu, a jeszcze żadnego nie było. Zeskanuj dysk, na którym jest Windows." action={{ label: 'Przejdź do Dysku', run: () => go('disk') }} data-testid="clean-no-scan" />
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-4">
            <div className="flex max-w-[860px] flex-col gap-4">
              <p className="leading-snug text-muted">
                Liczby są ze skanu z {formatDateTime(data.scannedAt!)}. Pliki trafiają do kwarantanny, więc miejsce wróci dopiero po jej opróżnieniu. To, co oznaczone „bez cofnięcia”, Windows usuwa od razu.
                {data.gaps.map((g) => (
                  <span key={g} className="block text-warn" data-testid="clean-gap">
                    {g}
                  </span>
                ))}
              </p>
              {SHELVES.map((s) => {
                const mine = rows.filter((r) => shelfOf(r) === s.id && (showEmpty || !isEmpty(r)))
                if (!mine.length) return null
                return (
                  <section key={s.id} className="rounded-lg border border-line bg-panel" data-testid={`shelf-${s.id}`}>
                    <h2 className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-[14px] font-medium">
                      {s.name}
                      {s.id === 'bezpieczne' && <ShelfBox rows={mine} name={s.name} />}
                    </h2>
                    <p className="border-b border-line px-4 py-2 text-[12px] leading-snug text-muted">{s.hint}</p>
                    <ul>
                      {mine.map((r) => (
                        <Row key={r.category.id} row={r} at={data.scannedAt} />
                      ))}
                    </ul>
                  </section>
                )
              })}
              {empty > 0 && (
                <button type="button" className="btn self-start" onClick={() => useClean.setState({ showEmpty: !showEmpty })} data-testid="clean-show-empty">
                  {showEmpty ? 'Ukryj puste' : `Pokaż puste (${empty})`}
                </button>
              )}
              <p className="text-[12px] leading-snug text-muted">
                Program nigdy nie proponuje repozytoriów i folderów z kodem, plików z chmury ani tego, co oznaczysz „nie ruszać” na ekranie „Dysk”. Pamięci podręczne narzędzi programisty widać tylko w skanie.
              </p>
            </div>
          </div>
          <ChosenBar chosen={chosen} onGo={() => setAsking(true)} />
        </>
      )}
      {asking && <ConfirmDialog rows={chosen} onClose={() => setAsking(false)} />}
      <DoneDialog />
      <ForceDialog />
    </PageFrame>
  )
}
