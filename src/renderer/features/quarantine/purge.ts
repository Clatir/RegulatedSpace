/**
 * „Usuń trwale”: the question, the work after it and what came of it. It lives beside the pages, because it may take minutes:
 * its window can be hidden, and the end is told wherever the person is by then.
 */
import { create } from 'zustand'
import { NOTED, STOPPED, LEFT, UNKNOWN, type BinTotals, type LeftBehind, type Waiting } from '@shared/bin'
import type { PutResult, QuarantineItem } from '@shared/quarantine'
import { errorText } from '../../lib/errors'
import { toast } from '../../store/toasts'
import { reloadBin, removedWords, restoreInTurn } from './store'
import { LOST_TITLE, totalsOf } from './words'

export type PurgeItem = Waiting & Partial<Pick<QuarantineItem, 'dir' | 'foreign'>>

export interface Purge {
  title: string
  items: PurgeItem[]
  /** The numbers of the button: the service is held to them. */
  sum: BinTotals
  going: boolean
  hidden: boolean
  /** The window came back by itself, so no key of somebody who is typing may press anything in it. */
  unasked: boolean
  /** Moved a moment ago for a removal that did not begin: it can go back to its place as well. */
  waits: boolean
  /** What there is to know before the answer about these very things; it goes with any change of them. */
  note: string | null
  /** Why nothing has gone; `calm` = the person's own answer. */
  why: { text: string; calm: boolean } | null
  /** What there is to know of a server, read there after the first click: the second one goes on. */
  noted: string | null
  /** What cannot go, or has not gone, each with its reason. */
  left: LeftBehind[]
  /** What has gone, when something has not. */
  gone: string | null
}

export const usePurge = create<{ purge: Purge | null }>(() => ({ purge: null }))

const FRESH = { going: false, hidden: false, unasked: false, waits: false, note: null, why: null, noted: null, left: [], gone: null }
/** Whoever waited longer than this, or hid the window, may be looking elsewhere: the message about the end stays until it is closed. */
const LONG_MS = 15_000

const change = (next: Partial<Purge>): void => usePurge.setState((s) => (s.purge ? { purge: { ...s.purge, ...next } } : s))
/** One question at a time; a removal under way is not pushed out by another. */
const ask = (p: Pick<Purge, 'title' | 'items'> & Partial<Purge>): void => {
  if (!usePurge.getState().purge?.going) usePurge.setState({ purge: { ...FRESH, sum: totalsOf(p.items), ...p } })
}

export const askPurge = (items: PurgeItem[], title: string, note: string | null = null): void => {
  if (items.length) ask({ items, title, note })
}

/** After a removal from another page that nobody answered, or that could not begin: nothing went back, so it is asked about here. */
export const askAgain = (waiting: readonly Waiting[], why: string): void => {
  if (waiting.length) ask({ items: [...waiting], title: 'Nie usunięto: pliki czekają w kwarantannie', waits: true, why: { text: why, calm: false } })
}

export const closePurge = (): void => {
  if (!usePurge.getState().purge?.going) usePurge.setState({ purge: null })
}
export const hidePurge = (): void => change({ hidden: true })
export const showPurge = (): void => change({ hidden: false, unasked: false })

/** From the question about what waits: back to where it was a moment ago. */
export function putBack(): void {
  const p = usePurge.getState().purge
  if (!p || p.going) return
  closePurge()
  void restoreInTurn(p.items.map((i) => i.id), new Map(p.items.map((i) => [i.id, i.path])))
}

/** The same things as the quarantine shows them now; what is gone from it falls out. When it cannot be read, what may have gone (`left`) does. */
async function stillThere(items: readonly PurgeItem[], left: readonly LeftBehind[]): Promise<PurgeItem[]> {
  const { items: now } = await reloadBin()
  if (!now) {
    const lost = new Set(left.flatMap((l) => (l.code === UNKNOWN ? [l.id] : [])))
    return items.filter((i) => !lost.has(i.id))
  }
  const there = new Map(now.map((i) => [i.id, i]))
  return items.flatMap((i) => there.get(i.id) ?? [])
}

/** The window about what a removal has left, with what has gone besides. */
async function openLeft(left: LeftBehind[], items: readonly PurgeItem[], gone: string | null): Promise<void> {
  const rest = await stillThere(items, left)
  const back = usePurge.getState().purge
  usePurge.setState({ purge: { ...FRESH, title: left.every((l) => l.code === STOPPED) ? 'Przerwano usuwanie' : left.every((l) => l.code === UNKNOWN) ? LOST_TITLE : 'Nie wszystko udało się usunąć', items: rest, sum: totalsOf(rest), left, gone, unasked: back?.hidden ?? false } })
}

export async function runPurge(): Promise<void> {
  const p = usePurge.getState().purge
  if (!p || p.going || !p.items.length) return
  const since = Date.now()
  // The last answer goes, or it would look like the one of this try.
  change({ going: true, why: null, gone: null })
  /** Whatever there is to answer brings the window back. */
  const over = (next: Partial<Purge>): void => change({ going: false, unasked: usePurge.getState().purge?.hidden ?? false, hidden: false, ...next })
  try {
    const r = await window.rs.bin.purge(
      p.items.map((i) => i.id),
      { ...p.sum, ...(p.noted !== null && { note: p.noted }) }
    )
    if (r.ok) {
      const words = removedWords(r.value, p.items.some((i) => i.shared))
      const left = new Set(r.value.left.map((l) => l.id))
      if (left.size) return await openLeft(r.value.left, p.items.filter((i) => left.has(i.id)), r.value.files || r.value.bytes || left.size < p.items.length ? words : null)
      const away = usePurge.getState().purge?.hidden ?? false
      usePurge.setState({ purge: null })
      return void toast(words, { stays: away || Date.now() - since > LONG_MS })
    }
    if (r.code === NOTED) return over({ noted: r.error })
    const left = r.left ?? []
    // The list behind the window may no longer be what it was, and what cannot go is not asked about again.
    const stays = r.now ? new Set(left.map((l) => l.id)) : null
    const items = (await stillThere(p.items, left)).filter((i) => !stays?.has(i.id))
    // Of a folder only a part may have gone: then the list says something else than when it was asked about.
    const same = items.length === p.items.length && items.every((i, k) => i.files === p.items[k]!.files && i.bytes === p.items[k]!.bytes)
    // The numbers the service has just counted are truer than those of the list.
    over({ items, sum: r.now ?? (same ? p.sum : totalsOf(items)), note: same ? p.note : null, left, why: { text: r.error, calm: r.code === 'zgoda' || r.code === STOPPED } })
  } catch (e) {
    over({ why: { text: errorText(e), calm: false } })
  }
}

/**
 * The end of „Usuń trwale” on another page. What had been moved for it and still lies in the quarantine gets the window above;
 * the rest is returned for that page to tell.
 */
export function apartFromLeft(refused: readonly PutResult[], gone: string | null): PutResult[] {
  const lies = refused.filter((r) => r.id && (r.code === LEFT || r.code === STOPPED))
  if (lies.length) {
    const left = lies.map((r) => ({ id: r.id!, path: r.path, error: r.error ?? 'Nie udało się usunąć.', code: r.code }))
    void openLeft(left, left.map(({ id, path }) => ({ id, path, files: 0, bytes: 0 })), gone)
  } else if (gone) toast(gone)
  return refused.filter((r) => !lies.includes(r))
}
