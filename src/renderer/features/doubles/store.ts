/** The search for duplicates and what is chosen; it goes on while another page is shown. */
import { create } from 'zustand'
import { STOPPED } from '@shared/bin'
import type { DoubleFile, DoublesFound, DoublesProgress } from '@shared/doubles'
import { errorText } from '../../lib/errors'
import { useApp } from '../../store/app'

/** The question with what it was asked about: the list below may change while it is open. */
export interface Asked {
  run: number
  files: DoubleFile[]
  bytes: number
  disk: string
  /** How many of the files lie on network disks: Windows asks about them apart. Missing = none. */
  net?: number
}

export interface DoublesState {
  found: DoublesFound | null
  progress: DoublesProgress | null
  searching: boolean
  error: string | null
  chosen: ReadonlySet<number>
  minBytes: number
  others: boolean
  asking: Asked | null
  /** The list of what was not compared is open. */
  leftOpen: boolean
}

export const MB = 1024 ** 2
export const useDoubles = create<DoublesState>(() => ({ found: null, progress: null, searching: false, error: null, chosen: new Set(), minBytes: MB, others: false, asking: null, leftOpen: false }))

let started = false
export function listenToDoubles(): void {
  // On another page a file may have been marked „nie ruszać” since then.
  void reloadDoubles()
  if (started) return
  started = true
  window.rs.doubles.onProgress((progress) => {
    useDoubles.setState({ progress, searching: progress !== null && progress.phase !== 'zostaja' })
    // A search begun before the window was loaded again ends without a question of this one.
    if (!progress) void reloadDoubles()
  })
  window.rs.bin.onChange(() => void reloadDoubles())
  // „Cofnij” in a notice takes a mark back while the list is on view.
  useApp.subscribe((now, was) => {
    if (was.settings && now.settings?.keep.join('\n') !== was.settings.keep.join('\n')) void reloadDoubles()
  })
  void window.rs.doubles.progress().then((progress) => progress && useDoubles.setState({ progress, searching: progress.phase !== 'zostaja' }))
}

export async function reloadDoubles(): Promise<void> {
  const found = await window.rs.doubles.last()
  const kept = new Set(found?.groups.flatMap((g) => g.files).filter((f) => f.keep).map((f) => f.id))
  useDoubles.setState((s) => ({ found, chosen: s.found?.run === found?.run ? new Set([...s.chosen].filter((id) => !kept.has(id))) : new Set() }))
}

export async function findDoubles(scanIds: string[]): Promise<void> {
  if (useDoubles.getState().searching) return
  useDoubles.setState({ searching: true, error: null, chosen: new Set() })
  try {
    const r = await window.rs.doubles.find({ scanIds, minBytes: useDoubles.getState().minBytes })
    // The numbers of files begin anew with every search.
    if (r.ok) useDoubles.setState({ found: r.value, chosen: new Set() })
    else if (r.code !== STOPPED) useDoubles.setState({ error: r.error })
  } catch (e) {
    useDoubles.setState({ error: errorText(e) })
  } finally {
    useDoubles.setState({ searching: false, progress: null })
  }
}

export const choose = (ids: readonly number[], on: boolean): void =>
  useDoubles.setState((s) => {
    // The list on the screen is about to be replaced.
    if (s.searching) return s
    const chosen = new Set(s.chosen)
    for (const id of ids) if (on) chosen.add(id)
      else chosen.delete(id)
    return { chosen }
  })
