/**
 * The installed programs, shared by „Programy” and „Do zrobienia” so that both count the same, and the uninstalling that
 * may be under way, of one program or of several in a queue: it is followed also while another page is shown.
 */
import { create } from 'zustand'
import { isGame, type KeepReason, type ProgramRow, type ProgramsList, type QueueRow, type UninstallResult, type UninstallStep } from '@shared/programs'
import type { Protected } from '@shared/slow'
import { errorText } from '../../lib/errors'
import { useApp } from '../../store/app'
import { useNav } from '../../store/nav'
import { toast, toastError, toastUndo } from '../../store/toasts'
import { guarded, tickBlock, type ProgramFilter, type ProgramSortKey } from './words'

/** What is still known of a program once it is off the list. */
export type Gone = Pick<ProgramRow, 'id' | 'name' | 'publisher' | 'source' | 'builtIn'>

export interface ProgramsState {
  data: ProgramsList | null
  /** When `data` was read. */
  readAt: number | null
  /** Why the last reading failed. The rows of the one before it stay on view, and the page says from when they are. */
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
  /** How far that is; null = a page loaded anew does not know. */
  step: UninstallStep | null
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
  /** Still listed after an uninstaller that has ended: some take the program away a moment later, or with the next start of Windows. */
  stayed: Gone[]
  /** The program whose folders are looked for again from the window of the result. */
  checking: Pick<ProgramRow, 'id' | 'name'> | null
}

export const usePrograms = create<ProgramsState>(() => ({ data: null, readAt: null, error: null, loading: false, filter: 'wszystkie', query: '', sort: { key: 'bytes', desc: true }, selected: null, ticked: [], leftOut: 0, uninstalling: null, step: null, queue: [], asking: null, finished: null, queueResult: null, lastQueue: null, waiting: [], stayed: [], checking: null }))

const set = usePrograms.setState

/** The numbers of the readings: the last one asked for, the one on view, and the first that knows of every uninstall. */
let asked = 0
let shown = 0
let after = 0
/** The helper has come while the list was being read. */
let cameBack = false

/** The rows on view stay while they are read again. */
export async function reloadPrograms(): Promise<void> {
  const mine = ++asked
  set({ loading: true })
  let data: ProgramsList | null = null
  let error: string | null = null
  try {
    const r = await window.rs.programs.list()
    if (r.ok) data = r.value
    else error = r.error
  } catch (e) {
    error = errorText(e)
  }
  const last = mine === asked
  // An earlier answer is better than none while a later one is still being read.
  if (data && mine > shown && mine >= after) {
    shown = mine
    set({ data, readAt: Date.now(), error: null })
  } else if (error !== null && last) set({ error })
  if (!last) return
  set({ loading: false })
  if (cameBack) {
    cameBack = false
    readIfMissing()
  }
  if (data) await lookForGone(data.rows)
}

/** An uninstaller has worked: an answer to a question asked before does not know it. */
function readAfterUninstall(): Promise<void> {
  after = asked + 1
  return reloadPrograms()
}

/** The helper is there again: read only for what could not be read without it. */
function readIfMissing(): void {
  const { loading, error, data } = usePrograms.getState()
  if (loading) cameBack = true
  else if (error !== null || !data || (data.withoutHelper && useApp.getState().helper?.helper?.state === 'ready')) void reloadPrograms()
}

/** After a change of the settings alone. */
async function recount(): Promise<void> {
  // The first reading, still under way, takes them by itself.
  if (!usePrograms.getState().data) return
  try {
    const r = await window.rs.programs.recount()
    if (r.ok) set({ data: r.value })
    else toastError(r.error)
  } catch (e) {
    toastError(e)
  }
}

/** The window of another program is being read, or a queue will tell of all at once. The window of a queue has a row of its own for each of its programs. */
function taken(id?: string): boolean {
  const { finished, queueResult, queue, uninstalling } = usePrograms.getState()
  return (finished !== null && finished.program.id !== id) || (queueResult !== null && !queueResult.some((r) => r.id === id)) || queue.length > 0 || uninstalling !== null
}

/** Results that wait for that window to close. */
const found: [Gone, UninstallResult][] = []

/** Asked about now: the person may come back to the window again before the answer. */
const looking = new Set<string>()

/** For each program whose uninstaller was opened, everything that was on the list then. */
const listedThen = new Map<string, ReadonlySet<string>>()
function rememberList(ids: readonly string[]): void {
  const all = new Set(usePrograms.getState().data?.rows.map((r) => r.id))
  for (const id of ids) listedThen.set(id, all)
}

/** Under a new entry of its own it was updated or installed again, not removed. Another copy of it that was there before is no such entry, and a game keeps its own. */
const renewed = (program: Gone, rows: readonly ProgramRow[]): boolean => !isGame(program) && rows.some((r) => r.name === program.name && r.publisher === program.publisher && !listedThen.get(program.id)?.has(r.id))

/** Known to be gone, while its folders are yet to be looked for. */
const UNCHECKED: UninstallResult = { gone: true, launcher: false, leftovers: [], gaps: [], recheck: true }

/**
 * A program that left the list since its uninstaller or the library of games was opened: now what it left behind can be looked
 * for. Without `rows` each is asked about by itself, which reads one entry and not the list.
 */
async function lookForGone(rows: readonly ProgramRow[] | null): Promise<void> {
  if (found.length && !taken()) tellFinished(...found.shift()!)
  const { waiting, stayed } = usePrograms.getState()
  const all = [...waiting, ...stayed]
  /** Another look, or another uninstall, may have dealt with it meanwhile. */
  const followed = (id: string): boolean => {
    const now = usePrograms.getState()
    return [...now.waiting, ...now.stayed].some((w) => w.id === id)
  }
  const before = usePrograms.getState().lastQueue
  // The result of the queue takes over at once what the list says: the folders may take minutes to measure.
  for (const program of rows ? all : []) {
    if (rows!.some((r) => r.id === program.id)) continue
    if (renewed(program, rows!)) unfollow([program.id])
    else setResult(program.id, UNCHECKED)
  }
  /** Asked about by itself it is there: the list had a hole. */
  const isThere = (id: string): void => setRow(id, (q) => before?.find((b) => b.id === id) ?? q)
  for (const program of all) {
    if (looking.has(program.id) || !followed(program.id) || rows?.some((r) => r.id === program.id)) continue
    // This one waits for the next look.
    if (taken(program.id)) continue
    looking.add(program.id)
    try {
      if (rows && usePrograms.getState().queueResult) {
        if (usePrograms.getState().checking) continue
        const result = await askFolders(program.id, program.name)
        if (result && !result.gone) {
          isThere(program.id)
          continue
        }
        unfollow([program.id])
        // Closed in the meantime, that window shows them no more.
        if (result && !usePrograms.getState().queueResult) tellLater(program, result)
        continue
      }
      const r = await window.rs.programs.leftovers(program.id)
      if (!followed(program.id)) continue
      if (r.ok && r.value.gone) {
        unfollow([program.id])
        const list = rows ? null : readAfterUninstall()
        if (!rows && !isGame(program)) {
          await list
          if (renewed(program, usePrograms.getState().data?.rows ?? [])) continue
        }
        setResult(program.id, r.value)
        if (!usePrograms.getState().queueResult || taken(program.id)) tellLater(program, r.value)
      } else if (r.ok) isThere(program.id)
      else if (rows) {
        unfollow([program.id])
        toastError(`Nie udało się sprawdzić, co zostało po „${program.name}”. ${r.error}`)
      }
    } catch (e) {
      if (rows) toastError(e)
    } finally {
      looking.delete(program.id)
    }
  }
}

/** Measured for minutes: another window may have opened meanwhile. */
function tellLater(program: Gone, result: UninstallResult): void {
  if (taken(program.id)) found.push([program, result])
  else tellFinished(program, result)
}

/** A row of the last queue, also in its window when that is open. */
function setRow(id: string, change: (q: QueueRow) => QueueRow): void {
  const { lastQueue, queueResult } = usePrograms.getState()
  if (!lastQueue?.some((q) => q.id === id)) return
  const now = lastQueue.map((q) => (q.id === id ? change(q) : q))
  // Without the folders already taken care of in this window.
  set({ lastQueue: now, ...(queueResult && { queueResult: now }) })
}
const setResult = (id: string, result: UninstallResult): void => setRow(id, (q) => ({ id: q.id, name: q.name, source: q.source, state: 'odinstalowany', result }))

/** One at a time, with „Przerwij” beside it; null = there is nothing new. */
async function askFolders(id: string, name: string): Promise<UninstallResult | null> {
  set({ checking: { id, name } })
  notChecked = false
  let result: UninstallResult | null = null
  try {
    const r = await window.rs.programs.leftovers(id)
    // What was known before the person gave it up is still more than nothing.
    if (notChecked && (!r.ok || r.value.recheck)) toast(`Przerwano sprawdzanie folderów po „${name}”.`)
    else if (!r.ok) toastError(`Nie udało się sprawdzić, co zostało po „${name}”. ${r.error}`)
    else result = r.value
  } catch (e) {
    toastError(e)
  }
  if (result?.gone) {
    setResult(id, result)
    const { finished } = usePrograms.getState()
    if (finished?.program.id === id) set({ finished: { ...finished, result } })
  }
  set({ checking: null })
  return result
}

/** „Sprawdź foldery” and „Zmierz jeszcze raz” in the window of the result. */
export async function checkFolders(id: string, name: string): Promise<void> {
  if (usePrograms.getState().checking) return
  // From now on the person asks for it.
  unfollow([id])
  const result = await askFolders(id, name)
  if (result && !result.gone) toast(`„${name}” jest znowu na liście zainstalowanych, więc jego folderów nie sprawdzono.`)
}

/** „Przerwij” was pressed beside the check that goes on. */
let notChecked = false
export function stopChecking(): void {
  const { checking } = usePrograms.getState()
  if (!checking) return
  notChecked = true
  void window.rs.programs.stopWaiting(checking.id).catch(toastError)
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
    window.rs.programs.onStep((step) => set({ step }))
    // Back from the window of the library or of the uninstaller: the program may be gone.
    window.addEventListener('focus', () => void lookForGone(null))
    useApp.subscribe((now, was) => {
      if ((now.helper?.agent === 'running' && was.helper?.agent !== 'running') || (now.helper?.helper?.state === 'ready' && was.helper?.helper?.state !== 'ready')) readIfMissing()
    })
  }
  // One that is under way will do.
  if (!usePrograms.getState().loading) void reloadPrograms()
}

export async function setMonths(months: number): Promise<void> {
  const now = useApp.getState().settings?.programs
  if (!now || now.months === months) return
  try {
    useApp.setState({ settings: await window.rs.settings.set({ programs: { ...now, months } }) })
    await recount()
  } catch (e) {
    toastError(e)
  }
}

/** `saved`: said as soon as it is, before the rows are counted anew. */
async function mark(id: string, reason: KeepReason | null, saved?: () => void): Promise<boolean> {
  const r = await window.rs.programs.keep(id, reason)
  if (!r.ok) toastError(r.error)
  else {
    saved?.()
    await recount()
  }
  return r.ok
}

/** „Zostaw” with its reason, or null to take it back; either can be undone. */
export async function keepProgram(row: ProgramRow, reason: KeepReason | null): Promise<void> {
  const before = row.keepReason
  try {
    await mark(row.id, reason, () => toastUndo(reason ? `Zostawiono „${row.name}” (${reason}).` : `„${row.name}” nie jest już zostawiony.`, () => mark(row.id, before)))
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
  set({ uninstalling: row, step: { id: row.id, at: 'przygotowanie' }, finished: null })
  rememberList([row.id])
  try {
    const r = await window.rs.programs.uninstall(row.id)
    // Without the helper nobody knows how it ended, so it is not called a failure.
    if (!r.ok) {
      if (r.code === 'agent') follow('stayed', [row])
      toastError(r.code === 'agent' ? r.error : `Nie udało się odinstalować „${row.name}”. ${r.error}`)
    } else {
      unfollow([row.id])
      if (!r.value.gone) follow(r.value.launcher || r.value.waited === false ? 'waiting' : 'stayed', [row])
      tellFinished(row, r.value)
    }
  } catch (e) {
    toastError(e)
  }
  set({ uninstalling: null, step: null })
  await readAfterUninstall()
}

/** What an uninstaller has just said of these is newer than anything found out about them before. */
function unfollow(ids: readonly string[]): void {
  const without = (all: readonly Gone[]): Gone[] => all.filter((w) => !ids.includes(w.id))
  set((s) => ({ waiting: without(s.waiting), stayed: without(s.stayed) }))
  for (let k = found.length - 1; k >= 0; k--) if (ids.includes(found[k]![0].id)) found.splice(k, 1)
}

/** Looked for whenever the person comes back, each in one of the two lists. */
function follow(list: 'waiting' | 'stayed', programs: readonly Gone[]): void {
  unfollow(programs.map((p) => p.id))
  set((s) => ({ [list]: [...s[list], ...programs] }))
}

/** Only the waiting ends: the window of the uninstaller stays as it is. */
export function stopWaiting(): void {
  const { uninstalling } = usePrograms.getState()
  if (uninstalling) void window.rs.programs.stopWaiting(uninstalling.id).catch(toastError)
}

const done = (rows: readonly QueueRow[]): number => rows.filter((r) => r.state === 'odinstalowany').length

/** The queue as the main process tells it, also to a page that was loaded anew; `before` = it had ended before that. */
function takeQueue(rows: QueueRow[], before = false): void {
  const was = usePrograms.getState()
  const now = rows.find((r) => r.state === 'trwa')
  if (now) {
    if (!was.queue.length) rememberList(rows.map((r) => r.id))
    set({ queue: rows, uninstalling: { id: now.id, name: now.name }, lastQueue: null, queueResult: null, ...(!was.queue.length && { ticked: [], leftOut: 0 }) })
    // The list and every sum above it are without the ones that are gone.
    if (done(rows) > done(was.queue)) void readAfterUninstall()
    return
  }
  const known = (r: QueueRow): Gone => was.data?.rows.find((p) => p.id === r.id) ?? { id: r.id, name: r.name, publisher: null, source: r.source ?? 'windows', builtIn: false }
  const elsewhere = (r: QueueRow): boolean => r.state === 'biblioteka' || (r.state === 'zostal' && r.result?.waited === false)
  set({ lastQueue: rows })
  unfollow(rows.map((r) => r.id))
  follow('waiting', rows.filter(elsewhere).map(known))
  follow('stayed', rows.filter((r) => (r.state === 'zostal' && !elsewhere(r)) || r.code === 'agent').map(known))
  if (before) return
  set({ queue: [], uninstalling: null, step: null, finished: null, queueResult: rows })
  if (!showsResult()) toast('Kolejka odinstalowania się skończyła. Wynik jest na ekranie „Programy”.')
  void readAfterUninstall()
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
  void lookForGone(null)
}

export const showLastQueue = (): void => set((s) => ({ queueResult: s.lastQueue }))

/** Folders moved or removed from the window of the result are not offered with it again. */
export function forgetLeftovers(paths: readonly string[]): void {
  set((s) => ({ lastQueue: s.lastQueue?.map((r) => (r.result ? { ...r, result: { ...r.result, leftovers: r.result.leftovers.filter((l) => !paths.includes(l.path)) } } : r)) ?? null }))
}
