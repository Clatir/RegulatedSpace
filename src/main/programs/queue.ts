/**
 * Uninstalling several programs, one after another (docs/kontrakty.md 10, D53). The queue lives here and not in the page, so
 * it outlives a change of the page and a reload. An uninstaller that fails, is given up or leaves its program where it was
 * stops nothing but itself; one that may still be working stops the rest. This is also the one gate of all uninstalling: one uninstaller at a time (D28).
 */
import type { Outcome } from '@shared/api'
import { isOwn, queueOrder, type ProgramEntry, type ProgramsApi, type QueueRow, type UninstallResult } from '@shared/programs'
import { errorSentence } from '@shared/systemErrors'
import type { Busy } from '../features'

type QueueApi = Pick<ProgramsApi, 'leftovers' | 'uninstall' | 'uninstallMany' | 'stopQueue' | 'skipInQueue' | 'queue' | 'onQueue'>

export interface QueueDeps {
  uninstall: ProgramsApi['uninstall']
  /** What a game removed in the window of its library left behind. */
  leftovers: ProgramsApi['leftovers']
  /** What a program left that is gone from the list already. */
  after(program: ProgramEntry): Promise<Pick<UninstallResult, 'leftovers' | 'gaps' | 'unmeasured' | 'recheck' | 'stopped'>>
  /** These programs as they were last read, or read now when one of them is new: each is looked up again before its uninstaller starts. */
  known(ids: readonly string[]): Promise<Outcome<ProgramEntry[]>>
  /** The programs installed now. */
  names(): Promise<Outcome<ProgramEntry[]>>
  log: (level: 'warn', message: string, e?: unknown) => void
  /** How soon the list is read again while a library of games is open. */
  pollMs?: number
}

/** The end of a row; `halt` = why nothing may be started after it. */
type End = Partial<QueueRow> & { halt?: string }

/** The person works in the window of the library for minutes, so a few seconds later is soon enough. A window left open for the night is asked about less and less often: each look at a game of a library reads the files of that library. */
const POLL_MS = 4000
const POLL_MOST_MS = 30_000
const POLL_GROWS = 1.1
const NOT_LISTED = 'Tego programu już nie ma na liście zainstalowanych.'
const OWN = 'RegulatedSpace nie odinstaluje się w środku własnej kolejki, bo jego deinstalator zamyka program. Odinstaluj go osobno.'
const BY_PERSON = 'Kolejka została zatrzymana wcześniej, więc nic się z nim nie stało.'
const UNTOUCHED = 'Z tym programem nic się nie stało.'
/** The code of an uninstaller that was never opened, because there was no helper to open it. */
export const NOT_OPENED = 'nie-otwarty'

export function createQueue(d: QueueDeps): QueueApi & { busy(): Busy | null; dispose(): void } {
  /** Stays after the end until the next queue begins. */
  let rows: QueueRow[] = []
  /** As the list had them when the queue began: afterwards nobody could say where a program lay. */
  let entries = new Map<string, ProgramEntry>()
  let taken: 'jeden' | 'kolejka' | null = null
  let stopped = false
  /** Ends the waiting for a library of games. */
  let goOn: (() => void) | null = null
  const listeners = new Set<(rows: QueueRow[]) => void>()
  const copy = (): QueueRow[] => rows.map((r) => ({ ...r }))
  const tell = (): void => {
    for (const cb of listeners) cb(copy())
  }
  const at = (): number => rows.findIndex((r) => r.state === 'trwa')
  const waits = (): QueueRow[] => rows.filter((r) => r.state === 'czeka')
  const place = (i: number): string => `${i + 1} z ${rows.length}, „${rows[i]!.name}”`

  const refused = (): { ok: false; code: string; error: string } => {
    const i = at()
    const what = taken === 'jeden' ? 'Działa już deinstalator innego programu.' : i < 0 ? 'Zaczyna się już odinstalowanie kilku programów po kolei.' : `Trwa już odinstalowanie programów po kolei: ${place(i)}.`
    return { ok: false, code: 'zajete', error: `${what} Programy odinstalowuje się po jednym, więc poczekaj, aż się skończy.` }
  }

  const skip = (why: string): void => {
    for (const r of waits()) Object.assign(r, { state: 'pominiety', error: why })
  }

  /** The person finishes in the window of the library: until the game leaves the list, or until „Dalej” or „Zatrzymaj”. */
  const libraryOf = async (row: QueueRow): Promise<End> => {
    let waiting = !stopped
    if (waiting) {
      row.inLibrary = true
      tell()
    }
    let pause = d.pollMs ?? POLL_MS
    while (waiting) {
      await new Promise<void>((done) => {
        const timer = setTimeout(done, pause)
        goOn = () => {
          waiting = false
          clearTimeout(timer)
          done()
        }
      })
      if (!waiting) break
      pause = Math.min(pause * POLL_GROWS, POLL_MOST_MS)
      // A look that failed says nothing about the game: there is the next one.
      const r = await d.leftovers(row.id).catch(() => null)
      if (r?.ok && r.value.gone) {
        goOn = null
        return { state: 'odinstalowany', result: r.value }
      }
    }
    goOn = null
    return { state: 'biblioteka' }
  }

  const outcome = async (row: QueueRow): Promise<End> => {
    try {
      const r = await d.uninstall(row.id)
      if (r.ok) {
        const halt = r.value.waited === false ? `RegulatedSpace przestał czekać na deinstalator programu „${row.name}”, a drugi nie może się otworzyć obok niego. ${UNTOUCHED}` : undefined
        if (r.value.gone) return { state: 'odinstalowany', result: r.value, halt }
        if (halt) return { state: 'zostal', error: 'Nie wiadomo, czy jego deinstalator skończył, bo RegulatedSpace przestał na niego czekać. Jeśli jego okno jest otwarte, dokończ w nim.', result: r.value, halt }
        return r.value.launcher ? await libraryOf(row) : { state: 'zostal' }
      }
      // „Nie” in the window of consent is the person's choice, not a fault.
      if (r.code === 'zgoda') return { state: 'zostal', error: r.error }
      // Nobody watches the uninstaller any more, and the next one would only fail too.
      if (r.code === 'agent') return { state: 'blad', code: 'agent', error: r.error, halt: `Program pomocniczy przestał odpowiadać przy programie „${row.name}”, a jego deinstalator mógł zostać otwarty. ${UNTOUCHED}` }
      if (r.code === NOT_OPENED) return { state: 'blad', error: r.error, halt: `Program pomocniczy nie działał, więc kolejka się zatrzymała. ${UNTOUCHED}` }
      if (r.code === 'brak') {
        const now = await d.names()
        // It was there when the queue began: another uninstaller took it along.
        if (now.ok && !now.value.some((p) => p.id === row.id))
          return { state: 'odinstalowany', error: 'Zniknął z listy, zanim przyszła jego kolej.', result: { gone: true, launcher: false, ...(await d.after(entries.get(row.id)!)) } }
      }
      return { state: 'blad', error: r.error }
    } catch (e) {
      d.log('warn', 'deinstalator z kolejki nie odpowiedział', e)
      return { state: 'blad', error: errorSentence(e) }
    }
  }

  const isGone = (row: QueueRow, result: UninstallResult): void => {
    delete row.error
    delete row.code
    Object.assign(row, { state: 'odinstalowany', result })
  }

  /** Under an entry that was not there when the queue began it was updated or installed again, not removed. Without the list only what is sure counts: its own entry is gone. The page says the same. */
  const renewed = async (row: QueueRow): Promise<boolean> => {
    const then = entries
    const was = then.get(row.id)!
    const now = await d.names()
    return now.ok && now.value.some((p) => !then.has(p.id) && p.name === was.name && p.publisher === was.publisher)
  }

  return {
    /**
     * Also for the page, which asks for every program that leaves the list after the end: what it learns is written into the result
     * kept here. The queue itself does not wait for that, because the folders of one program may take minutes to measure.
     */
    leftovers: async (id) => {
      const r = await d.leftovers(id)
      const row = taken === 'kolejka' ? undefined : rows.find((x) => x.id === id)
      if (row && r.ok && r.value.gone && !(row.state === 'zostal' && (await renewed(row)))) isGone(row, r.value.stopped && row.result?.gone ? row.result : r.value)
      return r
    },
    uninstall: async (id) => {
      if (taken) return refused()
      taken = 'jeden'
      try {
        const r = await d.uninstall(id)
        // The last queue may have left it where it was.
        const row = rows.find((x) => x.id === id)
        if (row && r.ok && r.value.gone) isGone(row, r.value)
        return r
      } finally {
        taken = null
      }
    },
    uninstallMany: async (ids) => {
      if (taken) return refused()
      if (ids.some(isOwn)) return { ok: false, code: 'odmowa', error: OWN }
      taken = 'kolejka'
      stopped = false
      let begun = false
      try {
        const listed = await d.known(ids)
        // The result of the last queue stays: none has begun.
        if (!listed.ok) return listed
        entries = new Map(listed.value.map((p) => [p.id, p]))
        const asked = [...new Set(ids)]
        rows = [
          ...queueOrder(asked.flatMap((id) => entries.get(id) ?? [])).map((p): QueueRow => ({ id: p.id, name: p.name, source: p.source, state: 'czeka' })),
          ...asked.filter((id) => !entries.has(id)).map((id): QueueRow => ({ id, name: 'Program spoza listy', state: 'blad', error: NOT_LISTED }))
        ]
        begun = true
        if (stopped) skip(BY_PERSON)
        for (let row = waits()[0]; row; row = waits()[0]) {
          row.state = 'trwa'
          tell()
          const { halt, ...end } = await outcome(row)
          if (halt) skip(halt)
          delete row.inLibrary
          Object.assign(row, end)
        }
      } finally {
        taken = null
        if (begun) tell()
      }
      return { ok: true, value: copy() }
    },
    stopQueue: async () => {
      if (taken !== 'kolejka') return
      stopped = true
      skip(BY_PERSON)
      tell()
      goOn?.()
    },
    skipInQueue: async () => goOn?.(),
    queue: async () => copy(),
    onQueue: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    busy: () => {
      const i = at()
      if (i < 0) return null
      const left = waits().length
      return {
        what: `Trwa odinstalowanie programów po kolei: ${place(i)}.`,
        loss: `${rows[i]!.inLibrary ? 'Okno biblioteki gier zostanie otwarte' : `Deinstalator programu „${rows[i]!.name}” zostanie otwarty`}, ale RegulatedSpace nie pokaże, co zostało po odinstalowanych programach.${left ? ` Programy z kolejki, które zostaną na komputerze: ${left}.` : ''}`
      }
    },
    dispose: () => {
      stopped = true
      skip(BY_PERSON)
      goOn?.()
    }
  }
}
