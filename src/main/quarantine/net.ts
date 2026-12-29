/**
 * The part of the quarantine that lies on network disks (docs/kontrakty.md 10): the agent keeps it with the rights of the
 * user, the service only has Windows ask, and the journal is written here.
 */
import type { Outcome } from '@shared/api'
import type { BinContent, BinTotals } from '@shared/bin'
import { counted, formatSize, plural } from '@shared/format'
import type { NetPurged, NetWeighed } from '@shared/net'
import type { CommandArgs, HelperReply, SilentVolume, VolumeInfo } from '@shared/protocol'
import type { JournalEntry, PutItem, PutResult, QuarantineItem, RestoreResult } from '@shared/quarantine'
import type { NetBin, NetBooks } from './netBooks'
import { allPages, said } from './pages'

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
export type NetEnd = { ok: true; value: BinTotals } | { ok: false; error: string; code?: string; gone: string[]; unknown: boolean }

const nameOf = (path: string): string => path.slice(path.lastIndexOf('\\') + 1) || path
const letterOf = (path: string): string => (/^[a-z]:/i.test(path) ? path[0]!.toUpperCase() : '')
const positions = (n: number): string => counted(n, 'pozycja', 'pozycje', 'pozycji')

export function createNet(link: NetLink, books: NetBooks) {
  let items: QuarantineItem[] = []

  /** What is known of a thing that is about to leave the quarantine. */
  const known = (id: string): Pick<QuarantineItem, 'path' | 'files' | 'bytes'> | null => {
    const here = items.find((i) => i.id === id)
    if (here) return here
    const e = books.entries().find((x) => x.undo?.id === id && x.path !== null)
    return e ? { path: e.path!, files: e.files, bytes: e.bytes } : null
  }
  const entry = (what: JournalEntry['what'], says: string, o: Pick<QuarantineItem, 'path' | 'files' | 'bytes'>, more: Partial<JournalEntry> = {}): Omit<JournalEntry, 'id'> => ({ at: Date.now(), what, summary: `${says}: ${nameOf(o.path)}`, path: o.path, files: o.files, bytes: o.bytes, ok: true, undo: null, ...more })
  const moved = (i: Pick<QuarantineItem, 'path' | 'files' | 'bytes'>, id: string, at = Date.now()): Omit<JournalEntry, 'id'> => entry('przeniesienie', 'Przeniesiono do kwarantanny', i, { at, undo: { kind: 'kwarantanna', id } })

  /** Where things lie, for a time when nobody can ask the disk; and what is known only from there, one sentence each. */
  const remember = async (now: BinContent): Promise<string[]> => {
    const bins = new Map<string, NetBin>()
    for (const i of now.items) {
      const share = i.share ?? i.path.slice(0, 3)
      const bin = bins.get(share.toLowerCase()) ?? { share, letter: letterOf(i.path), count: 0 }
      bin.count++
      bins.set(share.toLowerCase(), bin)
    }
    const others = books.bins().filter((b) => !bins.has(b.share.toLowerCase()))
    const gaps: string[] = []
    if (others.length) {
      const r = await link.agent('volumes')
      const here = r.ok && Array.isArray(r.volumes) ? new Set([...(r.volumes as VolumeInfo[]).filter((v) => v.kind === 'network'), ...((r.silent as SilentVolume[] | undefined) ?? [])].map((v) => letterOf(v.path))) : null
      for (const b of others) {
        const there = here?.has(b.letter)
        // Only a disk that was asked and answered can say that nothing is left on it.
        if (there && !now.gaps.length) continue
        bins.set(b.share.toLowerCase(), b)
        if (there === false) gaps.push(`Dysk sieciowy ${b.letter ? `${b.letter}: (${b.share})` : b.share} nie jest teraz podłączony, a w jego kwarantannie ${plural(b.count, 'leżała', 'leżały', 'leżało')} ostatnio ${positions(b.count)}.`)
      }
    }
    await books.setBins([...bins.values()])
    return gaps
  }

  return {
    list: async (): Promise<Outcome<BinContent>> => {
      const r = await allPages((offset) => link.agent('net.list', { offset }, LIST_MS))
      if (!r.ok) return r
      items = r.value.items
      // The program may have ended between a move and its line in the journal.
      if (books.ready()) {
        const written = new Set(books.entries().map((e) => e.undo?.id))
        await books.note(items.filter((i) => !written.has(i.id)).map((i) => moved(i, i.id, i.movedAt)))
      }
      return { ok: true, value: { items, gaps: [...r.value.gaps, ...(await remember(r.value))] } }
    },
    put: async (list: PutItem[], reason: string, keep: string[]): Promise<HelperReply> => {
      const r = await link.agent('net.put', { items: list, reason, keep }, LONG_MS)
      if (r.ok && Array.isArray(r.results)) {
        const of = new Map(list.map((i) => [i.path, i]))
        await books.note((r.results as PutResult[]).flatMap((x) => (x.id && of.has(x.path) ? [moved(of.get(x.path)!, x.id)] : [])))
      }
      return r
    },
    restore: async (ids: string[]): Promise<HelperReply> => {
      const was = new Map(ids.map((id) => [id, known(id)]))
      const r = await link.agent('net.restore', { ids }, LONG_MS)
      if (r.ok && Array.isArray(r.results)) {
        const back = (r.results as RestoreResult[]).filter((x) => !x.error)
        await books.note(back.flatMap((x) => (x.path ?? was.get(x.id) ? [entry('przywrocenie', 'Przywrócono z kwarantanny', { files: 0, bytes: 0, ...was.get(x.id), path: x.path ?? was.get(x.id)!.path })] : [])))
      }
      return r
    },
    weigh: async (ids: string[]): Promise<Outcome<NetWeighed>> => {
      const r = await link.agent('net.weigh', { ids }, LONG_MS)
      if (!r.ok || typeof r.proof !== 'string' || typeof r.files !== 'number' || typeof r.bytes !== 'number') return said(r, 'Nie udało się sprawdzić, co zniknęłoby z dysku sieciowego.')
      return { ok: true, value: { files: r.files, bytes: r.bytes, paths: Array.isArray(r.paths) ? (r.paths as string[]) : [], ...(typeof r.morePaths === 'number' && { morePaths: r.morePaths }), proof: r.proof } }
    },
    /** What Windows is to ask about; its „Tak” is only written down, and `purge` uses it once. */
    ticket: async (count: number, w: NetWeighed): Promise<Outcome<{ ticketId: string; summary: string }>> => {
      const r = await link.service('net.ticket', { count, ...w })
      return r.ok && typeof r.ticketId === 'string' ? { ok: true, value: { ticketId: r.ticketId, summary: String(r.summary) } } : said(r, 'Nie udało się przygotować usunięcia.')
    },
    purge: async (ticketId: string, ids: string[]): Promise<NetEnd> => {
      const was = new Map(ids.map((id) => [id, known(id)]))
      const r = await link.agent('net.purge', { ticketId, ids }, PURGE_MS)
      const results = Array.isArray(r.results) ? (r.results as NetPurged['results']) : null
      const gone = (results ?? []).filter((x) => !x.error && !x.code).map((x) => x.id)
      const line = (id: string, ok: boolean): Omit<JournalEntry, 'id'>[] => (was.get(id) ? [entry('usuniecie', ok ? 'Usunięto trwale' : 'Usunięto tylko część, reszta została w kwarantannie', was.get(id)!, { ok })] : [])
      await books.note([...gone.flatMap((id) => line(id, true)), ...(results ?? []).filter((x) => x.code === 'czesciowo').flatMap((x) => line(x.id, false))])
      const [files, bytes] = [Number(r.files) || 0, Number(r.bytes) || 0]
      if (r.ok && ids.every((id) => gone.includes(id))) return { ok: true, value: { files, bytes } }
      const why = r.error ?? results?.find((x) => x.error)?.error ?? ''
      // A refusal of the agent comes with its reason and before anything is touched; a lost answer may come after it all.
      const unknown = !results && r.code === 'blad'
      const what = unknown ? 'Nie wiadomo, ile zniknęło z dysku sieciowego. Sprawdź to na ekranie „Kwarantanna”.' : files || bytes || gone.length ? `Z dysku sieciowego usunięto trwale tylko część: ${counted(files, 'plik', 'pliki', 'plików')}, ${formatSize(bytes)}. Reszta leży w kwarantannie.` : 'Z dysku sieciowego nic nie zniknęło.'
      return { ok: false, code: files || bytes || gone.length ? 'czesciowo' : (r.code ?? 'blad'), error: `${what} ${why}`.trim(), gone, unknown }
    }
  }
}
