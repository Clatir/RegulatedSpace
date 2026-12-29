/** The categories with their numbers, shared by „Czyszczenie” and „Do zrobienia” so that both count the same. */
import { create } from 'zustand'
import { PICK_DAYS, programName } from '@shared/catalog'
import type { CleanAsk, CleanDone, CleanList, CleanPlace, CleanReady, CleanSeen, CleanStep, RunningApp } from '@shared/clean'
import { errorText } from '../../lib/errors'
import { remember } from '../../lib/remember'
import { useApp } from '../../store/app'
import { go } from '../../store/nav'
import { toast, toastError } from '../../store/toasts'
import { useBin } from '../quarantine/store'
import { askAgain, type DiskState, useDisk } from '../scan/store'

export interface CleanState {
  data: CleanList | null
  error: string | null
  loading: boolean
  ticked: ReadonlySet<string>
  /** Single things ticked in a category that is never taken whole, by path. */
  picked: ReadonlyMap<string, CleanPlace>
  /** The age of what such a category shows. */
  days: number
  /** The categories whose details are open. */
  open: ReadonlySet<string>
  showEmpty: boolean
  running: boolean
  step: CleanStep | null
  /** The answer of the last cleaning until its window is closed. */
  finished: CleanDone[] | null
  /** Asked to close and still here: the next step costs unsaved work, so it is asked about. */
  force: RunningApp | null
  /** Asked for from another page: its row is brought into view once. */
  shown: string | null
  /** The one a click elsewhere led to stays in the list also with nothing in it, until the next cleaning. */
  led: string | null
}

export const useClean = create<CleanState>(() => ({ data: null, error: null, loading: false, ticked: new Set(), picked: new Map(), days: PICK_DAYS.first, open: new Set(), showEmpty: false, running: false, step: null, finished: null, force: null, shown: null, led: null }))
const set = useClean.setState
remember(useClean, 'clean', { days: (v) => Number.isInteger(v) && (v as number) >= PICK_DAYS.least && (v as number) <= PICK_DAYS.most })

let round = 0
/** The rows on view stay while they are read again. */
export async function reloadClean(): Promise<void> {
  const mine = ++round
  set({ loading: true })
  let next: Partial<CleanState>
  try {
    const r = await window.rs.clean.list(useClean.getState().days)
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
    window.rs.clean.onStep((step) => set({ step }))
    // A new scan, a change of „nie ruszać” or of the quarantine: other numbers.
    const ids = (s: DiskState): string => (s.scans ?? []).map((x) => x.id).join()
    useDisk.subscribe((now, was) => void ((now.rev !== was.rev || (now.scans !== was.scans && was.scans && ids(now) !== ids(was))) && reloadClean()))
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
export const setDays = async (days: number): Promise<void> => {
  set({ days })
  await reloadClean()
}
export const pick = (rows: readonly CleanPlace[], on: boolean): void =>
  set((s) => {
    const next = new Map(s.picked)
    for (const r of rows) {
      if (on) next.set(r.path, r)
      else next.delete(r.path)
    }
    return { picked: next }
  })
/** What is no longer on the list is no longer ticked, and what is there has the numbers of the list. */
export const keepPicked = (rows: readonly CleanPlace[]): void =>
  set((s) => (s.picked.size ? { picked: new Map(rows.filter((r) => s.picked.has(r.path)).map((r) => [r.path, r])) } : {}))
/** From another page: the category with its details open. */
export function showCategory(id: string): void {
  set((s) => ({ open: new Set([...s.open, id]), shown: id, led: id }))
  go('clean')
}
export const toggleOpen = (id: string): void => set((s) => ({ open: flip(s.open, id) }))

/** The same places on the disk, now; a sentence when that failed. An empty list forgets the last measurement. */
export async function measureClean(asks: CleanAsk[]): Promise<CleanReady[] | string> {
  try {
    const r = await window.rs.clean.measure(asks, useClean.getState().days)
    return r.ok ? r.value : r.error
  } catch (e) {
    return errorText(e)
  }
}

/** The numbers go along: when one is no longer true, nothing moves. */
export async function runClean(seen: CleanSeen[], forGood = false): Promise<string | null> {
  if (useClean.getState().running) return null
  set({ running: true })
  try {
    const r = await window.rs.clean.run(seen, forGood)
    if (!r.ok) return r.error
    set({ finished: r.value, ticked: new Set(), picked: new Map(), led: null })
    // What Windows removed for good is marked in the rows of the disk page too.
    askAgain()
    return null
  } catch (e) {
    return errorText(e)
  } finally {
    set({ running: false })
    void reloadClean()
  }
}

export async function closeApp(app: RunningApp, force: boolean): Promise<void> {
  const name = programName(app.name)
  try {
    // Without a window a request has nowhere to go.
    if (!force && app.windows === 0) return set({ force: app })
    const r = await window.rs.clean.close({ pid: app.pid, born: app.born, name: app.name }, force)
    if (!r.ok) return void toastError(r.error)
    await reloadClean()
    if (r.value === 'zamknięty') return void toast(`Program ${name} jest zamknięty.`)
    if (r.value === 'nie wiadomo') return void toastError(`Nie wiadomo, czy ${name} się zamknął, bo lista otwartych programów nie odpowiada. Kliknij „Odśwież”.`)
    if (force) toastError(`Program ${name} nadal działa.`)
    else set({ force: app })
  } catch (e) {
    toastError(e)
  }
}
