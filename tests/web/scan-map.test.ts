/** The map of rectangles: which tile is under the pointer, which one the arrows lead to. */
import { describe, expect, it } from 'vitest'
import type { MapTile } from '@shared/api'
import { crumbsAbove, folderAt, neighbour, openFolders, tileAt } from '../../src/renderer/features/scan/mapGeometry'

const tile = (id: number, x: number, y: number, w: number, h: number, depth = 0, dir = false): MapTile => ({ id, name: `n${id}`, path: `C:\\n${id}`, dir, kind: 'inne', alloc: w * h, depth, x, y, w, h })

/** A folder on the left with two files inside it, two files on the right, the small things below them. */
const map = [tile(1, 0, 0, 60, 100, 0, true), tile(2, 60, 0, 40, 50), tile(3, 60, 50, 40, 30), tile(-1, 60, 80, 40, 20), tile(4, 2, 18, 56, 40, 1), tile(5, 2, 58, 56, 40, 1)]

describe('kafel pod wskaźnikiem', () => {
  it('to najgłębszy, który obejmuje punkt', () => {
    expect(tileAt(map, 10, 30)).toBe(4)
    expect(tileAt(map, 10, 5)).toBe(0) // the header of the folder
    expect(tileAt(map, 80, 10)).toBe(1)
    expect(tileAt(map, 80, 90)).toBe(3)
    expect(tileAt(map, 200, 10)).toBe(-1)
  })

  it('krawędź należy do jednego kafla, nie do dwóch', () => {
    expect(tileAt(map, 60, 0)).toBe(1)
    expect(tileAt(map, 80, 50)).toBe(2)
  })

  it('dwuklik wchodzi w najgłębszy folder pod punktem', () => {
    expect(folderAt(map, 10, 30)).toBe(0)
    expect(folderAt(map, 80, 10)).toBe(-1)
  })

  it('folder narysowany z zawartością jest otwarty, pozostałe wyglądają jak pliki', () => {
    expect([...openFolders(map)]).toEqual([0])
    expect([...openFolders([tile(1, 0, 0, 10, 10, 0, true)])]).toEqual([])
  })
})

describe('strzałki między kaflami tego samego poziomu', () => {
  it('prowadzą do najbliższego w tę stronę', () => {
    expect(neighbour(map, 0, 'ArrowRight')).toBe(1)
    expect(neighbour(map, 1, 'ArrowDown')).toBe(2)
    expect(neighbour(map, 2, 'ArrowDown')).toBe(3)
    expect(neighbour(map, 3, 'ArrowLeft')).toBe(0)
    expect(neighbour(map, 4, 'ArrowDown')).toBe(5)
    expect(neighbour(map, 5, 'ArrowUp')).toBe(4)
  })

  it('na brzegu zostają w miejscu, a bez wyboru zaczynają od największego', () => {
    expect(neighbour(map, 0, 'ArrowLeft')).toBe(0)
    expect(neighbour(map, 4, 'ArrowRight')).toBe(4)
    expect(neighbour(map, -1, 'ArrowRight')).toBe(0)
    expect(neighbour([], -1, 'ArrowRight')).toBe(-1)
  })
})

describe('ścieżka nad mapą', () => {
  it('w długiej ścieżce chowa środek, zostawia dysk i ostatnie foldery', () => {
    expect(crumbsAbove([1, 2, 3])).toEqual({ head: [1, 2, 3], hidden: [], tail: [] })
    expect(crumbsAbove([1, 2, 3, 4, 5, 6])).toEqual({ head: [1], hidden: [2, 3, 4], tail: [5, 6] })
  })
})
