/** Moving to another disk and leaving things only in the cloud. A move may take an hour, so it goes on beside the window. */
import { create } from 'zustand'
import type { NodeRow } from '@shared/api'
import { STOPPED } from '@shared/bin'
import type { CloudFreed, Relocated, Relocation } from '@shared/files'
import { errorText } from '../../lib/errors'
import { toast } from '../../store/toasts'

export interface MoveState {
  /** The place asked about. */
  asked: { scanId: string; row: NodeRow } | null
  folder: string | null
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
}

export const useMove = create<MoveState>(() => ({ asked: null, folder: null, error: null, going: null, progress: null, stopping: false, hidden: false, done: null, cloud: null, freeing: false, freed: null }))
const set = useMove.setState
const get = useMove.getState

export function askMove(scanId: string, row: NodeRow): void {
  // One at a time: the window of the one under way says so.
  if (get().going) return set({ hidden: false })
  set({ asked: { scanId, row }, error: null, done: null })
}
export function askFree(scanId: string, row: NodeRow): void {
  if (!get().freeing) set({ cloud: { scanId, row }, freed: null, error: null })
}

export async function pickFolder(): Promise<void> {
  try {
    const folder = await window.rs.files.pickFolder()
    if (folder) set({ folder, error: null })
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
