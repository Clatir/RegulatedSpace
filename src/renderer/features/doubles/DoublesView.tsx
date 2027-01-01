/** Files with the same content: found by reading them, chosen by hand, moved to the quarantine. */
import { useEffect, useState } from 'react'
import type { ScanOverview, ScanSummary } from '@shared/api'
import { freedBy, gainOf, present, type DoubleFile, type DoubleGroup, type DoublesFound, type DoublesProgress } from '@shared/doubles'
import { counted, formatDate, formatExactBytes, formatNumber, formatPercent, formatSize, shortPath, shownName } from '@shared/format'
import { EmptyState, ProgressBar } from '../../components/ui'
import { VirtualTable, type Column } from '../../components/VirtualTable'
import { diskKey, diskList, diskName } from '../scan/disks'
import { folderOf } from '../scan/parts'
import { revealInExplorer, useDisk } from '../scan/store'
import { LeftDialog } from './LeftDialog'
import { chooseCopies, chosenSum, copiesIn, locked, open, passedOver, STAY_NAME, type Stay } from './model'
import { askDoubles, choose, findDoubles, listenToDoubles, MB, useDoubles, type DoublesState } from './store'

type Line = { group: DoubleGroup; file?: DoubleFile }

const SIZES: [number, string][] = [
  [MB, 'od 1 MB'],
  [10 * MB, 'od 10 MB'],
  [100 * MB, 'od 100 MB'],
  [1024 * MB, 'od 1 GB']
]
const WORDS: Record<DoublesProgress['phase'], string> = {
  lista: 'Szukam plików o tej samej długości…',
  poczatek: 'Porównuję początki i końce plików',
  sprawdzanie: 'Sprawdzam pliki o takich samych początkach i końcach',
  tresc: 'Porównuję całą treść',
  zostaja: 'Sprawdzam pliki, które zostają'
}
/** The quarantine works on the disks of this computer that keep files the way Windows does, and on network disks. */
const can = (v: ScanSummary['volume']): boolean => v.kind === 'network' || v.fs === 'NTFS'
/** Everything of the same length was compared to the end. */
const all = (f: DoublesFound): boolean => f.unreadTotal === 0 && !f.unfinished
const emptyWords = (f: DoublesFound, disk: string): string => {
  const away = [...new Set(open(f.groups).flatMap(present).map((x) => x.path.slice(0, 2)))].sort()
  if (!away.length) return noneWords(f)
  const here = all(f) ? `Na dysku ${disk} nie ma duplikatów.` : `Wśród porównanych plików z dysku ${disk} nie ma duplikatów. O reszcie nie wiadomo.`
  return `${here} Takie same pliki są na: ${away.join(', ')}. Zobaczysz je po wybraniu ${away.length > 1 ? 'jednego z tych dysków' : 'tego dysku'}.`
}
const noneWords = (f: DoublesFound): string =>
  all(f)
    ? f.compared === 0
      ? 'Nie ma duplikatów: żadne dwa pliki nie mają tej samej długości.'
      : `Nie ma duplikatów. Porównane pliki: ${formatNumber(f.compared)}.`
    : f.compared === 0
      ? 'Nie wiadomo, czy są duplikaty: żadnego pliku nie udało się porównać.'
      : `Wśród porównanych plików (${formatNumber(f.compared)}) nie ma duplikatów. O reszcie nie wiadomo.`
const passedWords = (p: NonNullable<DoublesState['passed']>): string => {
  const own = p.wlasne
  const near = p['obok-programu']
  const far = p['inny-dysk']
  const what = [
    own && counted(own, 'dokument lub zdjęcie', 'dokumenty i zdjęcia', 'dokumentów i zdjęć'),
    far && counted(far, 'kopia na innym dysku', 'kopie na innych dyskach', 'kopii na innych dyskach'),
    near && counted(near, 'plik obok programu', 'pliki obok programów', 'plików obok programów')
  ].filter(Boolean)
  const why = own || far ? `${far ? 'Na innym dysku może to być kopia zapasowa. ' : ''}Takie pliki zaznaczasz pojedynczo albo całym folderem: wybierz wiersz i kliknij „Zaznacz kopie z tego folderu”.${near ? ' Pliki obok programów tylko pojedynczo.' : ''}` : 'Zaznaczasz je tylko pojedynczo, bo program może ich potrzebować.'
  return `Nie zaznaczono: ${what.join(', ')}. ${why}`
}
const nameOf = (path: string): string => path.slice(path.lastIndexOf('\\') + 1)

function Progress({ progress }: { progress: DoublesProgress | null }) {
  const [stopping, setStopping] = useState(false)
  const known = progress !== null && progress.total > 0
  const text = WORDS[progress?.phase ?? 'lista']
  return (
    <div className="flex shrink-0 items-end gap-3 border-b border-line px-5 py-2.5" data-testid="doubles-progress">
      <div className="min-w-0 flex-1">
        <ProgressBar value={known ? (100 * progress.done) / progress.total : null} label={text} />
        <p className="num mt-1 text-[12px] text-muted">
          <span role="status">{stopping ? 'Przerywam…' : text}</span>
          {known && !stopping && `: ${progress.phase === 'sprawdzanie' ? `${formatNumber(progress.done)} z ${formatNumber(progress.total)}` : `${formatPercent(progress.done, progress.total)}, ${formatSize(progress.done)} z ${formatSize(progress.total)}`}`}
        </p>
      </div>
      <button
        type="button"
        className="btn"
        disabled={stopping}
        onClick={() => {
          setStopping(true)
          void window.rs.doubles.stop()
        }}
        data-testid="doubles-stop"
      >
        Przerwij
      </button>
    </div>
  )
}

export function DoublesView({ overview, scans }: { overview: ScanOverview; scans: ScanSummary[] }) {
  const { found, progress, searching, error, chosen, minBytes, others, leftOpen, step, passed } = useDoubles()
  const moving = step.at === 'move'
  const volumes = useDisk((s) => s.volumes)
  const [cursor, setCursor] = useState(-1)
  const [stay, setStay] = useState<Stay>('starszy')
  useEffect(listenToDoubles, [])

  const mine = diskKey(overview.volume)
  // The files are read, so only a disk that is here can be asked about.
  const elsewhere = diskList(volumes ?? [], scans).flatMap((d) => (d.volume && d.last && d.key !== mine && can(d.last.volume) ? [d.last] : []))
  // An answer about other disks only says nothing about this one.
  const shown = found?.scans.some((s) => s.id === overview.id) ? found : null
  const disk = overview.volume.path
  const groups = open(shown?.groups ?? []).filter((g) => present(g).some((f) => f.path.startsWith(disk)))
  const lines: Line[] = groups.flatMap((group) => [{ group }, ...present(group).map((file) => ({ group, file }))])
  const gain = groups.reduce((s, g) => s + gainOf(g), 0)
  const sum = chosenSum(groups, chosen)
  const pointed = lines[cursor]?.file
  const folder = pointed ? folderOf(pointed.path, nameOf(pointed.path)) : null
  const inFolder = folder && !searching ? copiesIn(groups, folder, chosen, stay) : []

  const toggle = ({ group, file }: Line): void => {
    if (file && !locked(group, file, chosen)) choose([file.id], !chosen.has(file.id))
  }

  const columns: Column<Line>[] = [
    {
      id: 'name',
      header: 'Plik i folder',
      width: 'minmax(0,1fr)',
      cell: ({ group, file }) => {
        if (!file)
          return (
            <span className="truncate font-medium" data-testid="group-name">
              {counted(present(group).length, 'taki sam plik', 'takie same pliki', 'takich samych plików')}
            </span>
          )
        const why = locked(group, file, chosen)
        return (
          <span className="flex min-w-0 items-center gap-2.5 pl-3" title={shortPath(file.path)}>
            <input type="checkbox" className="accent-accent" tabIndex={-1} checked={chosen.has(file.id)} disabled={why !== null || searching || moving} title={why ?? undefined} aria-label={`Zaznacz ${shownName(nameOf(file.path))}`} onChange={() => toggle({ group, file })} onClick={(e) => e.stopPropagation()} />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="min-w-0 truncate" data-testid="row-name">
                  {shownName(nameOf(file.path))}
                </span>
                {file.keep && <Tag>nie ruszać</Tag>}
                {file.byHand && <Tag>{file.byHand === 'wlasne' ? 'do ręcznego zaznaczenia' : 'obok programu'}</Tag>}
                {file.shared && <Tag>ma inną nazwę</Tag>}
                {!file.path.startsWith(disk) && <Tag>inny dysk</Tag>}
              </span>
              <span className="truncate text-[12px] text-muted">{folderOf(file.path, nameOf(file.path))}</span>
            </span>
          </span>
        )
      }
    },
    { id: 'ctime', header: 'Utworzony', width: '104px', align: 'right', cell: ({ file }) => (file ? formatDate(file.ctime) : '') },
    { id: 'mtime', header: 'Zmieniony', width: '104px', align: 'right', cell: ({ file }) => (file ? formatDate(file.mtime) : '') },
    {
      id: 'alloc',
      header: 'Rozmiar',
      width: '132px',
      align: 'right',
      cell: ({ group, file }) => (
        <span title={formatExactBytes(file ? file.alloc : gainOf(group))} className={file ? undefined : 'text-muted'} data-testid="row-size">
          {file ? formatSize(file.alloc) : `zwolni ${formatSize(gainOf(group))}`}
        </span>
      )
    }
  ]

  if (!can(overview.volume)) return <EmptyState why="Duplikatów szukam na dyskach NTFS w tym komputerze i na dyskach sieciowych, bo tylko z nich można oddać plik do kwarantanny." />
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line px-5 py-1.5">
        <label className="flex items-center gap-1.5 text-[12px] text-muted">
          Pliki
          <select className="input w-auto" value={minBytes} disabled={searching} onChange={(e) => useDoubles.setState({ minBytes: Number(e.target.value) })} data-testid="doubles-size">
            {SIZES.map(([v, text]) => (
              <option key={v} value={v}>
                {text}
              </option>
            ))}
          </select>
        </label>
        {elsewhere.length > 0 && (
          <label className="flex items-center gap-1.5 text-[12px]">
            <input type="checkbox" className="accent-accent" checked={others} disabled={searching} onChange={(e) => useDoubles.setState({ others: e.target.checked })} data-testid="doubles-others" />
            Także na: {elsewhere.map((s) => diskName(s.volume)).join(', ')}
          </label>
        )}
        <button type="button" className={shown ? 'btn' : 'btn btn-accent'} disabled={searching || moving} onClick={() => void findDoubles([overview.id, ...(others ? elsewhere.map((s) => s.id) : [])])} data-testid="doubles-find">
          {shown ? 'Szukaj od nowa' : 'Szukaj duplikatów'}
        </button>
        {groups.length > 0 && !searching && (
          <span className="ml-auto flex items-center gap-1.5 text-[12px] text-muted">
            <label className="flex items-center gap-1.5">
              Zostaw
              <select className="input w-auto" value={stay} onChange={(e) => setStay(e.target.value as Stay)} data-testid="doubles-stay">
                {(Object.keys(STAY_NAME) as Stay[]).map((s) => (
                  <option key={s} value={s}>
                    {STAY_NAME[s]}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn" title="Bez dokumentów, zdjęć, plików obok programów i kopii na innych dyskach: te zaznaczasz ręcznie." disabled={moving} onClick={() => useDoubles.setState({ chosen: new Set(chooseCopies(groups, stay, disk)), passed: passedOver(groups, stay, disk) })} data-testid="doubles-choose">
              Zaznacz resztę
            </button>
          </span>
        )}
      </div>
      {searching && <Progress progress={progress} />}
      {error && (
        <p className="shrink-0 border-b border-line px-5 py-2 text-danger" role="alert" data-testid="doubles-error">
          {error}
        </p>
      )}
      {!!shown?.unfinished && !searching && (
        <p className="num shrink-0 border-b border-line px-5 py-2 leading-snug" role="status" data-testid="doubles-unfinished">
          Szukanie przerwane: {counted(shown.unfinished, 'pliku', 'plików', 'plików')} nie porównano do końca, więc duplikatów może być więcej. Następne szukanie nie przeczyta drugi raz plików z dysków tego komputera, które już porównano, dopóki nie zamkniesz programu.
        </p>
      )}
      {shown && !searching && (
        <div className="num shrink-0 border-b border-line px-5 py-1.5 text-[12px] text-muted" data-testid="doubles-sum">
          {groups.length > 0 && `${counted(groups.length, 'grupa', 'grupy', 'grup')}, do odzyskania ${formatSize(gain)}. `}
          {groups.length > 0 && 'Dwuklik albo Enter pokazuje plik w Eksploratorze. '}
          {shown.unreadTotal > 0 && `Nie udało się porównać: ${counted(shown.unreadTotal, 'plik', 'pliki', 'plików')}. `}
          <button type="button" className="text-accent underline" onClick={() => useDoubles.setState({ leftOpen: true })} data-testid="doubles-left">
            Czego nie porównano
          </button>{' '}
          {!shown.programsKnown && 'Lista programów jest niepełna, więc mogą tu być też pliki programów. '}
        </div>
      )}
      {passed && !searching && groups.length > 0 && Object.values(passed).some((n) => n > 0) && (
        <p className="num shrink-0 border-b border-line px-5 py-1.5 text-[12px] leading-snug" role="status" data-testid="doubles-passed">
          {passedWords(passed)}
        </p>
      )}
      {!shown ? (
        !searching && <EmptyState why={`Program przeczyta pliki o tej samej długości i pokaże te, które mają identyczną treść. Pomija Windowsa, programy, gry i kod. Niczego nie zaznacza ani nie usuwa sam.${overview.volume.kind === 'network' ? ' Pliki z dysku sieciowego idą przez sieć, więc to potrwa dłużej.' : ''}`} />
      ) : groups.length === 0 ? (
        !searching && <EmptyState why={emptyWords(shown, diskName(overview.volume))} data-testid="doubles-empty" />
      ) : (
        <VirtualTable
          label="Duplikaty"
          data-testid="doubles-table"
          columns={columns}
          total={lines.length}
          rowAt={(i) => lines[i]}
          rowHeight={44}
          selected={cursor < lines.length ? cursor : -1}
          onSelect={setCursor}
          rowAria={(i) => (lines[i]?.file ? { level: 2 } : { level: 1, expanded: true })}
          onKey={(e, i) => {
            if (e.key !== ' ' || !lines[i]) return
            e.preventDefault()
            toggle(lines[i])
          }}
          onActivate={(i) => {
            const file = lines[i]?.file
            if (file) void revealInExplorer(file.scanId, file.node)
          }}
        />
      )}
      {(sum.files.length > 0 || pointed) && !searching && (
        <div className="flex shrink-0 items-center gap-3 border-t border-line bg-panel px-5 py-2">
          <span className="num min-w-0 flex-1" data-testid="doubles-chosen">
            {sum.files.length > 0 && `Zaznaczone: ${counted(sum.files.length, 'plik', 'pliki', 'plików')}, ${formatSize(sum.bytes)}`}
          </span>
          {folder && (
            <button type="button" className="btn" disabled={moving || !inFolder.length} title={`Kopie leżące w: ${shortPath(folder)}. Z każdej grupy zostaje co najmniej jeden plik.`} onClick={() => choose(inFolder, true)} data-testid="doubles-folder">
              Zaznacz kopie z tego folderu{inFolder.length > 0 && `: ${formatNumber(inFolder.length)}`}
            </button>
          )}
          <button type="button" className="btn" disabled={moving || !sum.files.length} onClick={() => useDoubles.setState({ chosen: new Set(), passed: null })}>
            Odznacz
          </button>
          <button type="button" className="btn btn-accent" disabled={moving || !sum.files.length} onClick={() => askDoubles({ run: shown!.run, files: sum.files, bytes: sum.bytes, disk, net: sum.files.filter((f) => scans.some((s) => s.id === f.scanId && s.volume.kind === 'network')).length })} data-testid="doubles-take">
            Usuń zaznaczone…
          </button>
        </div>
      )}
      {leftOpen && shown && <LeftDialog found={shown} />}
    </>
  )
}

function Tag({ children }: { children: string }) {
  return <span className="shrink-0 rounded-[4px] border border-line-strong px-1 text-[11px] leading-[15px] text-muted">{children}</span>
}
