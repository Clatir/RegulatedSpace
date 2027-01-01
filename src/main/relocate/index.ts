/**
 * Moving a place of a scan to another disk, and leaving it only in the cloud (D15, docs/kontrakty.md 9). The agent copies
 * and compares with the user's own rights; the original then goes to the quarantine, so nothing is lost by a mistake.
 */
import type { Outcome, Settings } from '@shared/api'
import { STOPPED, UNKNOWN, type BinContent } from '@shared/bin'
import { MOVE_CODES, PROGRAM_WHY, type CloudFreed, type FilesApi, type LeftCopy, type MoveDone, type MoveEvent, type Relocated, type Relocation } from '@shared/files'
import type { HelperEvent, HelperReply } from '@shared/protocol'
import { LINKS_UNKNOWN } from '@shared/net'
import type { PutItem, PutResult } from '@shared/quarantine'
import { keptElsewhere, keptWords, letterOf, marksElsewhere, netLetters, unsaid } from '@shared/shares'
import type { ProgramFolders } from '@scan/owned'
import type { Busy } from '../features'
import type { RemoteEngine, ScanItem } from '../scan/engine'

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
  /** „Przerwij” of whatever the quarantine is doing now. */
  stopPut(): Promise<void>
  bin(): Promise<Outcome<BinContent>>
  /** Where the programs and games of the page „Programy” are. */
  programs(): Promise<ProgramFolders>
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
const GONE = { ok: false, code: 'blad', error: 'Pomocnik programu przestał działać. Oryginał jest na swoim miejscu. Kopia mogła zostać niedokończona i program ją wtedy pokaże, albo jest już gotowa w folderze docelowym.' } as const

const UNSURE = 'Nie udało się odczytać całej listy programów, więc nie wiadomo, czy to nie część któregoś z nich. Taka część przestałaby działać.'
const STOP = { ok: false, code: STOPPED, error: 'Przerwano. Oryginał jest na swoim miejscu, a kopii nie ma.' } as const

/** The service takes a reason of up to a thousand letters, and a path may have many more: the beginning and the end of it say the most. */
const REASON = 1000
const HEAD = 60
const reasonOf = (text: string, path: string): string => {
  const room = REASON - text.length
  if (path.length <= room) return text + path
  // Half of a letter written as two would come back as something else.
  return `${text}${path.slice(0, HEAD).replace(/[\uD800-\uDBFF]$/, '')}…${path.slice(HEAD + 1 - room).replace(/^[\uDC00-\uDFFF]/, '')}`
}
const LEFT = 'Kopia po przerwanym przenoszeniu. Zanim ją usuniesz, sprawdź, czy oryginał jest na swoim miejscu'

export function createRelocate(d: RelocateDeps): Relocate {
  const watchers = new Set<(p: Relocation | null) => void>()
  const picked = new Set<string>()
  let name: string | null = null
  let moveId: string | null = null
  let stopping = false
  /** The copy has its name; only the original is still on its way. */
  let copied = false
  /** The quarantine is at it for this move, and not for somebody else. */
  let putting = false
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
    else end?.(e.error ? { ...STOP, error: e.error } : STOP)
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

  /** A share of this computer and its ordinary disk show the same place: „nie ruszać” under one of the two paths counts for the other. */
  const keptOtherwise = async ({ path, network }: ScanItem): Promise<Outcome<never> | null> => {
    const { keep } = d.settings()
    if (!keep.length || (!network && !marksElsewhere([path], keep))) return null
    const said = netLetters(await d.link.agent('volumes'))
    const mine = letterOf(path)
    // Of a letter nobody could say anything about the names of the folders have to do.
    const letters = [...(said ?? keep.map((k) => unsaid(letterOf(k)))), ...(network && !said?.some((l) => l.letter === mine) ? [unsaid(mine)] : [])]
    const kept = keptElsewhere(path, letters, keep)
    return kept ? { ok: false, code: 'odmowa', error: keptWords(kept) } : null
  }

  const barred = async (item: ScanItem): Promise<Outcome<never> | null> => refusal(item.path, item.keep) ?? (item.barred ? { ok: false, code: 'odmowa', error: item.barred } : await keptOtherwise(item))

  const said = (r: HelperReply, or: string): { ok: false; error: string; code?: string } => ({ ok: false, error: r.error ?? or, ...(r.code && { code: r.code }) })

  /** The thing and its new path, or why it does not even come to asking the agent. */
  const asked = async (scanId: string, node: number, folder: string): Promise<Outcome<{ item: ScanItem; name: string; to: string; sure: boolean }>> => {
    if (!picked.has(lower(folder))) return { ok: false, code: 'argument', error: 'Wybierz folder docelowy w oknie Windowsa.' }
    const [item] = await d.engine.items(scanId, [node])
    if (!item || node === 0) return { ok: false, code: 'argument', error: 'Całego dysku nie da się przenieść.' }
    if (item.gone) return { ok: false, code: 'brak', error: 'Usunięte trwale po tym skanie.' }
    if (item.inBin) return { ok: false, code: 'brak', error: 'Już jest w kwarantannie.' }
    const no = await barred(item)
    if (no) return no
    // Games of Epic and Steam are not on the list of Windows, the only one the helper compares with.
    const { folders, whole } = await d.programs()
    if (folders.some((f) => within(item.path, f) || within(f, item.path))) return { ok: false, code: 'odmowa', error: PROGRAM_WHY }
    const name = item.path.slice(item.path.lastIndexOf('\\') + 1)
    return { ok: true, value: { item, name, to: `${folder.replace(/\\+$/, '')}\\${name}`, sure: whole } }
  }

  const measure = async (path: string): Promise<Outcome<PutItem>> => {
    const or = 'Nie udało się sprawdzić, co jest do przeniesienia.'
    const r = await d.link.agent('files.measure', { paths: [path], leaving: true }, LONG_MS)
    const m = Array.isArray(r.items) ? (r.items[0] as (PutItem & { error?: string; code?: string }) | undefined) : undefined
    if (!r.ok || !m) return said(r, or)
    // Without the mark a change on the way would go unnoticed.
    if (m.error || !m.stamp) return said({ ...m, re: r.re, ok: false } as HelperReply, or)
    return { ok: true, value: { path, record: m.record, seq: m.seq, bytes: m.bytes, files: m.files, stamp: m.stamp } }
  }

  const copy = async (path: string, to: string): Promise<Outcome<MoveDone>> => {
    const ended = new Promise<Outcome<MoveDone>>((ok) => (end = ok))
    const r = await d.link.agent('move.start', { path, to }, LONG_MS)
    if (!r.ok || typeof r.moveId !== 'string') return said(r, 'Nie udało się zacząć przenoszenia.')
    moveId = r.moveId
    for (const e of early) if (e.moveId === moveId) take(e)
    if (stopping) await d.link.agent('move.cancel', { moveId })
    return await ended
  }

  /** The quarantine names the program that holds a thing apart from its sentence, and here only the sentence goes on. */
  const put = async (items: PutItem[], reason: string): Promise<Outcome<PutResult[]>> => {
    const r = await d.put(items, reason)
    return r.ok ? { ok: true, value: r.value.map((x) => (x.error && x.detail ? { ...x, error: `${x.error} Trzyma to program: ${x.detail}.` } : x)) } : r
  }

  /** Where the original is after the quarantine was asked to take it. */
  const putAway = async (m: MoveDone, before: PutItem, far: boolean): Promise<Pick<Relocated, 'original' | 'why'>> => {
    const since = Date.now()
    for (;;) {
      putting = true
      const r = await put([{ ...before, path: m.path }], reasonOf('Przeniesione na inny dysk: ', m.to)).finally(() => (putting = false))
      if (r.ok) {
        const [one] = r.value
        if (one?.error) return { original: one.id ? 'changed' : one.code === 'brak' || one.code === UNKNOWN ? 'unknown' : 'place', why: one.error }
        if (one?.id) return { original: 'bin', why: null }
      }
      // Something else is on its way there: the copy is ready and can wait.
      if (!r.ok && r.code === 'zajete') {
        if (stopping) return { original: 'place', why: r.error }
        await d.pause()
        continue
      }
      // Of a thing that may have moved all the same the quarantine says so as its result.
      if (!r.ok) return { original: 'place', why: r.error }
      const bin = await d.bin()
      if (bin.ok && bin.value.items.some((i) => lower(i.path) === lower(m.path) && i.movedAt >= since)) return { original: 'bin', why: null }
      // A silent server says nothing about the disks of this computer, nor they about it.
      const dark = !bin.ok || bin.value.gaps.some((g) => (bin.value.netGaps?.includes(g) ?? false) === far)
      return { original: dark ? 'unknown' : 'place', why: 'Kwarantanna nie odpowiedziała, co zrobiła z oryginałem.' }
    }
  }

  const move = async (item: ScanItem, to: string): Promise<Outcome<Relocated>> => {
    // Measured before the copying: whatever changes from now on, the original does not leave.
    const before = await measure(item.path)
    if (!before.ok) return before
    // On a disk without a file table the numbers are 0 and tell nothing, so the thing has to be as large as the scan saw it.
    const plain = item.record === 0 && item.seq === 0
    if (before.value.record !== item.record || before.value.seq !== item.seq || (plain && (before.value.bytes !== item.bytes || before.value.files !== item.files))) return { ok: false, code: MOVE_CODES.changed, error: plain ? 'Od skanu coś się tu zmieniło, więc zostaje na swoim miejscu. Zeskanuj ten dysk jeszcze raz.' : 'Pod tą nazwą jest teraz inny plik niż podczas skanu. Zeskanuj dysk jeszcze raz.' }
    if (stopping) return STOP
    const r = await copy(item.path, to)
    if (!r.ok) return r
    copied = true
    tell({ name: name!, phase: 'quarantine', done: 1, total: 1 })
    const { fresh } = r.value
    // Only of the same thing; with the older numbers the quarantine leaves a changed original where it is.
    const now = fresh?.stamp && fresh.record === before.value.record && fresh.seq === before.value.seq ? { path: item.path, record: fresh.record, seq: fresh.seq, bytes: fresh.bytes, files: fresh.files, stamp: fresh.stamp } : before.value
    const { original, why } = await putAway(r.value, now, item.network)
    // The numbers of the quarantine, which counts the folders too: one thing, one number.
    const { bytes, files } = now
    d.log('info', `przeniesiono na inny dysk: ${files} plików, ${bytes} B, oryginał: ${original}`)
    return { ok: true, value: { path: r.value.path, to: r.value.to, bytes, files, shared: r.value.shared, original, why } }
  }

  const leftBehind = async (): Promise<Outcome<Pick<LeftCopy, 'id' | 'path' | 'from'>[]>> => {
    const r = await d.link.agent('move.left', {}, LONG_MS)
    return r.ok && Array.isArray(r.items) ? { ok: true, value: (r.items as { id: string; path: string; from?: string | null }[]).map(({ id, path, from }) => ({ id, path, from: from ?? null })) } : said(r, 'Nie udało się sprawdzić, czy po przenoszeniu została kopia.')
  }

  const stop = async (): Promise<void> => {
    stopping = true
    if (putting) await d.stopPut()
    else if (moveId !== null) await d.link.agent('move.cancel', { moveId })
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
      name = ''
      stopping = false
      copied = false
      early = []
      try {
        const a = await asked(scanId, node, folder)
        if (!a.ok) return a
        name = a.value.name
        return await d.awake(() => move(a.value.item, a.value.to))
      } finally {
        name = null
        moveId = null
        end = null
        tell(null)
      }
    },
    check: async (scanId, node, folder) => {
      const a = await asked(scanId, node, folder)
      if (!a.ok) return a
      const r = await d.link.agent('move.check', { path: a.value.item.path, to: a.value.to })
      if (!r.ok || !Array.isArray(r.notes)) return said(r, 'Nie udało się sprawdzić nowego miejsca.')
      return { ok: true, value: [...(a.value.sure ? [] : [UNSURE]), ...(a.value.item.linksUnknown ? [LINKS_UNKNOWN] : []), ...(r.notes as string[])] }
    },
    stop,
    left: async () => {
      const found = await leftBehind()
      if (!found.ok || !found.value.length) return found as Outcome<LeftCopy[]>
      const r = await d.link.agent('files.measure', { paths: found.value.map((i) => i.path) }, LONG_MS)
      const sizes = (Array.isArray(r.items) ? r.items : []) as (LeftCopy & { error?: string })[]
      return {
        ok: true,
        value: found.value.map((c) => {
          const m = sizes.find((x) => x.path === c.path && !x.error)
          return { ...c, bytes: m?.bytes ?? null, files: m?.files ?? null }
        })
      }
    },
    putLeft: async (id) => {
      const found = await leftBehind()
      if (!found.ok) return found
      const it = found.value.find((i) => i.id === id)
      if (!it) return { ok: false, code: 'brak', error: 'Tej kopii już tu nie ma.' }
      // The helper gives the address of the server only when no letter leads there, and the list of the quarantine asks letters.
      if (it.path.startsWith('\\\\')) return { ok: false, code: 'offline', error: 'Ten folder na serwerze nie ma teraz litery dysku. Podłącz go pod literę, a potem spróbuj ponownie. Kopia zostaje na miejscu.' }
      const m = await measure(it.path)
      if (!m.ok) return m
      const r = await put([m.value], it.from ? reasonOf(`${LEFT}: `, it.from) : `${LEFT}.`)
      if (!r.ok) return r
      const [one] = r.value
      if (one?.error) return { ok: false, error: one.error, ...(one.code && { code: one.code }) }
      return one?.id ? { ok: true, value: undefined } : { ok: false, error: 'Nie wiadomo, czy kopia trafiła do kwarantanny. Sprawdź to na ekranie „Kwarantanna”.' }
    },
    onProgress: (cb) => {
      watchers.add(cb)
      return () => void watchers.delete(cb)
    },
    free: async (scanId, node) => {
      const [item] = await d.engine.items(scanId, [node])
      if (!item) return { ok: false, code: 'argument', error: 'Nie ma takiego miejsca w skanie.' }
      const no = await barred(item)
      if (no) return no
      const r = await d.link.agent('cloud.free', { path: item.path }, LONG_MS)
      if (!r.ok) return said(r, 'Nie udało się zostawić tego tylko w chmurze.')
      const n = (v: unknown): number => (typeof v === 'number' ? v : 0)
      return { ok: true, value: { freed: n(r.freed), already: n(r.already), skipped: n(r.skipped), unpinned: n(r.unpinned), bytes: n(r.bytes), reasons: Array.isArray(r.reasons) ? (r.reasons as CloudFreed['reasons']) : [] } }
    },
    busy: () => (name === null ? null : { what: `Trwa przenoszenie „${name}” na inny dysk.`, loss: copied ? 'Kopia jest już gotowa i zostanie. Oryginał może jeszcze zostać na swoim miejscu.' : 'Oryginał zostanie na swoim miejscu. Niedokończona kopia zniknie albo program pokaże ją następnym razem.' }),
    dispose: () => void (name !== null && void stop())
  }
}
