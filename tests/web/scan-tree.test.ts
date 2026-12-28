/** The folder tree of the disk page: one flat list over folders opened inside each other, filled a page at a time. */
import { describe, expect, it } from 'vitest'
import type { NodeRow, Page } from '@shared/api'
import { TreeModel } from '../../src/renderer/features/scan/treeModel'

const node = (id: number, dir = false, alloc = 0): NodeRow => ({ id, name: `n${id}`, path: `C:\\n${id}`, dir, alloc, size: alloc, files: dir ? 0 : 1, mtime: 0, atime: 0, flags: dir ? 1 : 0, kind: 'inne', otherNames: 0, note: null, keep: false, inBin: false, gone: false })

/** A made-up disk: folder → its children in the order the engine gives them. */
function disk(children: Record<number, NodeRow[]>) {
  const asked: Array<[number, number, number]> = []
  const read = async (folder: number, offset: number, limit: number): Promise<Page<NodeRow>> => {
    asked.push([folder, offset, limit])
    const all = children[folder] ?? []
    return { rows: all.slice(offset, offset + limit), total: all.length }
  }
  return { read, asked }
}

const settle = () => new Promise((done) => setTimeout(done, 0))
const ids = (m: TreeModel) => Array.from({ length: m.length }, (_, i) => m.rowAt(i)!.row?.id ?? null)
const depths = (m: TreeModel) => Array.from({ length: m.length }, (_, i) => m.rowAt(i)!.depth)

const small = () =>
  disk({
    0: [node(1, true, 50), node(2, true, 30), node(3, false, 5)],
    1: [node(4, true, 40), node(5, false, 10)],
    2: [node(7, false, 30)],
    4: [node(6, false, 40)]
  })

describe('drzewo folderów jako jedna lista', () => {
  it('pokazuje to, co w korzeniu, a otwarty folder wstawia swoje pod siebie', async () => {
    const m = new TreeModel(small().read)
    expect(m.length).toBe(1) // the row „wczytuję”
    m.ensure(0, 1)
    await settle()
    expect(ids(m)).toEqual([1, 2, 3])
    m.open(1)
    await settle()
    expect(ids(m)).toEqual([1, 2, 7, 3])
    m.open(0)
    await settle()
    expect(ids(m)).toEqual([1, 4, 5, 2, 7, 3])
    m.open(1)
    await settle()
    expect(ids(m)).toEqual([1, 4, 6, 5, 2, 7, 3])
    expect(depths(m)).toEqual([0, 1, 2, 1, 0, 1, 0])
    expect(m.rowAt(0)!.open).toBe(true)
    expect(m.rowAt(3)!.open).toBe(false)
  })

  it('zamknięcie chowa też to, co otwarte niżej, a ponowne otwarcie to pokazuje', async () => {
    const m = new TreeModel(small().read)
    m.ensure(0, 1)
    await settle()
    m.open(0)
    await settle()
    m.open(1)
    await settle()
    m.close(0)
    expect(ids(m)).toEqual([1, 2, 3])
    m.open(0)
    await settle()
    expect(ids(m)).toEqual([1, 4, 6, 5, 2, 3])
  })

  it('zna miejsce pozycji na liście i wiersz jej folderu', async () => {
    const m = new TreeModel(small().read)
    m.ensure(0, 1)
    await settle()
    m.open(0)
    await settle()
    m.open(1)
    await settle()
    expect(m.indexOf(1)).toBe(0)
    expect(m.indexOf(6)).toBe(2)
    expect(m.indexOf(5)).toBe(3)
    expect(m.indexOf(3)).toBe(5)
    expect(m.indexOf(99)).toBe(-1)
    expect(m.parentIndex(2)).toBe(1)
    expect(m.parentIndex(3)).toBe(0)
    expect(m.parentIndex(0)).toBe(-1)
  })

  it('w folderze z 50 tysiącami pozycji pobiera tylko strony, które widać', async () => {
    const many = Array.from({ length: 50_000 }, (_, i) => node(i + 10))
    const d = disk({ 0: [node(1, true, 100), node(2)], 1: many })
    const m = new TreeModel(d.read)
    m.ensure(0, 2)
    await settle()
    m.open(0)
    await settle()
    expect(m.length).toBe(50_002)
    d.asked.length = 0
    m.ensure(30_000, 30_030)
    m.ensure(30_000, 30_030)
    await settle()
    // Flat rows 30 000…30 029 are the folder's 29 999…30 028: two pages, each asked for once.
    expect(d.asked).toEqual([
      [1, 29_500, 500],
      [1, 30_000, 500]
    ])
    expect(m.rowAt(30_000)!.row?.id).toBe(29_999 + 10)
    // The row after the big folder is the second one of the disk, far below.
    m.ensure(50_000, 50_002)
    await settle()
    expect(m.rowAt(50_001)!.row?.id).toBe(2)
    for (const [, , limit] of d.asked) expect(limit).toBeLessThanOrEqual(500)
  })

  it('pokazuje pozycję leżącą głęboko: otwiera jej foldery, także gdy jest na dalszej stronie', async () => {
    const many = Array.from({ length: 1200 }, (_, i) => node(i + 100, i === 1100))
    const d = disk({ 0: [node(1, true), node(2)], 1: many, 1200: [node(5000)] })
    const m = new TreeModel(d.read)
    const at = await m.reveal([node(0, true), node(1, true), node(1200, true), node(5000)])
    expect(at).toBe(m.indexOf(5000))
    expect(at).toBe(1 + 1100 + 1)
    expect(m.rowAt(at)!.depth).toBe(2)
  })

  it('o pozycji, której nie ma, mówi −1 i nie pyta bez końca', async () => {
    const d = small()
    const m = new TreeModel(d.read)
    expect(await m.reveal([node(0, true), node(1, true), node(77)])).toBe(-1)
    expect(d.asked.length).toBeLessThan(5)
  })

  it('po zmianie oznaczeń pobiera wiersze od nowa, a otwarte foldery zostają', async () => {
    let keep = false
    const d = small()
    const m = new TreeModel(async (folder, offset, limit) => {
      const page = await d.read(folder, offset, limit)
      return { ...page, rows: page.rows.map((r) => ({ ...r, keep })) }
    })
    m.ensure(0, 1)
    await settle()
    m.open(0)
    await settle()
    keep = true
    m.refresh()
    // The old rows stay on view until the new ones are here.
    expect(ids(m)).toEqual([1, 4, 5, 2, 3])
    m.ensure(0, 5)
    await settle()
    expect(Array.from({ length: m.length }, (_, i) => m.rowAt(i)!.row!.keep)).toEqual([true, true, true, true, true])
  })

  it('niepowodzenie odczytu jest powiedziane, nie zgadywane', async () => {
    const m = new TreeModel(async () => {
      throw new Error("Error invoking remote method 'rs:scan.children': Error: Plik wyniku skanu jest uszkodzony.")
    })
    m.ensure(0, 1)
    await settle()
    expect(m.error).toBe('Plik wyniku skanu jest uszkodzony.')
  })

  it('wie, które foldery są otwarte, od góry w dół (do przeniesienia na inne sortowanie)', async () => {
    const m = new TreeModel(small().read)
    m.ensure(0, 1)
    await settle()
    m.open(1)
    m.open(0)
    await settle()
    m.open(1)
    await settle()
    expect(m.openFolders()).toEqual([1, 2, 4])
  })
})
