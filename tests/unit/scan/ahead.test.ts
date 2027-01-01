import { describe, expect, it } from 'vitest'
import type { ScanSummary } from '@shared/api'
import { openWindowsDisk } from '../../../src/main/scan/thread'

const scan = (id: string, system: boolean): ScanSummary => ({ id, volume: { system } }) as ScanSummary

describe('the scan opened while the window loads', () => {
  it('is the newest one of the disk of Windows', async () => {
    const opened: string[] = []
    await openWindowsDisk({ list: async () => [scan('d', false), scan('c2', true), scan('c1', true)], overview: async (id) => (opened.push(id), {} as never) })
    expect(opened).toEqual(['c2'])
  })

  it('without one, or with one that cannot be read, the program starts as usual', async () => {
    await expect(openWindowsDisk({ list: async () => [scan('d', false)], overview: () => Promise.reject(new Error('nie o to chodzi')) })).resolves.toBeUndefined()
    await expect(openWindowsDisk({ list: async () => [scan('c', true)], overview: () => Promise.reject(new Error('uszkodzony')) })).resolves.toBeUndefined()
    await expect(openWindowsDisk({ list: () => Promise.reject(new Error('brak folderu')), overview: async () => ({}) as never })).resolves.toBeUndefined()
  })
})
