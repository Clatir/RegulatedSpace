/** The chosen place in full: its whole path, sizes, marks and what can be done with it. */
import type { NodeRow, ScanOverview } from '@shared/api'
import { categoryOf } from '@shared/catalog'
import { cleanedIn } from '@shared/catalog/places'
import { counted, formatDate, shownName, formatSize } from '@shared/format'
import { diskKey } from '@shared/scanFormat'
import { Size } from '../../components/Size'
import { menuPoint } from '../../components/ContextMenu'
import { useToastLift } from '../../lib/useToastLift'
import { isCloud, moveReason } from '../move/rules'
import { askMove } from '../move/store'
import { useCrowdCategories } from '../clean/crowds'
import { showCategory } from '../clean/store'
import { useOwner } from '../programs/owners'
import { uninstallHere, usePrograms } from '../programs/store'
import { uninstallBlock } from '../programs/words'
import { ownerOn } from './disks'
import { keepLabel, revealLabel } from './itemMenu'
import { flagWords, warningFor } from './words'
import { blockReason, outermost, removalTotals } from './removal'
import { askRemoval, askRemovalOf, copyPath, revealInExplorer, setKeep, useDisk } from './store'
import { useAsked } from './useAsked'
import { sizeOf } from './parts'

const BOX = 'flex min-h-[60px] shrink-0 flex-col justify-center gap-1 border-t border-line bg-side px-5 py-1.5'

function Node({ scanId, row, lastAccess, volume, move }: { scanId: string; row: NodeRow; lastAccess: boolean; volume: ScanOverview['volume']; move?: boolean }) {
  const warning = warningFor(row)
  const blocked = blockReason(row, volume)
  const cannotMove = move && !isCloud(row) ? moveReason(row, volume) : null
  const owner = ownerOn(volume, useOwner(row.path))
  const running = usePrograms((s) => s.uninstalling)
  const crowds = useDisk((s) => s.view === 'crowds')
  const crowd = useCrowdCategories(crowds ? scanId : null).get(row.id)
  // An old scan may be of a disk that is not here: the cleaning has nothing about it.
  const here = useDisk((s) => s.volumes?.some((v) => v.letter !== null && diskKey(v) === diskKey(volume)) ?? false)
  const place = !here || row.keep || row.inBin || row.gone ? null : cleanedIn(row.path, volume)
  const category = crowd ?? (place ? categoryOf(place) : undefined)
  // Several programs in one folder are told apart in the menu.
  const program = owner?.programs.length === 1 ? owner.programs[0]! : null
  const cannotUninstall = program && uninstallBlock(program, running)
  const length = sizeOf({ ...row, alloc: row.size })
  const facts = [
    `na dysku ${sizeOf(row)}`,
    // „Rozmiar” is everywhere the place on the disk; this is the other number, so it has another name.
    length === sizeOf(row) ? null : `${row.dir ? 'długość plików' : 'długość pliku'} ${length}`,
    row.dir ? counted(row.files, 'plik', 'pliki', 'plików') : null,
    `zmieniony ${formatDate(row.mtime)}`,
    lastAccess && !row.dir ? `otwarty ${formatDate(row.atime)}` : null,
    ...flagWords(row),
    owner && `${owner.how === 'wokol' ? 'w środku ' : ''}${owner.programs.length > 1 ? 'programy' : 'program'}: ${owner.programs.map((p) => shownName(p.name)).join(', ')}`
  ].filter(Boolean)
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <div className="min-w-[272px] flex-1">
        <div className="selectable max-h-[4.5em] overflow-y-auto font-medium break-all" data-testid="detail-path">
          {shownName(row.path)}
        </div>
        <div className="num text-[12px] text-muted" title={owner?.why} data-testid="detail-facts">
          {facts.join(' · ')}
        </div>
        {[row.note, warning].filter(Boolean).map((text) => (
          <div key={text} className="text-[12px] text-muted" data-testid="detail-note">
            {text}
          </div>
        ))}
      </div>
      {/* The reason stands under the buttons, not under the facts: the bar keeps its height and the table its rows. */}
      <div className="flex max-w-[480px] flex-col items-end gap-0.5">
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn" onClick={() => void revealInExplorer(scanId, row.id)} data-testid="detail-reveal">
            {revealLabel(row)}
          </button>
          {move && !isCloud(row) ? (
            <button type="button" className="btn" disabled={cannotMove !== null} aria-describedby={cannotMove ? 'detail-stays' : undefined} onClick={() => askMove(scanId, row)} data-testid="detail-move">
              Przenieś…
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => copyPath(row.path)}>
              Kopiuj ścieżkę
            </button>
          )}
          {row.id !== 0 && (
            <button type="button" className="btn" onClick={() => void setKeep(scanId, row, !row.keep)} data-testid="detail-keep">
              {keepLabel(row)}
            </button>
          )}
          <button type="button" className="btn" disabled={blocked !== null} aria-describedby={blocked ? 'detail-block' : undefined} onClick={() => askRemovalOf([row])} data-testid="detail-remove">
            Usuń…
          </button>
          {category && (
            <button type="button" className="btn" title={`Otworzy kategorię „${category.name}” na ekranie „Czyszczenie”.`} onClick={() => showCategory(category.id)} data-testid="detail-clean">
              Wyczyść…
            </button>
          )}
          {program && (
            <button type="button" className="btn" disabled={cannotUninstall !== null} title={cannotUninstall ?? `Uruchomi deinstalator programu „${program.name}”.`} onClick={() => uninstallHere(program)} data-testid="detail-uninstall">
              Odinstaluj
            </button>
          )}
          <button
            type="button"
            className="btn"
            aria-haspopup="menu"
            onClick={(e) => useDisk.setState({ menu: { at: menuPoint(null, e.currentTarget), row, path: row.path, scanId } })}
            data-testid="detail-more"
          >
            Więcej
          </button>
        </div>
        {cannotMove && (
          <div id="detail-stays" className="text-right text-[12px] leading-snug text-muted" data-testid="detail-stays">
            Nie można przenieść. {cannotMove}
          </div>
        )}
        {blocked && (
          <div id="detail-block" className="text-right text-[12px] leading-snug text-muted" data-testid="detail-block">
            Nie można usunąć. {blocked}
          </div>
        )}
      </div>
    </div>
  )
}

/** Several places marked together: their sum and what to do with them. */
function Marked({ rows, volume }: { rows: NodeRow[]; volume: ScanOverview['volume'] }) {
  const once = outermost(rows)
  const sum = removalTotals(once)
  const blocked = once.filter((r) => blockReason(r, volume)).length
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <div className="min-w-[320px] flex-1">
        <div className="num font-medium" data-testid="marked-sum">
          Zaznaczone: {counted(rows.length, 'pozycja', 'pozycje', 'pozycji')} · na dysku {formatSize(sum.bytes)} · {counted(sum.files, 'plik', 'pliki', 'plików')}
        </div>
        <div className="text-[12px] text-muted">
          {[once.length < rows.length && 'Co leży w zaznaczonym folderze, liczy się raz.', blocked > 0 && `Nie da się usunąć ${blocked} z nich: powód będzie w oknie usuwania.`].filter(Boolean).join(' ')}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => useDisk.setState({ marked: [] })}>
          Odznacz
        </button>
        <button type="button" className="btn" onClick={() => void askRemoval()} data-testid="marked-remove">
          Usuń zaznaczone…
        </button>
      </div>
    </div>
  )
}

/**
 * `move`: „Przenieś…” stands where most pages offer the path, which is in the menu too.
 * `several`: the list above can have several rows marked.
 */
export function DetailsBar({ overview, move, several }: { overview: ScanOverview; move?: boolean; several?: boolean }) {
  const marked = useDisk((s) => s.marked)
  const selected = useDisk((s) => s.selected)
  const rev = useDisk((s) => s.rev)
  const node = selected && 'node' in selected ? selected.node : null
  const row = useAsked(node === null ? null : `row ${overview.id} ${node}`, rev, async () => (await window.rs.scan.trail(overview.id, node!)).at(-1)!)

  const bar = useToastLift<HTMLElement>()

  // One line at the smallest window: a taller bar takes a row from the table.
  let body = <p className="text-muted">Zaznacz pozycję, żeby zobaczyć ścieżkę i działania.{several && ' Kilka naraz: Ctrl albo Shift.'}</p>
  if (marked.length > 0) {
    body = <Marked rows={marked} volume={overview.volume} />
  } else if (node !== null) {
    if (row.data) body = <Node scanId={overview.id} row={row.data} lastAccess={overview.lastAccessOn === true} volume={overview.volume} move={move} />
    else body = <p className={row.error ? 'text-danger' : 'text-muted'}>{row.error ?? 'Wczytuję…'}</p>
  } else if (selected && 'special' in selected) {
    const special = overview.special.find((s) => s.id === selected.special)
    if (special)
      body = (
        <div>
          <div className="font-medium">
            {special.name} <Size bytes={special.bytes} className="num ml-2 font-normal" />
          </div>
          <div className="text-[12px] text-muted" data-testid="detail-note">
            {special.note}
          </div>
        </div>
      )
  } else if (selected && 'small' in selected) {
    body = (
      <div>
        <div className="font-medium">
          Mniejsze rzeczy, razem <Size bytes={selected.bytes} className="num" />
        </div>
        <div className="text-[12px] text-muted">Są za małe, żeby narysować je osobno. Wszystkie są na liście w widoku „Foldery”.</div>
      </div>
    )
  } else if (selected && 'gone' in selected) {
    body = (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="min-w-[320px] flex-1">
          <div className="selectable max-h-[4.5em] overflow-y-auto font-medium break-all">{shownName(selected.gone)}</div>
          <div className="text-[12px] text-muted">W nowszym skanie tego miejsca już nie ma.</div>
        </div>
        <button type="button" className="btn" onClick={() => copyPath(selected.gone)}>
          Kopiuj ścieżkę
        </button>
      </div>
    )
  }
  return (
    <section ref={bar} className={BOX} aria-label="Zaznaczona pozycja" data-testid="details">
      {body}
    </section>
  )
}
