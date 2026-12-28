/**
 * What lies in the quarantine and the actions on it, shared by the pages that move things there, list them or count them.
 * It is read from the service, never guessed: null = not read yet, an error = nobody knows what is there.
 */
import { create } from 'zustand'
import type { BinTotals } from '@shared/bin'
import { counted, formatSize } from '@shared/format'
import type { PutResult, QuarantineItem } from '@shared/quarantine'
import { errorText } from '../../lib/errors'
import { useApp } from '../../store/app'
import { toast, toastError, toastUndo } from '../../store/toasts'

export interface BinState {
  items: QuarantineItem[] | null
  error: string | null
  /** Grows with every change of the content, so that the journal is read again. */
  changes: number
  tab: 'content' | 'journal'
}

export const useBin = create<BinState>(() => ({ items: null, error: null, changes: 0, tab: 'content' }))

let round = 0
export async function reloadBin(): Promise<void> {
  const mine = ++round
  let next: Pick<BinState, 'items' | 'error'>
  try {
    const r = await window.rs.bin.list()
    next = r.ok ? { items: r.value, error: null } : { items: null, error: r.error }
  } catch (e) {
    next = { items: null, error: errorText(e) }
  }
  if (mine === round) useBin.setState(next)
}

let started = false
/** The first use listens for changes; every use reads anew. */
export function loadBin(): void {
  if (!started) {
    started = true
    window.rs.bin.onChange(() => {
      useBin.setState((s) => ({ changes: s.changes + 1 }))
      void reloadBin()
    })
    // The agent and the helper come after the window: ask again when they do.
    useApp.subscribe((now, was) => {
      if ((now.helper?.agent === 'running' && was.helper?.agent !== 'running') || (now.helper?.helper?.state === 'ready' && was.helper?.helper?.state !== 'ready')) void reloadBin()
    })
  }
  void reloadBin()
}

const positions = (n: number): string => counted(n, 'pozycja', 'pozycje', 'pozycji')

export async function restore(ids: string[]): Promise<void> {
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
    // One message for each that stayed, with its path: an error stays until it is closed.
    for (const x of r.value) if (x.error) toastError(`Nie przywrócono ${before.get(x.id) ?? x.path ?? 'pozycji'}. ${x.error}`)
  } catch (e) {
    toastError(e)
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

export const removedWords = (t: BinTotals): string => `Usunięto trwale: ${counted(t.files, 'plik', 'pliki', 'plików')}, ${formatSize(t.bytes)}.`
