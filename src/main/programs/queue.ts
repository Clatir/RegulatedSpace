/**
 * Uninstalling several programs, one after another (docs/kontrakty.md 10, D53). The queue lives here and not in the page, so
 * it outlives a change of the page and a reload. An uninstaller that fails, is given up or leaves its program where it was
 * stops nothing but itself. This is also the one gate of all uninstalling: one uninstaller at a time (D28).
 */
import type { Outcome } from '@shared/api'
import type { ProgramEntry, ProgramsApi, QueueRow } from '@shared/programs'
import { errorSentence } from '@shared/systemErrors'
import type { Busy } from '../features'

type QueueApi = Pick<ProgramsApi, 'uninstall' | 'uninstallMany' | 'stopQueue' | 'queue' | 'onQueue'>

export interface QueueDeps {
  uninstall: ProgramsApi['uninstall']
  /** What a game removed in the window of its library left behind. */
  leftovers: ProgramsApi['leftovers']
  /** The programs installed now. */
  names(): Promise<Outcome<Pick<ProgramEntry, 'id' | 'name'>[]>>
  log: (level: 'warn', message: string, e?: unknown) => void
}

const NOT_LISTED = 'Tego programu już nie ma na liście zainstalowanych.'

export function createQueue(d: QueueDeps): QueueApi & { busy(): Busy | null; dispose(): void } {
  /** Stays after the end until the page says that the result was read. */
  let rows: QueueRow[] = []
  let taken: 'jeden' | 'kolejka' | null = null
  let stopped = false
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

  const skip = (): void => {
    for (const r of waits()) r.state = 'pominiety'
  }

  const outcome = async (row: QueueRow): Promise<Partial<QueueRow>> => {
    try {
      const r = await d.uninstall(row.id)
      if (r.ok) return r.value.gone ? { state: 'odinstalowany', result: r.value } : { state: r.value.launcher ? 'biblioteka' : 'zostal' }
      // „Nie” in the window of consent is the person's choice, not a fault.
      if (r.code === 'zgoda') return { state: 'zostal', error: r.error }
      if (r.code === 'brak') {
        const now = await d.names()
        // It was there when the queue began: another uninstaller took it along.
        if (now.ok && !now.value.some((p) => p.id === row.id))
          return { state: 'odinstalowany', result: { gone: true, launcher: false, leftovers: [], gaps: [`„${row.name}”: zniknął z listy, zanim przyszła jego kolej, więc nie sprawdzono, co po nim zostało.`] } }
      }
      return { state: 'blad', error: r.error }
    } catch (e) {
      d.log('warn', 'deinstalator z kolejki nie odpowiedział', e)
      return { state: 'blad', error: errorSentence(e) }
    }
  }

  /** Games whose removal was finished in their library while the rest of the queue went on. */
  const lookAtLibraries = async (): Promise<void> => {
    for (const row of rows.filter((r) => r.state === 'biblioteka')) {
      const r = await d.leftovers(row.id).catch(() => null)
      if (r?.ok && r.value.gone) Object.assign(row, { state: 'odinstalowany', result: r.value })
    }
  }

  return {
    uninstall: async (id) => {
      if (taken) return refused()
      taken = 'jeden'
      try {
        return await d.uninstall(id)
      } finally {
        taken = null
      }
    },
    uninstallMany: async (ids) => {
      if (taken) return refused()
      taken = 'kolejka'
      stopped = false
      rows = []
      try {
        const listed = await d.names()
        if (!listed.ok) return listed
        const names = new Map(listed.value.map((p) => [p.id, p.name]))
        rows = [...new Set(ids)].map((id): QueueRow => (names.has(id) ? { id, name: names.get(id)!, state: 'czeka' } : { id, name: 'Program spoza listy', state: 'blad', error: NOT_LISTED }))
        if (stopped) skip()
        for (let row = waits()[0]; row; row = waits()[0]) {
          row.state = 'trwa'
          tell()
          const end = await outcome(row)
          // While the last one still counts as working: the end is told once, with everything known.
          if (!waits().length) await lookAtLibraries()
          Object.assign(row, end)
        }
      } finally {
        taken = null
        tell()
      }
      return { ok: true, value: copy() }
    },
    stopQueue: async () => {
      if (taken === 'kolejka') {
        stopped = true
        skip()
      } else rows = []
      tell()
    },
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
        loss: `Deinstalator programu „${rows[i]!.name}” zostanie otwarty, ale RegulatedSpace nie pokaże, co zostało po odinstalowanych programach.${left ? ` Programy z kolejki, które zostaną na komputerze: ${left}.` : ''}`
      }
    },
    dispose: () => {
      stopped = true
      skip()
    }
  }
}
