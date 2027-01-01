/** Moving to another disk and leaving things only in the cloud. A move may take an hour, so it goes on beside the window. */
import { create } from 'zustand'
import type { NodeRow } from '@shared/api'
import { STOPPED } from '@shared/bin'
import type { CloudFreed, LeftCopy, Relocated, Relocation } from '@shared/files'
import { shownName } from '@shared/format'
import { errorText } from '../../lib/errors'
import { useNav } from '../../store/nav'
import { toast, toastError } from '../../store/toasts'
import { listenToBin, useBin } from '../quarantine/store'
import { lookingWords } from '../quarantine/words'
import { movedTitle } from './words'

export interface MoveState {
  /** The place asked about. */
  asked: { scanId: string; row: NodeRow } | null
  folder: string | null
  /** What to know about moving into that folder; null = still asked. */
  notes: string[] | null
  error: string | null
  /** The row on its way; its window may be hidden meanwhile. */
  going: NodeRow | null
  progress: Relocation | null
  stopping: boolean
  hidden: boolean
  done: { row: NodeRow; result: Relocated } | null
  cloud: { scanId: string; row: NodeRow } | null
  freeing: boolean
  freed: CloudFreed | null
  /** Copies without their name, from a move that was broken off. */
  left: LeftCopy[]
  leftError: string | null
  /** The one on its way to the quarantine. */
  putting: string | null
}

export const useMove = create<MoveState>(() => ({ asked: null, folder: null, notes: [], error: null, going: null, progress: null, stopping: false, hidden: false, done: null, cloud: null, freeing: false, freed: null, left: [], leftError: null, putting: null }))
const set = useMove.setState
const get = useMove.getState
/** What the quarantine waits for while the original is on its way there; „Przerwij” ends that too. */
export function useLooking(): string | null {
  const there = useMove((s) => s.progress?.phase === 'quarantine')
  const words = useBin((s) => lookingWords(s.progress))
  return there ? words : null
}

export function askMove(scanId: string, row: NodeRow): void {
  // One at a time: the window of the one under way says so.
  if (get().going) return set({ hidden: false })
  set({ asked: { scanId, row }, error: null, done: null })
  void check()
}

/** What the agent says about this thing in this folder, so that it is read before the click. */
async function check(): Promise<void> {
  const { asked, folder } = get()
  if (!asked || !folder) return
  set({ notes: null, error: null })
  const now = (): boolean => get().asked === asked && get().folder === folder
  try {
    const r = await window.rs.files.check(asked.scanId, asked.row.id, folder)
    if (now()) set(r.ok ? { notes: r.value } : { notes: [], error: r.error })
  } catch (e) {
    if (now()) set({ notes: [], error: errorText(e) })
  }
}

export function askFree(scanId: string, row: NodeRow): void {
  if (!get().freeing) set({ cloud: { scanId, row }, freed: null, error: null })
}

export async function pickFolder(): Promise<void> {
  try {
    const folder = await window.rs.files.pickFolder()
    if (!folder) return
    set({ folder })
    await check()
  } catch (e) {
    set({ error: errorText(e) })
  }
}

let listening = false
export async function startMove(): Promise<void> {
  const { asked, folder, going } = get()
  if (!asked || !folder || going) return
  if (!listening) {
    listening = true
    window.rs.files.onProgress((progress) => set({ progress }))
    listenToBin()
    // The click before it was about the copying; the waiting for the helper ends with one of its own.
    useBin.subscribe((now, was) => void (lookingWords(now.progress) && !lookingWords(was.progress) && set({ stopping: false })))
  }
  set({ going: asked.row, error: null, stopping: false, hidden: false })
  try {
    const r = await window.rs.files.move(asked.scanId, asked.row.id, folder)
    if (r.ok) set({ done: { row: asked.row, result: r.value }, asked: null })
    else if (r.code === STOPPED) {
      toast(r.error)
      set({ asked: null })
    } else set({ error: r.error })
  } catch (e) {
    set({ error: errorText(e) })
  }
  // The answer is worth a window also when the work went on without one.
  set({ going: null, progress: null, stopping: false, hidden: false })
  tellElsewhere(asked.row)
  void loadLeft()
}

/** The pages of a scan show the window of a finished move; on any other a message has to say it. */
function tellElsewhere(row: NodeRow): void {
  if (['disk', 'old'].includes(useNav.getState().page)) return
  const { done, error, asked } = get()
  const name = `„${shownName(row.name)}”`
  if (done?.row !== row) {
    if (asked && error) toastError(`Nie udało się przenieść ${name}. Szczegóły są na ekranie „Dysk”.`)
    return
  }
  if (done.result.original === 'bin') return void toast(`Przeniesiono ${name} na inny dysk. Oryginał leży w kwarantannie.`)
  // The copy is made, but the original is not simply in the quarantine: the message waits to be closed.
  const title = movedTitle(done.result, shownName(row.name))
  toastError(`${name}: ${title.charAt(0).toLowerCase()}${title.slice(1)}. Szczegóły są na ekranie „Dysk”.`)
}

export async function loadLeft(): Promise<void> {
  // The one under way is not left behind; its end asks again.
  if (get().going) return
  try {
    const r = await window.rs.files.left()
    if (r.ok) set({ left: r.value, leftError: null })
    // Another window of the program is moving something now.
    else if (r.code !== 'zajete') set({ leftError: r.error })
  } catch (e) {
    set({ leftError: errorText(e) })
  }
}

export async function putLeft(id: string): Promise<void> {
  if (get().putting) return
  set({ putting: id, leftError: null })
  try {
    const r = await window.rs.files.putLeft(id)
    if (r.ok) toast('Kopia leży w kwarantannie. Zanim ją opróżnisz, sprawdź, czy oryginał jest na swoim miejscu.')
    await loadLeft()
    if (!r.ok) set({ leftError: r.error })
  } catch (e) {
    set({ leftError: errorText(e) })
  }
  set({ putting: null })
}

export function stopMove(): void {
  set({ stopping: true })
  void window.rs.files.stop().catch((e: unknown) => set({ error: errorText(e), stopping: false }))
}

export async function startFree(): Promise<void> {
  const { cloud, freeing } = get()
  if (!cloud || freeing) return
  set({ freeing: true, error: null })
  try {
    const r = await window.rs.files.free(cloud.scanId, cloud.row.id)
    set(r.ok ? { freed: r.value } : { error: r.error })
  } catch (e) {
    set({ error: errorText(e) })
  }
  set({ freeing: false })
}
