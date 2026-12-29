/** The map of rectangles: the area of a tile is its size on the disk, the colour its kind. */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import type { KindRow, MapTile, ScanOverview } from '@shared/api'
import { formatSize, shortPath, shownName } from '@shared/format'
import { Size } from '../../../components/Size'
import { ContextMenu, isMenuKey, menuPoint, type Point } from '../../../components/ContextMenu'
import { cx } from '../../../components/ui'
import { errorText } from '../../../lib/errors'
import { toastError } from '../../../store/toasts'
import { drawMap, tileLabel } from '../drawMap'
import { LoadError } from '../LoadError'
import { crumbsAbove, folderAt, neighbour, openFolders, tileAt, type ArrowKey } from '../mapGeometry'
import { kindGroup, Swatch, type KindGroup } from '../parts'
import { openMenu, select, useDisk } from '../store'
import { useAsked } from '../useAsked'

const LEGEND: Record<KindGroup, string> = {
  gry: 'Gry',
  filmy: 'Filmy, nagrania, muzyka',
  zdjecia: 'Zdjęcia i grafika',
  programy: 'Programy',
  system: 'Windows i system',
  dokumenty: 'Dokumenty',
  kod: 'Kod i projekty',
  archiwa: 'Archiwa i instalatory',
  maszyny: 'Maszyny wirtualne',
  kosz: 'Kosz i kwarantanna',
  inne: 'Inne i mieszane'
}

interface Drawn {
  key: string
  width: number
  height: number
  tiles: MapTile[]
}

function useSize(el: React.RefObject<HTMLDivElement | null>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const box = el.current!
    let timer: ReturnType<typeof setTimeout> | undefined
    const measure = () => setSize({ w: Math.floor(box.clientWidth), h: Math.floor(box.clientHeight) })
    measure()
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(measure, 80)
    })
    observer.observe(box)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [])
  return size
}

/** The screen's scale: a window moved to another screen is drawn anew, sharp. */
function useRatio(): number {
  const [ratio, setRatio] = useState(() => window.devicePixelRatio || 1)
  useEffect(() => {
    const query = window.matchMedia(`(resolution: ${ratio}dppx)`)
    const change = () => setRatio(window.devicePixelRatio || 1)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [ratio])
  return ratio
}

export function MapView({ overview, kinds }: { overview: ScanOverview; kinds: KindRow[] }) {
  const scanId = overview.id
  const folder = useDisk((s) => s.mapNode)
  const rev = useDisk((s) => s.rev)
  const selected = useDisk((s) => s.selected)
  const jump = useDisk((s) => s.show)
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const size = useSize(box)
  const ratio = useRatio()
  const [drawn, setDrawn] = useState<Drawn | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hover, setHover] = useState<{ tile: number; at: Point } | null>(null)
  const [hidden, setHidden] = useState<Point | null>(null)

  const key = `${scanId} ${folder} ${rev}`
  useEffect(() => {
    if (size.w < 40 || size.h < 40) return
    let gone = false
    window.rs.scan.map(scanId, folder, size.w, size.h).then(
      (tiles) => !gone && (setError(null), setDrawn({ key, width: size.w, height: size.h, tiles })),
      (e: unknown) => !gone && setError(errorText(e))
    )
    return () => void (gone = true)
  }, [key, size.w, size.h])

  const current = drawn?.key === key ? drawn : null
  const tiles = current?.tiles ?? []
  const open = openFolders(tiles)
  const at = !selected ? -1 : 'node' in selected ? tiles.findIndex((t) => t.id === selected.node) : 'small' in selected && tiles[selected.small]?.id === -1 ? selected.small : -1

  useEffect(() => {
    if (!current || !canvas.current) return
    drawMap(canvas.current, current.width, current.height, ratio, { tiles, open, selected: at, hover: hover?.tile ?? -1 })
  }, [current, ratio, at, hover?.tile])
  // The names are drawn again once the face is loaded.
  useEffect(() => {
    void document.fonts.ready.then(() => current && canvas.current && drawMap(canvas.current, current.width, current.height, ratio, { tiles, open, selected: at, hover: -1 }))
  }, [current])
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
  }, [jump])

  const trail = useAsked(`trail ${scanId} ${folder}`, rev, () => window.rs.scan.trail(scanId, folder)).data ?? []
  const crumbs = crumbsAbove(trail)

  const choose = (i: number) => {
    const tile = tiles[i]
    if (!tile) return select(null)
    select(tile.id < 0 ? { small: i, bytes: tile.alloc } : { node: tile.id })
  }
  const enter = (node: number) => {
    if (node === folder) return
    setHover(null)
    useDisk.setState({ mapNode: node, selected: null })
  }
  const up = () => {
    const parent = trail.at(-2)
    if (!parent) return
    // The folder just left stays chosen, so the way back in is one key.
    useDisk.setState({ mapNode: parent.id, selected: { node: folder } })
  }
  const point = (e: MouseEvent): Point => {
    const r = canvas.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const menuFor = (i: number, where: Point) => {
    const tile = tiles[i]
    if (!tile || tile.id < 0) return
    choose(i)
    setHover(null)
    openMenu(scanId, tile.id, where).catch(toastError)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (isMenuKey(e)) {
      const tile = tiles[at]
      if (!tile) return
      e.preventDefault()
      const r = canvas.current!.getBoundingClientRect()
      return menuFor(at, { x: r.left + tile.x + 8, y: r.top + tile.y + Math.min(tile.h, 24) })
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      setHover(null)
      return choose(neighbour(tiles, at, e.key as ArrowKey))
    }
    if (e.key === 'Enter' && tiles[at]?.dir && tiles[at].id >= 0) {
      e.preventDefault()
      return enter(tiles[at].id)
    }
    if (e.key === 'Backspace') {
      e.preventDefault()
      up()
    }
  }

  const tip = hover && tiles[hover.tile]
  const present = new Set(tiles.filter((t) => t.id >= 0).map((t) => kindGroup(t.kind)))
  const legend = [...new Set(kinds.map((k) => kindGroup(k.kind)))].filter((g) => present.has(g))
  const chosen = tiles[at]

  return (
    <>
      <nav aria-label="Ścieżka na mapie" className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line px-5 py-1" data-testid="map-trail">
        {[...crumbs.head, ...(crumbs.hidden.length ? [null] : []), ...crumbs.tail].map((row, i, all) => (
          <span key={row?.id ?? 'hidden'} className="flex min-w-0 items-center gap-1">
            {i > 0 && (
              <span aria-hidden="true" className="text-muted">
                ›
              </span>
            )}
            {row ? (
              <button
                type="button"
                className={cx('max-w-[260px] truncate rounded px-1.5 py-0.5', i === all.length - 1 ? 'font-medium' : 'text-muted hover:bg-hover hover:text-fg')}
                aria-current={i === all.length - 1 ? 'location' : undefined}
                title={shortPath(row.path)}
                onClick={() => enter(row.id)}
              >
                {shownName(row.name)}
              </button>
            ) : (
              <button type="button" className="rounded px-1.5 py-0.5 text-muted hover:bg-hover hover:text-fg" aria-label="Pozostałe foldery ścieżki" onClick={(e) => setHidden(menuPoint(null, e.currentTarget))}>
                …
              </button>
            )}
          </span>
        ))}
        {trail.length > 0 && <Size bytes={trail.at(-1)!.alloc} className="num ml-2 text-[12px] text-muted" />}
        <button type="button" className="btn ml-auto" disabled={folder === 0} onClick={up} data-testid="map-up">
          W górę
        </button>
      </nav>
      <div
        ref={box}
        tabIndex={0}
        role="application"
        aria-label={`Mapa folderu ${trail.at(-1)?.path ?? ''}. Strzałki wybierają prostokąt, Enter wchodzi do folderu, Backspace wraca.`}
        className="relative mx-5 mt-2 min-h-[160px] flex-1 outline-offset-2"
        onKeyDown={onKeyDown}
        data-testid="map"
      >
        {error ? (
          <LoadError>{error}</LoadError>
        ) : (
          <canvas
            ref={canvas}
            className="absolute top-0 left-0"
            style={{ width: current?.width ?? size.w, height: current?.height ?? size.h }}
            data-testid="map-canvas"
            data-tiles={tiles.length}
            onPointerMove={(e) => {
              const p = point(e)
              const tile = tileAt(tiles, p.x, p.y)
              setHover(tile < 0 ? null : { tile, at: p })
            }}
            onPointerLeave={() => setHover(null)}
            onClick={(e) => {
              const p = point(e)
              choose(tileAt(tiles, p.x, p.y))
              box.current?.focus({ preventScroll: true })
            }}
            onDoubleClick={(e) => {
              const p = point(e)
              const into = tiles[folderAt(tiles, p.x, p.y)]
              if (into) enter(into.id)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              const p = point(e)
              menuFor(tileAt(tiles, p.x, p.y), menuPoint(e.nativeEvent, e.currentTarget))
            }}
          />
        )}
        {tip && hover && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-20 max-w-[min(420px,90%)] rounded-lg border border-line-strong bg-panel px-2.5 py-1.5 text-[12px]"
            style={{
              ...(hover.at.x > size.w / 2 ? { right: size.w - hover.at.x + 12 } : { left: hover.at.x + 12 }),
              ...(hover.at.y > size.h / 2 ? { bottom: size.h - hover.at.y + 12 } : { top: hover.at.y + 16 })
            }}
            data-testid="map-tip"
          >
            <div className="font-medium break-all">{tip.id < 0 ? `Mniejsze rzeczy, razem ${formatSize(tip.alloc)}` : shortPath(tip.path)}</div>
            {tip.id >= 0 && (
              <div className="num text-muted">
                {formatSize(tip.alloc)} · {kinds.find((k) => k.kind === tip.kind)?.name}
              </div>
            )}
          </div>
        )}
        <span className="sr-only" aria-live="polite">
          {chosen ? `${chosen.id < 0 ? tileLabel(chosen) : chosen.path}, ${formatSize(chosen.alloc)}` : ''}
        </span>
      </div>
      <ul className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-0.5 px-5 py-1.5 text-[12px] text-muted" aria-label="Kolory na mapie" data-testid="map-legend">
        {legend.map((group) => (
          <li key={group} className="flex items-center gap-1.5">
            <Swatch kind={group} />
            {LEGEND[group]}
          </li>
        ))}
      </ul>
      {hidden && <ContextMenu label="Foldery ścieżki" at={hidden} onClose={() => setHidden(null)} items={crumbs.hidden.map((row) => ({ label: row.path, onPick: () => enter(row.id) }))} />}
    </>
  )
}
