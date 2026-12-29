/**
 * What the window itself writes down about the quarantine of network disks (docs/kontrakty.md 10): the agent works with the
 * rights of the user and keeps no journal, and a disk that is not connected cannot say that something lies on it.
 */
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { JournalEntry } from '@shared/quarantine'
import { jsonFile } from '../jsonFile'

/** The oldest go first; the whole file is written with every part of a move. */
const MOST = 10_000

const Entries: z.ZodType<JournalEntry[]> = z.array(
  z.object({
    id: z.string(),
    at: z.number(),
    what: z.enum(['przeniesienie', 'przywrocenie', 'usuniecie', 'zmiana', 'cofniecie', 'odinstalowanie', 'czyszczenie']),
    summary: z.string(),
    path: z.string().nullable(),
    files: z.number(),
    bytes: z.number(),
    ok: z.boolean(),
    undo: z.object({ kind: z.enum(['kwarantanna', 'zmiana']), id: z.string() }).nullable()
  })
)

/** So many things lie in the quarantine of this share; `letter` = the disk it was last seen as. */
export interface NetBin {
  share: string
  letter: string
  count: number
}
const Bins: z.ZodType<NetBin[]> = z.array(z.object({ share: z.string(), letter: z.string(), count: z.number() }))
/** One disk on a line, the letter first: the uninstaller reads this file too (resources/installer.nsh). */
const binLines = (bins: readonly NetBin[]): string => (bins.length ? `[\n${bins.map(({ share, letter, count }) => JSON.stringify({ letter, count, share })).join(',\n')}\n]\n` : '[]\n')

export interface NetBooks {
  /** The newest first. */
  entries(): JournalEntry[]
  /** false = another program holds the file of the journal, so nobody knows what is in it. */
  ready(): boolean
  note(entries: readonly Omit<JournalEntry, 'id'>[]): Promise<void>
  bins(): NetBin[]
  setBins(bins: NetBin[]): Promise<void>
}

export function createNetBooks(o: { journal: string; bins: string; log: (level: 'warn', msg: string, e?: unknown) => void }): NetBooks {
  const journal = jsonFile({ file: o.journal, schema: Entries, empty: [], log: o.log })
  const bins = jsonFile({ file: o.bins, schema: Bins, empty: [], text: binLines, log: o.log })
  /** What could not be written yet: it goes with the next. */
  let waiting: JournalEntry[] = []
  const together = (was: readonly JournalEntry[]): JournalEntry[] => {
    if (!waiting.length) return [...was]
    const ids = new Set(waiting.map((e) => e.id))
    return [...waiting, ...was.filter((e) => !ids.has(e.id))].sort((a, b) => b.at - a.at)
  }
  let turn: Promise<void> = Promise.resolve()
  /** One after another: two writes at once could end in the wrong order. */
  const inTurn = (work: () => Promise<void>): Promise<void> => (turn = turn.then(work))

  return {
    entries: () => together(journal.get()),
    ready: () => journal.ready(),
    note: (entries) => {
      if (!entries.length) return Promise.resolve()
      waiting = [...entries.map((e) => ({ id: randomUUID(), ...e })), ...waiting]
      return inTurn(async () => {
        const mine = waiting
        try {
          await journal.change((was) => together(was).slice(0, MOST))
          waiting = waiting.filter((e) => !mine.includes(e))
        } catch (e) {
          o.log('warn', 'nie udało się zapisać dziennika dysków sieciowych', e)
        }
      })
    },
    bins: () => bins.get(),
    setBins: (next) =>
      inTurn(async () => {
        if (JSON.stringify(next) === JSON.stringify(bins.get())) return
        await bins.change(() => next).catch((e: unknown) => o.log('warn', 'nie udało się zapisać, na których dyskach sieciowych coś leży', e))
      })
  }
}
