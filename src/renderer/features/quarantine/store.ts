/**
 * What lies in the quarantine and the actions on it, shared by the pages that move things there, list them or count them.
 * It is read from the service, never guessed: null = never read. After an error the last content stays with its hour, and the page
 * says that it may be old.
 */
import { create } from 'zustand'
import type { Outcome } from '@shared/api'
import { STOPPED, UNKNOWN, type BinContent, type BinProgress, type RemovedTotals } from '@shared/bin'
import { applied } from '@shared/binNews'
import { counted, formatSize } from '@shared/format'
import { onNetwork } from '@shared/net'
import type { PutResult, QuarantineItem } from '@shared/quarantine'
import { errorText } from '../../lib/errors'
import type { Order } from '../../lib/lists'
import { BIN_ORDER, goneWord } from './words'
import { useApp } from '../../store/app'
import { toast, toastError, toastUndo, UNDO_LABEL } from '../../store/toasts'

export interface BinState {
  items: QuarantineItem[] | null
  /** When `items` were read. */
  readAt: number
  error: string | null
  /** What lies there and cannot be shown. */
  gaps: string[]
  /** What is being moved, put back or removed now, wherever it was asked for. */
  progress: BinProgress | null
  /** What did not come back, until it is read; `gone` = it was not in the quarantine any more, `unsure` = nobody knows whether it came back. */
  stayed: { path: string; error: string; gone: boolean; unsure?: true }[]
  /** What was asked to come back and this computer did not move there: each needs an answer of its own. */
  asks: QuarantineItem[]
  /** Grows with every change of the content, so that the journal is read again. */
  changes: number
  tab: 'content' | 'journal'
  /** The choice on the list: it waits while the person looks at another page. */
  ticked: ReadonlySet<string>
  selected: string | null
  search: string
  order: Order
}

export const useBin = create<BinState>(() => ({ items: null, readAt: 0, error: null, gaps: [], progress: null, stayed: [], asks: [], changes: 0, tab: 'content', ticked: new Set(), selected: null, search: '', order: BIN_ORDER }))

type Listed = Pick<BinState, 'items' | 'error' | 'gaps'>
const listed = (r: Outcome<BinContent>): Listed => (r.ok ? { items: r.value.items, gaps: r.value.gaps, error: null } : { items: null, gaps: [], error: r.error })
/** A failed reading takes nothing from the page but the certainty. */
const shown = (n: Listed): Partial<BinState> => (n.error === null ? { ...n, readAt: Date.now() } : { error: n.error })
/** The newest list that came, for the difference to it: also one that came too late for the page. */
let held: { version: number; items: QuarantineItem[] } | null = null
const hold = (r: Outcome<BinContent>): Listed => {
  if (r.ok && r.value.version !== undefined && r.value.version > (held?.version ?? 0)) held = { version: r.value.version, items: r.value.items }
  return listed(r)
}
let round = 0
/** Gives what was read also when a newer reading has the word on the page: after an error nothing, whatever the page still shows. */
export async function reloadBin(): Promise<Listed> {
  const mine = ++round
  let next: Listed
  let newest = false
  try {
    const r = await window.rs.bin.list()
    const before = held
    next = hold(r)
    newest = held !== before
  } catch (e) {
    next = { items: null, gaps: [], error: errorText(e) }
  }
  // A change may have been told meanwhile. By its number this can be newer all the same, and then nobody tells of it again.
  if (mine === round || newest) useBin.setState(shown(next))
  return next
}

let started = false
/** Listens for changes and for progress from the first use on. */
export function listenToBin(): void {
  if (started) return
  started = true
  // The change brings what was read after it, and both come to the page at once: whoever counts by `changes` has the content too.
  window.rs.bin.onChange((news) => {
    let now: Listed
    if ('since' in news) {
      const items = held?.version === news.since ? applied(held.items, news) : null
      // A message got lost, or a reading is still on its way.
      if (!items) return void reloadBin().then(() => useBin.setState((s) => ({ changes: s.changes + 1 })))
      held = { version: news.version, items }
      now = { items, gaps: news.rest.gaps, error: null }
    } else now = hold(news)
    round++
    useBin.setState((s) => ({ changes: s.changes + 1, ...shown(now) }))
  })
  window.rs.bin.onProgress((progress) => useBin.setState({ progress }))
  // The agent and the helper come after the window: ask again when they do.
  useApp.subscribe((now, was) => {
    if ((now.helper?.agent === 'running' && was.helper?.agent !== 'running') || (now.helper?.helper?.state === 'ready' && was.helper?.helper?.state !== 'ready')) void reloadBin()
  })
}

/** Every use reads anew. */
export function loadBin(): void {
  listenToBin()
  void reloadBin()
}

const positions = (n: number): string => counted(n, 'pozycja', 'pozycje', 'pozycji')

/** Resolves when nothing is being moved, put back or removed, and not at once: the end may not have been told yet. */
const quiet = (): Promise<void> =>
  new Promise<void>((done) => setTimeout(done, 300)).then(() => new Promise((done) => {
    if (!useBin.getState().progress) return done()
    const off = useBin.subscribe((s) => {
      if (s.progress) return
      off()
      done()
    })
  }))

/** A cleaning of many categories is one operation with pauses in between, so its end is a matter of time and not of tries. */
const PATIENCE = 60 * 60_000

let turn: Promise<void> = Promise.resolve()
let restoring = 0
/**
 * From a button of the page: a second click of the same hand is no second wish. What this computer did not move is asked about
 * apart, and on a share the page may be older than what others wrote there since, so whose it is gets read again first.
 */
export async function restore(ids: string[]): Promise<void> {
  if (restoring !== 0) return
  const want = new Set(ids)
  const far = ids.filter(onNetwork)
  if (far.length) {
    restoring++
    const { items, error } = await reloadBin()
    restoring--
    const now = new Map((items ?? []).map((i) => [i.id, i]))
    const asks = far.flatMap((id) => (now.get(id)?.foreign ? [now.get(id)!] : []))
    const unseen = far.filter((id) => !now.has(id))
    for (const id of [...asks.map((i) => i.id), ...unseen]) want.delete(id)
    if (asks.length) useBin.setState({ asks })
    if (unseen.length) toastError(`Z dysku sieciowego nie wróciło: ${positions(unseen.length)}. ${error ?? 'Nie widać ich teraz w kwarantannie, więc nie wiadomo, dokąd by trafiły.'}`)
    if (want.size) await restoreInTurn([...want], undefined, new Map(far.flatMap((id) => (now.has(id) ? [[id, now.get(id)!.path] as const] : []))))
  } else if (want.size) await restoreInTurn([...want])
}
/** After „Przywróć” in the question: only what still says the same place, for the one who laid it there may change that too. */
export async function restoreForeign(shown: readonly QuarantineItem[]): Promise<void> {
  const { items, error } = await reloadBin()
  const now = new Map((items ?? []).map((i) => [i.id, i]))
  const asked = new Set(shown.map((i) => i.id))
  useBin.setState((s) => ({ asks: s.asks.filter((i) => !asked.has(i.id)) }))
  const same = shown.filter((i) => now.get(i.id)?.path === i.path)
  const other = shown.filter((i) => !same.includes(i))
  if (error) return void toastError(`Nic nie wróciło, bo nie udało się odczytać kwarantanny. ${error}`)
  if (other.length) toastError(`Nie przywrócono, bo od pytania coś się w kwarantannie zmieniło: ${other.slice(0, 3).map((i) => i.path).join(', ')}${other.length > 3 ? ` i ${other.length - 3} więcej` : ''}. Sprawdź listę jeszcze raz.`)
  if (same.length) await restoreInTurn(same.map((i) => i.id), undefined, new Map(same.map((i) => [i.id, i.path])))
}
/** „Cofnij” of a message is gone once pressed, so it waits for its turn and is never dropped. `paths`: what was moved, for a message with „Cofnij” once more; `seen`: where the person was told that things of network disks go. */
export function restoreInTurn(ids: string[], paths: ReadonlyMap<string, string> = new Map(), seen: ReadonlyMap<string, string> = paths): Promise<void> {
  restoring++
  turn = turn.then(() => bringBack(ids, paths, seen)).finally(() => void restoring--)
  return turn
}

async function bringBack(ids: string[], paths: ReadonlyMap<string, string>, seen: ReadonlyMap<string, string>): Promise<void> {
  listenToBin()
  const expect = ids.map((id) => (onNetwork(id) ? (seen.get(id) ?? null) : null))
  const before = new Map([...paths, ...(useBin.getState().items ?? []).map((i) => [i.id, i.path] as const)])
  try {
    let r = await window.rs.bin.restore(ids, expect)
    // Something else is at work there: it is waited for, not told about.
    for (const until = Date.now() + PATIENCE; !r.ok && r.code === 'zajete' && Date.now() < until; ) {
      await quiet()
      r = await window.rs.bin.restore(ids, expect)
    }
    if (!r.ok) {
      const error = r.error
      return void toast(error, { kind: 'error', ...(paths.size && { action: { label: UNDO_LABEL, run: () => restoreInTurn(ids, paths) } }) })
    }
    const back = r.value.filter((x) => !x.error)
    if (back.length) {
      // A taken name: the thing is beside the old place, and the message has to say where. A network disk may have another letter by now, so there the helper says it.
      const renamed = back.filter((x) => x.path && (onNetwork(x.id) ? x.renamed : before.has(x.id) && x.path !== before.get(x.id))).map((x) => x.path!)
      toast(`Przywrócono: ${positions(back.length)}.${renamed.length ? ` Stara nazwa była zajęta, więc pod nową: ${renamed.join(', ')}` : ''}`)
    }
    const waiting = r.value.filter((x) => x.code === STOPPED).length
    if (waiting) toast(`Przerwano. W kwarantannie zostało: ${positions(waiting)}.`)
    // One list for all that stayed: a hundred messages one over another cannot be read.
    const stayed = r.value.flatMap((x) => (x.error && x.code !== STOPPED ? [{ path: before.get(x.id) ?? x.path ?? 'Pozycja bez ścieżki', error: x.error, gone: x.code === 'brak', ...(x.code === UNKNOWN && { unsure: true as const }) }] : []))
    if (stayed.length === 1) toastError(`${stayed[0]!.unsure ? 'Nie wiadomo, czy wróciło:' : 'Nie przywrócono'} ${stayed[0]!.path}. ${stayed[0]!.error}`)
    else if (stayed.length) useBin.setState({ stayed })
  } catch (e) {
    toastError(e)
  }
}

/** Said of files, not of what was removed as a whole: the other name may have gone together with this one. */
const STAYS_TAKEN = ' Miejsce po plikach, które mają jeszcze inne nazwy, nie wróci.'

/** After a move: the message with „Cofnij”, which puts exactly these back. */
export function toastMoved(results: readonly PutResult[], sizes: (path: string) => number): void {
  const moved = results.filter((r) => r.id && !r.error)
  if (!moved.length) return
  const bytes = moved.reduce((a, r) => a + sizes(r.path), 0)
  const shared = moved.some((r) => r.shared) ? STAYS_TAKEN : ''
  const what = moved.length === 1 ? `„${moved[0]!.path.slice(moved[0]!.path.lastIndexOf('\\') + 1)}”` : positions(moved.length)
  const paths = new Map(moved.map((r) => [r.id!, r.path]))
  toastUndo(`Przeniesiono do kwarantanny: ${what}, ${formatSize(bytes)}. Miejsce wróci dopiero po opróżnieniu kwarantanny.${shared}`, () => restoreInTurn([...paths.keys()], paths))
}

/** What „Przerwij” left at its place is no refusal: it is only counted. */
export function apartFromStopped(refused: readonly PutResult[]): PutResult[] {
  const waiting = refused.filter((r) => r.code === STOPPED && !r.id).length
  if (waiting) toast(`Przerwano. Na swoim miejscu zostało: ${positions(waiting)}.`)
  return refused.filter((r) => r.code !== STOPPED)
}

/** `places`: how many things, for when there was no file in them. */
export const removedWords = (t: RemovedTotals & { places?: number }, shared = false): string => {
  const removed = goneWord(t.note)
  return t.places && !t.files && !t.bytes ? `${removed}: ${counted(t.places, 'pusty folder', 'puste foldery', 'pustych folderów')}. Miejsca od tego nie przybędzie.` : `${removed}: ${counted(t.files, 'plik', 'pliki', 'plików')}, ${formatSize(t.bytes)}.${shared ? STAYS_TAKEN : ''}${t.note ? ` ${t.note}` : ''}`
}
