/**
 * The folders from the largest, opened inside one another in one list. Below the disk's folders stand the rows that are
 * not files, so the column adds up to Windows' number.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { NodeRow, ScanOverview, SortKey, SpecialRow } from '@shared/api'
import { formatDate, formatExactBytes, formatNumber, shortPath, shownName } from '@shared/format'
import { Size } from '../../../components/Size'
import { F } from '@shared/scanFormat'
import { cx } from '../../../components/ui'
import { VirtualTable, type Column } from '../../../components/VirtualTable'
import { toastError } from '../../../store/toasts'
import { LoadError } from '../LoadError'
import { KindOfRow, Marks, Share, sizeOf } from '../parts'
import { wholeRange } from '../../../lib/pagedRows'
import { revealInExplorer, select, tableMarks, useDisk } from '../store'
import { TreeModel, type TreeRow } from '../treeModel'

/** Kept over a change of view or page, so the folders stay open; one per scan. */
const models = new Map<string, { sort: string; rev: number; model: TreeModel }>()
const KEEP_MODELS = 4
/** The last jump from another view that the list has already made. */
let shownJump = 0

function modelFor(scanId: string, sort: { key: SortKey; desc: boolean }, rev: number): TreeModel {
  const key = `${sort.key} ${sort.desc}`
  let entry = models.get(scanId)
  if (!entry || entry.sort !== key) {
    const old = entry?.model
    const model = new TreeModel((node, offset, limit) => window.rs.scan.children(scanId, node, { sort: sort.key, desc: sort.desc, offset, limit }))
    entry = { sort: key, rev, model }
    models.delete(scanId)
    models.set(scanId, entry)
    for (const id of models.keys()) {
      if (models.size <= KEEP_MODELS) break
      models.delete(id)
    }
    // Another order: the folders that were open are opened again where they now stand.
    if (old)
      void (async () => {
        for (const folder of old.openFolders()) {
          const at = await model.reveal(await window.rs.scan.trail(scanId, folder))
          if (at >= 0) model.open(at)
        }
      })().catch(toastError)
  } else if (entry.rev !== rev) {
    entry.rev = rev
    entry.model.refresh()
  }
  return entry.model
}

type Line = ({ kind: 'node' } & TreeRow) | { kind: 'special'; special: SpecialRow }

const closed = (row: NodeRow): boolean => (row.flags & (F.SURROGATE | F.DENIED)) !== 0
const expandable = (row: NodeRow | undefined): row is NodeRow => !!row && row.dir && !closed(row)

export function FoldersView({ overview }: { overview: ScanOverview }) {
  const scanId = overview.id
  const sort = useDisk((s) => s.sort)
  const rev = useDisk((s) => s.rev)
  const selected = useDisk((s) => s.selected)
  const jump = useDisk((s) => s.show)
  const marked = useDisk((s) => s.marked)
  const model = useMemo(() => modelFor(scanId, sort, rev), [scanId, sort, rev])
  const version = useSyncExternalStore(model.subscribe, () => model.version)
  const [waiting, setWaiting] = useState<number | null>(null)

  const length = model.length
  const total = length + overview.special.length
  const lineAt = (i: number): Line | undefined => {
    if (i < length) {
      const row = model.rowAt(i)
      return row && { kind: 'node', ...row }
    }
    const special = overview.special[i - length]
    return special && { kind: 'special', special }
  }

  let at = -1
  if (selected && 'node' in selected) at = model.indexOf(selected.node)
  else if (selected && 'special' in selected) {
    const k = overview.special.findIndex((s) => s.id === selected.special)
    at = k < 0 ? -1 : length + k
  } else if (selected && 'at' in selected) at = selected.at

  useEffect(() => model.ensure(0, 1), [model, version])
  // A row chosen while it was on its way takes its place once it is here.
  useEffect(() => {
    if (!selected || !('at' in selected)) return
    const row = model.rowAt(selected.at)?.row
    if (row) select({ node: row.id })
  }, [version, selected])
  // A jump from another view: the folders above the place are opened.
  useEffect(() => {
    if (jump === shownJump || !selected || !('node' in selected) || model.indexOf(selected.node) >= 0 || waiting === selected.node) return
    const node = selected.node
    setWaiting(node)
    void window.rs.scan
      .trail(scanId, node)
      .then((trail) => model.reveal(trail))
      .catch(toastError)
  }, [jump, model, selected])

  const onRange = useCallback((first: number, last: number) => model.ensure(first, last), [model, version])

  const choose = (i: number) => {
    const line = lineAt(i)
    if (!line) return
    if (line.kind === 'special') select({ special: line.special.id })
    else select(line.row ? { node: line.row.id } : { at: i })
  }
  const toggle = (i: number) => {
    const line = lineAt(i)
    if (line?.kind !== 'node' || !expandable(line.row)) return
    if (line.open) model.close(i)
    else model.open(i)
  }
  const whole = (line: Extract<Line, { kind: 'node' }>): number => line.parent?.alloc ?? overview.balance.usedByWindows

  const columns: Column<Line>[] = [
    {
      id: 'name',
      header: 'Nazwa',
      width: 'minmax(0,1fr)',
      sortKey: 'name',
      cell: (line, i) => {
        if (line.kind === 'special')
          return (
            <span className="flex min-w-0 items-baseline gap-2 pl-5" title={line.special.note}>
              <span className="shrink-0">{line.special.name}</span>
              <span className="min-w-0 truncate text-[12px] text-muted">{line.special.note}</span>
            </span>
          )
        const row = line.row
        if (!row) return <span className="text-muted" style={{ paddingLeft: line.depth * 16 + 20 }}>Wczytuję…</span>
        return (
          <span className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: line.depth * 16 }} title={row.note ? `${shortPath(row.path)}\n${row.note}` : shortPath(row.path)}>
            {expandable(row) ? (
              <button
                type="button"
                tabIndex={-1}
                className="flex h-5 w-4 shrink-0 items-center justify-center text-muted hover:text-fg"
                aria-label={`${line.open ? 'Zwiń' : 'Rozwiń'} ${row.name}`}
                onClick={(e) => {
                  e.stopPropagation()
                  select({ node: row.id })
                  toggle(i)
                }}
                onDoubleClick={(e) => e.stopPropagation()}
                data-testid="tree-toggle"
              >
                <svg viewBox="0 0 8 8" width="8" height="8" aria-hidden="true" className={cx(line.open && 'rotate-90')}>
                  <path d="M2 1l4 3-4 3z" fill="currentColor" />
                </svg>
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}
            <KindOfRow dir={row.dir} />
            {/* The name stays whole as long as it fits the column; the marks give way first. */}
            <span className="max-w-full shrink-0 truncate" data-testid="row-name" title={row.name}>
              {shownName(row.name)}
            </span>
            <Marks row={row} />
          </span>
        )
      }
    },
    {
      id: 'share',
      header: 'Udział',
      width: '132px',
      cell: (line) => (line.kind === 'special' ? <Share part={line.special.bytes} whole={overview.balance.usedByWindows} /> : line.row ? <Share part={line.row.alloc} whole={whole(line)} /> : null)
    },
    {
      id: 'alloc',
      header: 'Rozmiar',
      width: '96px',
      align: 'right',
      sortKey: 'alloc',
      cell: (line) => {
        if (line.kind === 'special') return <Size bytes={line.special.bytes} data-testid="row-size" />
        return line.row ? (
          <span title={formatExactBytes(line.row.alloc)} data-testid="row-size">
            {sizeOf(line.row)}
          </span>
        ) : null
      }
    },
    { id: 'files', header: 'Pliki', width: '80px', align: 'right', sortKey: 'files', cell: (line) => (line.kind === 'node' && line.row?.dir ? formatNumber(line.row.files) : '') },
    { id: 'mtime', header: 'Zmieniony', width: '112px', align: 'right', sortKey: 'mtime', cell: (line) => (line.kind === 'node' && line.row ? formatDate(line.row.mtime) : '') }
  ]

  if (model.error) return <LoadError>{model.error}</LoadError>
  return (
    <VirtualTable
      label="Foldery od największych"
      data-testid="folders-table"
      columns={columns}
      total={total}
      rowAt={lineAt}
      onRange={onRange}
      selected={at}
      onSelect={choose}
      showKey={jump > shownJump ? jump : undefined}
      onShown={() => {
        shownJump = jump
        setWaiting(null)
      }}
      initialScroll={useDisk.getState().scroll.folders}
      onScrollTop={(top) => void (useDisk.getState().scroll.folders = top)}
      rowAria={(i) => {
        const line = lineAt(i)
        return line?.kind === 'node' ? { level: line.depth + 1, expanded: expandable(line.row) ? line.open : undefined } : { level: 1 }
      }}
      marks={tableMarks(
        marked,
        (i) => {
          const line = lineAt(i)
          return line?.kind === 'node' ? line.row : undefined
        },
        at,
        (first, last) => wholeRange(model, first, Math.min(last, length), (i) => i >= model.length || model.rowAt(i)?.row !== undefined)
      )}
      sort={sort}
      onSort={(key) => useDisk.setState({ sort: { key: key as SortKey, desc: sort.key === key ? !sort.desc : key !== 'name' }, selected: null, scroll: {}, marked: [] })}
      onActivate={(i) => {
        const line = lineAt(i)
        if (line?.kind !== 'node' || !line.row) return
        if (line.row.dir) toggle(i)
        else void revealInExplorer(scanId, line.row.id)
      }}
      onKey={(e, i, move) => {
        const line = lineAt(i)
        if (line?.kind !== 'node') return
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          if (!expandable(line.row)) return
          if (!line.open) model.open(i)
          else if (model.rowAt(i + 1)?.depth === line.depth + 1) move(i + 1)
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault()
          if (line.open) model.close(i)
          else if (model.parentIndex(i) >= 0) move(model.parentIndex(i))
        }
      }}
      onMenu={(i, point) => {
        const line = lineAt(i)
        if (line?.kind === 'node' && line.row) useDisk.setState({ menu: { at: point, row: line.row, path: line.row.path, scanId } })
      }}
    />
  )
}
