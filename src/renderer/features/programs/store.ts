/**
 * The installed programs, shared by „Programy” and „Do zrobienia” so that both count the same, and the uninstalling that
 * may be under way, of one program or of several in a queue: it is followed also while another page is shown.
 */
import { create } from 'zustand'
import type { Outcome } from '@shared/api'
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

/** Ends with the newest one: whoever waits for an earlier reading learns what the last one says. */
let reading: Promise<void> = Promise.resolve()

/** The rows on view stay while they are read again. */
export function reloadPrograms(): Promise<void> {
  reading = read(++asked)
  return reading
}

async function read(mine: number): Promise<void> {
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
  if (!last) return reading
  set({ loading: false })
  if (cameBack) {
    cameBack = false
    readIfMissing()
  }
  if (data) takeList(data.rows)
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

interface Check {
  program: Gone
  /** The list, or the window with its result, says it is gone. Otherwise the person has only come back, and nothing is said of it until it is. */
  gone: boolean
  /** With a button in the window of the result. */
  asked?: boolean
}
/** The programs to be asked about, one after another until none is left. Each folder is measured once, and only one at a time has „Przerwij” beside it. */
const toCheck = new Map<string, Check>()

/** Gone by the list alone, which may have a hole: what the last queue and its own window said of each before, until the program itself is asked about. */
const saidBefore = new Map<string, { row?: QueueRow; window?: UninstallResult }>()

/** Longer than this the folders are being measured: whether a program is there is answered at once. */
const ANSWER_MS = 1000

/** All whose removal may have ended in another window, without those an uninstaller works on again. */
function followed(): Gone[] {
  const { waiting, stayed, uninstalling, queue } = usePrograms.getState()
  return [...waiting, ...stayed].filter((p) => p.id !== uninstalling?.id && !queue.some((q) => q.id === p.id))
}

/** The person is back in the window: each is asked about by itself, which reads one entry and not the list. */
function lookForGone(): void {
  showNext()
  const maybe = followed().filter((p) => !toCheck.get(p.id)?.gone)
  for (const program of maybe) if (!toCheck.has(program.id)) toCheck.set(program.id, { program, gone: false })
  // The one being measured may take minutes, and the list tells of all the others now.
  if (maybe.length && usePrograms.getState().checking) void readAfterUninstall()
  void work()
}

/** One that is off the list is gone. The result says so at once: its folders may take minutes to measure. */
function takeList(rows: readonly ProgramRow[]): void {
  for (const program of followed()) {
    if (rows.some((r) => r.id === program.id)) continue
    if (renewed(program, rows)) unfollow([program.id])
    else if (!saidBefore.has(program.id)) {
      saidBefore.set(program.id, { row: usePrograms.getState().lastQueue?.find((q) => q.id === program.id), window: windowOf(program.id) })
      // The one that is being asked about now learns it as well.
      const check = toCheck.get(program.id)
      if (check) check.gone = true
      else toCheck.set(program.id, { program, gone: true })
      setRow(program.id, UNCHECKED)
      setWindow(program.id, UNCHECKED)
    }
  }
  void work()
}

let working = false
async function work(): Promise<void> {
  if (working) return
  working = true
  try {
    for (let next = toCheck.values().next(); !next.done; next = toCheck.values().next()) await check(next.value)
  } finally {
    working = false
  }
}

async function check(it: Check): Promise<void> {
  const { id, name } = it.program
  const show = (): void => set({ checking: { id, name } })
  const reads: Promise<void>[] = []
  const slow = setTimeout(() => {
    show()
    if (!it.gone) reads.push(readAfterUninstall())
  }, ANSWER_MS)
  if (it.gone) show()
  notChecked = false
  let r: Outcome<UninstallResult>
  try {
    r = await window.rs.programs.leftovers(id)
  } catch (e) {
    r = { ok: false, error: errorText(e) }
  }
  clearTimeout(slow)
  // Only the list knows whether it is there again under a new entry.
  if (r.ok && r.value.gone && !it.gone) await (reads[0] ?? readAfterUninstall())
  // Otherwise another uninstall or that list has dealt with it meanwhile.
  if (toCheck.get(id) === it) {
    toCheck.delete(id)
    if (notChecked && (!r.ok || r.value.recheck)) toast(`Przerwano sprawdzanie folderów po „${name}”.`)
    else if (!r.ok && it.gone) toastError(`Nie udało się sprawdzić, co zostało po „${name}”. ${r.error}`)
    if (r.ok && !r.value.gone) {
      putBack(id)
      if (it.asked) toast(`„${name}” jest znowu na liście zainstalowanych, więc jego folderów nie sprawdzono.`)
    } else if (r.ok || it.gone) {
      // Without an answer it may still be there, so it is asked about again when the person comes back.
      if (r.ok || notChecked) unfollow([id])
      // What was known before the person gave it up is still more than nothing.
      tell(it.program, r.ok && !(notChecked && r.value.recheck) ? r.value : null)
    }
  }
  set({ checking: null })
}

/** Results of programs that no window on the screen tells of. */
const found: [Gone, UninstallResult][] = []

/** The folders belong to the program and not to the window that is open: where it is on view they are written there, otherwise they wait for that window to close. null = nothing new, and they can be asked for. */
function tell(program: Gone, result: UninstallResult | null): void {
  const { finished, queueResult, lastQueue } = usePrograms.getState()
  if (result || lastQueue?.find((q) => q.id === program.id)?.state !== 'odinstalowany') setRow(program.id, result ?? UNCHECKED)
  if (result || !windowOf(program.id)?.gone) setWindow(program.id, result ?? UNCHECKED)
  if (finished?.program.id === program.id || queueResult?.some((r) => r.id === program.id)) return
  found.push([program, result ?? UNCHECKED])
  showNext()
}

/** It is there after all: the list had a hole. */
function putBack(id: string): void {
  const was = saidBefore.get(id)
  if (was?.row) setRow(id, was.row)
  if (was?.window) setWindow(id, was.window)
  saidBefore.delete(id)
}

/** What the window of this one program says, or will say when its turn comes. */
function windowOf(id: string): UninstallResult | undefined {
  const { finished } = usePrograms.getState()
  return finished?.program.id === id ? finished.result : found.find(([p]) => p.id === id)?.[1]
}
function setWindow(id: string, result: UninstallResult): void {
  const { finished } = usePrograms.getState()
  if (finished?.program.id === id) set({ finished: { ...finished, result } })
  for (const f of found) if (f[0].id === id) f[1] = result
}

function showNext(): void {
  const { finished, queueResult, queue, uninstalling } = usePrograms.getState()
  if (found.length && !finished && !queueResult && !queue.length && !uninstalling) tellFinished(...found.shift()!)
}

/** A row of the last queue, also in its window when that is open: a row as it was, or gone with what it left. */
function setRow(id: string, now: QueueRow | UninstallResult): void {
  const { lastQueue, queueResult } = usePrograms.getState()
  if (!lastQueue?.some((q) => q.id === id)) return
  const rows = lastQueue.map((q): QueueRow => (q.id !== id ? q : 'state' in now ? now : { id, name: q.name, source: q.source, state: 'odinstalowany', result: now }))
  // Without the folders already taken care of in this window.
  set({ lastQueue: rows, ...(queueResult && { queueResult: rows }) })
}

/** „Sprawdź foldery” and „Zmierz jeszcze raz” in the window of the result. */
export function checkFolders(id: string, name: string): void {
  const { finished, lastQueue } = usePrograms.getState()
  const program = finished?.program.id === id ? finished.program : known({ id, name, source: lastQueue?.find((q) => q.id === id)?.source })
  const now = toCheck.get(id)
  // Asked about already, without a word of it: the answer to that will do, and the main process does not give it twice.
  if (now) Object.assign(now, { gone: true, asked: true })
  else {
    // From now on the person asks for it, unless nobody has answered yet whether it is there.
    if (!saidBefore.has(id)) unfollow([id])
    toCheck.set(id, { program, gone: true, asked: true })
  }
  void work()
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
    window.addEventListener('focus', lookForGone)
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
  toCheck.delete(row.id)
  putBack(row.id)
  try {
    const r = await window.rs.programs.uninstall(row.id)
    // Without the helper nobody knows how it ended, so it is not called a failure.
    if (!r.ok) {
      if (r.code === 'agent') follow('stayed', [row])
      toastError(r.code === 'agent' ? r.error : `Nie udało się odinstalować „${row.name}”. ${r.error}`)
    } else {
      unfollow([row.id])
      if (!r.value.gone) follow(r.value.launcher || r.value.waited === false ? 'waiting' : 'stayed', [row])
      if (r.value.gone) setRow(row.id, r.value)
      // Its window is the next one: at once, or after the last queue if that was opened meanwhile and does not say it itself.
      if (!r.value.gone || !usePrograms.getState().queueResult?.some((q) => q.id === row.id)) found.unshift([row, r.value])
    }
  } catch (e) {
    toastError(e)
  }
  set({ uninstalling: null, step: null })
  showNext()
  await readAfterUninstall()
}

/** What an uninstaller, or the person, has just said of these is newer than anything found out about them before. */
function unfollow(ids: readonly string[]): void {
  const without = (all: readonly Gone[]): Gone[] => all.filter((w) => !ids.includes(w.id))
  set((s) => ({ waiting: without(s.waiting), stayed: without(s.stayed) }))
  for (const id of ids) {
    toCheck.delete(id)
    saidBefore.delete(id)
  }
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

/** A program by what the list said of it; one that is off it already by what the queue says. */
const known = (r: Pick<QueueRow, 'id' | 'name' | 'source'>): Gone => usePrograms.getState().data?.rows.find((p) => p.id === r.id) ?? { id: r.id, name: r.name, publisher: null, source: r.source ?? 'windows', builtIn: false }

const done = (rows: readonly QueueRow[]): number => rows.filter((r) => r.state === 'odinstalowany').length

/** The queue as the main process tells it, also to a page that was loaded anew; `before` = it had ended before that. */
function takeQueue(rows: QueueRow[], before = false): void {
  const was = usePrograms.getState()
  const now = rows.find((r) => r.state === 'trwa')
  if (now) {
    if (!was.queue.length) {
      rememberList(rows.map((r) => r.id))
      for (const r of rows) {
        toCheck.delete(r.id)
        saidBefore.delete(r.id)
      }
    }
    set({ queue: rows, uninstalling: { id: now.id, name: now.name }, lastQueue: null, queueResult: null, ...(!was.queue.length && { ticked: [], leftOut: 0 }) })
    // The list and every sum above it are without the ones that are gone.
    if (done(rows) > done(was.queue)) void readAfterUninstall()
    return
  }
  const elsewhere = (r: QueueRow): boolean => r.state === 'biblioteka' || (r.state === 'zostal' && r.result?.waited === false)
  set({ lastQueue: rows })
  // Nothing was done to the ones passed over, nor to those whose uninstaller did not start: they are followed as before.
  unfollow(rows.filter((r) => r.state === 'odinstalowany').map((r) => r.id))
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
  if (usePrograms.getState().queue.length) return
  set({ uninstalling: null })
  showNext()
}

/** The one that works now is finished by the person; the rest stays as it is. */
export const stopQueue = (): void => void window.rs.programs.stopQueue().catch(toastError)

/** On to the next program without waiting for the library of games. */
export const skipInQueue = (): void => void window.rs.programs.skipInQueue().catch(toastError)

/** Any of the windows with a result: once it is closed, the next program that is gone may have its own. */
export function closeResult(): void {
  set({ queueResult: null, finished: null })
  lookForGone()
}

export const showLastQueue = (): void => set((s) => ({ queueResult: s.lastQueue }))

/** Folders moved or removed from the window of a result are not offered again: neither with the last queue nor in a window that still waits. */
export function forgetLeftovers(paths: readonly string[]): void {
  const without = (r: UninstallResult): UninstallResult => ({ ...r, leftovers: r.leftovers.filter((l) => !paths.includes(l.path)) })
  set((s) => ({ lastQueue: s.lastQueue?.map((r) => (r.result ? { ...r, result: without(r.result) } : r)) ?? null }))
  for (let k = found.length - 1; k >= 0; k--) {
    const [program, was] = found[k]!
    const now = without(was)
    if (now.leftovers.length === was.leftovers.length) continue
    // All that it had to show has been dealt with.
    if (!now.leftovers.length && !now.recheck) found.splice(k, 1)
    else found[k] = [program, now]
  }
}
