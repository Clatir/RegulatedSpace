/** The state of the disk page against late and failed answers of the engine. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DamagedScan, NodeRow, Outcome, ScanProgress, ScanSummary, VolumeInfo } from '@shared/api'
import { diskKey } from '@shared/scanFormat'
import { useBin } from '../../src/renderer/features/quarantine/store'
import { usePrograms } from '../../src/renderer/features/programs/store'
import { useToasts } from '../../src/renderer/store/toasts'
import { askRemoval, chooseDisk, currentScan, loadDisk, openMenu, reloadScans, reloadVolumes, setView, showOnMap, startScan, startScans, tableMarks, useDisk } from '../../src/renderer/features/scan/store'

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
const row = (id: number, path = 'C:\\A'): NodeRow => ({ id, name: 'A', path, dir: true, alloc: 1, size: 1, files: 1, mtime: 0, atime: 0, flags: 0, kind: 'inne', otherNames: 0, note: null, keep: false, inBin: false, gone: false })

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
  trail: (_scan: string, node: number): Promise<NodeRow[]> => Promise.resolve([row(0), row(node)]),
  rows: (_scan: string, nodes: number[]): Promise<NodeRow[]> => Promise.resolve(nodes.map((n) => row(n, `C:\\smieci\\${n}`)))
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

  it('nowy skan zaczyna listy od góry, także gdy poprzedni był przewinięty', async () => {
    // The views write the place straight into the state.
    useDisk.getState().scroll.folders = 640
    chooseDisk(diskKey(volume('D')))
    expect(useDisk.getState().scroll).toEqual({})
    useDisk.getState().scroll.folders = 320
    chooseDisk(diskKey(volume('C')))
    expect(useDisk.getState().scroll).toEqual({})
  })

  it('wynik, który już jest na ekranie, nie gubi zaznaczenia ani miejsca, gdy przyjdzie odpowiedź na „Skanuj”', async () => {
    const run = later<Outcome<ScanSummary>>()
    engine.start = () => run.promise
    useDisk.setState({ selected: { node: 7 }, scroll: { folders: 640 } })
    const end = startScan(volume('C'))
    // The end of the scan is told before the answer: the new result comes on view with nothing of the old one.
    scans = [summary('c2', 'C', 30), ...scans]
    await reloadScans()
    expect(on()).toBe('c2')
    expect(useDisk.getState()).toMatchObject({ selected: null, scroll: {} })
    useDisk.setState({ selected: { node: 4 } })
    useDisk.getState().scroll.folders = 320
    run.done({ ok: true, value: scans[0]! })
    await end
    expect(on()).toBe('c2')
    expect(useDisk.getState()).toMatchObject({ selected: { node: 4 }, scroll: { folders: 320 } })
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

describe('zakres wierszy, których jeszcze nie ma', () => {
  /** Shift+End: ten rows pointed at, two of them here; the rest comes when the test says so. */
  const reach = () => {
    const rest = later<void>()
    let here = 2
    tableMarks([], (i) => (i < here ? row(i, `C:\\smieci\\${i}`) : undefined), 0, () => rest.promise).range(0, 9)
    return async () => {
      here = 10
      rest.done()
      await new Promise((r) => setTimeout(r))
    }
  }
  const marks = () => useDisk.getState().marked.length

  it('dochodzi, gdy nikt niczego nie zmienił', async () => {
    const come = reach()
    expect(marks()).toBe(2)
    await come()
    expect(marks()).toBe(10)
  })

  it.each([
    ['inny dysk', () => chooseDisk(diskKey(volume('D')))],
    ['inny widok', () => setView('kinds')],
    ['„Odznacz”', () => useDisk.setState({ marked: [] })]
  ])('nie wraca po zmianie: %s', async (_, change) => {
    const come = reach()
    change()
    await come()
    expect(marks()).toBe(0)
    await askRemoval()
    expect(useDisk.getState().removal).toBeNull()
  })
})

it('„Usuń zaznaczone” pyta raz o wszystkie rzeczy, a okno dostaje je takie, jakie są teraz', async () => {
  const asked: number[][] = []
  engine.rows = async (_, nodes) => (asked.push(nodes), nodes.map((n) => ({ ...row(n, `C:\\smieci\\${n}`), alloc: 7 })))
  engine.trail = () => Promise.reject(new Error('nie w tym teście'))
  useDisk.setState({ marked: Array.from({ length: 300 }, (_, i) => row(i + 1)) })
  await askRemoval()
  expect(asked.map((n) => n.length)).toEqual([300])
  expect(useDisk.getState().removal!.rows.map((r) => [r.id, r.alloc])).toEqual(Array.from({ length: 300 }, (_, i) => [i + 1, 7]))
})

describe('strona „Dysk” a programy i kwarantanna', () => {
  let read = 0
  let tell: (p: ScanProgress[]) => void = () => undefined
  beforeEach(() => {
    read = 0
    Object.assign(engine, { onProgress: (cb: typeof tell) => ((tell = cb), () => undefined) })
    Object.assign((globalThis as unknown as { window: { rs: object } }).window.rs, {
      programs: { list: async () => (read++, { ok: true, value: { rows: [], gaps: [], months: 6, historySince: null, profile: null } }) },
      bin: { list: async () => ({ ok: true, value: { items: [], gaps: [] } }), onChange: () => () => undefined, onProgress: () => () => undefined }
    })
    useBin.setState(useBin.getInitialState(), true)
    usePrograms.setState({ ...usePrograms.getInitialState(), data: { rows: [], gaps: [], months: 6, historySince: null, profile: null } }, true)
  })

  it('po skanie rozmiary programów są czytane od nowa, a bez nowego skanu nie', async () => {
    await reloadScans()
    expect(read).toBe(0)
    engine.start = async () => {
      scans = [summary('c2', 'C', 30), ...scans]
      return { ok: true, value: scans[0]! }
    }
    await startScan(volume('C'))
    expect(read).toBe(1)
  })

  it('po uruchomieniu pierwszy odczyt kwarantanny odświeża wiersze także wtedy, gdy jest pusta, a kolejne wejścia nie dokładają słuchaczy', async () => {
    for (let i = 0; i < 3; i++) loadDisk()
    const was = useDisk.getState().rev
    await vi.waitFor(() => expect(useBin.getState().items).toEqual([]))
    // What was removed for good before the start is known only now.
    expect(useDisk.getState().rev).toBe(was + 1)
    usePrograms.setState({ finished: { program: {}, result: {} } as never })
    expect(useDisk.getState().rev).toBe(was + 2)
  })

  const rev = () => useDisk.getState().rev
  const lying = (...paths: string[]) => paths.map((path, k) => ({ id: `q${k}`, path, movedAt: 1 }) as never)
  // The listeners stay from the first use on, so the count of what was already told goes on from test to test.
  const settle = (): void => useBin.setState({ items: lying('C:\\a'), changes: 7 })

  it.each([
    ['najpierw zmiana, potem lista', (items: never[]) => [() => useBin.setState((s) => ({ changes: s.changes + 1 })), () => useBin.setState({ items })]],
    ['zmiana i lista naraz', (items: never[]) => [() => useBin.setState((s) => ({ changes: s.changes + 1, items }))]]
  ])('jedna zmiana w kwarantannie odświeża wiersze raz, z nową listą w ręku: %s', (_, steps) => {
    loadDisk()
    settle()
    const was = rev()
    const seen: unknown[] = []
    const off = useDisk.subscribe((now, before) => now.rev !== before.rev && seen.push(useBin.getState().items))
    const next = lying('C:\\a', 'C:\\b')
    for (const step of steps(next)) step()
    // The end of the move is told apart.
    useBin.setState({ progress: null })
    expect(rev()).toBe(was + 1)
    expect(seen).toEqual([next])
    // Removed for good at once: nothing new lies there, and yet the rows of the scan are not what they were.
    const same = lying('C:\\a', 'C:\\b')
    for (const step of steps(same)) step()
    expect(rev()).toBe(was + 2)
    off()
  })

  it('kolejny odczyt tej samej kwarantanny i kroki postępu niczego nie odświeżają', () => {
    loadDisk()
    settle()
    const was = rev()
    const items = lying('C:\\a')
    let read = 0
    Object.defineProperty(items[0], 'path', { get: () => (read++, 'C:\\a') })
    useBin.setState({ items })
    expect(rev()).toBe(was)
    read = 0
    for (let done = 0; done < 50; done++) useBin.setState({ progress: { done } as never })
    expect([rev(), read]).toEqual([was, 0])
    useBin.setState({ items: lying('C:\\inny') })
    expect(rev()).toBe(was + 1)
  })

  it('gdy kwarantanny nie da się odczytać, zmiana w niej i tak odświeża wiersze', () => {
    loadDisk()
    settle()
    useBin.setState({ items: null, error: 'Pomocnik nie odpowiada.' })
    const was = rev()
    useBin.setState((s) => ({ changes: s.changes + 1 }))
    useBin.setState({ items: null })
    expect(rev()).toBe(was + 1)
  })

  it('nowy wynik jest na ekranie, zanim skończy się jego zapis, i nie wraca po wybraniu starszego', async () => {
    loadDisk()
    await vi.waitFor(() => expect(useDisk.getState().scans).toHaveLength(2))
    const run = later<Outcome<ScanSummary>>()
    engine.start = () => run.promise
    const end = startScan(volume('C'))
    useDisk.setState({ chosen: { [diskKey(volume('C'))]: 'c1' } })
    scans = [summary('c3', 'C', 40), ...scans]
    const saving: ScanProgress = { volume: 'C:\\', phase: 'saving', done: 0, total: 0, ready: 'c3' }
    engine.progress = async () => [saving]
    tell([{ volume: 'C:\\', phase: 'saving', done: 0, total: 0 }])
    tell([saving])
    await vi.waitFor(() => expect(on()).toBe('c3'))
    expect(useDisk.getState().progress).toEqual([saving])
    // The person goes back to the older one while the new one is still being written.
    useDisk.setState({ chosen: { [diskKey(volume('C'))]: 'c1' }, selected: { node: 5 } })
    engine.progress = async () => []
    tell([])
    run.done({ ok: true, value: scans[0]! })
    await end
    expect(on()).toBe('c1')
    expect(useDisk.getState().selected).toEqual({ node: 5 })
  })

  it('skan usunięty w trakcie zapisu nie jest ogłaszany ani jako gotowy, ani jako nieudany', async () => {
    useToasts.setState({ toasts: [] })
    engine.start = async () => ({ ok: false, code: 'usuniety', error: 'Ten skan został usunięty z historii, zanim skończył się jego zapis.' })
    await startScan(volume('C'))
    expect(useToasts.getState().toasts).toEqual([])
    expect(useDisk.getState().failed).toEqual(useDisk.getInitialState().failed)
  })

  it('o wyniku, którego nie udało się zapisać, mówi także ekran otwarty przed końcem zapisu', async () => {
    loadDisk()
    await reloadScans()
    const was = rev()
    await reloadScans()
    expect(rev()).toBe(was)
    scans = [{ ...scans[0]!, unsaved: 'Na dysku zabrakło na niego miejsca.' }, ...scans.slice(1)]
    await reloadScans()
    expect(rev()).toBe(was + 1)
  })
})
