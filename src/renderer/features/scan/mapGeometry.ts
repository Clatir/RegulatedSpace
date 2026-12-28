/** Geometry of the map's tiles: what is under the pointer and where the arrows lead. The layout itself is the engine's. */
import type { MapTile } from '@shared/api'

export type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'

const holds = (t: MapTile, x: number, y: number): boolean => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h

function deepest(tiles: ReadonlyArray<MapTile>, x: number, y: number, take: (t: MapTile) => boolean): number {
  let best = -1
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]!
    if (take(t) && holds(t, x, y) && (best < 0 || t.depth > tiles[best]!.depth)) best = i
  }
  return best
}

/** The index of the tile under the point, −1 = none. */
export const tileAt = (tiles: ReadonlyArray<MapTile>, x: number, y: number): number => deepest(tiles, x, y, () => true)

/** The index of the deepest folder under the point, −1 = none. */
export const folderAt = (tiles: ReadonlyArray<MapTile>, x: number, y: number): number => deepest(tiles, x, y, (t) => t.dir && t.id >= 0)

/** The folders drawn with something inside them. */
export function openFolders(tiles: ReadonlyArray<MapTile>): Set<number> {
  const folders = new Map<number, number[]>()
  tiles.forEach((t, i) => {
    if (!t.dir || t.id < 0) return
    const list = folders.get(t.depth)
    if (list) list.push(i)
    else folders.set(t.depth, [i])
  })
  const out = new Set<number>()
  for (const t of tiles) {
    if (t.depth === 0) continue
    const x = t.x + t.w / 2
    const y = t.y + t.h / 2
    const up = folders.get(t.depth - 1)?.find((i) => holds(tiles[i]!, x, y))
    if (up !== undefined) out.add(up)
  }
  return out
}

/** The nearest tile of the same depth in the arrow's direction; the chosen one itself when there is none. */
export function neighbour(tiles: ReadonlyArray<MapTile>, from: number, key: ArrowKey): number {
  const f = tiles[from]
  if (!f) return tiles.length ? 0 : -1
  const across = key === 'ArrowLeft' || key === 'ArrowRight'
  const forward = key === 'ArrowRight' || key === 'ArrowDown'
  const span = (t: MapTile) => (across ? { at: t.x, len: t.w, side: t.y, width: t.h } : { at: t.y, len: t.h, side: t.x, width: t.w })
  const a = span(f)
  let best = from
  let score = Infinity
  tiles.forEach((t, i) => {
    if (i === from || t.depth !== f.depth) return
    const b = span(t)
    const gap = forward ? b.at - (a.at + a.len) : a.at - (b.at + b.len)
    if (gap < -0.5) return
    const apart = Math.max(a.side - (b.side + b.width), b.side - (a.side + a.width))
    const s = Math.max(0, gap) + (apart < -0.5 ? 0 : 2 * (Math.max(0, apart) + 1))
    if (s < score - 0.5) {
      score = s
      best = i
    }
  })
  return best
}

/** A long path above the map keeps the disk and the last folders and hides the middle. */
export function crumbsAbove<T>(trail: ReadonlyArray<T>): { head: T[]; hidden: T[]; tail: T[] } {
  if (trail.length <= 4) return { head: [...trail], hidden: [], tail: [] }
  return { head: trail.slice(0, 1), hidden: trail.slice(1, -2), tail: trail.slice(-2) }
}
