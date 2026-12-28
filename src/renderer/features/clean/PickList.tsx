/** The things of a category that is never taken whole: the user's own downloads, each with a box of its own (D33). */
import { useEffect, useMemo, useState } from 'react'
import { PICK_DAYS } from '@shared/catalog'
import { type CleanPlace, type CleanRow, MOST_PICKED } from '@shared/clean'
import { counted, formatSize, shortPath, shownName } from '@shared/format'
import { type Column, VirtualTable } from '../../components/VirtualTable'
import { useAsked } from '../scan/useAsked'
import { keepPicked, pick, setDays, useClean } from './store'
import { ageWords, usedWords } from './words'

const daysWords = (n: number): string => counted(n, 'dzień', 'dni', 'dni')

function Age() {
  const saved = useClean((s) => s.days)
  const busy = useClean((s) => s.running)
  const [shown, setShown] = useState<number | null>(null)
  const days = shown ?? saved
  // The slider moves at once; the list is counted anew when it rests.
  useEffect(() => {
    if (shown === null) return
    const timer = setTimeout(() => void setDays(shown).then(() => setShown(null)), 300)
    return () => clearTimeout(timer)
  }, [shown])
  return (
    <label className="flex items-center gap-2 text-muted">
      Starsze niż
      <input type="range" min={PICK_DAYS.least} max={PICK_DAYS.most} step={5} value={days} disabled={busy} aria-valuetext={daysWords(days)} onChange={(e) => setShown(Number(e.target.value))} className="w-[180px] accent-accent" data-testid="clean-days" />
      <span className="num w-[64px] text-fg" data-testid="clean-days-value">
        {daysWords(days)}
      </span>
    </label>
  )
}

const nameOf = (path: string): string => path.slice(path.lastIndexOf('\\') + 1)
const NONE: CleanPlace[] = []

function Table({ row, places }: { row: CleanRow; places: CleanPlace[] }) {
  const picked = useClean((s) => s.picked)
  const busy = useClean((s) => s.running)
  const [selected, setSelected] = useState<string | null>(null)
  const rows = useMemo(() => [...places].sort((a, b) => b.bytes - a.bytes), [places])
  const at = selected === null ? -1 : rows.findIndex((r) => r.path === selected)
  const set = (all: CleanPlace[], on: boolean): void => {
    if (!busy) pick(on ? all.slice(0, Math.max(0, MOST_PICKED - picked.size)) : all, on)
  }
  const columns: Column<CleanPlace>[] = [
    { id: 'tick', header: '', width: '40px', cell: (r) => <input type="checkbox" tabIndex={-1} className="accent-accent" aria-label={`Zaznacz: ${nameOf(r.path)}`} checked={picked.has(r.path)} disabled={busy} onClick={(e) => e.stopPropagation()} onChange={() => set([r], !picked.has(r.path))} /> },
    { id: 'name', header: 'Nazwa', width: 'minmax(0,1fr)', cell: (r) => <span title={shortPath(r.path)}>{shownName(nameOf(r.path))}</span> },
    { id: 'what', header: 'Co to', width: '120px', cell: (r) => (r.dir ? `folder, ${counted(r.files, 'plik', 'pliki', 'plików')}` : 'plik') },
    { id: 'used', header: 'Ostatnio', width: '170px', cell: (r) => <span className="num">{usedWords(r, row.date)}</span> },
    { id: 'size', header: 'Na dysku', width: '100px', align: 'right', cell: (r) => formatSize(r.bytes) }
  ]
  return (
    <>
      <div className="flex h-[260px] flex-col overflow-hidden rounded-lg border border-line text-[13px]">
        <VirtualTable
          data-testid="clean-pick"
          label={row.category.name}
          columns={columns}
          total={rows.length}
          rowAt={(i) => rows[i]}
          selected={at}
          onSelect={(i) => setSelected(rows[i]!.path)}
          marks={{
            any: picked.size > 0,
            has: (i) => picked.has(rows[i]?.path ?? ''),
            toggle: (i) => set([rows[i]!], !picked.has(rows[i]!.path)),
            range: (from, to) => set(rows.slice(Math.min(from, to), Math.max(from, to) + 1), true),
            // The boxes are on view, so a click on a row does not empty them.
            clear: () => undefined
          }}
        />
      </div>
      {picked.size >= MOST_PICKED && <p className="text-warn">Naraz da się zaznaczyć najwyżej {MOST_PICKED} pozycji.</p>}
    </>
  )
}

export function PickList({ row, at }: { row: CleanRow; at: number | null }) {
  const days = useClean((s) => s.days)
  const asked = useAsked(`clean pick ${row.category.id} ${at} ${row.bytes} ${days}`, 0, () => window.rs.clean.places(row.category.id, days))
  const r = asked.data
  const places = r?.ok ? r.value : null
  useEffect(() => void (places && keepPicked(places)), [places])
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Age />
        <span className="min-w-[280px] flex-1 text-muted">{ageWords(row.date)}</span>
      </div>
      {!r ? <p className="text-muted">{asked.error ?? 'Czytam listę…'}</p> : !r.ok ? <p className="text-danger">{r.error}</p> : r.value.length ? <Table row={row} places={places ?? NONE} /> : <p>Nie ma tu nic starszego niż {daysWords(days)}.</p>}
    </>
  )
}
