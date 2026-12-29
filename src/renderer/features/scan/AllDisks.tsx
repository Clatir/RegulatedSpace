/**
 * „Wszystkie dyski”: the newest scan of each disk side by side. A share is always of one disk, never of their sum. Only the
 * disks in the computer now add up: a disk that got another letter is in the history under both.
 */
import { Fragment, useMemo, useState } from 'react'
import type { AcrossDisks, ScanSummary } from '@shared/api'
import { mayOverlap, netLetters, overlapWords, ownWords, repeatWords } from '@shared/shares'
import { seenElsewhere } from '@shared/todo'
import { formatDate, formatDateTime, formatExactBytes, shortPath, shownName } from '@shared/format'
import { Size } from '../../components/Size'
import { VirtualTable, type Column } from '../../components/VirtualTable'
import { diskKey, diskList, diskName } from './disks'
import { LoadError } from './LoadError'
import { Marks, placeOf, sizeOf, Swatch } from './parts'
import { chooseScan, showInFolders, useDisk } from './store'
import { useAsked } from './useAsked'

export interface NewestScans {
  /** Of the disks in the computer now. */
  here: ScanSummary[]
  /** Of the disks that only the history remembers. */
  away: ScanSummary[]
  /** Of the disks here whose files another one shows as well, each with that one's letter; null = an ordinary disk of this computer, and `more` says whether that one is counted. */
  twice: { scan: ScanSummary; other: string | null; more: string | null }[]
  /** Said when some of `here` may show the same files. */
  overlap: string | null
}

/** The newest scan of every disk that has one, in the order of the cards; null = nothing to put side by side. */
export function useNewest(): NewestScans | null {
  const volumes = useDisk((s) => s.volumes)
  const scans = useDisk((s) => s.scans)
  return useMemo(() => {
    const list = diskList(volumes ?? [], scans ?? [])
    const elsewhere = seenElsewhere(volumes ?? [], scans ?? [])
    const is = (letter: string | null | undefined): boolean => !!letter && elsewhere.has(letter)
    const last = (now: boolean): ScanSummary[] => list.flatMap((d) => (d.last && (d.volume !== null) === now && !is(d.volume?.letter) ? [d.last] : []))
    const [here, away] = [last(true), last(false)]
    const ordinary = here.flatMap((s) => (s.volume.kind !== 'network' && s.volume.letter ? [s.volume.letter] : []))
    const twice = list.flatMap(({ last: scan, volume }) => {
      if (!scan || !is(volume?.letter)) return []
      const other = elsewhere.get(volume!.letter!)!
      return [{ scan, other, more: other ? null : ownWords({ share: volume!.share ?? null, folder: volume!.ownFolder ?? null }, ordinary) }]
    })
    const counted = netLetters({ ok: true, volumes: list.flatMap((d) => (d.last && d.volume && !is(d.volume.letter) ? [d.volume] : [])) })!
    return here.length > 0 && here.length + away.length + twice.length > 1 ? { here, away, twice, overlap: overlapWords(mayOverlap(counted)) } : null
  }, [volumes, scans])
}

export function AllDisksButton() {
  const all = useDisk((s) => s.all)
  if (!useNewest()) return null
  return (
    <button type="button" className={all ? 'btn btn-accent' : 'btn'} aria-pressed={all} onClick={() => useDisk.setState({ all: !all, menu: null })} data-testid="all-disks">
      Wszystkie dyski
    </button>
  )
}

/** The disks left out of the sum, each with the day of its scan and a way to its own result. */
function AwayDisks({ scans }: { scans: ScanSummary[] }) {
  const known = useDisk((s) => s.volumesError) === null
  return (
    <p className="num mt-1.5 text-[12px] text-muted" data-testid="all-away">
      Poza sumą i listą plików, {known ? 'teraz niepodłączone' : 'nie wiadomo, czy podłączone'}:{' '}
      {scans.map((s, i) => (
        <Fragment key={s.id}>
          {i > 0 && '; '}
          <button type="button" className="text-accent underline" onClick={() => chooseScan(diskKey(s.volume), s.id)}>
            {/* The letter may belong to another disk by now. */}
            {[diskName(s.volume), s.volume.label].filter(Boolean).join(' ')}
          </button>
          , skan z {formatDate(s.finishedAt)}, pliki <Size bytes={s.balance.files} />
        </Fragment>
      ))}
    </p>
  )
}

/** The disks left out of the sum, because their files are in it already or belong to another disk of this computer. */
function TwiceDisks({ scans }: { scans: NewestScans['twice'] }) {
  return (
    <p className="mt-1.5 text-[12px] text-muted" data-testid="all-twice">
      Poza sumą i listą plików:{' '}
      {scans.map(({ scan, other, more }, i) => (
        <Fragment key={scan.id}>
          {i > 0 && ' '}
          <button type="button" className="text-accent underline" onClick={() => chooseScan(diskKey(scan.volume), scan.id)}>
            {diskName(scan.volume)}
          </button>
          , bo {repeatWords(other)}
          {i < scans.length - 1 && !more ? ';' : '.'}
          {more && ` ${more}`}
        </Fragment>
      ))}
    </p>
  )
}

export function AllDisks({ here, away, twice, overlap }: NewestScans) {
  const rev = useDisk((s) => s.rev)
  const ids = here.map((s) => s.id)
  const asked = useAsked(`across ${ids.join(' ')}`, rev, () => window.rs.scan.across(ids))
  const [cursor, setCursor] = useState(-1)
  if (asked.error) return <LoadError>{asked.error}</LoadError>
  if (!asked.data) return <p className="px-5 py-4 text-muted">Wczytuję wyniki wszystkich dysków…</p>
  const { data } = asked
  const total = (a: number[]): number => a.reduce((s, x) => s + x, 0)
  const name = (id: string): string => diskName(data.scans.find((s) => s.id === id)!.volume)

  const open = ({ scanId, row }: AcrossDisks['largest'][number]): void => {
    const scan = data.scans.find((s) => s.id === scanId)!
    chooseScan(diskKey(scan.volume), scanId)
    showInFolders(row.id)
  }
  const columns: Column<AcrossDisks['largest'][number]>[] = [
    { id: 'disk', header: 'Dysk', width: '56px', cell: ({ scanId }) => <span className="font-medium">{name(scanId)}</span> },
    {
      id: 'name',
      header: 'Największe pliki na wszystkich dyskach',
      width: 'minmax(0,1fr)',
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col leading-tight" title={shortPath(row.path)}>
          <span className="flex min-w-0 items-center gap-1.5">
            <Swatch kind={row.kind} />
            <span className="min-w-0 truncate" data-testid="row-name">
              {shownName(row.name)}
            </span>
            <Marks row={row} />
          </span>
          <span className="truncate text-[12px] text-muted">{placeOf(row)}</span>
        </span>
      )
    },
    { id: 'alloc', header: 'Rozmiar', width: '96px', align: 'right', cell: ({ row }) => <span title={formatExactBytes(row.alloc)} data-testid="row-size">{sizeOf(row)}</span> },
    { id: 'mtime', header: 'Zmieniony', width: '112px', align: 'right', cell: ({ row }) => formatDate(row.mtime) }
  ]
  return (
    <div className="mt-3 flex min-h-0 flex-1 flex-col border-t border-line" data-testid="view-all">
      <div className="shrink-0 overflow-x-auto px-5 py-2.5">
        <table className="num w-full text-[13px]" data-testid="all-kinds">
          <thead>
            <tr className="text-left text-[12px] text-muted">
              <th className="py-1 font-normal">Rodzaj</th>
              {data.scans.map((s) => (
                <th key={s.id} className="px-2 py-1 text-right font-normal" title={`Skan z ${formatDateTime(s.finishedAt)}`}>
                  {diskName(s.volume)} <span className="text-dim">{formatDate(s.finishedAt)}</span>
                </th>
              ))}
              <th className="py-1 pl-2 text-right font-normal">Razem</th>
            </tr>
          </thead>
          <tbody>
            {data.kinds.map((k) => (
              <tr key={k.kind} className="border-t border-line">
                <td className="py-1">
                  <span className="flex items-center gap-2">
                    <Swatch kind={k.kind} />
                    {k.name}
                  </span>
                </td>
                {k.alloc.map((bytes, i) => (
                  <td key={data.scans[i]!.id} className="px-2 py-1 text-right">
                    <Size bytes={bytes} className={bytes ? undefined : 'text-dim'} />
                  </td>
                ))}
                <td className="py-1 pl-2 text-right font-medium">
                  <Size bytes={total(k.alloc)} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line-strong font-medium">
              <td className="py-1">Pliki razem</td>
              {data.scans.map((s) => (
                <td key={s.id} className="px-2 py-1 text-right" data-testid={`all-files-${s.volume.letter ?? 'net'}`}>
                  <Size bytes={s.balance.files} />
                </td>
              ))}
              <td className="py-1 pl-2 text-right">
                <Size bytes={total(data.scans.map((s) => s.balance.files))} />
              </td>
            </tr>
          </tfoot>
        </table>
        {overlap && (
          <p className="mt-1.5 text-[12px] text-warn" data-testid="all-overlap">
            {overlap}
          </p>
        )}
        {twice.length > 0 && <TwiceDisks scans={twice} />}
        {away.length > 0 && <AwayDisks scans={away} />}
      </div>
      <div className="flex min-h-[200px] flex-1 flex-col border-t border-line">
        <p className="shrink-0 px-5 py-1 text-[12px] text-muted">Dwuklik albo Enter pokazuje plik w widoku „Foldery” jego dysku.</p>
        <VirtualTable label="Największe pliki na wszystkich dyskach" data-testid="all-largest" columns={columns} total={data.largest.length} rowAt={(i) => data.largest[i]} rowHeight={44} selected={cursor} onSelect={setCursor} onActivate={(i) => data.largest[i] && open(data.largest[i])} />
      </div>
    </div>
  )
}
