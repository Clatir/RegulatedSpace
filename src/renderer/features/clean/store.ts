/** The categories with their numbers, shared by „Czyszczenie” and „Do zrobienia” so that both count the same. */
import { create } from 'zustand'
import { STOPPED, UNKNOWN } from '@shared/bin'
import { categoryOf, PICK_DAYS, programName } from '@shared/catalog'
import type { PutResult } from '@shared/quarantine'
import type { CleanAsk, CleanDone, CleanList, CleanPlace, CleanReady, CleanSeen, CleanStep, RunningApp } from '@shared/clean'
import { errorText } from '../../lib/errors'
import { remember } from '../../lib/remember'
import { useApp } from '../../store/app'
import { go } from '../../store/nav'
import { toast, toastError } from '../../store/toasts'
import { useBin } from '../quarantine/store'
import { lookingWords } from '../quarantine/words'
import { askAgain, type DiskState, useDisk } from '../scan/store'

/** The question before a cleaning and the work after it. It lives beside the pages, because either may take minutes: its window can be hidden. */
export interface Question {
  asks: CleanAsk[]
  /** null = being measured. */
  ready: CleanReady[] | null
  error: string | null
  hidden: boolean
  /** The window came back by itself, so no key of somebody who is typing may press anything in it. */
  unasked: boolean
  stopping: boolean
}

export interface CleanState {
  data: CleanList | null
  /** When `data` were read, and for what age: a later `error` takes nothing from the page but the certainty. */
  readAt: number
  readDays: number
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
  question: Question | null
  running: boolean
  step: CleanStep | null
  /** The answer of the last cleaning until its window is closed. */
  finished: CleanDone[] | null
  /** What that cleaning was asked for, and whether its window was hidden when it ended. */
  asked: CleanAsk[]
  away: boolean
  /** Asked to close and still here: the next step costs unsaved work, so it is asked about. */
  force: RunningApp | null
  /** Asked for from another page: its row is brought into view once. */
  shown: string | null
  /** The one a click elsewhere led to stays in the list also with nothing in it, until the next cleaning. */
  led: string | null
}

export const useClean = create<CleanState>(() => ({ data: null, readAt: 0, readDays: 0, error: null, loading: false, ticked: new Set(), picked: new Map(), days: PICK_DAYS.first, open: new Set(), showEmpty: false, question: null, running: false, step: null, finished: null, asked: [], away: false, force: null, shown: null, led: null }))
const set = useClean.setState
remember(useClean, 'clean', { days: (v) => Number.isInteger(v) && (v as number) >= PICK_DAYS.least && (v as number) <= PICK_DAYS.most })

let round = 0
/** The rows on view stay while they are read again, and also when that fails; only those of another age than the chosen one do not. */
export async function reloadClean(): Promise<void> {
  const mine = ++round
  const { days } = useClean.getState()
  set({ loading: true })
  const failed = (error: string) => (s: CleanState): Partial<CleanState> => ({ error, ...(s.readDays !== days && { data: null }) })
  let next: Partial<CleanState> | ((s: CleanState) => Partial<CleanState>)
  try {
    const r = await window.rs.clean.list(days)
    next = r.ok ? { data: r.value, readAt: Date.now(), readDays: days, error: null } : failed(r.error)
  } catch (e) {
    next = failed(errorText(e))
  }
  if (mine !== round) return
  set(next)
  set({ loading: false })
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
    // The click before it was about the parts to come; the waiting for the helper ends with one of its own.
    useBin.subscribe((now, was) => void (lookingWords(now.progress) && !lookingWords(was.progress) && change({ stopping: false })))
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

const change = (next: Partial<Question>): void => set((s) => (s.question ? { question: { ...s.question, ...next } } : s))
/** Whatever there is to answer brings the window back. */
const answer = (next: Partial<Question>): void => set((s) => (s.question ? { question: { ...s.question, ...next, hidden: false, unasked: s.question.unasked || s.question.hidden, stopping: false } } : s))

export const hideQuestion = (): void => change({ hidden: true })
export const showQuestion = (): void => change({ hidden: false, unasked: false })

let questions = 0
/** Asks the disk itself first: the button then says what is there now, and the cleaning is held to that. One question at a time. */
export async function askClean(asks: CleanAsk[]): Promise<void> {
  const { question, running, days } = useClean.getState()
  if (question || running) return showQuestion()
  const mine = ++questions
  set({ question: { asks, ready: null, error: null, hidden: false, unasked: false, stopping: false } })
  const next = await window.rs.clean.measure(asks, days).then(
    (r): Partial<Question> => (r.ok ? { ready: r.value } : { error: r.error }),
    (e: unknown): Partial<Question> => ({ error: errorText(e) })
  )
  if (mine === questions && useClean.getState().question) answer(next)
}

/** Work that goes on is only hidden. */
export function closeQuestion(): void {
  if (useClean.getState().running) return hideQuestion()
  questions++
  set({ question: null })
  // An empty list ends the measuring and forgets what it had.
  void window.rs.clean.measure([], useClean.getState().days).catch(() => undefined)
}

export const stopQuestion = (): void => {
  change({ stopping: true })
  void window.rs.bin.stop()
}

/** What lies in the quarantine is not at its place, and of what nobody knows the place of it is not said either. */
const staysThere = (r: PutResult): boolean => !r.id && r.code !== UNKNOWN
/** Whether something of the category is still at its place. */
const stays = (d: CleanDone): boolean => d.refused.some(staysThere) || (d.skipped !== null && !d.waiting?.length && !d.unsure)
/** Of the things ticked one by one, those that are still there. */
function left(done: readonly CleanDone[], picked: readonly string[]): string[] {
  const d = done.find((x) => categoryOf(x.id)?.pick)
  if (!d) return [...picked]
  if (!stays(d)) return []
  const away = new Set(d.refused.filter((r) => !staysThere(r)).map((r) => r.path))
  const rest = picked.filter((p) => !away.has(p))
  // After „Nie” everything is back, except what lies in the quarantine for a reason of its own.
  if (ownChoice(d.why)) return rest
  const refused = new Set(d.refused.filter(staysThere).map((r) => r.path))
  return refused.size || d.ids.length ? rest.filter((p) => refused.has(p)) : rest
}
const OWN: readonly (string | undefined)[] = ['zgoda', STOPPED]
/** The person's own „Nie” or „Przerwij” is no failure (ui.md). */
export const ownChoice = (code: string | undefined): boolean => OWN.includes(code)

/** What the last cleaning left because of the person's own „Nie” or „Przerwij”: the same question again. */
export function leftToAsk(done: readonly CleanDone[], asked: readonly CleanAsk[]): CleanAsk[] {
  const ids = new Set(done.filter((d) => stays(d) && (ownChoice(d.why) || d.refused.some((r) => staysThere(r) && ownChoice(r.code)))).map((d) => d.id))
  return asked.flatMap((a) => (!ids.has(a.id) ? [] : a.only ? [{ ...a, only: left(done, a.only) }] : [a])).filter((a) => !a.only || a.only.length)
}

/** The numbers go along: when one is no longer true, nothing moves. */
export async function runClean(seen: CleanSeen[], forGood = false): Promise<void> {
  const { running, question } = useClean.getState()
  if (running) return
  set({ running: true })
  change({ error: null, stopping: false })
  try {
    const r = await window.rs.clean.run(seen, forGood)
    if (!r.ok) return answer({ error: r.error })
    const done = r.value
    const gone = new Set(done.filter((d) => !stays(d)).map((d) => d.id))
    // What the measurement left out was not touched, so it stays ticked.
    const went = new Set((question?.ready ?? []).flatMap((q) => q.items.map((i) => i.path)))
    set((s) => {
      const still = new Set(left(done, [...s.picked.keys()]))
      return {
        question: null,
        finished: done,
        asked: question?.asks ?? [],
        away: s.question?.hidden ?? false,
        // What has stayed is still what the person wanted to clean.
        ticked: new Set([...s.ticked].filter((id) => !gone.has(id))),
        picked: new Map([...s.picked].filter(([path]) => !went.has(path) || still.has(path))),
        led: null
      }
    })
    // What Windows removed for good is marked in the rows of the disk page too.
    askAgain()
  } catch (e) {
    answer({ error: errorText(e) })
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
