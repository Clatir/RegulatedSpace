/**
 * The state of the disk page. It lives outside the components, so the chosen disk, view and place stay over a change of
 * page, and a scan under way is followed also while another page is shown.
 */
import { create } from 'zustand'
import type { DamagedScan, HelperStatus, KindId, NodeRow, ScanProgress, ScanSummary, SilentVolume, SortKey, SpecialRow, VolumeInfo } from '@shared/api'
import type { TodoItem } from '@shared/todo'
import { errorText } from '../../lib/errors'
import { isOrder, oneOf, remember } from '../../lib/remember'
import { useApp } from '../../store/app'
import { go } from '../../store/nav'
import { toast, toastError, toastUndo } from '../../store/toasts'
import type { Point } from '../../components/ContextMenu'
import { reloadPrograms, usePrograms } from '../programs/store'
import { loadBin, useBin, type BinState } from '../quarantine/store'
import { diskKey, diskList, diskName, scansOf } from './disks'
import { blockReason } from './removal'

export type ViewId = 'folders' | 'map' | 'largest' | 'crowds' | 'search' | 'doubles' | 'kinds' | 'cloud' | 'growth'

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

/** The choices of „Szukaj” as the window has them; '' = any. */
export interface Search {
  text: string
  what: '' | 'files' | 'folders'
  kind: KindId | ''
  minBytes: number
  /** Days since the last change: at least so many when positive, at most when negative, 0 = any. */
  days: number
}

export const NO_SEARCH: Search = { text: '', what: '', kind: '', minBytes: 0, days: 0 }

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
  /** „Wszystkie dyski” is on view in place of one disk. */
  all: boolean
  selected: Selection
  mapNode: number
  largestKind: KindId | ''
  kindsOpen: KindId[]
  /** The scan „Co przybyło” compares with: its id, 'week' = „W tym tygodniu”, null = the last one before. */
  growthOlder: string | null
  /** What „Szukaj” looks for; never kept for the next start. */
  search: Search
  sort: { key: SortKey; desc: boolean }
  /** Grows when the rows of a scan may have changed: a mark „nie ruszać” set or removed. */
  rev: number
  /** A wish to bring the chosen row into view; a new number each time. */
  show: number
  /** `row` belongs to the scan `scanId`; the menu of another scan is never shown. */
  menu: { at: Point; row: NodeRow | null; path: string; scanId: string } | null
  namesOf: NodeRow | null
  scroll: Partial<Record<ViewId, number>>
  /** Rows chosen together, to be removed at once; empty = only the selected place counts. */
  marked: NodeRow[]
  /** The window of „Usuń” with the places asked about. */
  removal: { scanId: string; volume: ScanSummary['volume']; rows: NodeRow[] } | null
}

/** Another scan on view. Made anew each time: the views write into `scroll`. */
const fresh = () => ({ selected: null, mapNode: 0, growthOlder: null, menu: null, namesOf: null, scroll: {}, marked: [] })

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
  all: false,
  largestKind: '',
  search: NO_SEARCH,
  kindsOpen: [],
  sort: { key: 'alloc', desc: true },
  rev: 0,
  show: 0,
  removal: null,
  ...fresh()
}))

remember(useDisk, 'disk', {
  // A network folder is known by its path, and no path is kept here.
  disk: (v) => v === null || (typeof v === 'string' && /^(\S+ )?[a-z]:\\$/.test(v)),
  view: oneOf('folders', 'map', 'largest', 'crowds', 'search', 'doubles', 'kinds', 'cloud', 'growth'),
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
    const ids = (of: typeof scans | null): string | undefined => of?.map((s) => s.id).join()
    const known = get().scans
    const other = ids(known) !== ids(scans)
    set((s) => {
      const was = currentScan(s)?.id
      return { scans, damaged, scansError: null, ...(was !== undefined && was !== currentScan({ ...s, scans })?.id ? fresh() : {}) }
    })
    // Why a result was not written down is known only after it has been on view for a while.
    if (scans.some((s) => known?.some((k) => k.id === s.id && k.unsaved !== s.unsaved))) askAgain()
    // The sizes of the programs are of the newest scan.
    if (other && usePrograms.getState().data) void reloadPrograms()
  } catch (e) {
    set((s) => ({ scans: s.scans ?? [], scansError: errorText(e) }))
  }
}

function takeProgress(progress: ScanProgress[]): void {
  set((s) => ({ progress, failed: s.failed.filter((f) => !progress.some((p) => p.volume === f.volume)) }))
}

const setFailed = (volume: string, error: string): void => set((s) => ({ failed: [...s.failed.filter((f) => f.volume !== volume), { volume, error }] }))
export const closeFailed = (volume: string): void => set((s) => ({ failed: s.failed.filter((f) => f.volume !== volume) }))

/** The results that have been brought on view, each once: an older scan chosen after that stays. */
const brought = new Set<string>()
/** A new result is there, maybe still being written down. */
async function showResult(id: string): Promise<void> {
  if (brought.has(id)) return reloadScans()
  brought.add(id)
  const on = currentDisk(get())
  await reloadScans()
  const scan = get().scans?.find((s) => s.id === id)
  // The list could not be read: tried again when the end of the scan is told.
  if (!scan) return void brought.delete(id)
  const key = diskKey(scan.volume)
  // Another disk looked at meanwhile stays on view with what is chosen on it.
  // Already on view: the list came with the end of the scan and may be in use by now.
  const shown = currentScan(get())?.id === id
  set((s) => ({ chosen: { ...s.chosen, [key]: id }, ...(on === key ? { disk: key, ...(shown ? {} : fresh()) } : {}) }))
}

let started = false
/** The first use: listen, then ask. The disks are read anew on every later visit, their free space moves. */
export function loadDisk(): void {
  // What has gone to the quarantine is marked in the rows of a scan from before.
  loadBin()
  if (started) {
    if (get().scansError) void reloadScans()
    return void reloadVolumes()
  }
  started = true
  // The folder of a program that has been uninstalled is marked too.
  usePrograms.subscribe((now, was) => {
    if ((now.finished && now.finished !== was.finished) || (now.queueResult && now.queueResult !== was.queueResult)) askAgain()
  })
  let changes = useBin.getState().changes
  useBin.subscribe((now, was) => {
    // A change is told first and its list comes after it, or both at once: the rows are asked again once, with the list. One
    // that cannot be read would never come.
    if (now.items === was.items && (now.items || now.changes === was.changes)) return
    // What was removed for good may never have been seen lying there: the change itself is enough, and so is the first answer.
    const changed = now.changes !== changes || (!was.items && !!now.items)
    changes = now.changes
    if (changed || !samePlaces(now.items ?? [], was.items ?? [])) askAgain()
  })
  let told = false
  window.rs.scan.onProgress((p) => {
    told = true
    const before = get().progress
    takeProgress(p)
    for (const { ready } of p) if (ready && !before.some((b) => b.ready === ready)) void showResult(ready)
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
    if (now.settings !== was.settings && was.settings && now.settings?.keep.join('\n') !== was.settings.keep.join('\n')) askAgain()
  })
}

type Binned = NonNullable<BinState['items']>
const samePlaces = (a: Binned, b: Binned): boolean => a.length === b.length && a.every((x, i) => x.movedAt === b[i]!.movedAt && x.path === b[i]!.path)

export function chooseDisk(key: string): void {
  set({ all: false })
  if (key !== currentDisk(get())) set({ disk: key, ...fresh() })
}

export function chooseScan(key: string, id: string): void {
  set({ all: false })
  if (id !== currentScan(get())?.id) set((s) => ({ disk: key, chosen: { ...s.chosen, [key]: id }, ...fresh() }))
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
      await showResult(r.value.id)
      toast(`Skan dysku ${diskName(volume)} jest gotowy.`)
    } else if (r.code === 'przerwane') toast(`Skan dysku ${diskName(volume)} przerwany. Niczego nie zapisano.`)
    else if (r.code === 'zajete') toast(r.error)
    // Removed by the person while it was being written: there is nothing to say about it.
    else if (r.code !== 'usuniety') setFailed(volume.path, r.error)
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
    set({ ...fresh() })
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
export const setView = (view: ViewId): void => set({ view, menu: null, marked: [] })

let ranges = 0
/** The marks of a table whose rows are places of the scan; `chosen` is the row of the selected one, `whole` brings the rows not read yet. */
export function tableMarks(marked: readonly NodeRow[], rowAt: (index: number) => NodeRow | undefined, chosen: number, whole: (first: number, last: number) => Promise<void>) {
  return {
    any: marked.length > 0,
    has: (i: number): boolean => {
      const row = rowAt(i)
      return !!row && marked.some((m) => m.id === row.id)
    },
    toggle: (i: number): void => {
      const row = rowAt(i)
      if (!row) return
      ranges++
      const first = !marked.length && chosen !== i ? rowAt(chosen) : undefined
      const without = marked.filter((m) => m.id !== row.id)
      set({ marked: without.length < marked.length ? without : [...marked, ...(first ? [first] : []), row] })
    },
    range: (from: number, to: number): void => {
      const mine = ++ranges
      const [first, last] = [Math.min(from, to), Math.max(from, to)]
      const take = (): NodeRow[] => {
        const rows: NodeRow[] = []
        for (let i = first; i <= last; i++) {
          const row = rowAt(i)
          if (row) rows.push(row)
        }
        set({ marked: rows })
        return rows
      }
      // What was jumped over may not be read yet: fewer marks than the person pointed at would remove less, without a word.
      const now = take()
      if (now.length <= last - first)
        void whole(first, last + 1).then(() => {
          // Another disk, view or „Odznacz” meanwhile: these rows are of something else.
          if (mine === ranges && get().marked === now) take()
        })
    },
    clear: (): void => {
      ranges++
      if (get().marked.length) set({ marked: [] })
    }
  }
}

/** Opens the window of „Usuń” for these places; one that cannot go only says why. */
export function askRemovalOf(rows: NodeRow[]): void {
  const scan = currentScan(get())
  if (!scan || !rows.length) return
  const why = rows.length === 1 ? blockReason(rows[0]!, scan.volume) : null
  if (why) return void toast(`Nie można usunąć ${rows[0]!.path}. ${why}`)
  set({ removal: { scanId: scan.id, volume: scan.volume, rows }, menu: null })
}

/** The Delete key and „Usuń zaznaczone”: the marked places, else the selected one, as the scan knows them now. */
export async function askRemoval(): Promise<void> {
  const scan = currentScan(get())
  const { marked, selected } = get()
  const nodes = marked.length ? marked.map((m) => m.id) : selected && 'node' in selected ? [selected.node] : []
  if (!scan || !nodes.length) return
  try {
    const rows = await window.rs.scan.rows(scan.id, nodes)
    if (onView(scan.id)) askRemovalOf(rows)
  } catch (e) {
    toastError(e)
  }
}

/** Also from another page that shows the same scan. */
export function showInFolders(node: number): void {
  go('disk')
  set((s) => ({ view: 'folders', selected: { node }, show: s.show + 1, marked: [] }))
}

/** The map of the folder that holds the node, with the node chosen; the disk itself has its own map. */
export async function showOnMap(scanId: string, node: number): Promise<void> {
  try {
    const trail = await window.rs.scan.trail(scanId, node)
    if (!onView(scanId)) return
    go('disk')
    set((s) => ({ view: 'map', mapNode: trail.at(-2)?.id ?? 0, selected: node === 0 ? null : { node }, show: s.show + 1, marked: [] }))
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
export function copyPath(path: string, copied = 'Skopiowano ścieżkę.'): void {
  const put = (e: ClipboardEvent) => {
    e.clipboardData?.setData('text/plain', path)
    e.preventDefault()
  }
  document.addEventListener('copy', put, { once: true })
  const done = document.execCommand('copy')
  document.removeEventListener('copy', put)
  if (done) toast(copied)
  else toastError(new Error('Nie udało się tego skopiować.'))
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

/** Why this disk cannot be scanned now, null = it can. */
export function scanBlock(volume: VolumeInfo, helper: HelperStatus | null, progress: readonly ScanProgress[]): string | null {
  if (progress.some((p) => p.volume === volume.path)) return 'Skan tego dysku już trwa.'
  if (helper?.agent !== 'running') return 'Program pomocniczy nie działa.'
  if (volume.method === 'mft' && helper.helper?.state !== 'ready') return 'Najpierw potrzebny jest pomocnik.'
  return null
}

export function openTodo(item: TodoItem): void {
  go(item.page)
  if (item.page === 'programs') usePrograms.setState({ filter: 'nieuzywane', query: '' })
  if (item.page === 'quarantine') useBin.setState({ tab: 'content' })
  if (item.page !== 'disk' && item.page !== 'old') return
  const { scans, volumes } = get()
  const scan = scans?.find((s) => s.id === item.open?.scanId)
  const volume = volumes?.find((v) => v.path === item.open?.volume)
  if (scan) {
    const key = diskKey(scan.volume)
    chooseScan(key, scan.id)
    set({ disk: key })
    if (item.open?.node !== undefined) showInFolders(item.open.node)
  } else if (volume) {
    chooseDisk(diskKey(volume))
    // „Zeskanuj…” was clicked, and it does that; hours over the network are begun only where their cost is told.
    if (item.scan !== undefined && volume.kind !== 'network' && !scanBlock(volume, useApp.getState().helper, get().progress)) void startScan(volume)
  }
}
