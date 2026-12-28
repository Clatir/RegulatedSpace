/**
 * What lies in the quarantine and the actions on it, shared by the pages that move things there, list them or count them.
 * It is read from the service, never guessed: null = not read yet, an error = nobody knows what is there.
 */
import { create } from 'zustand'
import { STOPPED, type BinProgress, type BinTotals } from '@shared/bin'
import { counted, formatSize } from '@shared/format'
import type { PutResult, QuarantineItem, RestoreResult } from '@shared/quarantine'
import { errorText } from '../../lib/errors'
import { useApp } from '../../store/app'
import { toast, toastError, toastUndo } from '../../store/toasts'

export interface BinState {
  items: QuarantineItem[] | null
  error: string | null
  /** What lies there and cannot be shown. */
  gaps: string[]
  /** What is being moved, put back or removed now, wherever it was asked for. */
  progress: BinProgress | null
  /** What did not come back, until it is read. */
  stayed: RestoreResult[]
  /** Grows with every change of the content, so that the journal is read again. */
  changes: number
  tab: 'content' | 'journal'
}

export const useBin = create<BinState>(() => ({ items: null, error: null, gaps: [], progress: null, stayed: [], changes: 0, tab: 'content' }))

let round = 0
export async function reloadBin(): Promise<void> {
  const mine = ++round
  let next: Pick<BinState, 'items' | 'error' | 'gaps'>
  try {
    const r = await window.rs.bin.list()
    next = r.ok ? { ...r.value, error: null } : { items: null, gaps: [], error: r.error }
  } catch (e) {
    next = { items: null, gaps: [], error: errorText(e) }
  }
  if (mine === round) useBin.setState(next)
}

let started = false
/** Listens for changes and for progress from the first use on. */
export function listenToBin(): void {
  if (started) return
  started = true
  window.rs.bin.onChange(() => {
    useBin.setState((s) => ({ changes: s.changes + 1 }))
    void reloadBin()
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

let restoring = false
export async function restore(ids: string[]): Promise<void> {
  // A second click of the same hand.
  if (restoring) return
  restoring = true
  const before = new Map((useBin.getState().items ?? []).map((i) => [i.id, i.path]))
  try {
    const r = await window.rs.bin.restore(ids)
    if (!r.ok) return void toastError(r.error)
    const back = r.value.filter((x) => !x.error)
    if (back.length) {
      // A taken name: the thing is beside the old place, and the message has to say where.
      const renamed = back.filter((x) => x.path && before.has(x.id) && x.path !== before.get(x.id)).map((x) => x.path!)
      toast(`Przywrócono: ${positions(back.length)}.${renamed.length ? ` Stara nazwa była zajęta, więc pod nową: ${renamed.join(', ')}` : ''}`)
    }
    const waiting = r.value.filter((x) => x.code === STOPPED).length
    if (waiting) toast(`Przerwano. W kwarantannie zostało: ${positions(waiting)}.`)
    // One list for all that stayed: a hundred messages one over another cannot be read.
    const stayed = r.value.filter((x) => x.error && x.code !== STOPPED).map((x) => ({ ...x, path: before.get(x.id) ?? x.path }))
    if (stayed.length === 1) toastError(`Nie przywrócono ${stayed[0]!.path ?? 'pozycji'}. ${stayed[0]!.error}`)
    else if (stayed.length) useBin.setState({ stayed })
  } catch (e) {
    toastError(e)
  } finally {
    restoring = false
  }
}

/** After a move: the message with „Cofnij”, which puts exactly these back. */
export function toastMoved(results: readonly PutResult[], sizes: (path: string) => number): void {
  const moved = results.filter((r) => r.id && !r.error)
  if (!moved.length) return
  const bytes = moved.reduce((a, r) => a + sizes(r.path), 0)
  const shared = moved.some((r) => r.shared) ? ' Miejsce po części plików nie wróci, bo mają jeszcze inne nazwy.' : ''
  toastUndo(`Przeniesiono do kwarantanny: ${positions(moved.length)}, ${formatSize(bytes)}. Miejsce wróci dopiero po opróżnieniu kwarantanny.${shared}`, () => restore(moved.map((r) => r.id!)))
}

/** What „Przerwij” left alone is no refusal: it is only counted. */
export function apartFromStopped(refused: readonly PutResult[]): PutResult[] {
  const waiting = refused.filter((r) => r.code === STOPPED).length
  if (waiting) toast(`Przerwano. Na swoim miejscu zostało: ${positions(waiting)}.`)
  return refused.filter((r) => r.code !== STOPPED)
}

export const removedWords = (t: BinTotals): string => `Usunięto trwale: ${counted(t.files, 'plik', 'pliki', 'plików')}, ${formatSize(t.bytes)}.`
