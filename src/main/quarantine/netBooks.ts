/**
 * What the window itself writes down about the quarantine of network disks (docs/kontrakty.md 10): the agent works with the
 * rights of the user and keeps no journal, and a disk that is not connected cannot say that something lies on it.
 */
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { JournalEntry } from '@shared/quarantine'
import { jsonFile, type JsonFile } from '../jsonFile'

/** The oldest go first. More than two entries for each thing one operation may have (ERASED in index.ts). */
const MOST = 50_000
/** The whole file is written each time, so an operation of many parts does not write it with every one of them. */
const PAUSE_MS = 2000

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
    undo: z.object({ kind: z.enum(['kwarantanna', 'zmiana']), id: z.string() }).nullable(),
    of: z.object({ id: z.string(), movedAt: z.number(), seenAs: z.string().optional() }).optional(),
    mayStay: z.boolean().optional(),
    unsized: z.boolean().optional()
  })
)

/** So many things lie in the quarantine of this share; `letter` = the disk it was last seen as. */
export interface NetBin {
  share: string
  letter: string
  count: number
  /** Some of them (`SAMPLE`), by which the same quarantine is known when its server is connected under another name. */
  things?: string[]
}
/** Few enough that a line stays one for the uninstaller, which reads up to 1024 letters of it. */
export const SAMPLE = 8
const Bins: z.ZodType<NetBin[]> = z.array(z.object({ share: z.string(), letter: z.string(), count: z.number(), things: z.array(z.string()).optional() }))
/** One disk on a line, the letter first: the uninstaller reads this file too (resources/installer.nsh). */
const binLines = (bins: readonly NetBin[]): string => (bins.length ? `[\n${bins.map(({ share, letter, count, things }) => JSON.stringify({ letter, count, share, things })).join(',\n')}\n]\n` : '[]\n')

/** A thing whose removal for good was asked of the agent, until it is known what became of it. */
export interface NetPurge {
  id: string
  share: string
  path: string
  seenAs?: string
  files: number
  bytes: number
  movedAt: number
  /** The server has a bin of its own. */
  mayStay?: boolean
}
const Purges: z.ZodType<NetPurge[]> = z.array(z.object({ id: z.string(), share: z.string(), path: z.string(), seenAs: z.string().optional(), files: z.number(), bytes: z.number(), movedAt: z.number(), mayStay: z.boolean().optional() }))

/** A thing the agent was asked to move, until it has answered: only this tells a move of this computer cut short from a thing somebody else put there. */
export interface NetMove {
  share: string
  path: string
  at: number
}
const Moves: z.ZodType<NetMove[]> = z.array(z.object({ share: z.string(), path: z.string(), at: z.number() }))

export interface NetBooks {
  /** The newest first. */
  entries(): JournalEntry[]
  /** false = another program holds the file of the journal, so nobody knows what is in it. */
  ready(): boolean
  /** In the file at once or a moment later; `flush` waits until it is there. */
  note(entries: readonly Omit<JournalEntry, 'id'>[]): Promise<void>
  flush(): Promise<void>
  /** Whether all that was noted is in the file. */
  written(): boolean
  bins(): NetBin[]
  setBins(bins: NetBin[]): Promise<void>
  purges(): NetPurge[]
  /** false = it could not be written down. */
  setPurges(purges: NetPurge[]): Promise<boolean>
  moves(): NetMove[]
  /** `next` is given what is in the file at its turn, so that a list and a move at one time lose nothing of each other. */
  changeMoves(next: (was: NetMove[]) => NetMove[]): Promise<boolean>
}

export function createNetBooks(o: { journal: string; bins: string; purges: string; moves: string; log: (level: 'warn', msg: string, e?: unknown) => void }): NetBooks {
  const journal = jsonFile({ file: o.journal, schema: Entries, empty: [], log: o.log })
  const bins = jsonFile({ file: o.bins, schema: Bins, empty: [], text: binLines, log: o.log })
  const purges = jsonFile({ file: o.purges, schema: Purges, empty: [], log: o.log })
  const moves = jsonFile({ file: o.moves, schema: Moves, empty: [], log: o.log })
  /** What is not in the file yet: it goes with the next. */
  let waiting: JournalEntry[] = []
  let wroteAt = 0
  const together = (was: readonly JournalEntry[]): JournalEntry[] => {
    if (!waiting.length) return [...was]
    const ids = new Set(waiting.map((e) => e.id))
    return [...waiting, ...was.filter((e) => !ids.has(e.id))].sort((a, b) => b.at - a.at)
  }
  let turn: Promise<unknown> = Promise.resolve()
  /** One after another: two writes at once could end in the wrong order. */
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const mine = turn.then(work)
    turn = mine
    return mine
  }
  const write = <T>(file: JsonFile<T[]>, change: (was: T[]) => T[], what: string): Promise<boolean> =>
    inTurn(async () => {
      const next = change(file.get())
      if (file.ready() && JSON.stringify(next) === JSON.stringify(file.get())) return true
      try {
        await file.change(() => next)
        return true
      } catch (e) {
        o.log('warn', `nie udało się zapisać, ${what}`, e)
        return false
      }
    })
  const flush = (): Promise<void> =>
    inTurn(async () => {
      if (!waiting.length) return
      const mine = new Set(waiting)
      try {
        await journal.change((was) => together(was).slice(0, MOST))
        waiting = waiting.filter((e) => !mine.has(e))
      } catch (e) {
        o.log('warn', 'nie udało się zapisać dziennika dysków sieciowych', e)
      }
      wroteAt = Date.now()
    })

  return {
    entries: () => together(journal.get()),
    ready: () => journal.ready(),
    note: async (entries) => {
      if (!entries.length) return
      waiting = [...entries.map((e) => ({ id: randomUUID(), ...e })), ...waiting]
      if (Math.abs(Date.now() - wroteAt) >= PAUSE_MS) await flush()
    },
    flush,
    written: () => !waiting.length,
    bins: () => bins.get(),
    setBins: async (next) => void (await write(bins, () => next, 'na których dyskach sieciowych coś leży')),
    purges: () => purges.get(),
    setPurges: (next) => write(purges, () => next, 'co ma zniknąć z dysku sieciowego'),
    moves: () => moves.get(),
    changeMoves: (next) => write(moves, next, 'co ma trafić do kwarantanny dysku sieciowego')
  }
}
