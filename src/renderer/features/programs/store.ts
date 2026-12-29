/**
 * The installed programs, shared by „Programy” and „Do zrobienia” so that both count the same, and the uninstalling that
 * may be under way, of one program or of several in a queue: it is followed also while another page is shown.
 */
import { create } from 'zustand'
import type { KeepReason, ProgramRow, ProgramsList, QueueRow, UninstallResult } from '@shared/programs'
import type { Protected } from '@shared/slow'
import { errorText } from '../../lib/errors'
import { useApp } from '../../store/app'
import { useNav } from '../../store/nav'
import { toast, toastError, toastUndo } from '../../store/toasts'
import { guarded, type ProgramFilter, type ProgramSortKey } from './words'

/** What is still known of a program once it is off the list. */
export type Gone = Pick<ProgramRow, 'id' | 'name' | 'source' | 'builtIn'>

export interface ProgramsState {
  data: ProgramsList | null
  error: string | null
  loading: boolean
  filter: ProgramFilter
  query: string
  sort: { key: ProgramSortKey; desc: boolean }
  selected: string | null
  /** Chosen for the queue, by their ids, in the order they were chosen. */
  ticked: readonly string[]
  /** How many the last range left out, because they are chosen one by one. */
  leftOut: number
  /** The one an uninstaller works on now, alone or in the queue. */
  uninstalling: Pick<ProgramRow, 'id' | 'name'> | null
  /** Empty = no queue is under way. */
  queue: readonly QueueRow[]
  /** The question before an uninstall, asked away from „Programy”. `guard`: of the file it was pointed at by. */
  asking: { program: ProgramRow; guard: Protected | null } | null
  /** The answer of the last uninstall until its window is closed. */
  finished: { program: Gone; result: UninstallResult } | null
  /** The same for a whole queue. */
  queueResult: readonly QueueRow[] | null
  /** Games whose removal the person finishes in the window of their library. */
  waiting: Gone[]
}

export const usePrograms = create<ProgramsState>(() => ({ data: null, error: null, loading: false, filter: 'wszystkie', query: '', sort: { key: 'bytes', desc: true }, selected: null, ticked: [], leftOut: 0, uninstalling: null, queue: [], asking: null, finished: null, queueResult: null, waiting: [] }))

const set = usePrograms.setState

let round = 0
/** The rows on view stay while they are read again. */
export async function reloadPrograms(): Promise<void> {
  const mine = ++round
  set({ loading: true })
  let next: Partial<ProgramsState>
  try {
    const r = await window.rs.programs.list()
    next = r.ok ? { data: r.value, error: null } : { data: null, error: r.error }
  } catch (e) {
    next = { data: null, error: errorText(e) }
  }
  if (mine !== round) return
  set({ ...next, loading: false })
  if (next.data) await lookForWaited(next.data.rows)
}

/** A game that left the list since its library was opened: now what it left behind can be looked for. */
async function lookForWaited(rows: readonly ProgramRow[]): Promise<void> {
  for (const program of usePrograms.getState().waiting) {
    if (rows.some((r) => r.id === program.id)) continue
    const open = usePrograms.getState().finished
    // The window of another program is being read, or a queue will tell of all at once: this one waits for the next look.
    if ((open && open.program.id !== program.id) || usePrograms.getState().queueResult || usePrograms.getState().queue.length) return
    set((s) => ({ waiting: s.waiting.filter((w) => w.id !== program.id) }))
    try {
      const r = await window.rs.programs.leftovers(program.id)
      if (r.ok && r.value.gone) tellFinished(program, r.value)
      else if (!r.ok) toastError(`Nie udało się sprawdzić, co zostało po „${program.name}”. ${r.error}`)
    } catch (e) {
      toastError(e)
    }
  }
}

/** The pages that show the window with the result. */
const showsResult = (): boolean => ['programs', 'disk', 'slow'].includes(useNav.getState().page)

function tellFinished(program: Gone, result: UninstallResult): void {
  set({ finished: { program, result } })
  if (!showsResult()) toast(`„${program.name}”: wynik odinstalowania jest na ekranie „Programy”.`)
}

let started = false
export function loadPrograms(): void {
  if (!started) {
    started = true
    followQueue()
    // Back from the window of the library: the game may be gone.
    window.addEventListener('focus', () => {
      if (usePrograms.getState().waiting.length) void reloadPrograms()
    })
    useApp.subscribe((now, was) => {
      if ((now.helper?.agent === 'running' && was.helper?.agent !== 'running') || (now.helper?.helper?.state === 'ready' && was.helper?.helper?.state !== 'ready')) void reloadPrograms()
    })
  }
  void reloadPrograms()
}

export async function setMonths(months: number): Promise<void> {
  const now = useApp.getState().settings?.programs
  if (!now || now.months === months) return
  try {
    useApp.setState({ settings: await window.rs.settings.set({ programs: { ...now, months } }) })
    await reloadPrograms()
  } catch (e) {
    toastError(e)
  }
}

async function mark(id: string, reason: KeepReason | null): Promise<boolean> {
  const r = await window.rs.programs.keep(id, reason)
  if (!r.ok) toastError(r.error)
  else await reloadPrograms()
  return r.ok
}

/** „Zostaw” with its reason, or null to take it back; either can be undone. */
export async function keepProgram(row: ProgramRow, reason: KeepReason | null): Promise<void> {
  const before = row.keepReason
  try {
    if (await mark(row.id, reason)) toastUndo(reason ? `Zostawiono „${row.name}” (${reason}).` : `„${row.name}” nie jest już zostawiony.`, () => mark(row.id, before))
  } catch (e) {
    toastError(e)
  }
}

/** Pointed at on the disk: its uninstaller starts at once. Our question comes first only where no other would, or where more than the program is at stake. */
export function uninstallHere(row: ProgramRow, guard: Protected | null = null): void {
  if (row.quiet || row.builtIn || row.essential || row.protected || guard) set({ asking: { program: row, guard } })
  else void uninstall(row)
}

/** One at a time (D28); resolves when the program's own uninstaller and all it opened have ended. */
export async function uninstall(row: ProgramRow): Promise<void> {
  if (usePrograms.getState().uninstalling) return
  set({ uninstalling: row, finished: null })
  try {
    const r = await window.rs.programs.uninstall(row.id)
    if (!r.ok) toastError(`Nie udało się odinstalować „${row.name}”. ${r.error}`)
    else {
      if (r.value.launcher && !r.value.gone) set((s) => ({ waiting: [...s.waiting.filter((w) => w.id !== row.id), row] }))
      tellFinished(row, r.value)
    }
  } catch (e) {
    toastError(e)
  }
  set({ uninstalling: null })
  await reloadPrograms()
}

const done = (rows: readonly QueueRow[]): number => rows.filter((r) => r.state === 'odinstalowany').length

/** The queue as the main process tells it, also to a page that was loaded anew in the middle of it. */
function takeQueue(rows: QueueRow[]): void {
  const was = usePrograms.getState()
  const now = rows.find((r) => r.state === 'trwa')
  if (now) {
    set({ queue: rows, uninstalling: { id: now.id, name: now.name }, ...(!was.queue.length && { ticked: [], leftOut: 0 }) })
    // The list and every sum above it are without the ones that are gone.
    if (done(rows) > done(was.queue)) void reloadPrograms()
    return
  }
  if (!rows.length) return set({ queue: [], queueResult: null, ...(was.queue.length && { uninstalling: null }) })
  // Only Steam finishes in a window of its own, so a game no longer on the list was one of its.
  const library = rows.filter((r) => r.state === 'biblioteka').map((r): Gone => was.data?.rows.find((p) => p.id === r.id) ?? { id: r.id, name: r.name, source: 'steam', builtIn: false })
  set({ queue: [], uninstalling: null, finished: null, queueResult: rows, waiting: [...was.waiting.filter((w) => !rows.some((r) => r.id === w.id)), ...library] })
  if (!showsResult()) toast('Kolejka odinstalowania się skończyła. Wynik jest na ekranie „Programy”.')
  void reloadPrograms()
}

function followQueue(): void {
  let told = false
  window.rs.programs.onQueue((rows) => {
    told = true
    takeQueue(rows)
  })
  void window.rs.programs
    .queue()
    .then((rows) => {
      if (!told && rows.length) takeQueue(rows)
    })
    .catch(toastError)
}

export function tick(row: ProgramRow): void {
  if (!row.canUninstall) return
  set((s) => ({ ticked: s.ticked.includes(row.id) ? s.ticked.filter((id) => id !== row.id) : [...s.ticked, row.id], leftOut: 0 }))
}

/** A range takes only programs with nothing else at stake; the others need a click of their own. */
export function tickRange(rows: readonly ProgramRow[]): void {
  set((s) => {
    const fresh = rows.filter((r) => r.canUninstall && !s.ticked.includes(r.id))
    return { ticked: [...s.ticked, ...fresh.filter((r) => !guarded(r)).map((r) => r.id)], leftOut: fresh.filter(guarded).length }
  })
}

export const untick = (): void => set({ ticked: [], leftOut: 0 })

/** One after another (D53). The answer is told by `takeQueue`, as it is to a page loaded anew. */
export async function uninstallMany(rows: readonly ProgramRow[]): Promise<void> {
  if (usePrograms.getState().uninstalling || !rows.length) return
  set({ uninstalling: rows[0]!, finished: null, queueResult: null })
  let error: string | null = null
  try {
    const r = await window.rs.programs.uninstallMany(rows.map((r) => r.id))
    if (!r.ok) error = r.error
  } catch (e) {
    error = errorText(e)
  }
  if (error === null) return
  toastError(`Nie zaczęto odinstalowania. ${error}`)
  if (!usePrograms.getState().queue.length) set({ uninstalling: null })
}

/** The one that works now is finished by the person; the rest stays as it is. */
export const stopQueue = (): void => void window.rs.programs.stopQueue().catch(toastError)

/** The result was read: the main process forgets it too. */
export function closeQueueResult(): void {
  set({ queueResult: null })
  stopQueue()
  if (usePrograms.getState().waiting.length) void reloadPrograms()
}
