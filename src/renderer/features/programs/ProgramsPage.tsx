/** „Programy”: what is installed, what it takes, when it was last used, and its own uninstaller (D26–D31). */
import { useEffect, useMemo, useState } from 'react'
import { builtInNote } from '@shared/builtin'
import { csvDate } from '@shared/csv'
import { counted, formatDate, formatSize, UNKNOWN, shownName } from '@shared/format'
import type { ProgramRow, ProgramsList } from '@shared/programs'
import { unusedTotal } from '@shared/todo'
import { DEFAULT_UNUSED_MONTHS, SOURCE_NAME } from '@shared/usage'
import { ContextMenu, menuPoint, type MenuEntry, type Point } from '../../components/ContextMenu'
import { cx, EmptyState, PageFrame, Segmented } from '../../components/ui'
import { SaveList } from '../../components/SaveList'
import { useToastLift } from '../../lib/useToastLift'
import { VirtualTable, type Column } from '../../components/VirtualTable'
import { useApp } from '../../store/app'
import { go } from '../../store/nav'
import { copyPath, loadDisk, openTodo } from '../scan/store'
import { BUILT_IN_WORDS, FinishedDialog, KeepDialog, UninstallDialog, Uninstalling } from './Dialogs'
import { keepProgram, loadPrograms, reloadPrograms, setMonths, usePrograms } from './store'
import { afterMonths, diskOf, ESSENTIAL_WORDS, filterPrograms, monthsWords, sizeWhy, SOURCE_LABEL, sortPrograms, STATE_LABEL, uninstallBlock, type ProgramFilter, type ProgramSortKey } from './words'

type Asked = { what: 'uninstall' | 'keep'; row: ProgramRow }

const showInDisk = (row: ProgramRow): void => {
  if (row.scan) openTodo({ id: row.id, group: 'miejsce', title: row.name, detail: '', bytes: row.bytes, seconds: null, page: 'disk', open: { scanId: row.scan.id, node: row.scan.node } })
}

function Months() {
  const saved = useApp((s) => s.settings?.programs.months) ?? DEFAULT_UNUSED_MONTHS
  const [shown, setShown] = useState<number | null>(null)
  const months = shown ?? saved
  // The slider moves at once; the list is counted anew when it rests.
  useEffect(() => {
    if (shown === null) return
    const timer = setTimeout(() => void setMonths(shown).then(() => setShown(null)), 300)
    return () => clearTimeout(timer)
  }, [shown])
  return (
    <label className="flex items-center gap-2 text-[12px] text-muted">
      Nieużywany po
      <input
        type="range"
        min={1}
        max={24}
        step={1}
        value={months}
        aria-valuetext={`po ${afterMonths(months)}`}
        onChange={(e) => setShown(Number(e.target.value))}
        className="w-[120px] accent-accent"
        data-testid="months"
      />
      <span className="num w-[92px] text-fg" data-testid="months-value">
        {afterMonths(months)}
      </span>
    </label>
  )
}

/** What the list cannot know and since when the program's own history reaches, in one place. */
function About({ data }: { data: ProgramsList }) {
  const history = data.historySince === null ? 'Nie wiadomo jeszcze, od kiedy własna historia uruchomień jest pełna.' : `Własna historia uruchomień jest pełna od ${formatDate(data.historySince)}.`
  return (
    <p className="text-[12px] leading-snug text-muted" data-testid="programs-about">
      {history}
      {data.gaps.length > 0 && <span className="text-warn"> Lista może być niepełna. {data.gaps.join(' ')}</span>}
    </p>
  )
}

function Details({ row, onAsk }: { row: ProgramRow; onAsk: (what: Asked['what']) => void }) {
  const running = usePrograms((s) => s.uninstalling)
  const blocked = uninstallBlock(row, running)
  const note = builtInNote(row.id)
  const facts = [row.publisher ?? 'wydawca: nie wiadomo', row.version && `wersja ${row.version}`, `zainstalowany: ${formatDate(row.installedAt)}`, SOURCE_LABEL[row.source]].filter(Boolean)
  const size =
    row.bytes !== null
      ? `Rozmiar na dysku: ${formatSize(row.bytes)}${row.scan ? `, ze skanu z ${formatDate(row.scan.at)}` : ''}.`
      : `Rozmiar: ${UNKNOWN}. ${sizeWhy(row)}${row.claimedBytes !== null ? ` Wpis programu podaje ${formatSize(row.claimedBytes)} – to nie jest pomiar.` : ''}`
  const used = row.lastUsed ? `Ostatnie użycie: ${formatDate(row.lastUsed.at)}, źródło: ${SOURCE_NAME[row.lastUsed.source]}.` : `Ostatnie użycie: ${UNKNOWN}.`
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="selectable font-medium break-all" data-testid="program-name">
          {shownName(row.name)}
        </span>
        <span className="text-[12px] text-muted">{facts.join(' · ')}</span>
      </div>
      {row.folder && <div className="selectable text-[12px] break-all">{row.folder}</div>}
      <div className="num text-[12px] leading-snug text-muted" data-testid="program-facts">
        {size} {used} {row.essential && ESSENTIAL_WORDS[row.essential]} {(!row.essential || row.keepReason) && row.why}
      </div>
      {row.builtIn && (
        <div className="text-[12px] leading-snug text-muted" data-testid="program-builtin">
          {note} {BUILT_IN_WORDS}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={blocked !== null} aria-describedby={blocked ? 'uninstall-block' : undefined} onClick={() => onAsk('uninstall')} data-testid="program-uninstall">
          Odinstaluj…
        </button>
        {row.keepReason ? (
          <button type="button" className="btn" onClick={() => void keepProgram(row, null)} data-testid="program-unkeep">
            Przestań zostawiać
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => onAsk('keep')} data-testid="program-keep">
            Zostaw…
          </button>
        )}
        {row.scan && (
          <button type="button" className="btn" onClick={() => showInDisk(row)} data-testid="program-disk">
            Pokaż w „Dysku”
          </button>
        )}
        {row.folder && (
          <button type="button" className="btn" onClick={() => copyPath(row.folder!)}>
            Kopiuj ścieżkę
          </button>
        )}
        {blocked && (
          <span id="uninstall-block" className="min-w-0 flex-1 text-[12px] leading-snug text-muted" data-testid="uninstall-block">
            {blocked}
          </span>
        )}
      </div>
    </>
  )
}

const columns: Column<ProgramRow>[] = [
  {
    id: 'name',
    header: 'Nazwa i wydawca',
    width: 'minmax(0,1fr)',
    sortKey: 'name',
    cell: (r) => (
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate" data-testid="row-name" title={r.name}>
          {shownName(r.name)}
        </span>
        <span className="truncate text-[12px] text-muted">
          {r.publisher ?? 'wydawca: nie wiadomo'}
          {r.builtIn && ' · wbudowany w Windowsa'}
        </span>
      </span>
    )
  },
  {
    id: 'source',
    header: 'Źródło i dysk',
    width: '124px',
    sortKey: 'source',
    cell: (r) => (
      <span className="flex min-w-0 flex-col text-[12px] leading-tight">
        <span className="truncate">{SOURCE_LABEL[r.source]}</span>
        <span className="text-muted">{diskOf(r) ?? 'dysk: nie wiadomo'}</span>
      </span>
    )
  },
  {
    id: 'bytes',
    header: 'Rozmiar',
    width: '108px',
    align: 'right',
    sortKey: 'bytes',
    cell: (r) => (
      <span title={sizeWhy(r) ?? undefined} className={cx(r.bytes === null && 'text-muted')} data-testid="row-size">
        {formatSize(r.bytes)}
      </span>
    )
  },
  {
    id: 'used',
    header: 'Ostatnie użycie',
    width: 'minmax(0,244px)',
    sortKey: 'used',
    cell: (r) =>
      r.lastUsed ? (
        <span className="flex min-w-0 flex-col leading-tight" title={`${formatDate(r.lastUsed.at)}, źródło: ${SOURCE_NAME[r.lastUsed.source]}`}>
          <span className="num">{formatDate(r.lastUsed.at)}</span>
          <span className="truncate text-[11px] text-muted">{SOURCE_NAME[r.lastUsed.source]}</span>
        </span>
      ) : (
        <span className="text-muted">{UNKNOWN}</span>
      )
  },
  {
    id: 'state',
    header: 'Stan',
    width: '104px',
    sortKey: 'state',
    cell: (r) => (
      <span className={cx('text-[12px]', r.state === 'nieuzywany' ? 'font-medium text-warn' : r.state === 'nie-wiadomo' ? 'text-muted' : '')} title={r.why ?? undefined} data-testid="row-state">
        {STATE_LABEL[r.state]}
      </span>
    )
  }
]

/** Windows named no program at all: what may be missing, and the one thing to do. */
function Nothing({ data }: { data: ProgramsList }) {
  return (
    <>
      <div className="shrink-0 border-b border-line px-5 py-1">
        <About data={data} />
      </div>
      <EmptyState why="Na liście Windowsa nie ma żadnych programów." action={{ label: 'Odśwież', run: () => void reloadPrograms() }} data-testid="programs-empty" />
    </>
  )
}

function List({ data }: { data: ProgramsList }) {
  const chosen = usePrograms((s) => s.filter)
  const query = usePrograms((s) => s.query)
  const sort = usePrograms((s) => s.sort)
  const selected = usePrograms((s) => s.selected)
  const running = usePrograms((s) => s.uninstalling)
  const [asked, setAsked] = useState<Asked | null>(null)
  const [menu, setMenu] = useState<{ at: Point; row: ProgramRow } | null>(null)
  const bar = useToastLift<HTMLElement>()
  const count = (f: ProgramFilter) => filterPrograms(data.rows, f, '').length
  const builtIn = count('wbudowane')
  // The last of them has just been uninstalled, and its button is gone with it.
  const filter = chosen === 'wbudowane' && !builtIn ? 'wszystkie' : chosen
  const rows = useMemo(() => sortPrograms(filterPrograms(data.rows, filter, query), sort), [data, filter, query, sort])
  const at = rows.findIndex((r) => r.id === selected)
  const row = rows[at]
  const games = count('gry')
  const unused = unusedTotal(filter === 'gry' ? filterPrograms(data.rows, 'gry', '') : data.rows)

  const items = (r: ProgramRow): MenuEntry[] => {
    const why = uninstallBlock(r, running)
    return [
      { label: 'Odinstaluj…', ...(why && { disabled: why }), onPick: () => setAsked({ what: 'uninstall', row: r }) },
      r.keepReason ? { label: 'Przestań zostawiać', onPick: () => void keepProgram(r, null) } : { label: 'Zostaw…', onPick: () => setAsked({ what: 'keep', row: r }) },
      ...(r.scan ? [{ label: 'Pokaż w „Dysku”', onPick: () => showInDisk(r) }] : []),
      ...(r.folder ? [{ label: 'Kopiuj ścieżkę', onPick: () => copyPath(r.folder!) }] : [])
    ]
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line px-5 py-1.5">
        <input
          type="search"
          className="input max-w-[200px] min-w-[140px] flex-1"
          placeholder="Szukaj programu"
          aria-label="Szukaj po nazwie albo wydawcy"
          value={query}
          onChange={(e) => usePrograms.setState({ query: e.target.value })}
          data-testid="programs-search"
        />
        <Segmented
          aria-label="Które programy"
          value={filter}
          options={[
            { value: 'nieuzywane', label: `Nieużywane (${count('nieuzywane')})` },
            { value: 'nie-wiadomo', label: `Nie wiadomo (${count('nie-wiadomo')})` },
            ...(games || filter === 'gry' ? [{ value: 'gry' as const, label: `Gry (${games})` }] : []),
            ...(builtIn ? [{ value: 'wbudowane' as const, label: `Wbudowane (${builtIn})` }] : []),
            { value: 'wszystkie', label: `Wszystkie (${data.rows.length})` }
          ]}
          onChange={(f: ProgramFilter) => usePrograms.setState({ filter: f })}
          data-testid="programs-filter"
        />
        <Months />
        {rows.length > 0 && (
          <span className="ml-auto">
            <SaveList
              name="Programy"
              header={['Nazwa', 'Wydawca', 'Wersja', 'Źródło', 'Folder', 'Rozmiar na dysku (bajty)', 'Ostatnie użycie', 'Skąd wiadomo', 'Stan']}
              rows={() => rows.map((r) => [r.name, r.publisher ?? '', r.version ?? '', SOURCE_LABEL[r.source], r.folder ?? '', r.bytes ?? '', csvDate(r.lastUsed?.at ?? 0), r.lastUsed ? SOURCE_NAME[r.lastUsed.source] : '', STATE_LABEL[r.state]])}
            />
          </span>
        )}
      </div>
      <div className="shrink-0 border-b border-line px-5 py-1">
        {filter === 'wbudowane' && <p data-testid="programs-builtin">Te aplikacje są wbudowane w Windowsa: można je odinstalować i pobrać z powrotem ze Sklepu Microsoft.</p>}
        <p className="num" data-testid="unused-total">
          {unused.count
            ? `Nieużywane: ${counted(unused.count, 'program', 'programy', 'programów')}${unused.bytes === null ? '. Ile zajmują na dysku, nie wiadomo.' : `, na dysku ${formatSize(unused.bytes)}.${unused.unknown ? ` Rozmiaru ${unused.unknown} z nich nie wiadomo.` : ''}`}`
            : `Żaden program nie wygląda na nieużywany przez ${monthsWords(data.months)}.`}
        </p>
        <About data={data} />
      </div>
      <Uninstalling />
      <div className="flex min-h-[180px] flex-1 flex-col">
        {rows.length === 0 ? (
          <EmptyState
            why={query.trim() ? `Nic nie pasuje do „${query.trim()}”.` : filter === 'nieuzywane' ? `Żaden program nie wygląda na nieużywany przez ${monthsWords(data.months)}.` : filter === 'gry' ? 'Nie ma gier z bibliotek Steam, Epic i podobnych.' : 'O każdym programie coś wiadomo.'}
            action={{ label: 'Pokaż wszystkie', run: () => usePrograms.setState({ filter: 'wszystkie', query: '' }) }}
            data-testid="programs-empty"
          />
        ) : (
          <VirtualTable
            label="Programy"
            data-testid="programs-table"
            columns={columns}
            total={rows.length}
            rowAt={(i) => rows[i]}
            rowHeight={44}
            selected={at}
            onSelect={(i) => usePrograms.setState({ selected: rows[i]!.id })}
            sort={sort}
            onSort={(key) => usePrograms.setState({ sort: { key: key as ProgramSortKey, desc: sort.key === key ? !sort.desc : key === 'bytes' } })}
            onMenu={(i, point) => setMenu({ at: point, row: rows[i]! })}
          />
        )}
      </div>
      <section ref={bar} className="flex max-h-[45%] min-h-[60px] shrink-0 flex-col justify-center gap-1 overflow-y-auto border-t border-line bg-side px-5 py-1.5" aria-label="Zaznaczony program" data-testid="program-details">
        {row ? <Details row={row} onAsk={(what) => setAsked({ what, row })} /> : <p className="text-muted">Zaznacz program, żeby zobaczyć, skąd te liczby, i co można z nim zrobić.</p>}
      </section>
      {menu && <ContextMenu label={menu.row.name} at={menu.at} onClose={() => setMenu(null)} items={items(menu.row)} />}
      {asked?.what === 'uninstall' && <UninstallDialog program={asked.row} onClose={() => setAsked(null)} />}
      {asked?.what === 'keep' && <KeepDialog program={asked.row} onClose={() => setAsked(null)} />}
    </>
  )
}

export function ProgramsPage() {
  useEffect(() => {
    // The sizes and „Pokaż w Dysku” rest on the scans the disk page holds.
    loadDisk()
    loadPrograms()
  }, [])
  const data = usePrograms((s) => s.data)
  const error = usePrograms((s) => s.error)
  const loading = usePrograms((s) => s.loading)
  return (
    <PageFrame
      title="Programy"
      fill
      actions={
        <>
          {loading && data && <span className="text-[12px] text-muted">Czytam od nowa…</span>}
          <button type="button" className="btn" disabled={loading} onClick={() => void reloadPrograms()}>
            Odśwież
          </button>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {data ? (
          data.rows.length ? (
            <List data={data} />
          ) : (
            <Nothing data={data} />
          )
        ) : error ? (
          <div className="flex flex-col items-start gap-3 px-5 py-4" role="alert" data-testid="programs-error">
            <p className="text-danger">Nie udało się odczytać listy programów. {error}</p>
            <div className="flex gap-2">
              <button type="button" className="btn btn-accent" onClick={() => void reloadPrograms()}>
                Spróbuj ponownie
              </button>
              <button type="button" className="btn" onClick={() => go('settings')}>
                Przejdź do Ustawień
              </button>
            </div>
          </div>
        ) : (
          <p className="px-5 py-4 text-muted">Czytam listę programów i ślady ich używania…</p>
        )}
      </div>
      <FinishedDialog />
    </PageFrame>
  )
}
