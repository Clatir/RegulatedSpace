/** The categories with their numbers, shared by „Czyszczenie” and „Do zrobienia” so that both count the same. */
import { create } from 'zustand'
import type { CleanDone, CleanList, RunningApp } from '@shared/clean'
import { errorText } from '../../lib/errors'
import { useApp } from '../../store/app'
import { toast, toastError } from '../../store/toasts'
import { useBin } from '../quarantine/store'
import { useDisk } from '../scan/store'

export interface CleanState {
  data: CleanList | null
  error: string | null
  loading: boolean
  ticked: ReadonlySet<string>
  /** The categories whose details are open. */
  open: ReadonlySet<string>
  showEmpty: boolean
  running: boolean
  /** The answer of the last cleaning until its window is closed. */
  finished: CleanDone[] | null
  /** Asked to close and still here: the next step costs unsaved work, so it is asked about. */
  force: RunningApp | null
}

export const useClean = create<CleanState>(() => ({ data: null, error: null, loading: false, ticked: new Set(), open: new Set(), showEmpty: false, running: false, finished: null, force: null }))
const set = useClean.setState

let round = 0
/** The rows on view stay while they are read again. */
export async function reloadClean(): Promise<void> {
  const mine = ++round
  set({ loading: true })
  let next: Partial<CleanState>
  try {
    const r = await window.rs.clean.list()
    next = r.ok ? { data: r.value, error: null } : { data: null, error: r.error }
  } catch (e) {
    next = { data: null, error: errorText(e) }
  }
  if (mine === round) set({ ...next, loading: false })
}

let started = false
export function loadClean(): void {
  if (!started) {
    started = true
    // A new scan, a change of „nie ruszać” or of the quarantine: other numbers.
    useDisk.subscribe((now, was) => void (now.rev !== was.rev && reloadClean()))
    useBin.subscribe((now, was) => void (now.changes !== was.changes && !useClean.getState().running && reloadClean()))
    useApp.subscribe((now, was) => void (now.helper?.agent === 'running' && was.helper?.agent !== 'running' && reloadClean()))
  }
  void reloadClean()
}

const flip = (all: ReadonlySet<string>, id: string): Set<string> => {
  const next = new Set(all)
  if (!next.delete(id)) next.add(id)
  return next
}
export const tick = (id: string): void => set((s) => ({ ticked: flip(s.ticked, id) }))
export const setTicked = (ids: readonly string[], on: boolean): void => set((s) => ({ ticked: on ? new Set([...s.ticked, ...ids]) : new Set([...s.ticked].filter((t) => !ids.includes(t))) }))
export const toggleOpen = (id: string): void => set((s) => ({ open: flip(s.open, id) }))

/** The numbers go along: when one is no longer true, nothing moves. */
export async function runClean(seen: { id: string; files: number; bytes: number }[]): Promise<string | null> {
  if (useClean.getState().running) return null
  set({ running: true })
  try {
    const r = await window.rs.clean.run(seen)
    if (!r.ok) return r.error
    set({ finished: r.value, ticked: new Set() })
    return null
  } catch (e) {
    return errorText(e)
  } finally {
    set({ running: false })
    void reloadClean()
  }
}

/** A window that asks about an unsaved file keeps its program open for a while. */
const CLOSING_MS = 4000

export async function closeApp(app: RunningApp, force: boolean): Promise<void> {
  try {
    // Without a window a request has nowhere to go.
    if (!force && app.title === null) return set({ force: app })
    const r = await window.rs.clean.close({ pid: app.pid, born: app.born }, force)
    if (!r.ok) return void toastError(r.error)
    const until = Date.now() + CLOSING_MS
    let here: RunningApp | undefined
    do {
      await new Promise((ok) => setTimeout(ok, 500))
      await reloadClean()
      here = useClean.getState().data?.rows.flatMap((x) => x.running ?? []).find((a) => a.pid === app.pid)
    } while (here && Date.now() < until)
    if (!here) return void toast(`Program ${app.name} jest zamknięty.`)
    if (force) toastError(`Program ${app.name} nadal działa.`)
    else set({ force: here })
  } catch (e) {
    toastError(e)
  }
}
