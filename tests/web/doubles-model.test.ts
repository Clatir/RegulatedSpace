import { describe, expect, it } from 'vitest'
import { gainOf, type DoubleFile, type DoubleGroup } from '@shared/doubles'
import { chooseCopies, chosenSum, copiesIn, locked, open, passedOver } from '@renderer/features/doubles/model'

let id = 0
const file = (path: string, o: Partial<DoubleFile> = {}): DoubleFile => ({ id: ++id, scanId: 's', node: id, path, alloc: 10, mtime: 5, ctime: 5, kind: 'inne', keep: false, byHand: null, shared: false, away: false, ...o })
const group = (...files: DoubleFile[]): DoubleGroup => ({ id: files[0]!.id, size: 10, files })

describe('choosing among duplicates', () => {
  it('the last one of a group cannot be chosen', () => {
    const [a, b] = [file('C:\\a'), file('C:\\b')]
    const g = group(a, b, file('C:\\c', { away: true }))
    expect(locked(g, a, new Set())).toBeNull()
    expect(locked(g, b, new Set([a.id]))).toContain('zawsze zostaje')
    expect(locked(g, a, new Set([a.id]))).toBeNull()
  })

  it('one click chooses all but one: the oldest, or the one marked „nie ruszać”', () => {
    const g = group(file('C:\\kopia', { ctime: 9 }), file('C:\\pierwszy', { ctime: 1 }), file('C:\\druga', { ctime: 7 }))
    const names = (ids: number[], from = g): string[] => from.files.filter((f) => ids.includes(f.id)).map((f) => f.path)
    expect(names(chooseCopies([g], 'starszy', 'C:\\'))).toEqual(['C:\\kopia', 'C:\\druga'])
    expect(names(chooseCopies([g], 'nowszy', 'C:\\'))).toEqual(['C:\\pierwszy', 'C:\\druga'])
    const kept = group(file('C:\\x', { ctime: 1 }), file('C:\\y', { ctime: 5, keep: true }))
    expect(names(chooseCopies([kept], 'starszy', 'C:\\'), kept)).toEqual(['C:\\x'])
  })

  it('a copy on another disk may be a backup: neither it nor the only one here is chosen by itself', () => {
    const g = group(file('C:\\a'), file('D:\\kopia\\a'))
    expect(chooseCopies([g], 'starszy', 'C:\\')).toEqual([])
    expect(passedOver([g], 'starszy', 'C:\\')).toEqual({ wlasne: 0, 'obok-programu': 0, 'inny-dysk': 1 })
    // Of a group with nothing here one stays anyway, and one „nie ruszać” is the one that does.
    expect(passedOver([group(file('D:\\a'), file('E:\\a'))], 'starszy', 'C:\\')['inny-dysk']).toBe(1)
    expect(passedOver([group(file('D:\\a'), file('E:\\a'), file('E:\\b', { keep: true }))], 'starszy', 'C:\\')['inny-dysk']).toBe(2)
    const both = group(file('C:\\a', { byHand: 'wlasne' }), file('C:\\b', { byHand: 'wlasne' }), file('D:\\a', { byHand: 'wlasne' }))
    expect(passedOver([both], 'starszy', 'C:\\')).toEqual({ wlasne: 1, 'obok-programu': 0, 'inny-dysk': 1 })
  })

  it('documents, pictures and files next to a program are never chosen in bulk, only by hand', () => {
    const g = group(file('C:\\a.jpg', { byHand: 'wlasne' }), file('C:\\b.jpg', { byHand: 'wlasne' }))
    expect(chooseCopies([g], 'starszy', 'C:\\')).toEqual([])
    expect(locked(g, g.files[1]!, new Set())).toBeNull()
  })

  it('a whole folder of copies is one click also for pictures: one from each group, and the last one of a group never', () => {
    const own = { byHand: 'wlasne' as const }
    const groups = Array.from({ length: 100 }, (_, i) => group(file(`C:\\Zdjecia\\${i}.jpg`, own), file(`C:\\Kopia\\${i}.jpg`, own)))
    expect(chooseCopies(groups, 'starszy', 'C:\\')).toEqual([])
    expect(passedOver(groups, 'starszy', 'C:\\')).toEqual({ wlasne: 100, 'obok-programu': 0, 'inny-dysk': 0 })
    const ids = copiesIn(groups, 'c:\\kopia', new Set(), 'starszy')
    expect(ids).toEqual(groups.map((g) => g.files[1]!.id))
    // The other folder after that has nothing left to give.
    expect(copiesIn(groups, 'C:\\Zdjecia', new Set(ids), 'starszy')).toEqual([])
    // Not the folder below, nor one that only begins alike.
    expect(copiesIn([group(file('C:\\Kopia\\a\\1.jpg'), file('C:\\Kopia dwa\\1.jpg'))], 'C:\\Kopia', new Set(), 'starszy')).toEqual([])
    expect(copiesIn([group(file('C:\\1.jpg'), file('C:\\a\\1.jpg'))], 'C:\\', new Set(), 'starszy')).toHaveLength(1)
  })

  it('of a group that lies whole in the folder one stays, by the same rule, and „nie ruszać” and files next to a program are left out', () => {
    const g = group(file('C:\\K\\nowy', { ctime: 9 }), file('C:\\K\\stary', { ctime: 1 }), file('C:\\K\\sredni', { ctime: 5 }))
    const names = (ids: number[], of: DoubleGroup): string[] => of.files.filter((f) => ids.includes(f.id)).map((f) => f.path.slice(5))
    expect(names(copiesIn([g], 'C:\\K', new Set(), 'starszy'), g)).toEqual(['nowy', 'sredni'])
    expect(names(copiesIn([g], 'C:\\K', new Set([g.files[1]!.id]), 'starszy'), g)).toEqual(['nowy'])
    const held = group(file('C:\\K\\a', { keep: true }), file('C:\\K\\b'), file('C:\\K\\c', { byHand: 'obok-programu' }), file('C:\\K\\d', { away: true }))
    expect(names(copiesIn([held], 'C:\\K', new Set(), 'starszy'), held)).toEqual(['b'])
    const only = group(file('C:\\K\\a', { byHand: 'obok-programu' }), file('C:\\Gra\\a', { byHand: 'obok-programu' }))
    expect(copiesIn([only], 'C:\\K', new Set(), 'starszy')).toEqual([])
  })

  it('what has another name elsewhere is chosen without a promise of space', () => {
    const g = group(file('C:\\a', { shared: true }), file('C:\\b'))
    expect(chosenSum([g], new Set(g.files.map((f) => f.id))).bytes).toBe(10)
  })

  it('the promise is what can really be chosen: with „nie ruszać” all the others, without it all but one', () => {
    const most = (g: DoubleGroup): number => {
      const chosen = new Set<number>()
      for (const f of g.files) if (!locked(g, f, chosen)) chosen.add(f.id)
      return chosenSum([g], chosen).bytes
    }
    for (const g of [
      group(file('C:\\a', { keep: true }), file('C:\\b', { keep: true })),
      group(file('C:\\a', { keep: true }), file('C:\\b', { keep: true }), file('C:\\c')),
      group(file('C:\\a', { keep: true }), file('C:\\b'), file('C:\\c', { shared: true })),
      group(file('C:\\a'), file('C:\\b'), file('C:\\c'))
    ])
      expect(gainOf(g)).toBe(most(g))
  })

  it('what is gone counts neither as a file nor as a gain', () => {
    const [a, b, c] = [file('C:\\a'), file('C:\\b', { away: true }), file('C:\\c')]
    const g = group(a, b, c)
    expect(gainOf(g)).toBe(10)
    expect(chosenSum([g], new Set([b.id, c.id]))).toMatchObject({ bytes: 10, files: [{ path: 'C:\\c' }] })
    expect(open([group(file('C:\\a'), file('C:\\b', { away: true }))])).toEqual([])
  })
})
