/**
 * The state of the disk page. It lives outside the components, so the chosen disk, view and place stay over a change of
 * page, and a scan under way is followed also while another page is shown.
 */
import { create } from 'zustand'
import type { DamagedScan, KindId, NodeRow, ScanProgress, ScanSummary, SilentVolume, SortKey, SpecialRow, VolumeInfo } from '@shared/api'
import type { TodoItem } from '@shared/todo'
import { errorText } from '../../lib/errors'
import { isOrder, oneOf, remember } from '../../lib/remember'
import { useApp } from '../../store/app'
import { go } from '../../store/nav'
import { toast, toastError, toastUndo } from '../../store/toasts'
import type { Point } from '../../components/ContextMenu'
import { diskKey, diskList, diskName, scansOf } from './disks'

export type ViewId = 'folders' | 'map' | 'largest' | 'kinds' | 'cloud' | 'growth'

/** What is chosen in the views: a node of the scan, a row that is not a file, or a place with nothing behind it. */
export type Selection =
  | { node: number }
  /** A row of the tree that is still on its way. */
  | { at: number }
  | { special: SpecialRow['id'] }
  /** The map's tile of everything too small to draw. */
  | { small: number; bytes: number }
  /** A place of the older scan that is gone. */
  | { gone: string }
  | null

export interface DiskState {
  volumes: VolumeInfo[] | null
  volumesError: string | null
  silent: SilentVolume[]
  scans: ScanSummary[] | null
  /** Why the history could not be read; `scans` then holds what was known before. */
  scansError: string | null
  /** Saved scans that cannot be read. */
  damaged: DamagedScan[]
  /** The scans under way, one for each disk. */
  progress: ScanProgress[]
  /** The last scan of each disk that gave no result. */
  failed: { volume: string; error: string }[]
  disk: string | null
  /** The chosen scan of each disk; absent = the newest. */
  chosen: Record<string, string>
  view: ViewId
  selected: Selection
  mapNode: number
  largestKind: KindId | ''
  kindsOpen: KindId[]
  growthOlder: string | null
  sort: { key: SortKey; desc: boolean }
  /** Grows when the rows of a scan may have changed: a mark „nie ruszać” set or removed. */
  rev: number
  /** A wish to bring the chosen row into view; a new number each time. */
  show: number
  /** `row` belongs to the scan `scanId`; the menu of another scan is never shown. */
  menu: { at: Point; row: NodeRow | null; path: string; scanId: string } | null
  namesOf: NodeRow | null
  scroll: Partial<Record<ViewId, number>>
}

const fresh = { selected: null, mapNode: 0, growthOlder: null, menu: null, namesOf: null, scroll: {} }

export const useDisk = create<DiskState>(() => ({
  volumes: null,
  volumesError: null,
  silent: [],
  scans: null,
  scansError: null,
  damaged: [],
  progress: [],
  failed: [],
  disk: null,
  chosen: {},
  view: 'folders',
  largestKind: '',
  kindsOpen: [],
  sort: { key: 'alloc', desc: true },
  rev: 0,
  show: 0,
  ...fresh
}))

remember(useDisk, 'disk', {
  // A network folder is known by its path, and no path is kept here.
  disk: (v) => v === null || (typeof v === 'string' && /^(\S+ )?[a-z]:\\$/.test(v)),
  view: oneOf('folders', 'map', 'largest', 'kinds', 'cloud', 'growth'),
  sort: isOrder('alloc', 'size', 'name', 'files', 'mtime')
})

const set = useDisk.setState
const get = useDisk.getState

/** The disk on view: the chosen one, else the one with the newest scan, else the first. */
export function currentDisk(s: DiskState): string | null {
  const list = diskList(s.volumes ?? [], s.scans ?? [])
  if (s.disk && list.some((d) => d.key === s.disk)) return s.disk
  const newest = [...(s.scans ?? [])].sort((a, b) => b.finishedAt - a.finishedAt)[0]
  return newest ? diskKey(newest.volume) : (list[0]?.key ?? null)
}

/** The scan on view: the chosen one of the current disk, else its newest. */
export function currentScan(s: DiskState): ScanSummary | null {
  const key = currentDisk(s)
  if (!key) return null
  const scans = scansOf(s.scans ?? [], key)
  return scans.find((x) => x.id === s.chosen[key]) ?? scans[0] ?? null
}

export async function reloadVolumes(): Promise<void> {
  try {
    const r = await window.rs.scan.volumes()
    // A list that did not come says nothing about the disks: what was known stays.
    if (!r.ok) return set((s) => ({ volumes: s.volumes ?? [], volumesError: r.error }))
    set({ volumes: r.value, volumesError: null, silent: await window.rs.scan.silent() })
  } catch (e) {
    set((s) => ({ volumes: s.volumes ?? [], volumesError: errorText(e) }))
  }
}

export async function reloadScans(): Promise<void> {
  try {
    const scans = await window.rs.scan.list()
    const damaged = await window.rs.scan.damaged()
    set({ scans, damaged, scansError: null })
  } catch (e) {
    set((s) => ({ scans: s.scans ?? [], scansError: errorText(e) }))
  }
}

function takeProgress(progress: ScanProgress[]): void {
  set((s) => ({ progress, failed: s.failed.filter((f) => !progress.some((p) => p.volume === f.volume)) }))
}

const setFailed = (volume: string, error: string): void => set((s) => ({ failed: [...s.failed.filter((f) => f.volume !== volume), { volume, error }] }))
export const closeFailed = (volume: string): void => set((s) => ({ failed: s.failed.filter((f) => f.volume !== volume) }))

let started = false
/** The first use: listen, then ask. The disks are read anew on every later visit, their free space moves. */
export function loadDisk(): void {
  if (started) {
    if (get().scansError) void reloadScans()
    return void reloadVolumes()
  }
  started = true
  let told = false
  window.rs.scan.onProgress((p) => {
    told = true
    const before = get().progress
    takeProgress(p)
    // A scan that ended: also one started before this window was loaded, whose answer nobody here waits for.
    if (before.some((b) => !p.some((x) => x.volume === b.volume))) void reloadScans().then(reloadVolumes)
  })
  void window.rs.scan
    .progress()
    .then((p) => !told && takeProgress(p))
    .catch(toastError)
  void reloadVolumes()
  void reloadScans()
  // The agent comes up after the window: ask for the disks again when it does.
  useApp.subscribe((now, was) => {
    if (now.helper?.agent === 'running' && was.helper?.agent !== 'running') void reloadVolumes()
    const keep = now.settings?.keep.join('\n')
    if (was.settings && keep !== was.settings.keep.join('\n')) askAgain()
  })
}

export function chooseDisk(key: string): void {
  if (key !== currentDisk(get())) set({ disk: key, ...fresh })
}

export function chooseScan(key: string, id: string): void {
  if (id !== currentScan(get())?.id) set((s) => ({ disk: key, chosen: { ...s.chosen, [key]: id }, ...fresh }))
}

/** Which of the others waits for which is the main process's to say; each answers on its own. */
export function startScans(volumes: VolumeInfo[]): void {
  const now = currentDisk(get())
  if (volumes[0] && !volumes.some((v) => diskKey(v) === now)) chooseDisk(diskKey(volumes[0]))
  // Named, so that the first one ready does not take the view over.
  else set({ disk: now })
  for (const v of volumes) void scanDisk(v)
}

export function startScan(volume: VolumeInfo): Promise<void> {
  chooseDisk(diskKey(volume))
  return scanDisk(volume)
}

async function scanDisk(volume: VolumeInfo): Promise<void> {
  const { progress } = get()
  if (!progress.some((p) => p.volume === volume.path)) takeProgress([...progress, { volume: volume.path, phase: 'starting', done: 0, total: 0 }])
  try {
    const r = await window.rs.scan.start(volume.path)
    if (r.ok) {
      const key = diskKey(r.value.volume)
      const here = currentDisk(get()) === key
      await reloadScans()
      // Another disk looked at meanwhile stays on view with what is chosen on it.
      set((s) => ({ chosen: { ...s.chosen, [key]: r.value.id }, ...(here ? { disk: key, ...fresh } : {}) }))
      toast(`Skan dysku ${diskName(volume)} jest gotowy.`)
    } else if (r.code === 'przerwane') toast(`Skan dysku ${diskName(volume)} przerwany. Niczego nie zapisano.`)
    else if (r.code === 'zajete') toast(r.error)
    else setFailed(volume.path, r.error)
  } catch (e) {
    setFailed(volume.path, errorText(e))
  }
  try {
    takeProgress(await window.rs.scan.progress())
  } catch {
    set((s) => ({ progress: s.progress.filter((p) => p.volume !== volume.path) }))
  }
  void reloadVolumes()
}

/** One disk, or all of them. */
export const cancelScan = (volume?: string): void => void window.rs.scan.cancel(volume).catch(toastError)

export async function removeScan(id: string): Promise<void> {
  try {
    await window.rs.scan.remove(id)
    set({ ...fresh })
  } catch (e) {
    toastError(e)
  }
  await reloadScans()
}

/** Asks again for everything on view: after an error, and after a change of what the rows say. */
export const askAgain = (): void => set((s) => ({ rev: s.rev + 1 }))

/** An answer may come after another scan was chosen; its numbers mean other places there. */
const onView = (scanId: string): boolean => currentScan(get())?.id === scanId

export const select = (selected: Selection): void => set({ selected })
export const setView = (view: ViewId): void => set({ view, menu: null })

export function showInFolders(node: number): void {
  set((s) => ({ view: 'folders', selected: { node }, show: s.show + 1 }))
}

/** The map of the folder that holds the node, with the node chosen; the disk itself has its own map. */
export async function showOnMap(scanId: string, node: number): Promise<void> {
  try {
    const trail = await window.rs.scan.trail(scanId, node)
    if (!onView(scanId)) return
    set((s) => ({ view: 'map', mapNode: trail.at(-2)?.id ?? 0, selected: node === 0 ? null : { node }, show: s.show + 1 }))
  } catch (e) {
    toastError(e)
  }
}

export async function revealInExplorer(scanId: string, node: number): Promise<void> {
  try {
    const r = await window.rs.scan.reveal(scanId, node)
    if (!r.ok) toastError(r.error)
  } catch (e) {
    toastError(e)
  }
}

/** The window is given no permissions, so `navigator.clipboard` refuses. The copy command inside a click or key press needs none. */
export function copyPath(path: string): void {
  const put = (e: ClipboardEvent) => {
    e.clipboardData?.setData('text/plain', path)
    e.preventDefault()
  }
  document.addEventListener('copy', put, { once: true })
  const done = document.execCommand('copy')
  document.removeEventListener('copy', put)
  if (done) toast('Skopiowano ścieżkę.')
  else toastError(new Error('Nie udało się skopiować ścieżki.'))
}

export async function setKeep(scanId: string, row: NodeRow, on: boolean): Promise<void> {
  const change = async (to: boolean): Promise<boolean> => {
    const r = await window.rs.scan.keep(scanId, row.id, to)
    if (!r.ok) toastError(r.error)
    return r.ok
  }
  try {
    if (await change(on)) toastUndo(`${on ? 'Oznaczono „nie ruszać”' : 'Zdjęto oznaczenie „nie ruszać”'}: ${row.path}`, () => change(!on))
  } catch (e) {
    toastError(e)
  }
}

/** The menu of a node known only by its number: its row is asked for first. */
export async function openMenu(scanId: string, node: number, at: Point): Promise<void> {
  try {
    const row = (await window.rs.scan.trail(scanId, node)).at(-1)
    if (row && onView(scanId)) set({ menu: { at, row, path: row.path, scanId } })
  } catch (e) {
    toastError(e)
  }
}

/** A click on „Do zrobienia”: the disk, the scan and the place the item speaks of. */
export async function removeDamaged(): Promise<void> {
  try {
    await window.rs.scan.removeDamaged()
  } catch (e) {
    toastError(e)
  }
  await reloadScans()
}

export function openTodo(item: TodoItem): void {
  go(item.page)
  if (item.page !== 'disk') return
  const { scans, volumes } = get()
  const scan = scans?.find((s) => s.id === item.open?.scanId)
  const volume = volumes?.find((v) => v.path === item.open?.volume)
  if (scan) {
    const key = diskKey(scan.volume)
    chooseScan(key, scan.id)
    set({ disk: key })
    if (item.open?.node !== undefined) showInFolders(item.open.node)
  } else if (volume) chooseDisk(diskKey(volume))
}
