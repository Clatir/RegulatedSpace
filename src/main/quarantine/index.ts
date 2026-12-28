/** The quarantine as the window sees it (docs/kontrakty.md 6): the scan says what a thing was, the service moves it only when it still is. */
import type { Outcome, Settings } from '@shared/api'
import { STOPPED, type BinApi, type BinContent, type BinProgress, type BinTotals } from '@shared/bin'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { JournalEntry, PurgeTicket, PutItem, PutResult, QuarantineItem, RestoreResult } from '@shared/quarantine'
import type { Busy } from '../features'
import type { RemoteEngine } from '../scan/engine'

/** Few enough that the window has something to count and „Przerwij” does not wait long; the service would take 1000. */
const BATCH = 40
/** A list that changes between two pages is read again so many times. */
const READS = 5
const REASON = 'Usunięte z ekranu „Dysk”'

export interface BinDeps {
  link: {
    service(cmd: string, args?: CommandArgs): Promise<HelperReply>
    consent(ticketId: string, summary: string): Promise<HelperReply>
  }
  engine: Pick<RemoteEngine, 'items' | 'bin'>
  /** „Nie ruszać”, and what is wrong with the settings it comes from. */
  settings(): Pick<Settings, 'keep' | 'problem'>
  /** The computer does not fall asleep while this goes on. */
  awake<T>(work: () => Promise<T>): Promise<T>
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

type Fail = { ok: false; error: string; code?: string }

const sumOf = (items: readonly BinTotals[]): BinTotals => items.reduce<BinTotals>((a, i) => ({ files: a.files + i.files, bytes: a.bytes + i.bytes }), { files: 0, bytes: 0 })

export interface Bin extends BinApi {
  moved(): { path: string; movedAt: number }[]
  /** As `put`, with a reason of its own; the cleaning names the category. */
  putFor(reason: string, scanId: string, nodes: number[]): Promise<Outcome<PutResult[]>>
  busy(): Busy | null
  dispose(): void
}

const LOSS: Record<BinProgress['what'], string> = {
  przeniesienie: 'To, co już jest w kwarantannie, zostanie w niej. Reszta zostanie na swoim miejscu.',
  przywrocenie: 'To, co już wróciło, zostanie na swoim miejscu. Reszta zostanie w kwarantannie.',
  zgoda: 'Okno zgody Windowsa zostanie otwarte. Jeśli się zgodzisz, pliki znikną, ale program nie pokaże wyniku.'
}
const WHAT: Record<BinProgress['what'], string> = { przeniesienie: 'Trwa przenoszenie do kwarantanny.', przywrocenie: 'Trwa przywracanie z kwarantanny.', zgoda: 'Trwa trwałe usuwanie.' }

export function createBin(d: BinDeps): Bin {
  const listeners = new Set<() => void>()
  const watchers = new Set<(p: BinProgress | null) => void>()
  let now: BinProgress | null = null
  let working = false
  let stopping = false
  const tell = (p: BinProgress | null): void => {
    now = p
    for (const cb of [...watchers]) cb(p)
  }
  /** One thing at a time: two at once would mix their numbers, and „Przerwij” would stop both. */
  const alone = async <T>(work: () => Promise<Outcome<T>>): Promise<Outcome<T>> => {
    if (working) return { ok: false, code: 'zajete', error: 'Trwa już inna operacja na kwarantannie. Poczekaj, aż się skończy.' }
    working = true
    stopping = false
    try {
      return await d.awake(work)
    } finally {
      working = false
      tell(null)
    }
  }
  let content: { path: string; movedAt: number }[] = []
  const said = (r: HelperReply, or: string): Fail => ({ ok: false, error: r.error ?? or, ...(r.code && { code: r.code }) })

  /** All pages of one state: the service gives a page as long as a message may be. */
  const pages = async (): Promise<Outcome<BinContent>> => {
    for (let again = 0; again < READS; again++) {
      const items: QuarantineItem[] = []
      let version: unknown
      for (;;) {
        const r = await d.link.service('q.list', { offset: items.length })
        if (!r.ok || !Array.isArray(r.items)) return said(r, 'Nie udało się odczytać kwarantanny.')
        if (items.length && r.version !== version) break
        version = r.version
        items.push(...(r.items as QuarantineItem[]))
        const total = r.total
        if (typeof total !== 'number') return { ok: false, error: 'Pomocnik nie powiedział, ile pozycji jest w kwarantannie.' }
        if (items.length >= total) return { ok: true, value: { items, gaps: (Array.isArray(r.gaps) ? r.gaps : []).filter((g): g is string => typeof g === 'string') } }
        if (!r.items.length) return { ok: false, error: `Pomocnik pokazał ${items.length} z ${total} pozycji kwarantanny.` }
      }
    }
    return { ok: false, error: 'Kwarantanna zmieniała się w trakcie odczytu.' }
  }
  const read = async (): Promise<Outcome<BinContent>> => {
    const r = await pages()
    if (!r.ok) return r
    r.value.items.sort((a, b) => b.movedAt - a.movedAt)
    content = r.value.items.map(({ path, movedAt }) => ({ path, movedAt }))
    await d.engine.bin(content).catch(() => undefined)
    return r
  }
  /** After anything that may have changed the content, also after a failure in the middle. */
  const changed = async (): Promise<void> => {
    await read()
    for (const cb of [...listeners]) cb()
  }

  const move = async (items: PutItem[], reason: string): Promise<Outcome<PutResult[]>> => {
    // What the user forbade is unknown, so nothing may be taken.
    if (d.settings().problem === 'unreadable') return { ok: false, code: 'odmowa', error: 'Nie udało się odczytać listy „nie ruszać”, więc nic nie zostało przeniesione. Uruchom program ponownie.' }
    const results: PutResult[] = []
    try {
      for (let at = 0; at < items.length; at += BATCH) {
        if (stopping) {
          results.push(...items.slice(at).map((i) => ({ path: i.path, code: STOPPED, error: 'Przerwano, zanim przyszła na to kolej.' })))
          break
        }
        tell({ what: 'przeniesienie', done: at, total: items.length })
        const part = items.slice(at, at + BATCH)
        const r = await d.link.service('q.put', { items: part, reason, keep: d.settings().keep })
        if (!r.ok || !Array.isArray(r.results)) {
          const f = said(r, 'Nie udało się przenieść do kwarantanny.')
          if (!results.length) return f
          // What has gone is gone: the rest says why it stayed.
          results.push(...items.slice(at).map((i) => ({ path: i.path, code: f.code ?? 'blad', error: f.error })))
          break
        }
        results.push(...(r.results as PutResult[]))
      }
      return { ok: true, value: results }
    } finally {
      await changed()
    }
  }

  const pick = async (scanId: string, nodes: number[]): Promise<{ items: PutItem[]; refused: PutResult[] }> => {
    const items: PutItem[] = []
    const refused: PutResult[] = []
    for (const i of await d.engine.items(scanId, nodes)) {
      if (i.keep) refused.push({ path: i.path, code: 'odmowa', error: 'Oznaczone „nie ruszać”.' })
      else if (i.inBin) refused.push({ path: i.path, code: 'brak', error: 'Już jest w kwarantannie.' })
      else items.push({ path: i.path, record: i.record, seq: i.seq, bytes: i.bytes, files: i.files })
    }
    return { items, refused }
  }

  const putFor = async (reason: string, scanId: string, nodes: number[]): Promise<Outcome<PutResult[]>> => {
    const { items, refused } = await pick(scanId, nodes)
    if (!items.length) return { ok: true, value: refused }
    const r = await move(items, reason)
    return r.ok ? { ok: true, value: [...r.value, ...refused] } : r
  }

  const restore = async (ids: string[]): Promise<Outcome<RestoreResult[]>> => {
    const results: RestoreResult[] = []
    try {
      for (let at = 0; at < ids.length; at += BATCH) {
        if (stopping) {
          results.push(...ids.slice(at).map((id) => ({ id, code: STOPPED, error: 'Przerwano, zanim przyszła na to kolej.' })))
          break
        }
        tell({ what: 'przywrocenie', done: at, total: ids.length })
        const r = await d.link.service('q.restore', { ids: ids.slice(at, at + BATCH) })
        if (!r.ok || !Array.isArray(r.results)) {
          const f = said(r, 'Nie udało się przywrócić.')
          if (!results.length) return f
          results.push(...ids.slice(at).map((id) => ({ id, code: f.code ?? 'blad', error: f.error })))
          break
        }
        results.push(...(r.results as RestoreResult[]))
      }
      return { ok: true, value: results }
    } finally {
      await changed()
    }
  }

  const purge = async (ids: string[], seen: BinTotals): Promise<Outcome<BinTotals>> => {
    const r = await d.link.service('q.ticket', { ids })
    if (!r.ok || typeof r.ticketId !== 'string') return said(r, 'Nie udało się przygotować usunięcia.')
    const t = r as unknown as PurgeTicket
    if (t.files !== seen.files || t.bytes !== seen.bytes) return { ok: false, code: 'zmienione', error: 'Zawartość kwarantanny zmieniła się od otwarcia tego okna. Nic nie zostało usunięte. Sprawdź listę jeszcze raz.' }
    tell({ what: 'zgoda', done: 0, total: ids.length })
    const done = await d.link.consent(t.ticketId, t.summary)
    await changed()
    if (!done.ok) return said(done, 'Nie udało się usunąć.')
    d.log('info', `usunięto trwale: ${t.files} plików, ${t.bytes} B`)
    return { ok: true, value: { files: t.files, bytes: t.bytes } }
  }

  const erase = async (scanId: string, nodes: number[], seen: BinTotals): Promise<Outcome<{ removed: BinTotals; refused: PutResult[] }>> => {
    // A damaged list may lack an entry: the quarantine gives a thing back, a permanent removal does not.
    if (d.settings().problem === 'damaged') return { ok: false, code: 'odmowa', error: 'Plik ustawień był uszkodzony i lista „nie ruszać” może być niepełna. Sprawdź ją w ustawieniach i uruchom program ponownie. Do tego czasu działa tylko kwarantanna.' }
    const { items, refused } = await pick(scanId, nodes)
    const sum = sumOf(items)
    if (!items.length) return { ok: true, value: { removed: sum, refused } }
    if (sum.files !== seen.files || sum.bytes !== seen.bytes) return { ok: false, code: 'zmienione', error: 'Lista zmieniła się od otwarcia tego okna. Nic nie zostało usunięte.' }
    const moved = await move(items, 'Usuń trwale')
    if (!moved.ok) return moved
    // One that changed at the last moment lies there with an error: it is not what the user saw, so it is not removed.
    const ids = moved.value.flatMap((m) => (m.id && !m.error ? [m.id] : []))
    const stayed = [...refused, ...moved.value.filter((m) => !m.id || m.error)]
    let done: Outcome<BinTotals>
    // Also a click that came during the last part: after „Przerwij” nobody is asked for a consent.
    if (stopping || moved.value.some((m) => m.code === STOPPED)) done = { ok: false, code: STOPPED, error: 'Przerwano. Nic nie zostało usunięte.' }
    else if (!ids.length) return { ok: true, value: { removed: { files: 0, bytes: 0 }, refused: stayed } }
    else {
      const lying = await read()
      const mine = lying.ok ? lying.value.items.filter((q) => ids.includes(q.id)) : []
      done = lying.ok && mine.length === ids.length ? await purge(ids, sumOf(mine)) : { ok: false, error: lying.ok ? 'Kwarantanna nie pokazuje przeniesionych plików.' : lying.error }
    }
    if (done.ok) return { ok: true, value: { removed: done.value, refused: stayed } }
    if (!ids.length) return done
    // No consent, no removal: everything goes back to where it was, whatever „Przerwij” said about the way there.
    stopping = false
    const back = await restore(ids)
    const left = back.ok ? back.value.filter((b) => b.error) : ids
    return { ...done, error: `${done.error} ${left.length ? 'Część plików została w kwarantannie: przywrócisz je z ekranu „Kwarantanna”.' : 'Pliki wróciły na swoje miejsce.'}` }
  }

  return {
    list: read,
    moved: () => content,
    busy: () => (working ? { what: WHAT[now?.what ?? 'przeniesienie'], loss: LOSS[now?.what ?? 'przeniesienie'] } : null),
    dispose: () => void (stopping = true),
    stop: async () => void (stopping = true),
    onProgress: (cb) => {
      watchers.add(cb)
      return () => void watchers.delete(cb)
    },
    onChange: (cb) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
    put: (scanId, nodes) => alone(() => putFor(REASON, scanId, nodes)),
    putFor: (reason, scanId, nodes) => alone(() => putFor(reason, scanId, nodes)),
    putMeasured: (items, reason) => alone(() => move(items, reason)),
    restore: (ids) => alone(() => restore(ids)),
    purge: (ids, seen) => alone(() => purge(ids, seen)),
    erase: (scanId, nodes, seen) => alone(() => erase(scanId, nodes, seen)),
    journal: async (o) => {
      const r = await d.link.service('journal.list', o)
      return r.ok && Array.isArray(r.entries) ? { ok: true, value: { rows: r.entries as JournalEntry[], total: Number(r.total) || 0 } } : said(r, 'Nie udało się odczytać dziennika.')
    }
  }
}
