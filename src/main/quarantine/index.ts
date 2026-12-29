/** The quarantine as the window sees it (docs/kontrakty.md 6): the scan says what a thing was, the service moves it only when it still is. */
import type { Outcome, Settings } from '@shared/api'
import { STOPPED, type AwayPlace, type BinApi, type BinContent, type BinProgress, type BinTotals, type Erased, type Erasure } from '@shared/bin'
import { counted, formatNumber } from '@shared/format'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { JournalEntry, PurgeTicket, PutItem, PutResult, QuarantineItem, RestoreResult } from '@shared/quarantine'
import type { Busy } from '../features'
import type { RemoteEngine } from '../scan/engine'

/** Few enough that the window has something to count and „Przerwij” does not wait long; the service would take 2000. */
const BATCH = 40
/** A list that changes between two pages is read again so many times. */
const READS = 5
/** So many entries of the journal are asked for at once, and so many times at most. */
const JOURNAL_PAGE = 500
const JOURNAL_PAGES = 20
/** One consent for all that needs it, unless there are more things or bytes than one message to the helper may have (contract 4: 1 MB). */
const ALLOWED = 2000
const MESSAGE = 900_000
const bytesOf = (o: unknown): number => Buffer.byteLength(JSON.stringify(o)) + 1
/** One consent takes so many things (QuarantineCommands.cs). */
const ERASED = 20_000
const REASON = 'Usunięte z ekranu „Dysk”'
const FOR_GOOD = 'Usuń trwale'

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

export interface BinSteps {
  put(items: PutItem[], reason: string, ask?: boolean): Promise<Outcome<PutResult[]>>
  /** Also after „Przerwij”: what has to come back comes back. */
  restore(ids: string[], ask?: boolean): Promise<Outcome<RestoreResult[]>>
  /** The second half of „Usuń trwale”: one consent for all that `put` has moved, and without it everything goes back. */
  eraseMoved(moved: readonly PutResult[]): Promise<Outcome<Erased>>
}

export interface Bin extends BinApi {
  moved(): AwayPlace[]
  /** `ask` = false: what needs a consent stays with the code `uprawnienia`, for whoever asks once for several such calls. */
  putMeasured(items: PutItem[], reason: string, ask?: boolean): Promise<Outcome<PutResult[]>>
  restore(ids: string[], ask?: boolean): Promise<Outcome<RestoreResult[]>>
  /** Why so many things may not be removed for good now; null = they may. Asked before anything moves. */
  noErase(count: number): Fail | null
  /** Several steps as one operation: nothing else comes in between, and „Przerwij” is one for all of them. */
  together<T>(work: (steps: BinSteps) => Promise<Outcome<T>>): Promise<Outcome<T>>
  /** „Przerwij” also for whoever moves things in several goes, one after another. */
  onStop(cb: () => void): void
  busy(): Busy | null
  dispose(): void
}

const LOSS: Record<BinProgress['what'], string> = {
  przeniesienie: 'To, co już jest w kwarantannie, zostanie w niej. Reszta zostanie na swoim miejscu.',
  przywrocenie: 'To, co już wróciło, zostanie na swoim miejscu. Reszta zostanie w kwarantannie.',
  pozwolenie: 'Okno zgody Windowsa zostanie otwarte. To, co już się przeniosło, zostanie w nowym miejscu, a reszta się nie ruszy.',
  zgoda: 'Okno zgody Windowsa zostanie otwarte. Jeśli się zgodzisz, pliki znikną, ale program nie pokaże wyniku.'
}
const WHAT: Record<BinProgress['what'], string> = { przeniesienie: 'Trwa przenoszenie do kwarantanny.', przywrocenie: 'Trwa przywracanie z kwarantanny.', pozwolenie: 'Windows pyta o zgodę na przeniesienie.', zgoda: 'Trwa trwałe usuwanie.' }

const positions = (n: number): string => counted(n, 'pozycja', 'pozycje', 'pozycji')
const someOf = (paths: readonly string[]): string => `${paths.slice(0, 3).join(', ')}${paths.length > 3 ? ` i ${paths.length - 3} więcej` : ''}`
/** Where everything is after it was given back; `was`: from where each thing had been taken. */
function backWords(back: Outcome<RestoreResult[]>, was: ReadonlyMap<string, string>): string {
  if (!back.ok || back.value.some((b) => b.error)) {
    const all = !back.ok || back.value.every((b) => b.error)
    const asks = back.ok && back.value.some((b) => b.code === 'uprawnienia')
    return `${all ? 'Pliki zostały' : 'Część plików została'} w kwarantannie: przywrócisz je z ekranu „Kwarantanna”${asks ? ', za zgodą Windowsa, bo leżały w miejscu administratora' : ''}.`
  }
  const renamed = back.value.flatMap((b) => (b.path && b.path !== was.get(b.id) ? [b.path] : []))
  if (!renamed.length) return 'Pliki wróciły na swoje miejsce.'
  return `Pliki wróciły, ale nie wszystkie pod swoją nazwą, bo ktoś ją w tym czasie zajął: ${someOf(renamed)}.`
}

export function createBin(d: BinDeps): Bin {
  const listeners = new Set<() => void>()
  const watchers = new Set<(p: BinProgress | null) => void>()
  const stoppers: (() => void)[] = []
  const halt = (): void => {
    stopping = true
    for (const cb of stoppers) cb()
  }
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
  let lying: QuarantineItem[] = []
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
    lying = r.value.items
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

  /**
   * What only an administrator may do: Windows asks once for all of it, and without the consent everything stays. `path`: how
   * the service names the thing in its refusal; `named`: the consent may be about fewer than were asked for, so that it can
   * name every place; `result`: the answer about a thing that did not move.
   */
  const withConsent = async <T, R>(all: readonly T[], o: { ask(part: T[]): Promise<HelperReply>; act(ticketId: string): Promise<HelperReply>; path(item: T): string; named(item: T, reply: HelperReply): boolean; result(item: T, code: string, error: string): R; what: 'przeniesienie' | 'przywrocenie'; refused: string }): Promise<R[]> => {
    const results: R[] = []
    const stay = (part: T[], code: string, error: string): void => void results.push(...part.map((i) => o.result(i, code, error)))
    const left = [...all]
    const room = MESSAGE - bytesOf(d.settings().keep)
    while (left.length) {
      let [n, size] = [1, bytesOf(left[0])]
      while (n < Math.min(left.length, ALLOWED) && (size += bytesOf(left[n])) <= room) n++
      let part = left.splice(0, n)
      if (stopping) {
        stay(part, STOPPED, 'Przerwano, zanim przyszła na to kolej.')
        continue
      }
      const t = await o.ask(part)
      if (!t.ok || typeof t.ticketId !== 'string') {
        // One thing that cannot go refuses the whole question and is named in it: the others are asked about without it.
        const bad = part.find((i) => t.error?.startsWith(`${o.path(i)}: `))
        stay(bad ? [bad] : part, t.code ?? 'blad', t.error?.slice(bad ? o.path(bad).length + 2 : 0) ?? 'Nie udało się przygotować pytania o zgodę.')
        if (bad) left.unshift(...part.filter((i) => i !== bad))
        continue
      }
      const covered = part.filter((i) => o.named(i, t))
      if (!covered.length) {
        stay(part, 'blad', 'Nie udało się przygotować pytania o zgodę.')
        continue
      }
      left.unshift(...part.filter((i) => !covered.includes(i)))
      part = covered
      tell({ what: 'pozwolenie', done: 0, total: part.length, ...(typeof t.warning === 'string' ? { note: t.warning } : {}) })
      const yes = await d.link.consent(t.ticketId, String(t.summary))
      if (!yes.ok) {
        const error = yes.code === 'zgoda' ? o.refused : (yes.error ?? 'Nie udało się zapytać o zgodę.')
        stay(part, yes.code ?? 'blad', error)
        // „Nie” is about all of it: a window for every next part would only wear the person down to a „Tak”.
        if (yes.code === 'zgoda') stay(left.splice(0), 'zgoda', error)
        continue
      }
      tell({ what: o.what, done: 0, total: part.length })
      const r = await o.act(t.ticketId)
      if (r.ok && Array.isArray(r.results)) results.push(...(r.results as R[]))
      else stay(part, r.code ?? 'blad', r.error ?? 'Nie udało się przenieść.')
    }
    return results
  }

  const move = async (items: PutItem[], reason: string, ask = true): Promise<Outcome<PutResult[]>> => {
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
      if (!asks.size || !ask) return { ok: true, value: results }
      const given = await withConsent<PutItem, PutResult>(
        items.filter((i) => asks.has(i.path)),
        {
          ask: (part) => d.link.service('q.allow', { items: part, reason, keep: d.settings().keep }),
          act: (ticketId) => d.link.service('q.put', { ticketId }),
          path: (i) => i.path,
          named: (i, r) => !Array.isArray(r.paths) || r.paths.includes(i.path),
          result: (i, code, error) => ({ path: i.path, code, error }),
          what: 'przeniesienie',
          refused: 'To należy do administratora komputera, a zgody Windowsa nie było. Zostaje na swoim miejscu.'
        }
      )
      const after = new Map(given.map((r) => [r.path, r]))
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

  const put = async (scanId: string, nodes: number[]): Promise<Outcome<PutResult[]>> => {
    const { items, refused } = await pick(scanId, nodes)
    if (!items.length) return { ok: true, value: refused }
    const r = await move(items, REASON)
    return r.ok ? { ok: true, value: [...r.value, ...refused] } : r
  }

  /** `ask`: after a refused removal nobody is asked a second time, so what needs a consent to go back stays in the quarantine. */
  const restore = async (ids: string[], ask = true): Promise<Outcome<RestoreResult[]>> => {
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
      const asks = new Set(results.filter((r) => r.code === 'uprawnienia').map((r) => r.id))
      if (!asks.size || !ask) return { ok: true, value: results }
      const from = new Map(lying.map((i) => [i.id, i.path]))
      const given = await withConsent<string, RestoreResult>([...asks], {
        ask: (part) => d.link.service('q.allowBack', { ids: part }),
        act: (ticketId) => d.link.service('q.restore', { ticketId }),
        path: (id) => from.get(id) ?? id,
        named: (id, r) => !Array.isArray(r.ids) || r.ids.includes(id),
        result: (id, code, error) => ({ id, code, error }),
        what: 'przywrocenie',
        refused: 'Do tego miejsca może pisać tylko administrator komputera, a zgody Windowsa nie było. Zostaje w kwarantannie.'
      })
      const after = new Map(given.map((r) => [r.id, r]))
      return { ok: true, value: results.map((r) => (asks.has(r.id) ? (after.get(r.id) ?? r) : r)) }
    } finally {
      await changed()
    }
  }

  const purge = async (ids: string[], seen: BinTotals): Promise<Outcome<BinTotals>> => {
    const r = await d.link.service('q.ticket', { ids })
    if (!r.ok || typeof r.ticketId !== 'string') return said(r, 'Nie udało się przygotować usunięcia.')
    const t = r as unknown as PurgeTicket
    if (t.files !== seen.files || t.bytes !== seen.bytes) return { ok: false, code: 'zmienione', error: 'Zawartość kwarantanny zmieniła się od otwarcia tego okna. Nic nie zostało usunięte. Sprawdź listę jeszcze raz.' }
    // The last moment: once Windows asks, only its own window can say no.
    if (stopping) return { ok: false, code: STOPPED, error: 'Przerwano. Nic nie zostało usunięte.' }
    tell({ what: 'zgoda', done: 0, total: ids.length })
    const done = await d.link.consent(t.ticketId, t.summary)
    await changed()
    if (!done.ok) return said(done, 'Nie udało się usunąć.')
    d.log('info', `usunięto trwale: ${t.files} plików, ${t.bytes} B`)
    return { ok: true, value: { files: t.files, bytes: t.bytes } }
  }

  /** A damaged list may lack an entry: the quarantine gives a thing back, a permanent removal does not. */
  const noErase = (count: number): Fail | null => {
    if (d.settings().problem === 'damaged') return { ok: false, code: 'odmowa', error: 'Plik ustawień był uszkodzony i lista „nie ruszać” może być niepełna. Sprawdź ją w ustawieniach i uruchom program ponownie. Do tego czasu działa tylko kwarantanna.' }
    return count > ERASED ? { ok: false, code: 'odmowa', error: `Trwale usuniesz naraz najwyżej ${counted(ERASED, 'rzecz', 'rzeczy', 'rzeczy')}, a tu jest ich ${formatNumber(count)}. Nic nie zostało usunięte. Zaznacz mniej albo przenieś wszystko do kwarantanny i opróżnij ją częściami.` } : null
  }

  const erase = async (scanId: string, nodes: number[], seen: BinTotals): Promise<Erasure> => {
    const no = noErase(nodes.length)
    if (no) return no
    const { items, refused } = await pick(scanId, nodes)
    const sum = sumOf(items)
    if (!items.length) return { ok: true, value: { removed: { ...sum, places: 0 }, refused } }
    if (sum.files !== seen.files || sum.bytes !== seen.bytes) return { ok: false, code: 'zmienione', error: 'Lista zmieniła się od otwarcia tego okna. Nic nie zostało usunięte.' }
    const moved = await move(items, FOR_GOOD)
    return moved.ok ? withOdd([...refused, ...moved.value], await eraseMoved(moved.value, refused)) : moved
  }

  /** A failure is one sentence, so it also has to say what did not go the way of the rest. */
  const withOdd = (all: readonly PutResult[], r: Outcome<Erased>): Erasure => {
    if (r.ok) return r
    const odd = all.filter((m) => m.id && m.error).map((m) => m.path)
    // Otherwise the rest is back, so everything is at its place and there is nothing to tell apart.
    const stayed = r.code === 'czesciowo' ? all.filter((m) => !m.id && m.code !== 'brak').map((m) => m.path) : []
    const error = [r.error, odd.length && `W kwarantannie leży to, co zmieniło się po drodze: ${someOf(odd)}.`, stayed.length && `Na swoim miejscu zostało: ${someOf(stayed)}.`].filter(Boolean).join(' ')
    return { ...r, error, ...(stayed.length && { stayed }) }
  }

  const eraseMeasured = async (items: PutItem[], reason: string): Promise<Erasure> => {
    const no = noErase(items.length)
    if (no) return no
    const moved = await move(items, reason)
    return moved.ok ? withOdd(moved.value, await eraseMoved(moved.value)) : moved
  }

  const eraseMoved = async (moved: readonly PutResult[], refused: readonly PutResult[] = []): Promise<Outcome<Erased>> => {
    // One that changed at the last moment lies there with an error: it is not what the user saw, so it is not removed.
    const ids = moved.flatMap((m) => (m.id && !m.error ? [m.id] : []))
    const stayed = [...refused, ...moved.filter((m) => !m.id || m.error)]
    let done: Outcome<BinTotals>
    let asked: BinTotals | null = null
    // Also a click that came during the last part: after „Przerwij” nobody is asked for a consent.
    if (stopping || moved.some((m) => m.code === STOPPED)) done = { ok: false, code: STOPPED, error: 'Przerwano. Nic nie zostało usunięte.' }
    else if (!ids.length) return { ok: true, value: { removed: { files: 0, bytes: 0, places: 0 }, refused: stayed } }
    else {
      const now = await read()
      const mine = now.ok ? now.value.items.filter((q) => ids.includes(q.id)) : []
      if (now.ok && mine.length === ids.length) {
        asked = sumOf(mine)
        done = await purge(ids, asked)
      } else done = { ok: false, error: now.ok ? 'Kwarantanna nie pokazuje przeniesionych plików.' : now.error }
    }
    if (done.ok) return { ok: true, value: { removed: { ...done.value, places: ids.length }, refused: stayed } }
    if (!ids.length) return done
    if (asked && done.code !== 'zgoda') {
      // The removal may have begun: only the quarantine itself knows what is left, and half of a folder must not go back as a whole one.
      const after = await read()
      if (!after.ok) return { ...done, error: `${done.error} Nie wiadomo, czy coś zostało usunięte. Sprawdź to na ekranie „Kwarantanna”.` }
      const rest = after.value.items.filter((q) => ids.includes(q.id))
      const gone = ids.length - rest.length
      if (!rest.length) return { ok: true, value: { removed: { ...asked, places: ids.length }, refused: stayed } }
      if (gone || rest.some((q) => q.partial)) {
        d.log('warn', 'usunięto trwale tylko część', done.error)
        return { ok: false, code: 'czesciowo', error: `Nie wszystko dało się usunąć. ${gone ? `Usunięto trwale: ${positions(gone)} z ${ids.length}. ` : 'Część plików jest już usunięta trwale. '}Reszta leży w kwarantannie: stamtąd możesz ją usunąć jeszcze raz albo przywrócić.` }
      }
    }
    // Nothing was removed: everything goes back to where it was, whatever „Przerwij” said about the way there.
    stopping = false
    return { ...done, error: `${done.error} ${backWords(await restore(ids, false), new Map(moved.map((m) => [m.id!, m.path])))}` }
  }

  /** Between two steps nothing is under way to be shown. */
  const step = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work()
    } finally {
      tell(null)
    }
  }
  const steps: BinSteps = {
    put: (items, reason, ask) => step(() => move(items, reason, ask)),
    restore: (ids, ask) =>
      step(async () => {
        const was = stopping
        stopping = false
        try {
          return await restore(ids, ask)
        } finally {
          stopping ||= was
        }
      }),
    eraseMoved: (moved) => step(() => eraseMoved(moved))
  }

  return {
    list: read,
    moved: () => content,
    busy: () => (working ? { what: WHAT[now?.what ?? 'przeniesienie'], loss: LOSS[now?.what ?? 'przeniesienie'] } : null),
    dispose: halt,
    stop: async () => halt(),
    onStop: (cb) => void stoppers.push(cb),
    onProgress: (cb) => {
      watchers.add(cb)
      return () => void watchers.delete(cb)
    },
    onChange: (cb) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
    put: (scanId, nodes) => alone(() => put(scanId, nodes)),
    putMeasured: (items, reason, ask) => alone(() => move(items, reason, ask)),
    restore: (ids, ask) => alone(() => restore(ids, ask)),
    purge: (ids, seen) => alone(() => purge(ids, seen)),
    erase: (scanId, nodes, seen) => alone(() => erase(scanId, nodes, seen)),
    eraseMeasured: (items, reason) => alone(() => eraseMeasured(items, reason)),
    noErase,
    together: (work) => alone(() => work(steps)),
    journal: async (o) => {
      const r = await d.link.service('journal.list', o)
      return r.ok && Array.isArray(r.entries) ? { ok: true, value: { rows: r.entries as JournalEntry[], total: Number(r.total) || 0 } } : said(r, 'Nie udało się odczytać dziennika.')
    }
  }
}
