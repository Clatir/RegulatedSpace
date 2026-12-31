// @vitest-environment jsdom
/** The bar below a scan: what can be done with the chosen place. */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { NodeRow, ScanOverview, VolumeInfo } from '@shared/api'
import { DetailsBar } from '../../src/renderer/features/scan/DetailsBar'
import { useDisk } from '../../src/renderer/features/scan/store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const volume = (serial: string): VolumeInfo => ({ letter: 'D', path: 'D:\\', label: '', fs: 'NTFS', serial, clusterBytes: 4096, totalBytes: 100, usedBytes: 50, freeBytes: 50, kind: 'internal', system: false, method: 'mft', drives: [1] })
const bin: NodeRow = { id: 5, name: '$Recycle.Bin', path: 'D:\\$Recycle.Bin', dir: true, alloc: 4096, size: 4096, files: 1, mtime: 0, atime: 0, flags: 0, kind: 'system', otherNames: 0, note: null, keep: false, inBin: false, gone: false }
const overview = { id: 's1', volume: volume('stary'), startedAt: 0, finishedAt: 1, files: 1, folders: 1, balance: {}, special: [], skipped: [], lastAccessOn: null, held: [], places: [] } as unknown as ScanOverview

globalThis.ResizeObserver ??= class {
  observe = (): void => undefined
  unobserve = (): void => undefined
  disconnect = (): void => undefined
}

let root: Root
beforeEach(() => {
  Object.assign(window, { rs: { scan: { trail: vi.fn(async () => [bin]) }, programs: { list: () => new Promise(() => undefined), queue: async () => [], onQueue: () => () => undefined, onStep: () => () => undefined }, clean: { crowds: async () => [] } } })
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})

it('do „Czyszczenia” prowadzi tylko ze skanu dysku, który jest w komputerze', async () => {
  for (const [serial, shown] of [['stary', true], ['inny', false]] as const) {
    useDisk.setState({ volumes: [volume(serial)], selected: { node: 5 } })
    await act(async () => root.render(h(DetailsBar, { overview, key: serial })))
    expect(document.querySelector('[data-testid="detail-path"]')!.textContent).toBe(bin.path)
    expect([serial, document.querySelector('[data-testid="detail-clean"]') !== null]).toEqual([serial, shown])
  }
})
