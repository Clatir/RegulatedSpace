/**
 * The part of the quarantine that lies on network disks (docs/kontrakty.md 10): the agent keeps it with the rights of the
 * user, the service only has Windows ask, and the journal is written here.
 */
import type { Outcome } from '@shared/api'
import { UNKNOWN, type BinContent, type RemovedTotals } from '@shared/bin'
import { counted, formatSize, plural } from '@shared/format'
import { NET_ID, type NetPurged, type NetWeighed } from '@shared/net'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { JournalEntry, PutItem, PutResult, QuarantineItem, RestoreResult } from '@shared/quarantine'
import { letterOf, netLetters, sameShare, type NetLetter } from '@shared/shares'
import { SAMPLE, type NetBin, type NetBooks, type NetMove, type NetPurge } from './netBooks'
import { allPages, said, type Fail } from './pages'
import { NOBODY } from './unanswered'

/** Another computer may be slow, and the agent gives each disk its own time to answer. */
const LIST_MS = 60_000
/** Every file is looked at before a move, and removed one by one after a consent. */
const LONG_MS = 20 * 60_000
const PURGE_MS = 2 * 60 * 60_000

export interface NetLink {
  agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>
  service(cmd: string, args?: CommandArgs): Promise<HelperReply>
}

/** `unknown` = the answer was lost, so nobody knows what went; otherwise `gone` = the things that went whole. */
export type NetEnd = { ok: true; value: RemovedTotals } | { ok: false; error: string; code?: string; gone: string[]; unknown: boolean }

type Things = Pick<QuarantineItem, 'path' | 'files' | 'bytes'>

const nameOf = (path: string): string => path.slice(path.lastIndexOf('\\') + 1) || path
const positions = (n: number): string => counted(n, 'pozycja', 'pozycje', 'pozycji')
/** What a disk is known by: its address, and its letter only when Windows does not say the address. */
const addressOf = (l: Pick<NetLetter, 'letter' | 'share'>): string => l.share ?? `${l.letter}:\\`
const shareOf = (i: QuarantineItem): string => i.share ?? i.path.slice(0, 3)
/** One place of a share under any letter: the letter may be another one by now. */
const samePlace = (a: string, b: string): boolean => a.slice(2).toLowerCase() === b.slice(2).toLowerCase()
/** What the agent writes down of a move may be rounded to a second. */
const ROUNDED_MS = 2000
/** Nobody has come to this command yet: whoever was asked before it may still be at work. */
const unheard = (r: HelperReply): boolean => !!r.lost || r.sent === false || r.code === 'zajete'

const moveKey = (m: NetMove): string => `${m.at} ${m.path}`

const noteOf = (r: HelperReply): { note?: string } => (typeof r.note === 'string' && r.note ? { note: r.note } : {})

export function createNet(link: NetLink, books: NetBooks) {
  let items: QuarantineItem[] = []
  /** The things of the last removal for good, and what was known after it was last looked for them. */
  let asked = new Map<string, NetPurge>()
  let clear: (share: string) => boolean = () => false
  /** From `intend` until the agent has answered: a list from in between says nothing about how it ends. */
  let removing = false
  /** The same of a move. */
  let putting = false
  /** Moves the program no longer waits for, though the agent may still be at work on them: a list says nothing about their end either. */
  const going = new Set<string>()
  /** Moves whose end is known, until it is in the file of the journal: only then may the program forget that it asked for them. */
  const ended = new Set<string>()
  let last: NetLetter[] | null = null

  const letters = async (): Promise<NetLetter[] | null> => {
    const now = netLetters(await link.agent('volumes'))
    last = now ?? last
    return now
  }
  const addressAt = (path: string, all: readonly NetLetter[] | null): string => addressOf(all?.find((l) => l.letter === letterOf(path)) ?? { letter: letterOf(path), share: null })
  const tidy = async (): Promise<void> => {
    if (!ended.size || !books.written()) return
    const over = new Set(ended)
    if (await books.changeMoves((was) => was.filter((m) => !over.has(moveKey(m))))) for (const key of over) ended.delete(key)
  }
  /** The agent changes one thing after another, so an answer about the next change says that the one before is over. */
  const answered = (r: HelperReply): HelperReply => {
    if (!unheard(r)) going.clear()
    return r
  }

  /** What is known of things that are about to leave the quarantine; `path` = where each was taken from. */
  const known = (ids: readonly string[]): Map<string, NetPurge> => {
    const want = new Set(ids)
    const from = new Map(books.entries().flatMap((e) => (e.what === 'przeniesienie' && e.path !== null && e.undo && want.has(e.undo.id) ? [[e.undo.id, e] as const] : [])))
    const here = new Map(items.filter((i) => want.has(i.id)).map((i) => [i.id, i]))
    return new Map(
      ids.flatMap((id) => {
        const [i, e] = [here.get(id), from.get(id)]
        const now = i ?? e
        if (!now) return []
        const path = e?.path ?? i!.path
        return [[id, { id, share: i?.share ?? path.slice(0, 3), path, ...(i && i.path !== path && { seenAs: i.path }), files: now.files, bytes: now.bytes, movedAt: i?.movedAt ?? e!.at }] as const]
      })
    )
  }
  const entry = (what: JournalEntry['what'], says: string, o: Things, more: Partial<JournalEntry> = {}): Omit<JournalEntry, 'id'> => ({ at: Date.now(), what, summary: `${says}: ${nameOf(o.path)}`, path: o.path, files: o.files, bytes: o.bytes, ok: true, undo: null, ...more })
  const moved = (i: Things, id: string, at = Date.now()): Omit<JournalEntry, 'id'> => entry('przeniesienie', 'Przeniesiono do kwarantanny', i, { at, undo: { kind: 'kwarantanna', id } })
  /** By itself enough to know what is gone: the entry of the move may be older than the journal reaches. */
  const removed = (p: NetPurge, ok = true): Omit<JournalEntry, 'id'> => entry('usuniecie', ok ? 'Usunięto z kwarantanny' : 'Usunięto z kwarantanny tylko część, reszta w niej została', p, { ok, of: { id: p.id, movedAt: p.movedAt, ...(p.seenAs && { seenAs: p.seenAs }) }, ...(p.mayStay && { mayStay: true }) })

  const keepPurges = (which: (p: NetPurge) => boolean): Promise<boolean> => books.setPurges(books.purges().filter(which))
  /** A server may be connected under another name than before: its quarantine is known by the things in it. */
  const rename = async (): Promise<void> => {
    const now = new Map(items.map((i) => [i.id, shareOf(i)]))
    const names = new Map<string, string>()
    for (const b of books.bins()) {
      const share = b.things?.map((id) => now.get(id)).find((s) => s !== undefined)
      if (share && !sameShare(share, b.share)) names.set(b.share.toLowerCase(), share)
    }
    if (!names.size) return
    const renamed = <T extends { share: string }>(all: readonly T[]): T[] => all.map((o) => ({ ...o, share: names.get(o.share.toLowerCase()) ?? o.share }))
    await books.setBins(books.bins().filter((b) => !names.has(b.share.toLowerCase())))
    await books.setPurges(renamed(books.purges()))
    await books.changeMoves(renamed)
    asked = new Map(renamed([...asked.values()]).map((p) => [p.id, p]))
  }

  /**
   * Which of the things this computer moved there. Whoever may write on the share can lay a thing there with any path in it, so one
   * without a line in the journal is another's, unless the agent was asked for just this move and its answer never came.
   */
  const recognize = async (): Promise<void> => {
    const all = books.entries()
    const known = new Map(all.flatMap((e) => (e.what === 'przeniesienie' && e.undo && e.path ? [[e.undo.id, e.path] as const] : [])))
    // From before its oldest line the journal says nothing: it may be a new one in place of a lost or a damaged one, or have let the older lines go.
    const since = books.ready() ? (all.at(-1)?.at ?? Infinity) : Infinity
    const open = books.moves().filter((m) => !ended.has(moveKey(m)))
    const over = new Set<NetMove>()
    const late: QuarantineItem[] = []
    items = items.map((i) => {
      const path = known.get(i.id)
      if (path !== undefined && samePlace(path, i.path)) return i
      const move = path === undefined ? open.find((m) => !over.has(m) && samePlace(m.path, i.path) && sameShare(m.share, shareOf(i)) && i.movedAt >= m.at - ROUNDED_MS) : undefined
      if (!move) return { ...i, foreign: path === undefined && i.movedAt <= since ? 'nie wiadomo' : 'obca' }
      over.add(move)
      late.push(i)
      return i
    })
    if (putting) return
    for (const m of over) ended.add(moveKey(m))
    await books.note(late.map((i) => moved(i, i.id, i.movedAt)))
  }

  /** A removal whose answer never came: the thing that a readable disk does not show any more was removed. The same of a move: nothing came of it. */
  const settle = async (): Promise<void> => {
    if (!putting) for (const m of books.moves()) if (clear(m.share) && !going.has(moveKey(m))) ended.add(moveKey(m))
    const open = removing ? [] : books.purges()
    if (!open.length) return
    const here = new Map(items.map((i) => [i.id, i]))
    const over = open.filter((p) => here.has(p.id) || clear(p.share))
    const written = new Set(books.entries().flatMap((e) => (e.what === 'usuniecie' && e.ok && e.of ? [e.of.id] : [])))
    await books.note(over.flatMap((p) => (!here.has(p.id) ? (written.has(p.id) ? [] : [removed(p)]) : here.get(p.id)!.partial ? [removed(p, false)] : [])))
    await books.flush()
    const done = new Set(over)
    await keepPurges((p) => !done.has(p))
  }

  /** Where things lie, for a time when nobody can ask the disk; and what is known only from there, one sentence each. `before`: the letters as they were before the list. */
  const remember = async (now: BinContent, before: NetLetter[] | null): Promise<string[]> => {
    const bins = new Map<string, NetBin>()
    for (const i of items) {
      const share = shareOf(i)
      const bin = bins.get(share.toLowerCase()) ?? { share, letter: letterOf(i.path), count: 0, things: [] }
      bin.count++
      if (bin.things!.length < SAMPLE) bin.things!.push(i.id)
      bins.set(share.toLowerCase(), bin)
    }
    const others = books.bins().filter((b) => !bins.has(b.share.toLowerCase()))
    const ids = new Set(items.map((i) => i.id))
    clear = () => false
    if (!others.length && !books.purges().length && !books.moves().length && [...asked.keys()].every((id) => ids.has(id))) {
      await books.setBins([...bins.values()])
      return []
    }
    const at = await letters()
    const of = (all: NetLetter[] | null, share: string): NetLetter[] => all?.filter((l) => sameShare(addressOf(l), share)) ?? []
    const told = now.gapsOf ?? []
    /** Only a disk that is connected, was asked and answered for the whole of it can say that something is not there. One that came in the middle was not asked. */
    clear = (share) => [before, at].every((all) => of(all, share).some((l) => !l.silent)) && now.gaps.length <= told.length && !told.some((g) => !g.others && sameShare(g.share, share))
    const gaps: string[] = []
    for (const b of others) {
      if (clear(b.share)) continue
      bins.set(b.share.toLowerCase(), b)
      if (!at || of(at, b.share).length) continue
      // The letter it had may belong to another share by now.
      const name = b.letter && !at.some((l) => l.letter === b.letter) ? `${b.letter}: (${b.share})` : b.share
      gaps.push(`Dysk sieciowy ${name} nie jest teraz podłączony, a w jego kwarantannie ${plural(b.count, 'leżała', 'leżały', 'leżało')} ostatnio ${positions(b.count)}.`)
    }
    await books.setBins([...bins.values()])
    return gaps
  }

  const list = async (): Promise<Outcome<BinContent>> => {
    const before = books.bins().length || books.purges().length || books.moves().length || asked.size ? await letters() : null
    const r = await allPages((offset) => link.agent('net.list', { offset }, LIST_MS))
    if (!r.ok) {
      clear = () => false
      await books.flush()
      return r
    }
    // Two letters for one server under two names show one quarantine twice.
    items = [...new Map(r.value.items.map((i) => [i.id, i])).values()]
    await rename()
    await recognize()
    const gaps = await remember(r.value, before)
    await settle()
    await books.flush()
    await tidy()
    return { ok: true, value: { items, gaps: [...r.value.gaps, ...gaps] } }
  }

  return {
    letters,
    /** As they were when the agent last told them; null = it has not yet. */
    lastLetters: (): readonly NetLetter[] | null => last,
    list,
    /** Whether the last list tells that something from there does not lie in the quarantine. */
    sees: (path: string): boolean => clear(addressAt(path, last)),
    /** What the letter of this path stands for, as far as it is known. */
    shareAt: (path: string): string => addressAt(path, last),
    /** Whether the agent may still be at what it was asked for before. A disk that does not answer now does not hold it up, and the list says which one it is. */
    atWork: async (): Promise<boolean> => unheard(answered(await link.agent('net.weigh', { ids: [NET_ID + NOBODY] }, LONG_MS))),
    /** Whether a thing of the last removal that the list does not show may lie there all the same. */
    unsure: (id: string): boolean => !asked.has(id) || !clear(asked.get(id)!.share),
    put: async (list: PutItem[], reason: string, keep: string[], at: readonly NetLetter[]): Promise<HelperReply> => {
      const shareAt = (path: string): string => addressAt(path, at)
      const since = Date.now()
      const mine = list.map(({ path }): NetMove => ({ share: shareAt(path), path, at: since }))
      putting = true
      // When it cannot be written down, the worst is a question before the return of a thing whose move was cut short.
      await books.changeMoves((was) => [...was, ...mine])
      const r = answered(await link.agent('net.put', { items: list, reason, keep }, LONG_MS))
      putting = false
      const results = Array.isArray(r.results) ? (r.results as PutResult[]) : null
      // A refusal comes before anything is touched, and so does what was never sent. After `blad`, of all of it or of one thing, only the next list can tell where it is.
      const unknown = new Set(results ? results.flatMap((x) => (!x.id && (x.code === 'blad' || x.code === UNKNOWN) ? [x.path] : [])) : r.code === 'blad' && r.sent !== false ? list.map((i) => i.path) : [])
      for (const m of mine) {
        if (!unknown.has(m.path)) ended.add(moveKey(m))
        else if (r.lost) going.add(moveKey(m))
      }
      if (r.ok && results) {
        const of = new Map(list.map((i) => [i.path, i]))
        const went = results.filter((x): x is PutResult & { id: string } => !!x.id && of.has(x.path))
        await books.note(went.map((x) => moved(of.get(x.path)!, x.id)))
        // Now and not with the next list: that one may fail, and then nobody would know that something lies there.
        const bins = books.bins().map((b) => ({ ...b, things: [...(b.things ?? [])] }))
        for (const { path, id } of went) {
          const share = shareAt(path)
          let bin = bins.find((b) => sameShare(b.share, share))
          if (!bin) bins.push((bin = { share, letter: letterOf(path), count: 0, things: [] }))
          bin.count++
          if (bin.things.length < SAMPLE) bin.things.push(id)
        }
        await books.setBins(bins)
      }
      await tidy()
      return r
    },
    /** `expect` as in `NetRestore`. */
    restore: async (ids: string[], expect: (string | null)[]): Promise<HelperReply> => {
      const was = known(ids)
      const r = answered(await link.agent('net.restore', { ids, ...(expect.some((p) => p !== null) && { expect }) }, LONG_MS))
      if (r.ok && Array.isArray(r.results)) {
        const back = (r.results as RestoreResult[]).filter((x) => !x.error)
        await books.note(back.flatMap((x) => (x.path ?? was.get(x.id) ? [entry('przywrocenie', 'Przywrócono z kwarantanny', { files: 0, bytes: 0, ...was.get(x.id), path: x.path ?? was.get(x.id)!.path }, was.has(x.id) ? {} : { unsized: true })] : [])))
      }
      return r
    },
    weigh: async (ids: string[]): Promise<Outcome<NetWeighed>> => {
      const r = answered(await link.agent('net.weigh', { ids }, LONG_MS))
      if (!r.ok || typeof r.proof !== 'string' || typeof r.files !== 'number' || typeof r.bytes !== 'number') return said(r, 'Nie udało się sprawdzić, co zniknęłoby z dysku sieciowego.')
      return { ok: true, value: { files: r.files, bytes: r.bytes, paths: Array.isArray(r.paths) ? (r.paths as string[]) : [], ...(typeof r.morePaths === 'number' && { morePaths: r.morePaths }), proof: r.proof, ...noteOf(r) } }
    },
    /** What Windows is to ask about; its „Tak” is only written down, and `purge` uses it once. */
    ticket: async (count: number, { note: _said, ...w }: NetWeighed): Promise<Outcome<{ ticketId: string; summary: string }>> => {
      const r = await link.service('net.ticket', { count, ...w })
      return r.ok && typeof r.ticketId === 'string' ? { ok: true, value: { ticketId: r.ticketId, summary: String(r.summary) } } : said(r, 'Nie udało się przygotować usunięcia.')
    },
    /** Written down before anything goes, so that a lost answer or the end of the program does not leave a hole in the journal; null = it is. */
    intend: async (ids: string[], mayStay: boolean): Promise<Fail | null> => {
      asked = known(ids)
      if (asked.size < ids.length && (await list()).ok) asked = known(ids)
      if (mayStay) for (const p of asked.values()) p.mayStay = true
      removing = await books.setPurges([...books.purges().filter((p) => !asked.has(p.id)), ...asked.values()])
      return removing ? null : { ok: false, code: 'blad', error: 'Nie udało się zapisać, co ma zniknąć z dysku sieciowego, bo inny program trzyma teraz plik. Nic nie zostało usunięte.' }
    },
    /** Nothing was asked of the agent after all. */
    forget: async (): Promise<void> => {
      removing = false
      await keepPurges((p) => !asked.has(p.id))
    },
    /** After `intend` and Windows' consent. */
    purge: async (ticketId: string, ids: string[]): Promise<NetEnd> => {
      const r = answered(await link.agent('net.purge', { ticketId, ids }, PURGE_MS))
      removing = false
      const results = Array.isArray(r.results) ? (r.results as NetPurged['results']) : null
      const gone = (results ?? []).filter((x) => !x.error && !x.code).map((x) => x.id)
      // A refusal of the agent comes with its reason and before anything is touched; a lost answer may come after it all.
      const unknown = !results && r.code === 'blad' && r.sent !== false
      // The disk fell silent in the middle of these: all of it may have gone, a part or nothing. The next list tells (`settle`).
      const broken = new Set((results ?? []).filter((x) => x.code === 'czesciowo').map((x) => x.id))
      const { note } = noteOf(r)
      if (!unknown) {
        await books.note(gone.flatMap((id) => (asked.has(id) ? [removed({ ...asked.get(id)!, ...(note && { mayStay: true }) })] : [])))
        await books.flush()
        await keepPurges((p) => !asked.has(p.id) || broken.has(p.id))
      }
      const [files, bytes] = [Number(r.files) || 0, Number(r.bytes) || 0]
      const went = new Set(gone)
      if (r.ok && ids.every((id) => went.has(id))) return { ok: true, value: { files, bytes, ...noteOf(r) } }
      const why = r.error ?? results?.find((x) => x.error)?.error ?? ''
      const some = files > 0 || bytes > 0 || gone.length > 0
      const numbers = `${counted(files, 'plik', 'pliki', 'plików')}, ${formatSize(bytes)}`
      const what =
        unknown || (broken.size && !some)
          ? 'Nie wiadomo, ile zniknęło z dysku sieciowego. Sprawdź to na ekranie „Kwarantanna”.'
          : broken.size
            ? `Z dysku sieciowego usunięto trwale: ${numbers}. Z reszty mogła zniknąć część: sprawdź to na ekranie „Kwarantanna”.`
            : some
              ? `Z dysku sieciowego usunięto trwale tylko część: ${numbers}. Reszta leży w kwarantannie.`
              : 'Z dysku sieciowego nic nie zniknęło.'
      return { ok: false, code: some || broken.size ? 'czesciowo' : (r.code ?? 'blad'), error: [what, why, some && note].filter(Boolean).join(' '), gone, unknown }
    }
  }
}
