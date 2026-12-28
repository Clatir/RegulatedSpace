/** The quarantine as the window sees it (docs/kontrakty.md 6): the scan says what a thing was, the service moves it only when it still is. */
import type { Outcome, Settings } from '@shared/api'
import type { BinApi, BinTotals } from '@shared/bin'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { JournalEntry, PurgeTicket, PutItem, PutResult, QuarantineItem, RestoreResult } from '@shared/quarantine'
import type { RemoteEngine } from '../scan/engine'

/** The service takes so many at once (docs/kontrakty.md 6). */
const BATCH = 1000
const REASON = 'Usunięte z ekranu „Dysk”'

export interface BinDeps {
  link: {
    service(cmd: string, args?: CommandArgs): Promise<HelperReply>
    consent(ticketId: string, summary: string): Promise<HelperReply>
  }
  engine: Pick<RemoteEngine, 'items' | 'bin'>
  /** „Nie ruszać”, and what is wrong with the settings it comes from. */
  settings(): Pick<Settings, 'keep' | 'problem'>
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

type Fail = { ok: false; error: string; code?: string }

export function createBin(d: BinDeps): BinApi & { moved(): { path: string; movedAt: number }[]; refresh(): Promise<void>; putFor(reason: string, scanId: string, nodes: number[]): Promise<Outcome<PutResult[]>> } {
  const listeners = new Set<() => void>()
  let content: { path: string; movedAt: number }[] = []
  const said = (r: HelperReply, or: string): Fail => ({ ok: false, error: r.error ?? or, ...(r.code && { code: r.code }) })

  const read = async (): Promise<Outcome<QuarantineItem[]>> => {
    const r = await d.link.service('q.list')
    if (!r.ok || !Array.isArray(r.items)) return said(r, 'Nie udało się odczytać kwarantanny.')
    const items = (r.items as QuarantineItem[]).sort((a, b) => b.movedAt - a.movedAt)
    content = items.map(({ path, movedAt }) => ({ path, movedAt }))
    await d.engine.bin(content).catch(() => undefined)
    return { ok: true, value: items }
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
    const r = await d.link.service('q.restore', { ids })
    await changed()
    return r.ok && Array.isArray(r.results) ? { ok: true, value: r.results as RestoreResult[] } : said(r, 'Nie udało się przywrócić.')
  }

  const purge = async (ids: string[], seen: BinTotals): Promise<Outcome<BinTotals>> => {
    const r = await d.link.service('q.ticket', { ids })
    if (!r.ok || typeof r.ticketId !== 'string') return said(r, 'Nie udało się przygotować usunięcia.')
    const t = r as unknown as PurgeTicket
    if (t.files !== seen.files || t.bytes !== seen.bytes) return { ok: false, code: 'zmienione', error: 'Zawartość kwarantanny zmieniła się od otwarcia tego okna. Nic nie zostało usunięte. Sprawdź listę jeszcze raz.' }
    const done = await d.link.consent(t.ticketId, t.summary)
    await changed()
    if (!done.ok) return said(done, 'Nie udało się usunąć.')
    d.log('info', `usunięto trwale: ${t.files} plików, ${t.bytes} B`)
    return { ok: true, value: { files: t.files, bytes: t.bytes } }
  }

  return {
    list: read,
    refresh: async () => void (await read()),
    moved: () => content,
    onChange: (cb) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
    put: (scanId, nodes) => putFor(REASON, scanId, nodes),
    putFor,
    putMeasured: (items, reason) => move(items, reason),
    restore,
    purge,
    erase: async (scanId, nodes, seen) => {
      // A damaged list may lack an entry: the quarantine gives a thing back, a permanent removal does not.
      if (d.settings().problem === 'damaged') return { ok: false, code: 'odmowa', error: 'Plik ustawień był uszkodzony i lista „nie ruszać” może być niepełna. Sprawdź ją w ustawieniach i uruchom program ponownie. Do tego czasu działa tylko kwarantanna.' }
      const { items, refused } = await pick(scanId, nodes)
      const sum = items.reduce((a, i) => ({ files: a.files + i.files, bytes: a.bytes + i.bytes }), { files: 0, bytes: 0 })
      if (!items.length) return { ok: true, value: { removed: sum, refused } }
      if (sum.files !== seen.files || sum.bytes !== seen.bytes) return { ok: false, code: 'zmienione', error: 'Lista zmieniła się od otwarcia tego okna. Nic nie zostało usunięte.' }
      const moved = await move(items, 'Usuń trwale')
      if (!moved.ok) return moved
      const ids = moved.value.flatMap((m) => (m.id ? [m.id] : []))
      const stayed = [...refused, ...moved.value.filter((m) => !m.id)]
      if (!ids.length) return { ok: true, value: { removed: { files: 0, bytes: 0 }, refused: stayed } }
      const lying = await read()
      const mine = lying.ok ? lying.value.filter((q) => ids.includes(q.id)) : []
      const now = mine.reduce((a, q) => ({ files: a.files + q.files, bytes: a.bytes + q.bytes }), { files: 0, bytes: 0 })
      const done: Outcome<BinTotals> = lying.ok && mine.length === ids.length ? await purge(ids, now) : { ok: false, error: lying.ok ? 'Kwarantanna nie pokazuje przeniesionych plików.' : lying.error }
      if (done.ok) return { ok: true, value: { removed: done.value, refused: stayed } }
      // No consent, no removal: everything goes back to where it was.
      const back = await restore(ids)
      const left = back.ok ? back.value.filter((b) => b.error) : ids
      return left.length ? { ...done, error: `${done.error} Część plików została w kwarantannie: przywrócisz je z ekranu „Kwarantanna”.` } : { ...done, error: `${done.error} Pliki wróciły na swoje miejsce.` }
    },
    journal: async (o) => {
      const r = await d.link.service('journal.list', o)
      return r.ok && Array.isArray(r.entries) ? { ok: true, value: { rows: r.entries as JournalEntry[], total: Number(r.total) || 0 } } : said(r, 'Nie udało się odczytać dziennika.')
    }
  }
}
