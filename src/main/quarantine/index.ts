/** The quarantine as the window sees it (docs/kontrakty.md 6): the scan says what a thing was, the service moves it only when it still is. */
import type { Outcome, Settings } from '@shared/api'
import { STOPPED, type AwayPlace, type BinApi, type BinContent, type BinProgress, type BinTotals } from '@shared/bin'
import { counted } from '@shared/format'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { JournalEntry, PurgeTicket, PutItem, PutResult, QuarantineItem, RestoreResult } from '@shared/quarantine'
import type { Busy } from '../features'
import type { RemoteEngine } from '../scan/engine'

/** Few enough that the window has something to count and „Przerwij” does not wait long; the service would take 1000. */
const BATCH = 40
/** A list that changes between two pages is read again so many times. */
const READS = 5
/** So many entries of the journal are asked for at once, and so many times at most. */
const JOURNAL_PAGE = 500
const JOURNAL_PAGES = 20
/** One consent for all that needs it, unless there are more than one message to the helper can hold. */
const ALLOWED = 500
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
  moved(): AwayPlace[]
  /** As `put`, with a reason of its own; the cleaning names the category. */
  putFor(reason: string, scanId: string, nodes: number[]): Promise<Outcome<PutResult[]>>
  busy(): Busy | null
  dispose(): void
}

const LOSS: Record<BinProgress['what'], string> = {
  przeniesienie: 'To, co już jest w kwarantannie, zostanie w niej. Reszta zostanie na swoim miejscu.',
  przywrocenie: 'To, co już wróciło, zostanie na swoim miejscu. Reszta zostanie w kwarantannie.',
  pozwolenie: 'Okno zgody Windowsa zostanie otwarte. To, co już jest w kwarantannie, zostanie w niej, a reszta zostanie na swoim miejscu.',
  zgoda: 'Okno zgody Windowsa zostanie otwarte. Jeśli się zgodzisz, pliki znikną, ale program nie pokaże wyniku.'
}
const WHAT: Record<BinProgress['what'], string> = { przeniesienie: 'Trwa przenoszenie do kwarantanny.', przywrocenie: 'Trwa przywracanie z kwarantanny.', pozwolenie: 'Windows pyta o zgodę na przeniesienie.', zgoda: 'Trwa trwałe usuwanie.' }

const positions = (n: number): string => counted(n, 'pozycja', 'pozycje', 'pozycji')
/** Where everything is after it was given back; `was`: from where each thing had been taken. */
function backWords(back: Outcome<RestoreResult[]>, was: ReadonlyMap<string, string>): string {
  if (!back.ok || back.value.some((b) => b.error)) return 'Część plików została w kwarantannie: przywrócisz je z ekranu „Kwarantanna”.'
  const renamed = back.value.flatMap((b) => (b.path && b.path !== was.get(b.id) ? [b.path] : []))
  if (!renamed.length) return 'Pliki wróciły na swoje miejsce.'
  return `Pliki wróciły, ale nie wszystkie pod swoją nazwą, bo ktoś ją w tym czasie zajął: ${renamed.slice(0, 3).join(', ')}${renamed.length > 3 ? ` i ${renamed.length - 3} więcej` : ''}.`
}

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
  let content: AwayPlace[] = []
  const told = new Map<string, JournalEntry>()
  let newest: string | undefined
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
  /** What the journal says was moved and removed for good since it was last read; a scan from before that still has it. */
  const readJournal = async (): Promise<void> => {
    let top: string | undefined
    for (let page = 0, offset = 0; page < JOURNAL_PAGES; page++) {
      const r = await d.link.service('journal.list', { offset, limit: JOURNAL_PAGE })
      if (!r.ok || !Array.isArray(r.entries)) return d.log('warn', 'nie udało się odczytać dziennika kwarantanny', r.error)
      const rows = r.entries as JournalEntry[]
      top ??= rows[0]?.id
      for (const e of rows) if (e.ok && e.path && (e.what === 'przeniesienie' || e.what === 'usuniecie')) told.set(e.id, e)
      offset += rows.length
      if (!rows.length || offset >= Number(r.total) || rows.some((e) => e.id === newest)) break
    }
    newest = top ?? newest
  }
  const goneFor = (): AwayPlace[] => {
    const moved = new Map<string, number>()
    const gone: AwayPlace[] = []
    for (const e of [...told.values()].sort((a, b) => a.at - b.at || (a.what === 'usuniecie' ? 1 : -1))) {
      const key = e.path!.toLowerCase()
      const movedAt = moved.get(key)
      if (e.what === 'przeniesienie') moved.set(key, e.at)
      // Without the time of its move nobody knows which scans still saw it at its place.
      else if (movedAt !== undefined) {
        gone.push({ path: e.path!, movedAt, gone: true })
        moved.delete(key)
      }
    }
    return gone
  }
  const readNow = async (): Promise<Outcome<BinContent>> => {
    const r = await pages()
    if (!r.ok) return r
    r.value.items.sort((a, b) => b.movedAt - a.movedAt)
    await readJournal()
    content = [...r.value.items.map(({ path, movedAt }) => ({ path, movedAt, gone: false })), ...goneFor()]
    await d.engine.bin(content).catch(() => undefined)
    return r
  }
  let reading: Promise<unknown> = Promise.resolve()
  /** One after another: an older answer that comes later must not take the place of a newer one. */
  const read = (): Promise<Outcome<BinContent>> => {
    const next = reading.then(readNow, readNow)
    reading = next
    return next
  }
  /** After anything that may have changed the content, also after a failure in the middle. */
  const changed = async (): Promise<void> => {
    await read()
    for (const cb of [...listeners]) cb()
  }

  /** What only an administrator may take away: Windows asks once for all of it, and without the consent it stays. */
  const allowed = async (items: PutItem[], reason: string): Promise<PutResult[]> => {
    const results: PutResult[] = []
    const all = (part: PutItem[], code: string, error: string): void => void results.push(...part.map((i) => ({ path: i.path, code, error })))
    const left = [...items]
    while (left.length) {
      const part = left.splice(0, ALLOWED)
      if (stopping) {
        all(part, STOPPED, 'Przerwano, zanim przyszła na to kolej.')
        continue
      }
      const t = await d.link.service('q.allow', { items: part, reason, keep: d.settings().keep })
      if (!t.ok || typeof t.ticketId !== 'string') {
        // One thing that cannot go refuses the whole question and is named in it: the others are asked about without it.
        const bad = part.find((i) => t.error?.startsWith(`${i.path}: `))
        all(bad ? [bad] : part, t.code ?? 'blad', t.error?.slice(bad ? bad.path.length + 2 : 0) ?? 'Nie udało się przygotować pytania o zgodę.')
        if (bad) left.unshift(...part.filter((i) => i !== bad))
        continue
      }
      tell({ what: 'pozwolenie', done: 0, total: part.length })
      const yes = await d.link.consent(t.ticketId, String(t.summary))
      if (!yes.ok) {
        all(part, yes.code ?? 'blad', yes.code === 'zgoda' ? 'To należy do administratora komputera, a zgody Windowsa nie było. Zostaje na swoim miejscu.' : (yes.error ?? 'Nie udało się zapytać o zgodę.'))
        continue
      }
      tell({ what: 'przeniesienie', done: 0, total: part.length })
      const r = await d.link.service('q.put', { ticketId: t.ticketId })
      if (r.ok && Array.isArray(r.results)) results.push(...(r.results as PutResult[]))
      else all(part, r.code ?? 'blad', r.error ?? 'Nie udało się przenieść do kwarantanny.')
    }
    return results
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
      const asks = new Set(results.filter((r) => r.code === 'uprawnienia').map((r) => r.path))
      if (!asks.size) return { ok: true, value: results }
      const after = new Map((await allowed(items.filter((i) => asks.has(i.path)), reason)).map((r) => [r.path, r]))
      return { ok: true, value: results.map((r) => (asks.has(r.path) ? (after.get(r.path) ?? r) : r)) }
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
      else if (i.gone) refused.push({ path: i.path, code: 'brak', error: 'Usunięte trwale po tym skanie.' })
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
    let asked: BinTotals | null = null
    // Also a click that came during the last part: after „Przerwij” nobody is asked for a consent.
    if (stopping || moved.value.some((m) => m.code === STOPPED)) done = { ok: false, code: STOPPED, error: 'Przerwano. Nic nie zostało usunięte.' }
    else if (!ids.length) return { ok: true, value: { removed: { files: 0, bytes: 0 }, refused: stayed } }
    else {
      const lying = await read()
      const mine = lying.ok ? lying.value.items.filter((q) => ids.includes(q.id)) : []
      if (lying.ok && mine.length === ids.length) {
        asked = sumOf(mine)
        done = await purge(ids, asked)
      } else done = { ok: false, error: lying.ok ? 'Kwarantanna nie pokazuje przeniesionych plików.' : lying.error }
    }
    if (done.ok) return { ok: true, value: { removed: done.value, refused: stayed } }
    if (!ids.length) return done
    if (asked && done.code !== 'zgoda') {
      // The removal may have begun: only the quarantine itself knows what is left, and half of a folder must not go back as a whole one.
      const after = await read()
      if (!after.ok) return { ...done, error: `${done.error} Nie wiadomo, czy coś zostało usunięte. Sprawdź to na ekranie „Kwarantanna”.` }
      const rest = after.value.items.filter((q) => ids.includes(q.id))
      const gone = ids.length - rest.length
      if (!rest.length) return { ok: true, value: { removed: asked, refused: stayed } }
      if (gone || rest.some((q) => q.partial)) {
        d.log('warn', 'usunięto trwale tylko część', done.error)
        return { ok: false, code: 'czesciowo', error: `Nie wszystko dało się usunąć. ${gone ? `Usunięto trwale: ${positions(gone)} z ${ids.length}. ` : 'Część plików jest już usunięta trwale. '}Reszta leży w kwarantannie: stamtąd możesz ją usunąć jeszcze raz albo przywrócić.` }
      }
    }
    // Nothing was removed: everything goes back to where it was, whatever „Przerwij” said about the way there.
    stopping = false
    return { ...done, error: `${done.error} ${backWords(await restore(ids), new Map(moved.value.map((m) => [m.id!, m.path])))}` }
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
