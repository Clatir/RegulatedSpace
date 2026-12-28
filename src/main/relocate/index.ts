/**
 * Moving a place of a scan to another disk, and leaving it only in the cloud (D15, docs/kontrakty.md 9). The agent copies
 * and compares with the user's own rights; the original then goes to the quarantine, so nothing is lost by a mistake.
 */
import type { Outcome, Settings } from '@shared/api'
import { STOPPED } from '@shared/bin'
import type { CloudFreed, FilesApi, MoveDone, MoveEvent, Relocated, Relocation } from '@shared/files'
import type { HelperEvent, HelperReply } from '@shared/protocol'
import type { PutItem, PutResult } from '@shared/quarantine'
import type { Busy } from '../features'
import type { RemoteEngine } from '../scan/engine'

/** Asked file by file. */
const LONG_MS = 30 * 60_000

export interface RelocateDeps {
  link: {
    agent(cmd: string, args?: Record<string, unknown>, ms?: number): Promise<HelperReply>
    onEvent(cb: (e: HelperEvent) => void): () => void
    onGone(cb: () => void): () => void
  }
  engine: Pick<RemoteEngine, 'items'>
  settings(): Pick<Settings, 'keep' | 'problem'>
  /** To the quarantine, with numbers from now and not from a scan. */
  put(items: PutItem[], reason: string): Promise<Outcome<PutResult[]>>
  pick(): Promise<string | null>
  awake<T>(work: () => Promise<T>): Promise<T>
  /** Between two questions to a busy quarantine. */
  pause(): Promise<void>
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

export interface Relocate extends FilesApi {
  /** A folder that may be moved to, as if it was picked. */
  trust(folder: string): void
  busy(): Busy | null
  dispose(): void
}

const lower = (path: string): string => path.toLowerCase().replace(/\\+$/, '')
const within = (path: string, folder: string): boolean => lower(path) === lower(folder) || lower(path).startsWith(`${lower(folder)}\\`)
const GONE = { ok: false, code: 'blad', error: 'Pomocnik programu przestał działać. Oryginał jest na swoim miejscu, a niedokończoną kopię program usunie przy następnym uruchomieniu.' } as const

const STOP = { ok: false, code: STOPPED, error: 'Przerwano. Oryginał jest na swoim miejscu, a kopii nie ma.' } as const

export function createRelocate(d: RelocateDeps): Relocate {
  const watchers = new Set<(p: Relocation | null) => void>()
  const picked = new Set<string>()
  let name: string | null = null
  let moveId: string | null = null
  let stopping = false
  /** The end of the move under way. */
  let end: ((r: Outcome<MoveDone>) => void) | null = null
  /** What the agent said before its answer with the number of the move was read. */
  let early: MoveEvent[] = []
  const tell = (p: Relocation | null): void => {
    for (const cb of [...watchers]) cb(p)
  }

  const take = (e: MoveEvent): void => {
    if (e.type === 'move.progress') tell({ name: name!, phase: e.phase, done: e.done, total: e.total })
    else if (e.type === 'move.done') end?.({ ok: true, value: e })
    else if (e.type === 'move.failed') end?.({ ok: false, code: e.code, error: e.error })
    else end?.(STOP)
  }
  d.link.onEvent((e) => {
    if (!name || !/^move\.(progress|done|failed|cancelled)$/.test(e.type)) return
    const move = e as unknown as MoveEvent
    if (moveId === null) early.push(move)
    else if (move.moveId === moveId) take(move)
  })
  d.link.onGone(() => end?.(GONE))

  /** What the user forbade also stands in the way of what holds it. */
  const refusal = (path: string, keep: boolean): Outcome<never> | null => {
    const s = d.settings()
    if (s.problem === 'unreadable') return { ok: false, code: 'odmowa', error: 'Nie udało się odczytać listy „nie ruszać”, więc program niczego nie rusza. Uruchom go ponownie.' }
    if (keep || s.keep.some((k) => within(path, k))) return { ok: false, code: 'odmowa', error: 'Oznaczone „nie ruszać”.' }
    return s.keep.some((k) => within(k, path)) ? { ok: false, code: 'odmowa', error: 'W środku jest coś oznaczonego „nie ruszać”.' } : null
  }

  const copy = async (path: string, to: string): Promise<Outcome<MoveDone>> => {
    const ended = new Promise<Outcome<MoveDone>>((ok) => (end = ok))
    const r = await d.link.agent('move.start', { path, to })
    if (!r.ok || typeof r.moveId !== 'string') return { ok: false, error: r.error ?? 'Nie udało się zacząć przenoszenia.', ...(r.code && { code: r.code }) }
    moveId = r.moveId
    for (const e of early) if (e.moveId === moveId) take(e)
    if (stopping) await d.link.agent('move.cancel', { moveId })
    return await ended
  }

  /** Why the original stays, null = it is in the quarantine. */
  const putAway = async (m: MoveDone, before: PutItem): Promise<string | null> => {
    for (;;) {
      const r = await d.put([{ ...before, path: m.path }], `Przeniesione na inny dysk: ${m.to}`)
      if (r.ok) return r.value.find((x) => x.error)?.error ?? null
      // Something else is on its way there: the copy is ready and can wait.
      if (r.code !== 'zajete' || stopping) return r.error
      await d.pause()
    }
  }

  const move = async (path: string, to: string): Promise<Outcome<Relocated>> => {
    // Measured before the copying: whatever changes from now on, the original does not leave.
    const m0 = await d.link.agent('files.measure', { paths: [path] }, LONG_MS)
    const before = Array.isArray(m0.items) ? (m0.items[0] as (PutItem & { error?: string; code?: string }) | undefined) : undefined
    if (!m0.ok || !before) return { ok: false, error: m0.error ?? 'Nie udało się sprawdzić, co jest do przeniesienia.', ...(m0.code && { code: m0.code }) }
    if (before.error || !before.stamp) return { ok: false, error: before.error ?? 'Nie udało się sprawdzić, co jest do przeniesienia.', ...(before.code && { code: before.code }) }
    if (stopping) return STOP
    const r = await copy(path, to)
    if (!r.ok) return r
    const m = r.value
    tell({ name: name!, phase: 'quarantine', done: 1, total: 1 })
    const stayed = await putAway(m, { path, record: before.record, seq: before.seq, bytes: before.bytes, files: before.files, stamp: before.stamp })
    d.log('info', `przeniesiono na inny dysk: ${m.files} plików, ${m.bytes} B${stayed ? ', oryginał został' : ''}`)
    return { ok: true, value: { path: m.path, to: m.to, bytes: m.bytes, files: m.files, shared: m.shared, stayed } }
  }

  const stop = async (): Promise<void> => {
    stopping = true
    if (moveId !== null) await d.link.agent('move.cancel', { moveId })
  }

  return {
    trust: (folder) => void picked.add(lower(folder)),
    pickFolder: async () => {
      const folder = await d.pick()
      if (folder) picked.add(lower(folder))
      return folder
    },
    move: async (scanId, node, folder) => {
      if (name !== null) return { ok: false, code: 'zajete', error: 'Trwa już przenoszenie na inny dysk. Poczekaj, aż się skończy.' }
      if (!picked.has(lower(folder))) return { ok: false, code: 'argument', error: 'Wybierz folder docelowy w oknie Windowsa.' }
      name = ''
      stopping = false
      early = []
      try {
        const [item] = await d.engine.items(scanId, [node])
        if (!item || node === 0) return { ok: false, code: 'argument', error: 'Całego dysku nie da się przenieść.' }
        if (item.gone) return { ok: false, code: 'brak', error: 'Usunięte trwale po tym skanie.' }
        if (item.inBin) return { ok: false, code: 'brak', error: 'Już jest w kwarantannie.' }
        const no = refusal(item.path, item.keep)
        if (no) return no
        name = item.path.slice(item.path.lastIndexOf('\\') + 1)
        const to = `${folder.replace(/\\+$/, '')}\\${name}`
        return await d.awake(() => move(item.path, to))
      } finally {
        name = null
        moveId = null
        end = null
        tell(null)
      }
    },
    stop,
    onProgress: (cb) => {
      watchers.add(cb)
      return () => void watchers.delete(cb)
    },
    free: async (scanId, node) => {
      const [item] = await d.engine.items(scanId, [node])
      if (!item) return { ok: false, code: 'argument', error: 'Nie ma takiego miejsca w skanie.' }
      const no = refusal(item.path, item.keep)
      if (no) return no
      const r = await d.link.agent('cloud.free', { path: item.path }, LONG_MS)
      if (!r.ok) return { ok: false, error: r.error ?? 'Nie udało się zostawić tego tylko w chmurze.', ...(r.code && { code: r.code }) }
      const n = (v: unknown): number => (typeof v === 'number' ? v : 0)
      return { ok: true, value: { freed: n(r.freed), already: n(r.already), skipped: n(r.skipped), bytes: n(r.bytes), reasons: Array.isArray(r.reasons) ? (r.reasons as CloudFreed['reasons']) : [] } }
    },
    busy: () => (name === null ? null : { what: `Trwa przenoszenie „${name}” na inny dysk.`, loss: 'Oryginał zostanie na swoim miejscu, a niedokończona kopia zniknie.' }),
    dispose: () => void (name !== null && void stop())
  }
}
