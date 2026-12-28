/** The state of the disk page against late and failed answers of the engine. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DamagedScan, NodeRow, Outcome, ScanProgress, ScanSummary, VolumeInfo } from '@shared/api'
import { diskKey } from '@shared/scanFormat'
import { currentScan, openMenu, reloadScans, reloadVolumes, showOnMap, startScan, startScans, useDisk } from '../../src/renderer/features/scan/store'

const volume = (letter: string): VolumeInfo => ({ letter, path: `${letter}:\\`, label: '', fs: 'NTFS', serial: letter, clusterBytes: 4096, totalBytes: 100, usedBytes: 50, freeBytes: 50, kind: 'internal', system: letter === 'C', method: 'mft', drives: [letter === 'C' ? 0 : 1] })
const summary = (id: string, letter: string, finishedAt: number): ScanSummary => ({
  id,
  volume: volume(letter),
  startedAt: 0,
  finishedAt,
  files: 1,
  folders: 1,
  balance: { usedByWindows: 1, files: 1, accounts: 0, unexplained: 0, changedDuring: 0, complete: true, reasons: [] }
})
const row = (id: number): NodeRow => ({ id, name: 'A', path: 'C:\\A', dir: true, alloc: 1, size: 1, files: 1, mtime: 0, atime: 0, flags: 0, kind: 'inne', otherNames: 0, note: null, keep: false, inBin: false, gone: false })

/** A promise answered by the test. */
function later<T>() {
  let done!: (value: T) => void
  let fail!: (error: Error) => void
  const promise = new Promise<T>((a, b) => ((done = a), (fail = b)))
  return { promise, done, fail }
}

let scans: ScanSummary[] = []
const engine = {
  volumes: async (): Promise<Outcome<VolumeInfo[]>> => ({ ok: true, value: [volume('C'), volume('D')] }),
  silent: async () => [],
  list: async () => scans,
  damaged: async (): Promise<DamagedScan[]> => [],
  removeDamaged: async () => undefined,
  progress: async (): Promise<ScanProgress[]> => [],
  start: (_path: string): Promise<Outcome<ScanSummary>> => Promise.reject(new Error('nie w tym teście')),
  trail: (_scan: string, node: number): Promise<NodeRow[]> => Promise.resolve([row(0), row(node)])
}
const usual = { ...engine }

beforeEach(async () => {
  Object.assign(engine, usual)
  ;(globalThis as { window?: unknown }).window = { rs: { scan: engine } }
  scans = [summary('c1', 'C', 20), summary('d1', 'D', 10)]
  useDisk.setState(useDisk.getInitialState(), true)
  await Promise.all([reloadVolumes(), reloadScans()])
})
const on = () => currentScan(useDisk.getState())?.id

describe('strona „Dysk”: spóźnione i nieudane odpowiedzi', () => {
  it('„Skanuj” na drugim dysku nie zostawia zaznaczenia z pierwszego', async () => {
    const run = later<Outcome<ScanSummary>>()
    engine.start = () => run.promise
    useDisk.setState({ selected: { node: 7 }, mapNode: 7 })
    const end = startScan(volume('D'))
    expect(on()).toBe('d1')
    expect(useDisk.getState()).toMatchObject({ selected: null, mapNode: 0 })
    scans = [summary('d2', 'D', 30), ...scans]
    run.done({ ok: true, value: scans[0]! })
    await end
    expect(on()).toBe('d2')
  })

  it('koniec skanu nie zabiera widoku innego dysku', async () => {
    const run = later<Outcome<ScanSummary>>()
    engine.start = () => run.promise
    const end = startScan(volume('D'))
    useDisk.setState({ disk: diskKey(volume('C')), selected: { node: 3 } })
    scans = [summary('d2', 'D', 30), ...scans]
    run.done({ ok: true, value: scans[0]! })
    await end
    expect(on()).toBe('c1')
    expect(useDisk.getState().selected).toEqual({ node: 3 })
  })

  it('kilka dysków naraz: każdy ma swój postęp i swój błąd', async () => {
    const runs = { C: later<Outcome<ScanSummary>>(), D: later<Outcome<ScanSummary>>() }
    engine.start = (path) => runs[path[0] as 'C' | 'D'].promise
    startScans([volume('C'), volume('D')])
    expect(useDisk.getState().progress.map((p) => p.volume)).toEqual(['C:\\', 'D:\\'])
    // The disk on view stays, because it is one of those scanned.
    expect(on()).toBe('c1')
    engine.progress = async () => [{ volume: 'D:\\', phase: 'mft', done: 1, total: 2 }]
    runs.C.done({ ok: false, error: 'Dysk nie odpowiada.' })
    await vi.waitFor(() => expect(useDisk.getState()).toMatchObject({ failed: [{ volume: 'C:\\', error: 'Dysk nie odpowiada.' }], progress: [{ volume: 'D:\\', phase: 'mft' }] }))
    scans = [summary('d2', 'D', 30), ...scans]
    engine.progress = async () => []
    runs.D.done({ ok: true, value: scans[0]! })
    await vi.waitFor(() => expect(useDisk.getState().progress).toEqual([]))
    expect(useDisk.getState().failed).toHaveLength(1)
    expect(on()).toBe('c1')
    engine.start = () => later<Outcome<ScanSummary>>().promise
    void startScan(volume('C'))
    expect(useDisk.getState().failed).toEqual([])
  })

  it('odpowiedź o miejscu z innego skanu niż pokazywany jest odrzucana', async () => {
    const trail = later<NodeRow[]>()
    engine.trail = () => trail.promise
    const both = [openMenu('c1', 5, { x: 1, y: 1 }), showOnMap('c1', 5)]
    useDisk.setState({ disk: diskKey(volume('D')) })
    trail.done([row(0), row(5)])
    await Promise.all(both)
    expect(useDisk.getState()).toMatchObject({ menu: null, view: 'folders', selected: null })
    await openMenu('d1', 5, { x: 1, y: 1 })
    expect(useDisk.getState().menu).toMatchObject({ scanId: 'd1', row: { id: 5 } })
  })

  it('nieudany odczyt zostawia to, co było wiadomo, i mówi o błędzie', async () => {
    engine.volumes = async () => ({ ok: false, error: 'Pomocnik nie odpowiada.' })
    engine.list = () => Promise.reject(new Error('Plik jest zajęty.'))
    await Promise.all([reloadVolumes(), reloadScans()])
    expect(useDisk.getState()).toMatchObject({ volumesError: 'Pomocnik nie odpowiada.', scansError: 'Plik jest zajęty.' })
    expect(useDisk.getState().volumes).toHaveLength(2)
    expect(useDisk.getState().scans).toHaveLength(2)
    Object.assign(engine, usual)
    await Promise.all([reloadVolumes(), reloadScans()])
    expect(useDisk.getState()).toMatchObject({ volumesError: null, scansError: null })
  })
})
