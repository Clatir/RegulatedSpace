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
import { guarded, tickBlock, type ProgramFilter, type ProgramSortKey } from './words'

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
  /** What became of the last queue, to be shown again until the next one begins. */
  lastQueue: readonly QueueRow[] | null
  /** Programs whose removal the person finishes in another window: of a library of games, or of an uninstaller nobody waits for any more. */
  waiting: Gone[]
}

export const usePrograms = create<ProgramsState>(() => ({ data: null, error: null, loading: false, filter: 'wszystkie', query: '', sort: { key: 'bytes', desc: true }, selected: null, ticked: [], leftOut: 0, uninstalling: null, queue: [], asking: null, finished: null, queueResult: null, lastQueue: null, waiting: [] }))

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
      if (r.ok && r.value.gone) {
        set((s) => ({ lastQueue: s.lastQueue?.map((q): QueueRow => (q.id === program.id ? { id: q.id, name: q.name, source: q.source, state: 'odinstalowany', result: r.value } : q)) ?? null }))
        tellFinished(program, r.value)
      } else if (!r.ok) toastError(`Nie udało się sprawdzić, co zostało po „${program.name}”. ${r.error}`)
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
    // Without the helper nobody knows how it ended, so it is not called a failure.
    if (!r.ok) toastError(r.code === 'agent' ? r.error : `Nie udało się odinstalować „${row.name}”. ${r.error}`)
    else {
      if (!r.value.gone && (r.value.launcher || r.value.waited === false)) set((s) => ({ waiting: [...s.waiting.filter((w) => w.id !== row.id), row] }))
      tellFinished(row, r.value)
    }
  } catch (e) {
    toastError(e)
  }
  set({ uninstalling: null })
  await reloadPrograms()
}

const done = (rows: readonly QueueRow[]): number => rows.filter((r) => r.state === 'odinstalowany').length

/** The queue as the main process tells it, also to a page that was loaded anew; `before` = it had ended before that. */
function takeQueue(rows: QueueRow[], before = false): void {
  const was = usePrograms.getState()
  const now = rows.find((r) => r.state === 'trwa')
  if (now) {
    set({ queue: rows, uninstalling: { id: now.id, name: now.name }, lastQueue: null, queueResult: null, ...(!was.queue.length && { ticked: [], leftOut: 0 }) })
    // The list and every sum above it are without the ones that are gone.
    if (done(rows) > done(was.queue)) void reloadPrograms()
    return
  }
  const elsewhere = rows
    .filter((r) => r.state === 'biblioteka' || (r.state === 'zostal' && r.result?.waited === false))
    .map((r): Gone => was.data?.rows.find((p) => p.id === r.id) ?? { id: r.id, name: r.name, source: r.source ?? 'windows', builtIn: false })
  set({ lastQueue: rows, waiting: [...was.waiting.filter((w) => !rows.some((r) => r.id === w.id)), ...elsewhere] })
  if (before) return
  set({ queue: [], uninstalling: null, finished: null, queueResult: rows })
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
      if (!told && rows.length) takeQueue(rows, true)
    })
    .catch(toastError)
}

export function tick(row: ProgramRow): void {
  if (tickBlock(row)) return
  lastRange = null
  set((s) => ({ ticked: s.ticked.includes(row.id) ? s.ticked.filter((id) => id !== row.id) : [...s.ticked, row.id], leftOut: 0 }))
}

/** What the last range added, on which list and from which row: the next one from there takes its place, as on „Dysk”. A box pressed by hand closes it. */
let lastRange: { list: string; from: string; ids: readonly string[] } | null = null

/** A range takes only programs with nothing else at stake; the others need a click of their own. */
export function tickRange(rows: readonly ProgramRow[], from: string): void {
  set((s) => {
    const list = `${s.filter}\n${s.query}`
    const before = lastRange?.list === list && lastRange.from === from ? s.ticked.filter((id) => !lastRange!.ids.includes(id)) : s.ticked
    const fresh = rows.filter((r) => !tickBlock(r) && !before.includes(r.id))
    const ids = fresh.filter((r) => !guarded(r)).map((r) => r.id)
    lastRange = { list, from, ids }
    return { ticked: [...before, ...ids], leftOut: fresh.filter(guarded).length }
  })
}

export function untick(): void {
  lastRange = null
  set({ ticked: [], leftOut: 0 })
}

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

/** On to the next program without waiting for the library of games. */
export const skipInQueue = (): void => void window.rs.programs.skipInQueue().catch(toastError)

/** Any of the windows with a result: once it is closed, the next game that is gone may have its own. */
export function closeResult(): void {
  set({ queueResult: null, finished: null })
  if (usePrograms.getState().waiting.length) void reloadPrograms()
}

export const showLastQueue = (): void => set((s) => ({ queueResult: s.lastQueue }))

/** Folders moved or removed from the window of the result are not offered with it again. */
export function forgetLeftovers(paths: readonly string[]): void {
  set((s) => ({ lastQueue: s.lastQueue?.map((r) => (r.result ? { ...r, result: { ...r.result, leftovers: r.result.leftovers.filter((l) => !paths.includes(l.path)) } } : r)) ?? null }))
}
