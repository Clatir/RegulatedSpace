/** The search for duplicates and what is chosen; it goes on while another page is shown. */
import { create } from 'zustand'
import { STOPPED } from '@shared/bin'
import { freedBy, type DoubleFile, type DoublesFound, type DoublesProgress, type DoublesTaken } from '@shared/doubles'
import type { PutResult } from '@shared/quarantine'
import { errorText } from '../../lib/errors'
import { useApp } from '../../store/app'
import { apartFromLeft, askAgain } from '../quarantine/purge'
import { apartFromStopped, removedWords, toastMoved } from '../quarantine/store'
import type { PassedOver } from './model'

/** The question with what it was asked about: the list below may change while it is open. */
export interface Asked {
  run: number
  files: DoubleFile[]
  bytes: number
  disk: string
  /** How many of the files lie on network disks: Windows asks about them apart. Missing = none. */
  net?: number
}

/** `calm`: the person's own answer, not a failure. */
export type Step = { at: 'ask' } | { at: 'move'; forGood: boolean } | { at: 'failed'; error: string; calm: boolean } | { at: 'left'; refused: PutResult[]; lost: DoublesTaken['lost']; error: string | null; unsure?: true }

export interface DoublesState {
  found: DoublesFound | null
  progress: DoublesProgress | null
  searching: boolean
  error: string | null
  chosen: ReadonlySet<number>
  /** What „Zaznacz resztę” left alone and why; null = it was not pressed since. */
  passed: PassedOver | null
  minBytes: number
  others: boolean
  /** The question, the work after it and what stayed. It lives beside the pages, so its window can be hidden and the end comes wherever the person is. */
  asking: Asked | null
  step: Step
  hidden: boolean
  /** The window came back by itself, so no key of somebody who is typing may press anything in it. */
  unasked: boolean
  /** The list of what was not compared is open. */
  leftOpen: boolean
}

export const MB = 1024 ** 2
export const useDoubles = create<DoublesState>(() => ({ found: null, progress: null, searching: false, error: null, chosen: new Set(), passed: null, minBytes: MB, others: false, asking: null, step: { at: 'ask' }, hidden: false, unasked: false, leftOpen: false }))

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
  useDoubles.setState({ searching: true, error: null, chosen: new Set(), passed: null })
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
    if (s.searching || s.step.at === 'move') return s
    const chosen = new Set(s.chosen)
    for (const id of ids) if (on) chosen.add(id)
      else chosen.delete(id)
    return { chosen }
  })

export const askDoubles = (asking: Asked): void => useDoubles.setState((s) => (s.step.at === 'move' ? { hidden: false } : { asking, step: { at: 'ask' }, hidden: false, unasked: false }))
export const hideDoubles = (): void => useDoubles.setState({ hidden: true })
export const showDoubles = (): void => useDoubles.setState({ hidden: false, unasked: false })
/** Work that goes on is only hidden. */
export const closeDoubles = (): void => useDoubles.setState((s) => (s.step.at === 'move' ? { hidden: true } : { asking: null, step: { at: 'ask' }, hidden: false, unasked: false }))

export async function takeDoubles(forGood: boolean): Promise<void> {
  const { asking: asked, step } = useDoubles.getState()
  if (!asked || step.at === 'move') return
  /** Whatever there is to answer brings the window back. */
  const over = (next: Step | null): void => useDoubles.setState((s) => (next ? { step: next, unasked: s.unasked || s.hidden, hidden: false } : { asking: null, step: { at: 'ask' }, hidden: false, unasked: false }))
  const failed = (error: string, code?: string): void => over({ at: 'failed', error, calm: code === 'zgoda' || code === STOPPED })
  useDoubles.setState({ step: { at: 'move', forGood } })
  try {
    const r = await window.rs.doubles.take(asked.run, asked.files.map((f) => f.id), forGood)
    if (!r.ok) return failed(r.error, r.code)
    const { results, lost, removed, notRemoved, code, waiting, unsure } = r.value
    const sizes = new Map(asked.files.map((f) => [f.path, freedBy(f)]))
    if (!forGood) toastMoved(results, (path) => sizes.get(path) ?? 0)
    useDoubles.setState({ chosen: new Set() })
    await reloadDoubles()
    const stayed = results.filter((x) => !x.id || x.error)
    const refused = apartFromStopped(forGood ? apartFromLeft(stayed, removed?.places ? removedWords(removed, asked.files.some((f) => f.shared)) : null) : stayed)
    if (waiting) askAgain(waiting, notRemoved ?? '')
    if (refused.length || lost.length || unsure) over({ at: 'left', refused, lost, error: waiting ? null : notRemoved, ...(unsure && { unsure }) })
    else if (notRemoved && !waiting) failed(notRemoved, code)
    else over(null)
  } catch (e) {
    failed(errorText(e))
  }
}
