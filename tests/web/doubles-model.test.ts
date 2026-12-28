import { describe, expect, it } from 'vitest'
import type { DoubleFile, DoubleGroup } from '@shared/doubles'
import { chooseCopies, chosenSum, gainOf, locked, open } from '@renderer/features/doubles/model'

let id = 0
const file = (path: string, o: Partial<DoubleFile> = {}): DoubleFile => ({ id: ++id, scanId: 's', node: id, path, alloc: 10, mtime: 5, ctime: 5, kind: 'inne', keep: false, cloud: false, away: false, ...o })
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
  })

  it('what is gone counts neither as a file nor as a gain', () => {
    const [a, b, c] = [file('C:\\a'), file('C:\\b', { away: true }), file('C:\\c')]
    const g = group(a, b, c)
    expect(gainOf(g)).toBe(10)
    expect(chosenSum([g], new Set([b.id, c.id]))).toMatchObject({ bytes: 10, files: [{ path: 'C:\\c' }] })
    expect(open([group(file('C:\\a'), file('C:\\b', { away: true }))])).toEqual([])
  })
})
