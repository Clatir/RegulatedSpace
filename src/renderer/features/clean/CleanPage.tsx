/** „Czyszczenie” (D32–D37): the categories to be ticked, each with its effect, and what stands in the way of it. */
import { useEffect, useRef, useState } from 'react'
import type { CleanAsk, CleanRow } from '@shared/clean'
import { counted, formatDateTime, formatSize, shownName } from '@shared/format'
import { scansOf } from '@shared/todo'
import { EmptyState, PageFrame, cx } from '../../components/ui'
import { PathList } from '../../components/PathList'
import { useToastLift } from '../../lib/useToastLift'
import { go } from '../../store/nav'
import { useAsked } from '../scan/useAsked'
import { CleanStrip, ForceDialog } from './Dialogs'
import { PickList } from './PickList'
import { askClean, closeApp, loadClean, reloadClean, setTicked, tick, toggleOpen, useClean } from './store'
import { askWhere, useWhere } from './where'
import { amountWords, chosenOf, closeWords, isEmpty, leftWords, runningWords, SHELVES, shelfOf, specialWords, takenOf, UNTOUCHED, whyNot } from './words'

const places = (n: number): string => counted(n, 'miejsce', 'miejsca', 'miejsc')

/** What the category would take, asked when somebody wants to see it. */
function Places({ row, at }: { row: CleanRow; at: string }) {
  const days = useClean((s) => s.days)
  const asked = useAsked(`clean places ${row.category.id} ${at} ${row.bytes}`, 0, () => window.rs.clean.places(row.category.id, days))
  const r = asked.data
  if (!r) return <p className="text-muted">{asked.error ?? 'Czytam listę miejsc…'}</p>
  if (!r.ok) return <p className="text-danger">{r.error}</p>
  if (!r.value.length) return null
  return <PathList label={`Miejsca: ${row.category.name}`} testId="clean-places" rows={[...r.value].sort((a, b) => b.bytes - a.bytes).map((p) => ({ path: p.path, amount: formatSize(p.bytes) }))} />
}

function Details({ row, at }: { row: CleanRow; at: string }) {
  const c = row.category
  const days = useClean((s) => (c.pick ? s.days : c.minAgeDays))
  const special = specialWords(row.special)
  return (
    <div className="flex flex-col gap-2 pt-1 text-[12px] leading-snug" data-testid={`clean-details-${c.id}`}>
      <p>
        <span className="text-muted">Jak wraca: </span>
        {c.back}
      </p>
      <p>
        <span className="text-muted">Skąd wiadomo: </span>
        {c.sources.length
          ? c.sources.map((s) => (
              <span key={s.url} className="selectable block break-all">
                {s.title}, {s.url}
              </span>
            ))
          : 'nie mamy źródła producenta, dlatego jest to „do przejrzenia”.'}
      </p>
      {row.tooNew > 0 && (
        <p>
          Pominięte, bo {row.date === 'otwarcie' ? 'otwierane albo zmienione' : 'zmienione'} w ostatnich {counted(days, 'dniu', 'dniach', 'dniach')} albo bez daty: {places(row.tooNew)}.
        </p>
      )}
      {special && <p>{special}</p>}
      {row.leftCount > 0 && (
        <div>
          <p>Zostaje na miejscu: {places(row.leftCount)}.</p>
          <PathList label="Co zostaje" testId="clean-left" rows={row.left.map((l) => ({ path: l.path, note: leftWords(l) }))} />
        </div>
      )}
      {c.pick ? <PickList row={row} at={at} /> : c.how !== 'component-cleanup' && row.places > 0 && <Places row={row} at={at} />}
    </div>
  )
}

/** Under the name of the category, before anything is opened (D9). */
function WhereLine({ id, testId }: { id: string; testId: string }) {
  const told = useWhere((s) => s[id])
  if (told && told.error === undefined && !told.where) return null
  return (
    <p className={cx('text-[12px] leading-snug', !told && 'text-muted')} data-testid={testId}>
      {!told ? (
        'Czytam, gdzie to leży…'
      ) : told.error !== undefined ? (
        `Nie udało się odczytać, gdzie to leży. ${told.error}`
      ) : (
        <>
          <span className="selectable break-all">{shownName(told.where!.path)}</span>
          {told.where!.more && <span className="text-muted"> {told.where!.more}</span>}
        </>
      )}
    </p>
  )
}

function Row({ row, at }: { row: CleanRow; at: string }) {
  const c = row.category
  const line = useRef<HTMLLIElement>(null)
  const shown = useClean((s) => s.shown === c.id)
  useEffect(() => {
    if (!shown) return
    line.current?.scrollIntoView({ block: 'center' })
    line.current?.querySelector<HTMLElement>('button, input:enabled')?.focus({ preventScroll: true })
    useClean.setState({ shown: null })
  }, [shown])
  const ticked = useClean((s) => s.ticked.has(c.id))
  const open = useClean((s) => s.open.has(c.id))
  const busy = useClean((s) => s.running)
  const picked = useClean((s) => (c.pick ? s.picked : null))
  const [closing, setClosing] = useState(false)
  const no = whyNot(row)
  const running = no ? null : runningWords(row)
  const asks = (row.running ?? []).filter((a) => !a.guarded)
  const id = `clean-${c.id}`
  return (
    <li ref={line} className="flex flex-col gap-1 border-b border-line px-4 py-2.5 last:border-b-0" data-testid={id}>
      <div className="flex items-start gap-3">
        {c.pick ? (
          // Never taken whole: its boxes are in the details, one for each thing.
          <span className="w-[13px] shrink-0" />
        ) : (
          <input id={id} type="checkbox" className="mt-1 accent-accent" checked={ticked && !no} disabled={no !== null || busy} onChange={() => tick(c.id)} aria-describedby={`${id}-effect`} data-testid={`${id}-box`} />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3">
            {c.pick ? (
              <span className="font-medium">{c.name}</span>
            ) : (
              <label htmlFor={id} className="font-medium">
                {c.name}
              </label>
            )}
            {!c.undo && <span className="text-[12px] text-warn">bez cofnięcia, za zgodą Windowsa{row.disks.length > 0 && `, ${row.disks.length > 1 ? 'dyski' : 'dysk'} ${row.disks.join(', ')}`}</span>}
          </div>
          {row.places > 0 && <WhereLine id={c.id} testId={`${id}-where`} />}
          <p id={`${id}-effect`} className="text-[12px] leading-snug text-muted">
            {c.effect}
          </p>
          {row.bytes === null && <p className="text-[12px] leading-snug text-muted">{row.why ?? no}</p>}
          {row.partial && (
            <p className="text-[12px] leading-snug text-warn" data-testid={`${id}-partial`}>
              {row.partial}
            </p>
          )}
          {picked && picked.size > 0 && (
            <p className="num text-[12px] leading-snug" data-testid={`${id}-picked`}>
              Zaznaczone: {counted(picked.size, 'pozycja', 'pozycje', 'pozycji')}, {formatSize([...picked.values()].reduce((a, p) => a + p.bytes, 0))}.
            </p>
          )}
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
              {closing ? 'Zamykam…' : closeWords(a)}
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

/** The third group (D33): looks like the others and has nothing to tick. */
function Untouched() {
  return (
    <section className="rounded-lg border border-line bg-panel" data-testid="shelf-nie-ruszac">
      <h2 className="border-b border-line px-4 py-2.5 text-[14px] font-medium">Nie ruszać</h2>
      <p className="border-b border-line px-4 py-2 text-[12px] leading-snug text-muted">Tych rzeczy program nie rusza. Tylko Kosz znika w całości, bo to, co w nim leży, zostało już wyrzucone.</p>
      <ul>
        {UNTOUCHED.map((u) => (
          <li key={u.what} className="border-b border-line px-4 py-2.5 last:border-b-0">
            <p className="font-medium">{u.what}</p>
            <p className="text-[12px] leading-snug text-muted">{u.why}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ChosenBar({ rows }: { rows: readonly CleanRow[] }) {
  const bar = useToastLift<HTMLElement>()
  const { running, question, ticked, picked } = useClean()
  const { taken, waiting } = takenOf(rows, ticked, picked)
  const sum = chosenOf(taken)
  const pickOf = (id: string): Pick<CleanAsk, 'only'> => (rows.find((r) => r.category.id === id)!.category.pick ? { only: [...picked.keys()] } : {})
  return (
    <section ref={bar} className="flex min-h-[56px] shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-side px-5 py-2" aria-label="Zaznaczone kategorie" data-testid="clean-bar">
      <div className="min-w-[320px] flex-1">
        <p className={cx('num', !taken.length && 'text-muted')} data-testid="clean-chosen">
          {taken.length ? `Zaznaczone: ${counted(sum.count, 'kategoria', 'kategorie', 'kategorii')}, ${amountWords(sum)}` : waiting.length ? 'Nic z zaznaczonych nie da się teraz wyczyścić.' : 'Zaznacz kategorie, które chcesz wyczyścić.'}
        </p>
        {waiting.length > 0 && (
          <p className="text-[12px] leading-snug text-warn" data-testid="clean-waiting">
            Pominięte teraz: {waiting.join(', ')}.
          </p>
        )}
      </div>
      <button type="button" className="btn btn-accent" disabled={!taken.length || running || question !== null} onClick={() => void askClean(taken.map((t) => ({ id: t.id, ...pickOf(t.id) })))} data-testid="clean-go">
        Wyczyść…
      </button>
    </section>
  )
}

export function CleanPage() {
  useEffect(loadClean, [])
  const { data, readAt, error, loading, showEmpty, running, led } = useClean()
  useEffect(() => void (data && askWhere(data)), [data])
  const rows = data?.rows ?? []
  const empty = rows.filter(isEmpty).length
  const never = data !== null && !data.scannedAt.length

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
      <CleanStrip />
      {error && data && (
        <div className="flex shrink-0 items-center gap-4 border-b border-line px-5 py-1.5" role="alert" data-testid="clean-old">
          <p className="min-w-0 flex-1 leading-snug text-warn">
            Nie udało się odświeżyć listy, więc nie wiadomo, co da się teraz wyczyścić. To stan z {formatDateTime(readAt)}. {error}
          </p>
          <button type="button" className="btn shrink-0" onClick={() => void reloadClean()} disabled={loading}>
            Spróbuj ponownie
          </button>
        </div>
      )}
      {error && !data ? (
        <div className="px-5 pt-4">
          <EmptyState why={`Nie udało się odczytać listy, więc nie wiadomo, co można wyczyścić. ${error}`} action={{ label: 'Spróbuj ponownie', run: () => void reloadClean() }} data-testid="clean-error" />
        </div>
      ) : !data ? (
        <p className="px-5 py-4 text-muted">Liczę, co można wyczyścić…</p>
      ) : never ? (
        <div className="px-5 pt-4">
          <EmptyState
            why={data.gaps.length ? `Czyszczenie liczy pliki z ostatniego skanu, a żaden skan nie jest z dysku, który da się teraz sprawdzić. ${data.gaps.join(' ')}` : 'Czyszczenie liczy pliki z ostatniego skanu, a jeszcze żadnego nie było. Zeskanuj dysk, na którym jest Windows.'}
            action={{ label: 'Przejdź do Dysku', run: () => go('disk') }}
            data-testid="clean-no-scan"
          />
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-4">
            <div className="flex max-w-[860px] flex-col gap-4">
              <p className="leading-snug text-muted" data-testid="clean-scans">
                Liczby są ze {scansOf(data.scannedAt, formatDateTime)}. Pliki trafiają do kwarantanny, więc miejsce wróci dopiero po jej opróżnieniu. To, co oznaczone „bez cofnięcia”, Windows usuwa od razu.
                {data.gaps.map((g) => (
                  <span key={g} className="block text-warn" data-testid="clean-gap">
                    {g}
                  </span>
                ))}
              </p>
              {SHELVES.map((s) => {
                const mine = rows.filter((r) => shelfOf(r) === s.id && (showEmpty || !isEmpty(r) || led === r.category.id))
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
                        <Row key={r.category.id} row={r} at={data.scannedAt.join()} />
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
              <Untouched />
            </div>
          </div>
          <ChosenBar rows={rows} />
        </>
      )}
      <ForceDialog />
    </PageFrame>
  )
}
