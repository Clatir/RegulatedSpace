/**
 * The quarantine as the window sees it (docs/kontrakty.md 6 and 10): the scan says what a thing was, and it moves only when it
 * still is. The service keeps what comes from the disks of this computer, the agent what comes from network ones (`net.ts`); here
 * they are one list, one journal and one operation.
 */
import type { Outcome, Settings } from '@shared/api'
import { ALLOWED, LEFT, NOTED, STOPPED, UNANSWERED, UNKNOWN, type AwayPlace, type BinApi, type BinContent, type BinProgress, type BinTotals, type Erasure, type LeftBehind, type Purged, type Purging, type RemovedTotals, type Waiting } from '@shared/bin'
import { newestFirst } from '@shared/binNews'
import { counted, formatNumber, formatSize } from '@shared/format'
import { onNetwork, type NetWeighed } from '@shared/net'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { JournalEntry, PutItem, PutResult, QuarantineItem, RestoreResult } from '@shared/quarantine'
import { keptElsewhere, keptWords, letterOf, marksElsewhere, unsaid, type NetLetter } from '@shared/shares'
import type { Busy } from '../features'
import type { RemoteEngine } from '../scan/engine'
import { fateOf, noProof, torn, type Fate } from './fates'
import { createNet } from './net'
import type { NetBooks } from './netBooks'
import { createKnown, said, type Fail } from './pages'
import { aboutDisk, atWork, backUnknown, began, earliest, foundBack, foundThere, NOBODY, putUnknown, unanswered, type Began } from './unanswered'

/**
 * So many things are asked for at once. The service looks around before every part (what runs, what is planned, what is installed),
 * and with a part of 40 that takes longer than the work itself. So a part grows while the parts go quickly, up to what takes about
 * PART_MS: the window has something to count, and „Przerwij” does not wait long. The network keeps to BATCH.
 */
const BATCH = 40
const MOST = 1000
const PART_MS = 2000
/** But only as many as have so many letters in their paths (one message holds 1 MB) and so many files inside. */
const PART_LETTERS = 100_000
const PART_FILES = 50_000
/** A removal for good is counted before Windows asks, so many things or files at a time: the count can be seen and broken off. */
const COUNTED = 2000
const COUNTED_FILES = 200_000
/** So many entries of the journal go in one page of its list, and so many are read at once for the marks in the scans. */
const JOURNAL_PAGE = 500
const JOURNAL_READ = 2000
/** The list waits so long for the network disks and for the journal; what comes later is told on its own. */
const FAR_MS = 3000
const MARKS_MS = 1500
/** One consent for all that needs it, unless there are more things or bytes than one message to the helper may have (contract 4: 1 MB). */
const MESSAGE = 900_000
const bytesOf = (o: unknown): number => Buffer.byteLength(JSON.stringify(o)) + 1
/** One consent takes so many things (QuarantineCommands.cs). */
const ERASED = 200_000
/** Windows closes its window by itself after two minutes, and answers then as after a „Nie”. */
const SILENCE_MS = 100_000
const SILENT = 'Nikt nie odpowiedział w oknie zgody Windowsa, więc zamknęło się samo.'
/** After the consent it takes as long as it takes: how far it is can be seen, and it can be broken off. */
const PURGE_MS = 24 * 60 * 60_000
/** How often the window looks how far the removal is. */
const WATCH_MS = 700
/** Without the agent the removal goes on by itself: so many times in a row nothing may be known of it. */
const LOST_MS = 2000
const LOST_TIMES = 30
/**
 * After a part without an answer the list is asked for so often, and in one operation no longer than so. The next question starts a service
 * that has ended (ServiceLink.cs), and the agent starts again by itself a few seconds after its end (helper/client.ts).
 */
const AGAIN_MS = 1000
const BACK_MS = 2 * 60_000
/** When that time has run out for one side, the other is looked at once all the same, for so long at most. */
const LOOK_MS = 10_000
const LOOKING = 'Pomocnik przerwał pracę. Trwa sprawdzanie, co już zostało zrobione.'
const NO_ANSWER = 'Pomocnik nie odpowiada. Spróbuj ponownie za chwilę.'
/** The word of rs-admin for what it left alone after „Przerwij” (PurgeSteps.cs). */
const STOPPED_WHY = 'usuwanie zostało przerwane'
/** The code, and the word of rs-admin, for what is not in the quarantine any more: somebody else has put it back or removed it. */
const MISSING = 'brak'
const MISSING_WHY = 'nie ma tego w kwarantannie'
/** An answer has room for so many reasons; a thing without one is named all the same. */
const UNSAID = 'Nie da się jej teraz usunąć. Takich rzeczy jest za dużo, żeby podać powód każdej.'
const NOT_FAR = 'Z dysku sieciowego nic nie zniknęło, bo na dyskach tego komputera nie udało się usunąć niczego.'
const NOTHING = 'Nic nie zostało usunięte.'
/** Of a thing found in the list: nobody knows whether it changed on its way, which the service says only in its answer. */
const FOUND = 'Pomocnik przerwał pracę w trakcie przenoszenia, więc ta rzecz nie została usunięta. Leży w kwarantannie.'
const INTACT = 'Usuwanie nie doszło do skutku. Ta rzecz leży w kwarantannie.'
const HALF = 'Usuwanie zostało przerwane, więc część tej rzeczy mogła już zniknąć. Reszta leży w kwarantannie.'
/** The mark says only that the removal had begun: a folder can have lost some of its files by then, and a file that lies there is whole. */
const cut = (q: QuarantineItem): boolean => q.partial === true && q.dir
const GONE_FROM = 'Tej rzeczy nie ma już w kwarantannie. Nie wiadomo, czy została usunięta, czy przywrócona.'
const PERHAPS = 'Nie wiadomo, czy ta rzecz została już usunięta. Sprawdź to na ekranie „Kwarantanna”.'
const REASON = 'Usunięte z ekranu „Dysk”'
const FOR_GOOD = 'Usuń trwale'
/** A scan is a picture from its day; on a network disk others write too. */
const CHANGED = 'Od skanu coś się tu zmieniło, więc zostaje na swoim miejscu. Zeskanuj ten dysk jeszcze raz.'
/** A consent for the network is good for 10 minutes from its preparation (Tickets.cs), and the removal has to begin within them. */
const FRESH_MS = 9 * 60_000
const AGAIN = 'Usuwanie z dysków tego komputera trwało tak długo, że zgoda na dysk sieciowy wygasła. Windows pyta o nią jeszcze raz. „Nie” zostawia wszystko, co jest na dysku sieciowym.'
const TWICE = 'Windows zapyta dwa razy: najpierw o dysk sieciowy, potem o dyski tego komputera. „Nie” w którymkolwiek oknie zostawia wszystko.'

/** The service, for the disks of this computer, or the agent, for the network ones. */
type Side = 'near' | 'far'
const SIDES: readonly Side[] = ['near', 'far']
const sideOf = (id: string): Side => (onNetwork(id) ? 'far' : 'near')
/** Nothing on a network disk has a number, but nothing on a disk of this computer without a file table (exFAT) either: the kind of the disk decides. */
const numberless = (i: PutItem): boolean => i.record === 0 && i.seq === 0

export interface BinDeps {
  link: {
    service(cmd: string, args?: CommandArgs): Promise<HelperReply>
    agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>
    consent(ticketId: string, summary: string, ms?: number): Promise<HelperReply>
  }
  /** The journal of the network disks and where on them something lies. */
  books: NetBooks
  engine: Pick<RemoteEngine, 'items' | 'bin'>
  /** „Nie ruszać”, and what is wrong with the settings it comes from. */
  settings(): Pick<Settings, 'keep' | 'problem'>
  /** The computer does not fall asleep while this goes on. */
  awake<T>(work: () => Promise<T>): Promise<T>
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

const sumOf = (items: readonly BinTotals[]): BinTotals => items.reduce<BinTotals>((a, i) => ({ files: a.files + i.files, bytes: a.bytes + i.bytes }), { files: 0, bytes: 0 })

/** Where each of the things should go back to, in the order of their ids; null or missing = wherever its entry says. */
type Expected = readonly (string | null)[]

export interface BinSteps {
  put(items: PutItem[], reason: string, ask?: boolean): Promise<Outcome<PutResult[]>>
  /** Also after „Przerwij”: what has to come back comes back. */
  restore(ids: string[], expect?: Expected, ask?: boolean): Promise<Outcome<RestoreResult[]>>
  /** The second half of „Usuń trwale”: one consent for all that `put` has moved. A „Nie” brings everything back; without an answer it waits in the quarantine. */
  eraseMoved(moved: readonly PutResult[], ties?: Ties): Promise<Erasing>
  /** Whether only the list says that it was moved: `eraseMoved` leaves such a one in the quarantine, and takes it back with the rest. */
  found(id: string): boolean
}
/**
 * What belongs together, by the number of a thing. `mates`: why it is not removed for good either, because another part is known only
 * from the list. `sets`: of which whole it is a part, so that a return does not leave one in two halves.
 */
interface Ties {
  mates?: ReadonlyMap<string, string>
  sets?: ReadonlyMap<string, string>
}
/** `held`: all that lies in the quarantine beside `waiting`, each with its reason. */
type Erasing = Erasure & { held?: LeftBehind[] }

export interface Bin extends BinApi {
  /** With everything that was read; the window hears only what is different (src/main/ipc/bin.ts). */
  onChange(cb: (now: Outcome<BinContent>) => void): () => void
  moved(): AwayPlace[]
  /** `ask` = false: what needs a consent stays with the code `uprawnienia`, for whoever asks once for several such calls. */
  putMeasured(items: PutItem[], reason: string, ask?: boolean): Promise<Outcome<PutResult[]>>
  restore(ids: string[], expect?: Expected, ask?: boolean): Promise<Outcome<RestoreResult[]>>
  /** Why so many things may not be removed for good now; null = they may. Asked before anything moves. */
  noErase(count: number): Fail | null
  /** Several steps as one operation: nothing else comes in between, and „Przerwij” is one for all of them. */
  together<T>(work: (steps: BinSteps) => Promise<Outcome<T>>): Promise<Outcome<T>>
  /** „Przerwij” also for whoever moves things in several goes, one after another. */
  onStop(cb: () => void): void
  busy(): Busy | null
  dispose(): void
}

const GOES_ON = 'Usuwanie, na które Windows dostał zgodę, dokończy się samo, ale program nie pokaże wyniku.'
const LOSS: Record<BinProgress['what'], string> = {
  przeniesienie: 'To, co już jest w kwarantannie, zostanie w niej. Reszta zostanie na swoim miejscu.',
  przywrocenie: 'To, co już wróciło, zostanie na swoim miejscu. Reszta zostanie w kwarantannie.',
  pozwolenie: 'Okno zgody Windowsa zostanie otwarte. To, co już się przeniosło, zostanie w nowym miejscu, a reszta się nie ruszy.',
  liczenie: 'Nic jeszcze nie zniknęło i nic nie zniknie.',
  zgoda: 'Okno zgody Windowsa zostanie otwarte. Jeśli się zgodzisz, pliki znikną, ale program nie pokaże wyniku.',
  kolejka: GOES_ON,
  sprawdzanie: GOES_ON,
  usuwanie: GOES_ON
}
/** Closing the program while Windows asks about the network, or about this computer with the network to follow: only this program removes from a network disk. */
const LOSS_FAR = 'Okno zgody Windowsa zostanie otwarte, ale nic nie zniknie, cokolwiek w nim wybierzesz.'
const LOSS_BOTH = 'Okno zgody Windowsa zostanie otwarte. Jeśli się zgodzisz, pliki z dysków tego komputera znikną, ale program nie pokaże wyniku. Z dysku sieciowego nic nie zniknie.'
const WHAT_FAR = 'Windows pyta o zgodę na trwałe usunięcie z dysku sieciowego.'
const REMOVES_FAR = { what: 'Trwa trwałe usuwanie z dysku sieciowego.', loss: 'To, co już zniknęło z dysku sieciowego, nie wróci. Reszta zostanie w kwarantannie.' }
const REMOVES = 'Trwa trwałe usuwanie.'
const WHAT: Record<BinProgress['what'], string> = { przeniesienie: 'Trwa przenoszenie do kwarantanny.', przywrocenie: 'Trwa przywracanie z kwarantanny.', pozwolenie: 'Windows pyta o zgodę na przeniesienie.', liczenie: 'Trwa liczenie tego, co ma zniknąć.', zgoda: REMOVES, kolejka: REMOVES, sprawdzanie: REMOVES, usuwanie: REMOVES }

/** How many of these go in one part: at least one, and more only while they are small. Of those nobody knows the size of a BATCH goes. */
function partOf(sizes: readonly ({ path: string; files: number } | undefined)[], mostFiles = PART_FILES): number {
  let [n, letters, files] = [0, 0, 0]
  for (const s of sizes) {
    letters += s?.path.length ?? PART_LETTERS / BATCH
    files += s?.files ?? 0
    if (n && (letters > PART_LETTERS || files > mostFiles)) break
    n++
  }
  return n
}

/** Whether it was over in time; otherwise `late` is called when it is. */
async function within(work: Promise<unknown>, ms: number, late: () => void): Promise<void> {
  let timer: NodeJS.Timeout | undefined
  const inTime = await Promise.race([work.then(() => true), new Promise<boolean>((over) => (timer = setTimeout(() => over(false), ms)))])
  clearTimeout(timer)
  if (!inTime) void work.then(late, () => undefined)
}
const pause = (ms: number): Promise<void> => new Promise((over) => setTimeout(over, ms))

const NOT_MOVED = 'Nie udało się przenieść do kwarantanny.'
const NOT_BACK = 'Nie udało się przywrócić.'
/**
 * Called just before a part is sent, because a list read meanwhile already shows what the part has done. What it gives says what became of
 * the part that got the answer `r` or none; `done`: what is known of the parts before.
 */
type Settle<T, R> = (side: Side, part: readonly T[]) => (r: HelperReply, done: readonly R[]) => Promise<R[]>

/** What Windows' consent came to. */
type Answer = Pick<Fail, 'code'> & { ok: boolean; error?: string; lost?: true; sent?: false }
/** `whole`: nothing has been touched; `named`: nothing whole has gone, and `left` has every thing with its reason. */
type Removal = { ok: true; value: Purged } | (Extract<Purging, { ok: false }> & { whole?: true; named?: true })
interface Ticketed extends BinTotals {
  ticketId: string
  summary: string
  /** What may not go; the ticket is about the rest. */
  left: LeftBehind[]
}

/** What rs-admin says of itself; null = it is not at work. */
function stepOf(r: HelperReply): BinProgress | null {
  if (!r.ok || (r.state !== 'kolejka' && r.state !== 'sprawdzanie' && r.state !== 'usuwanie')) return null
  const n = (key: string): number => (typeof r[key] === 'number' ? (r[key] as number) : 0)
  return { what: r.state, done: n('things'), total: n('ofThings'), files: { done: n('files'), total: n('ofFiles') } }
}

const nameOf = (path: string): string => path.slice(path.lastIndexOf('\\') + 1)
const positions = (n: number): string => counted(n, 'pozycja', 'pozycje', 'pozycji')
export const someOf = (paths: readonly string[]): string => `${paths.slice(0, 3).join(', ')}${paths.length > 3 ? ` i ${paths.length - 3} więcej` : ''}`
/** The name a thing came back under, when its own was taken; null = its own. */
const renamed = (b: RestoreResult, was: ReadonlyMap<string, string>): string | null => (b.path && (onNetwork(b.id) ? b.renamed : b.path !== was.get(b.id)) ? b.path : null)
/** Where everything is after it was given back; `was`: from where each thing had been taken. */
function backWords(back: readonly RestoreResult[], was: ReadonlyMap<string, string>): string {
  if (back.some((b) => b.code === UNKNOWN)) return 'Nie wiadomo, czy wszystkie pliki wróciły. Sprawdź to na ekranie „Kwarantanna”.'
  if (back.some((b) => b.error)) {
    const all = back.every((b) => b.error)
    const asks = back.some((b) => b.code === 'uprawnienia')
    return `${all ? 'Pliki zostały' : 'Część plików została'} w kwarantannie: przywrócisz je z ekranu „Kwarantanna”${asks ? ', za zgodą Windowsa, bo leżały w miejscu administratora' : ''}.`
  }
  const others = back.flatMap((b) => renamed(b, was) ?? [])
  if (!others.length) return 'Pliki wróciły na swoje miejsce.'
  return `Pliki wróciły, ale nie wszystkie pod swoją nazwą, bo ktoś ją w tym czasie zajął: ${someOf(others)}.`
}

export function createBin(d: BinDeps): Bin {
  const listeners = new Set<(now: Outcome<BinContent>) => void>()
  const watchers = new Set<(p: BinProgress | null) => void>()
  const stoppers: (() => void)[] = []
  const halt = (): void => {
    stopping = true
    for (const cb of stoppers) cb()
  }
  let now: BinProgress | null = null
  /** About what Windows is asking, when it is not about the disks of this computer alone. */
  let asking: 'far' | 'both' | null = null
  let working = false
  let stopping = false
  /** „Przerwij” of a removal that is already going: rs-admin has to be told. */
  let stopRemoval: (() => void) | null = null
  /** What this operation has moved, by the number in the quarantine: a removal that is not agreed to says what lies there. */
  const brought = new Map<string, Waiting>()
  /** Those of them that only the list knows of, because their part got no answer. */
  const found = new Set<string>()
  /** How long this operation may still wait for a helper that broke off; all its steps have one such time, and „Przerwij” ends it. */
  let patience = BACK_MS
  /** Why nothing more is sent to this side in this operation: nobody answered there in time, or nothing can get there. */
  const silent: Record<Side, string | null> = { near: null, far: null }
  const tell = (p: BinProgress | null): void => {
    now = p
    for (const cb of [...watchers]) cb(p)
  }
  /** One thing at a time: two at once would mix their numbers, and „Przerwij” would stop both. */
  const alone = async <R extends { ok: boolean }>(work: () => Promise<R>): Promise<R | Fail> => {
    if (working) return { ok: false, code: 'zajete', error: 'Trwa już inna operacja na kwarantannie. Poczekaj, aż się skończy.' }
    working = true
    stopping = false
    brought.clear()
    found.clear()
    patience = BACK_MS
    silent.near = silent.far = null
    try {
      return await d.awake(work)
    } finally {
      working = false
      asking = null
      stopRemoval = null
      tell(null)
    }
  }
  const net = createNet(d.link, d.books)
  let content: AwayPlace[] = []
  /** What each side said last, and what it said last when it could be read. */
  const last: Record<Side, Outcome<BinContent> | null> = { near: null, far: null }
  const lying: Record<Side, QuarantineItem[]> = { near: [], far: [] }
  const told = new Map<string, JournalEntry>()
  let newest: string | undefined

  /** What the journal says was moved and removed for good since it was last read; a scan from before that still has it. */
  const readJournal = async (): Promise<void> => {
    let top: string | undefined
    for (let offset = 0; ; ) {
      const r = await d.link.service('journal.list', { offset, limit: JOURNAL_READ })
      if (!r.ok || !Array.isArray(r.entries)) return d.log('warn', 'nie udało się odczytać dziennika kwarantanny', r.error)
      const rows = r.entries as JournalEntry[]
      top ??= rows[0]?.id
      for (const e of rows) if (e.ok && e.path && (e.what === 'przeniesienie' || e.what === 'usuniecie')) told.set(e.id, e)
      offset += rows.length
      if (!rows.length || offset >= Number(r.total) || rows.some((e) => e.id === newest)) break
    }
    newest = top ?? newest
  }
  /** As many of the newest entries as there may be from after that moment; fewer when the journal cannot be read. */
  const linesSince = async (at: number): Promise<JournalEntry[]> => {
    const lines: JournalEntry[] = []
    for (;;) {
      const r = await d.link.service('journal.list', { offset: lines.length, limit: JOURNAL_READ })
      const rows = r.ok && Array.isArray(r.entries) ? (r.entries as JournalEntry[]) : []
      lines.push(...rows)
      if (!rows.length || lines.length >= Number(r.total) || rows.at(-1)!.at < at) return lines
    }
  }
  const goneFor = (): AwayPlace[] => {
    const moved = new Map<string, number>()
    // On a network disk one thing may have two paths, and the entry of its removal says all that is needed. One that is seen there again was not removed.
    const there = new Set(lying.far.map((i) => i.id))
    const gone = d.books.entries().flatMap((e): AwayPlace[] => (e.what === 'usuniecie' && e.ok && e.path && e.of && !there.has(e.of.id) ? [e.path, e.of.seenAs].flatMap((path) => (path ? [{ path, movedAt: e.of!.movedAt, gone: true }] : [])) : []))
    for (const e of [...told.values()].sort((a, b) => a.at - b.at || (a.what === 'usuniecie' ? 1 : -1))) {
      const key = e.path!.toLowerCase()
      const movedAt = e.movedAt ?? moved.get(key)
      if (e.what === 'przeniesienie') moved.set(key, e.at)
      // Without the time of its move nobody knows which scans still saw it at its place.
      else if (movedAt !== undefined) {
        gone.push({ path: e.path!, movedAt, gone: true })
        moved.delete(key)
      }
    }
    return gone
  }
  /** A place on a share that has two letters: the list names one of them, and the thing may have been taken from the other. */
  const otherNames = (): AwayPlace[] => {
    const from = new Map(d.books.entries().flatMap((e) => (e.what === 'przeniesienie' && e.undo && e.path ? [[e.undo.id, e.path] as const] : [])))
    return lying.far.flatMap(({ id, path, movedAt }) => {
      const other = from.get(id)
      return other && other !== path ? [{ path: other, movedAt, gone: false }] : []
    })
  }
  const NOT_READ: Record<Side, string> = { near: 'Nie wiadomo, co leży w kwarantannie na dyskach tego komputera.', far: 'Nie wiadomo, co leży w kwarantannie na dyskach sieciowych.' }
  const FAR_LATE = 'Dyski sieciowe jeszcze nie odpowiedziały. To, co leży w ich kwarantannie, pojawi się tu, gdy odpowiedzą.'
  const NOR_FAR = 'Nie wiadomo też, co leży w kwarantannie na dyskach sieciowych.'
  /** One list of both sides, the newest first. One that cannot be read does not hide the other, but the list says that it lacks it. */
  const whole = (): Outcome<BinContent> => {
    const [near, far] = [last.near!, last.far ?? { ok: true as const, value: { items: [], gaps: [FAR_LATE] } }]
    if (!near.ok && !(far.ok && far.value.items.length)) return { ...near, error: [near.error, ...(far.ok ? far.value.gaps : [`${NOR_FAR} ${far.error}`])].join(' ') }
    const missing = (side: Side): string[] => {
      const r = side === 'near' ? near : far
      return r.ok ? r.value.gaps : [`${NOT_READ[side]} ${r.error}`]
    }
    const netGaps = missing('far')
    return { ok: true, value: { items: [near, far].flatMap((r) => (r.ok ? r.value.items : [])).sort(newestFirst), gaps: [...missing('near'), ...netGaps], ...(netGaps.length && { netGaps }), ...(!near.ok && { unread: near.error }) } }
  }
  const waits: Record<Side, Promise<void> | null> = { near: null, far: null }
  const turns: Record<Side, Promise<void>> = { near: Promise.resolve(), far: Promise.resolve() }
  const near = createKnown((args) => d.link.service('q.list', args))
  /** Somebody waits for the list itself, and not for what an operation has changed. */
  let looked = false
  /**
   * One after another: an older answer that comes later must not take the place of a newer one. A reading that has not begun yet
   * will see everything there is to see now, so nobody needs another.
   */
  const readSide = (side: Side): Promise<void> => {
    const work = async (): Promise<void> => {
      waits[side] = null
      // During an operation the list changes between any two pages, and the service would read all of it each time: the next reading after it does that.
      const looks = side === 'near' && looked && !working
      if (looks) looked = false
      const r = await (side === 'near' ? near(looks) : net.list())
      last[side] = r
      if (r.ok) lying[side] = r.value.items
    }
    return (waits[side] ??= turns[side] = turns[side].then(work, work))
  }
  let marking: Promise<void> = Promise.resolve()
  /** What the scans have to show as moved or removed. The thread of the scans takes the orders in their turn, so nobody waits for this one. */
  const mark = (journal: boolean): Promise<void> => {
    const work = async (): Promise<void> => {
      if (journal && last.near?.ok) await readJournal()
      content = [...[...lying.near, ...lying.far].map(({ path, movedAt }) => ({ path, movedAt, gone: false })), ...otherNames(), ...goneFor()]
      void d.engine.bin(content).catch((e: unknown) => d.log('warn', 'nie udało się oznaczyć w skanach tego, co leży w kwarantannie', e))
    }
    return (marking = marking.then(work, work))
  }
  const say = (): void => {
    const now = whole()
    for (const cb of [...listeners]) cb(now)
  }
  /** Those sides are read to the end. The others only when nobody has read them yet, and a silent server does not keep the list waiting. */
  const read = async (sides: readonly Side[]): Promise<Outcome<BinContent>> => {
    const far = sides.includes('far') || !last.far ? readSide('far') : null
    if (sides.includes('near') || !last.near) await readSide('near')
    if (far) await (sides.includes('far') ? far : within(far, FAR_MS, () => void mark(false).then(say)))
    return whole()
  }
  const list = async (): Promise<Outcome<BinContent>> => {
    looked = true
    const far = readSide('far')
    await readSide('near')
    await within(far, FAR_MS, () => void mark(false).then(say))
    await within(mark(true), MARKS_MS, say)
    return whole()
  }
  /** After anything that may have changed the content, also after a failure in the middle. */
  const changed = async (sides: readonly Side[]): Promise<void> => {
    await read(sides)
    await mark(sides.includes('near'))
    say()
  }

  const contentOf = (side: Side): BinContent | undefined => {
    const r = last[side]
    return r?.ok ? r.value : undefined
  }
  /** A helper that hangs would be waited for anew with every part of every category. */
  const toSide = async (side: Side, ask: () => Promise<HelperReply>): Promise<HelperReply> => {
    if (silent[side] !== null) return { re: 0, ok: false, code: 'blad', error: silent[side], sent: false }
    const r = await ask()
    if (r.sent === false) silent[side] = r.error ?? NO_ANSWER
    return r
  }
  /** What nobody answers about now is told when it comes. */
  const readAgain = async (sides: readonly Side[]): Promise<void> => {
    const told = changed(sides)
    if (sides.every((side) => silent[side] === null)) await told
  }
  /**
   * Reads the list of a side that left a part without an answer, as soon as there is somebody to answer; false = nobody did in time, the
   * answer was a refusal, or „Przerwij” ended the waiting. The time is one for both sides: a side that has not used it up is still
   * looked at once. Somebody may still be at work on that part (the agent fell or went silent, not
   * the service; a cut connection looks the same), and the list would show it half done: so a command that needs the lock goes first.
   */
  const reread = async (side: Side): Promise<boolean> => {
    const giveUp = (): false => {
      silent[side] = NO_ANSWER
      return false
    }
    const once = patience <= 0
    if (once && silent[side] !== null) return false
    const was = stopping
    stopping = false
    let busy = true
    if (now) tell({ ...now, note: LOOKING })
    const look = async (): Promise<boolean> => {
      // One that was never sent found nobody yet, and the part before it still has to be looked for.
      if (busy) busy = side === 'near' ? atWork(await d.link.service('q.allowBack', { ids: [NOBODY] })) : await net.atWork()
      if (busy) return false
      await readSide(side)
      return last[side]!.ok
    }
    const until = performance.now() + (once ? LOOK_MS : patience)
    try {
      for (;;) {
        let here: boolean | undefined
        const answer = look().then((ok) => (here = ok))
        while (here === undefined && !stopping && performance.now() < until) await Promise.race([answer, pause(AGAIN_MS)])
        if (here) return true
        if (once || stopping || performance.now() >= until) return giveUp()
        if (!busy && !atWork(last[side]!)) return false
        await pause(AGAIN_MS)
      }
    } finally {
      patience = once || stopping ? 0 : until - performance.now()
      stopping ||= was
    }
  }
  const split = <T>(all: readonly T[], side: (one: T) => Side): Record<Side, T[]> => ({ near: all.filter((x) => side(x) === 'near'), far: all.filter((x) => side(x) === 'far') })
  const touched = (parts: Record<Side, readonly unknown[]>): Side[] => SIDES.filter((side) => parts[side].length)

  const agree = async (ticketId: string, summary: string, ms?: number): Promise<Answer> => {
    const since = performance.now()
    const r = await d.link.consent(ticketId, summary, ms)
    return r.code === 'zgoda' && performance.now() - since >= SILENCE_MS ? { ok: false, code: UNANSWERED, error: SILENT } : r
  }

  /**
   * What only an administrator may do: Windows asks once for all of it, and without the consent everything stays. `path`: how
   * the service names the thing in its refusal; `named`: the consent may be about fewer than were asked for, so that it can
   * name every place; `result`: the answer about a thing that did not move.
   */
  const withConsent = async <T, R>(all: readonly T[], o: { ask(part: T[]): Promise<HelperReply>; act(ticketId: string): Promise<HelperReply>; path(item: T): string; named(item: T, reply: HelperReply): boolean; result(item: T, code: string, error: string): R; settle: Settle<T, R>; what: 'przeniesienie' | 'przywrocenie'; refused: string }): Promise<R[]> => {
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
      const t = await toSide('near', () => o.ask(part))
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
      const yes = await agree(t.ticketId, String(t.summary))
      if (!yes.ok) {
        const no = yes.code === 'zgoda' || yes.code === UNANSWERED
        const error = yes.code === 'zgoda' ? o.refused : (yes.error ?? 'Nie udało się zapytać o zgodę.')
        stay(part, no ? 'zgoda' : (yes.code ?? 'blad'), error)
        // „Nie” is about all of it: a window for every next part would only wear the person down to a „Tak”.
        if (no) stay(left.splice(0), 'zgoda', error)
        continue
      }
      tell({ what: o.what, done: 0, total: part.length })
      const settle = o.settle('near', part)
      const r = await toSide('near', () => o.act(t.ticketId as string))
      if (r.ok && Array.isArray(r.results)) results.push(...(r.results as R[]))
      else if (unanswered(r)) results.push(...(await settle(r, results)))
      else stay(part, r.code ?? 'blad', r.error ?? 'Nie udało się przenieść.')
    }
    return results
  }

  /**
   * Everything of one side and then of the other, a part at a time. A part that got no answer ends its own side only, and `settle`
   * says what became of it; when nothing was answered at all and nothing has gone, the whole of it is one failure.
   */
  const inParts = async <T, R extends { code?: string; error?: string }>(parts: Record<Side, T[]>, o: { what: 'przeniesienie' | 'przywrocenie'; size(one: T): { path: string; files: number } | undefined; ask(side: Side, part: T[]): Promise<HelperReply>; stay(one: T, code: string, error: string): R; settle: Settle<T, R>; or: string }): Promise<Outcome<R[]>> => {
    const results: R[] = []
    const total = parts.near.length + parts.far.length
    let done = 0
    let answered = false
    let failure: Fail | null = null
    for (const side of SIDES) {
      const all = parts[side]
      let most = BATCH
      for (let at = 0, n = 0; at < all.length; at += n) {
        if (stopping) {
          results.push(...all.slice(at).map((i) => o.stay(i, STOPPED, 'Przerwano, zanim przyszła na to kolej.')))
          answered = true
          break
        }
        tell({ what: o.what, done: done + at, total })
        n = partOf(all.slice(at, at + most).map(o.size))
        const since = performance.now()
        const part = all.slice(at, at + n)
        const settle = o.settle(side, part)
        const r = await toSide(side, () => o.ask(side, part))
        if (side === 'near') most = Math.min(MOST, 2 * n, Math.max(BATCH, Math.round((n * PART_MS) / Math.max(1, performance.now() - since))))
        if (!r.ok || !Array.isArray(r.results)) {
          failure = said(r, o.or)
          const ended = unanswered(r) ? await settle(r, results) : []
          answered ||= ended.some((x) => !x.error || x.code === UNKNOWN)
          // What has gone is gone: the rest says why it stayed.
          results.push(...ended, ...all.slice(at + ended.length).map((i) => o.stay(i, failure!.code ?? 'blad', failure!.error)))
          break
        }
        answered = true
        results.push(...(r.results as R[]))
      }
      done += all.length
    }
    return failure && !answered ? failure : { ok: true, value: results }
  }

  const move = async (items: PutItem[], reason: string, ask = true): Promise<Outcome<PutResult[]>> => {
    // What the user forbade is unknown, so nothing may be taken.
    if (d.settings().problem === 'unreadable') return { ok: false, code: 'odmowa', error: 'Nie udało się odczytać listy „nie ruszać”, więc nic nie zostało przeniesione. Uruchom program ponownie.' }
    const { keep } = d.settings()
    // A mark under another letter may be the same place, seen through a share of this computer.
    const inDoubt = marksElsewhere(items.map((i) => i.path), keep) ? items : items.filter(numberless)
    const letters = inDoubt.length ? await net.letters() : []
    const at = (i: PutItem): NetLetter | undefined => letters?.find((l) => l.letter === letterOf(i.path))
    // Things of this computer do not wait for an answer about the network: what was last known of its letters, or their names alone, says enough.
    const known = letters ?? net.lastLetters() ?? keep.map((k) => unsaid(letterOf(k)))
    const stayed: PutResult[] = letters ? [] : inDoubt.filter(numberless).map((i) => ({ path: i.path, code: 'blad', error: 'Nie udało się sprawdzić, na jakim dysku to leży. Zostaje na swoim miejscu.' }))
    if (stayed.length && stayed.length === items.length) return { ok: false, code: 'blad', error: 'Nie udało się sprawdzić, które dyski są teraz podłączone. Nic nie zostało przeniesione.' }
    const parts = split(letters ? items : items.filter((i) => !numberless(i)), (i) => (at(i) ? 'far' : 'near'))
    for (const side of SIDES)
      parts[side] = parts[side].filter((i) => {
        const kept = keptElsewhere(i.path, known, keep)
        if (kept) stayed.push({ path: i.path, code: 'odmowa', error: `${keptWords(kept)} Zostaje na swoim miejscu.` })
        return !kept
      })
    const settle: Settle<PutItem, PutResult> = (side, part) => {
      const since = began()
      const had = new Set(lying[side].map((q) => q.id))
      const old = new Set(contentOf(side)?.gaps)
      return async (r, done) => {
        const why = said(r, NOT_MOVED)
        if (!(await reread(side))) return part.map((i) => putUnknown(i.path, why.error))
        const known = new Set([...had, ...brought.keys(), ...done.flatMap((x) => x.id ?? [])])
        const gaps = (contentOf(side)?.gaps ?? []).filter((g) => !old.has(g))
        const sure = (path: string): boolean => (side === 'far' ? net.sees(path) : !gaps.some((g) => aboutDisk(g, path)))
        const there = foundThere(part, lying[side], known, since, side === 'far' ? net.shareAt : undefined)
        for (const q of there.values()) found.add(q.id)
        return part.map((i): PutResult => {
          const q = there.get(i)
          if (q) return { path: i.path, id: q.id, ...(q.shared && { shared: true }) }
          return sure(i.path) ? { path: i.path, code: why.code ?? 'blad', error: why.error } : putUnknown(i.path, why.error)
        })
      }
    }
    try {
      const all = await inParts<PutItem, PutResult>(parts, {
        what: 'przeniesienie',
        size: (i) => i,
        ask: (side, part) => (side === 'far' ? net.put(part, reason, d.settings().keep, letters!) : d.link.service('q.put', { items: part, reason, keep: d.settings().keep })),
        stay: (i, code, error) => ({ path: i.path, code, error }),
        settle,
        or: NOT_MOVED
      })
      if (!all.ok && !stayed.length) return all
      const sizes = new Map(items.map((i) => [i.path, i]))
      const remember = (moved: readonly PutResult[]): void => {
        for (const { id, path, shared } of moved) if (id) brought.set(id, { id, path, files: sizes.get(path)?.files ?? 0, bytes: sizes.get(path)?.bytes ?? 0, ...(shared && { shared }) })
      }
      const results = [...(all.ok ? all.value : [...parts.near, ...parts.far].map((i): PutResult => ({ path: i.path, code: all.code ?? 'blad', error: all.error }))), ...stayed]
      remember(results)
      const asks = new Set(results.filter((r) => r.code === 'uprawnienia').map((r) => r.path))
      if (!asks.size || !ask) return { ok: true, value: results }
      const given = await withConsent<PutItem, PutResult>(
        parts.near.filter((i) => asks.has(i.path)),
        {
          ask: (part) => d.link.service('q.allow', { items: part, reason, keep: d.settings().keep }),
          act: (ticketId) => d.link.service('q.put', { ticketId }),
          path: (i) => i.path,
          named: (i, r) => !Array.isArray(r.paths) || r.paths.includes(i.path),
          result: (i, code, error) => ({ path: i.path, code, error }),
          settle,
          what: 'przeniesienie',
          refused: 'To należy do administratora komputera, a zgody Windowsa nie było. Zostaje na swoim miejscu.'
        }
      )
      remember(given)
      const after = new Map(given.map((r) => [r.path, r]))
      return { ok: true, value: results.map((r) => (asks.has(r.path) ? (after.get(r.path) ?? r) : r)) }
    } finally {
      await readAgain(touched(parts))
    }
  }

  const pick = async (scanId: string, nodes: number[]): Promise<{ items: PutItem[]; refused: PutResult[] }> => {
    const items: PutItem[] = []
    const refused: PutResult[] = []
    for (const i of await d.engine.items(scanId, nodes)) {
      if (i.keep) refused.push({ path: i.path, code: 'odmowa', error: 'Oznaczone „nie ruszać”.' })
      else if (i.inBin) refused.push({ path: i.path, code: 'brak', error: 'Już jest w kwarantannie.' })
      else if (i.gone) refused.push({ path: i.path, code: 'brak', error: 'Usunięte trwale po tym skanie.' })
      else if (i.barred) refused.push({ path: i.path, code: 'odmowa', error: i.barred })
      else items.push({ path: i.path, record: i.record, seq: i.seq, bytes: i.bytes, files: i.files, ...(i.mtime !== null && { mtime: i.mtime }) })
    }
    return { items, refused }
  }

  /** Things as a scan saw them. On a network disk only what is seen from here can tell that they are the same. */
  const moveScanned = async (items: PutItem[], reason: string): Promise<Outcome<PutResult[]>> => {
    const r = await move(items, reason)
    const far = new Set(items.filter(numberless).map((i) => i.path))
    return r.ok ? { ok: true, value: r.value.map((x) => (x.code === 'zmienione' && !x.id && far.has(x.path) ? { ...x, error: CHANGED } : x)) } : r
  }

  const put = async (scanId: string, nodes: number[]): Promise<Outcome<PutResult[]>> => {
    const { items, refused } = await pick(scanId, nodes)
    if (!items.length) return { ok: true, value: refused }
    const r = await moveScanned(items, REASON)
    return r.ok ? { ok: true, value: [...r.value, ...refused] } : r
  }

  /** `ask`: after a refused removal nobody is asked a second time, so what needs a consent to go back stays in the quarantine. */
  const restore = async (ids: string[], expect: Expected = [], ask = true): Promise<Outcome<RestoreResult[]>> => {
    const parts = split(ids, sideOf)
    const seen = new Map(ids.map((id, k) => [id, expect[k] ?? null]))
    const there = new Map(lying.near.map((i) => [i.id, i]))
    const settle: Settle<string, RestoreResult> = (side, part) => {
      const since = began()
      return async (r, done) => {
        const why = said(r, NOT_BACK)
        if (!(await reread(side))) return part.map((id) => backUnknown(id, why.error))
        const here = new Set(lying[side].map((q) => q.id))
        const gone = part.filter((id) => !here.has(id))
        // What came back from a network disk the window writes down itself, and only with an answer.
        const lines = side === 'near' && gone.length ? await linesSince(earliest(since)) : []
        const back = foundBack(gone, lines, (id) => (brought.get(id) ?? there.get(id))?.path, since, done.flatMap((x) => (!x.error && x.path) || []))
        return part.map((id): RestoreResult => (here.has(id) ? { id, code: why.code ?? 'blad', error: why.error } : back.has(id) ? { id, path: back.get(id)! } : backUnknown(id, why.error)))
      }
    }
    try {
      const all = await inParts<string, RestoreResult>(parts, {
        what: 'przywrocenie',
        size: (id) => there.get(id),
        ask: (side, part) => (side === 'far' ? net.restore(part, part.map((id) => seen.get(id)!)) : d.link.service('q.restore', { ids: part })),
        stay: (id, code, error) => ({ id, code, error }),
        settle,
        or: NOT_BACK
      })
      if (!all.ok) return all
      const results = all.value
      const asks = new Set(results.filter((r) => r.code === 'uprawnienia').map((r) => r.id))
      if (!asks.size || !ask) return { ok: true, value: results }
      const from = new Map(lying.near.map((i) => [i.id, i.path]))
      const given = await withConsent<string, RestoreResult>([...asks].filter((id) => !onNetwork(id)), {
        ask: (part) => d.link.service('q.allowBack', { ids: part }),
        act: (ticketId) => d.link.service('q.restore', { ticketId }),
        path: (id) => from.get(id) ?? id,
        named: (id, r) => !Array.isArray(r.ids) || r.ids.includes(id),
        result: (id, code, error) => ({ id, code, error }),
        settle,
        what: 'przywrocenie',
        refused: 'Do tego miejsca może pisać tylko administrator komputera, a zgody Windowsa nie było. Zostaje w kwarantannie.'
      })
      const after = new Map(given.map((r) => [r.id, r]))
      return { ok: true, value: results.map((r) => (asks.has(r.id) ? (after.get(r.id) ?? r) : r)) }
    } finally {
      await readAgain(touched(parts))
    }
  }

  /**
   * What is proved of the things of the last removal for good, where each came from (the list may not show it afterwards), and the sides
   * from which something may have gone: nobody else was asked to remove anything.
   */
  const newRemoval = () => ({ ...noProof(), paths: new Map([...lying.near, ...lying.far].map((i) => [i.id, i.path])), asked: new Set<Side>(), since: began() })
  let removal = newRemoval()
  /** What was said of the server in it, for the word about the end. */
  let note: string | undefined
  /** What the last removal was to be about, as it was counted. */
  let counted_: BinTotals = { files: 0, bytes: 0 }

  const pathOf = (id: string): string => brought.get(id)?.path ?? removal.paths.get(id) ?? lying[sideOf(id)].find((i) => i.id === id)?.path ?? 'Pozycja bez ścieżki'
  const leftOf = (r: HelperReply): LeftBehind[] =>
    (Array.isArray(r.left) ? (r.left as { id: string; path?: string | null; code?: string; error?: string }[]) : []).map((l) => ({
      id: l.id,
      path: l.path ?? pathOf(l.id),
      ...(l.code === MISSING || l.error === MISSING_WHY ? { error: GONE_FROM, code: UNKNOWN } : { error: l.error ?? UNSAID, ...(l.error === STOPPED_WHY && { code: STOPPED }) })
    }))
  const lieThere = (left: readonly LeftBehind[]): void => {
    for (const l of left) if (l.code !== UNKNOWN) removal.lies.set(l.id, l)
  }

  const fatesOf = (ids: readonly string[]): Record<Fate, string[]> => {
    const all: Record<Fate, string[]> = { gone: [], lies: [], home: [], unknown: [] }
    for (const id of ids) all[fateOf(id, removal)].push(id)
    return all
  }
  /** Looks for a proof of what has none yet: in a list read from now on, and then in the journal. `why`: of what lies there still. */
  const judge = async (ids: readonly string[], why: Pick<LeftBehind, 'error' | 'code'> = { error: INTACT }): Promise<Record<Fate, string[]>> => {
    const open = split(fatesOf(ids).unknown, sideOf)
    const sides = touched(open)
    if (sides.length) tell({ what: 'usuwanie', done: 0, total: 1 })
    for (const side of sides) {
      if (!(await reread(side))) continue
      const here = new Map(lying[side].map((q) => [q.id, q]))
      for (const id of open[side]) if (here.has(id)) removal.lies.set(id, { id, path: pathOf(id), ...(cut(here.get(id)!) ? { error: HALF } : why) })
      if (open[side].every((id) => here.has(id))) continue
      // The tidying before the list has written down also what rs-admin had no time to.
      const lines = side === 'near' ? await linesSince(earliest(removal.since)) : d.books.entries()
      for (const e of lines) if (e.what === 'usuniecie' && e.ok) removal.gone.add(e.item ?? e.of?.id ?? '')
    }
    return fatesOf(ids)
  }

  /** One ticket for all of them, counted a part at a time. What may not go is named with its reason, and the rest does not wait for it. */
  const prepare = async (ids: readonly string[], total: number): Promise<{ ok: true; value: Ticketed } | Fail> => {
    const sizes = new Map(lying.near.map((i) => [i.id, i]))
    const left: LeftBehind[] = []
    let draft: string | undefined
    for (let at = 0; ; ) {
      if (stopping) return { ok: false, code: STOPPED, error: `Przerwano. ${NOTHING}` }
      tell({ what: 'liczenie', done: at, total })
      const part = ids.slice(at, at + partOf(ids.slice(at, at + COUNTED).map((id) => ({ path: '', files: (brought.get(id) ?? sizes.get(id))?.files ?? 0 })), COUNTED_FILES))
      at += part.length
      const more = at < ids.length
      const r = await toSide('near', () => d.link.service('q.ticket', { ids: part, ...(draft !== undefined && { draft }), ...(more && { more }) }))
      if (!r.ok || (more ? typeof r.draft !== 'string' : typeof r.ticketId !== 'string')) return said(r, 'Nie udało się przygotować usunięcia.')
      left.push(...leftOf(r))
      if (!more) return { ok: true, value: { ticketId: r.ticketId as string, summary: String(r.summary), files: Number(r.files), bytes: Number(r.bytes), left } }
      draft = r.draft as string
    }
  }

  /** How a removal of rs-admin ended, from what it has written down; null = nobody knows. `lost`: its agent is gone, so it may still be at work. */
  const endOf = async (ticketId: string, lost: boolean): Promise<HelperReply | null> => {
    for (let silent = 0; ; ) {
      const r = await d.link.service('q.purging', { ticketId })
      if (r.ok && r.state === 'koniec') return r
      if (!lost || (r.ok && typeof r.state !== 'string')) return null
      const now = stepOf(r)
      if (now) tell(now)
      silent = now ? 0 : silent + 1
      if (silent > LOST_TIMES) return null
      await pause(LOST_MS)
    }
  }

  /** The consent for the disks of this computer, and the removal that Windows begins with it. */
  const removeNear = async (ids: readonly string[], t: Ticketed): Promise<Removal> => {
    const { ticketId } = t
    let over = false
    let timer: NodeJS.Timeout
    const look = async (): Promise<void> => {
      const now = stepOf(await d.link.service('q.purging', { ticketId }))
      if (over) return
      if (now) {
        stopRemoval = () => void d.link.service('q.purgeStop', { ticketId })
        tell(now)
      }
      timer = setTimeout(() => void look(), WATCH_MS)
    }
    timer = setTimeout(() => void look(), WATCH_MS)
    const yes = await agree(ticketId, t.summary, PURGE_MS)
    over = true
    clearTimeout(timer)
    if (yes.code === 'zgoda' || yes.code === UNANSWERED || yes.code === 'zajete' || yes.sent === false) return { ...said(yes, 'Nie udało się usunąć.'), whole: true }
    removal.asked.add('near')
    const end = await endOf(ticketId, yes.lost === true)
    stopRemoval = null
    await changed(['near'])
    const left = end ? leftOf(end) : []
    lieThere(left)
    const named = new Set(left.map((l) => l.id))
    const open = fatesOf(ids).unknown.filter((id) => !named.has(id))
    if (end ? !end.moreLeft : yes.ok) for (const id of open) removal.gone.add(id)
    if (!end) return yes.ok ? { ok: true, value: { files: t.files, bytes: t.bytes, left: [] } } : said(yes, 'Nie udało się usunąć.')
    if (end.moreLeft) {
      const now = await judge(open, yes.code === STOPPED ? { error: STOPPED_WHY, code: STOPPED } : { error: 'Nie udało się usunąć.' })
      left.push(...now.lies.map((id) => removal.lies.get(id)!), ...now.unknown.map((id) => ({ id, path: pathOf(id), error: PERHAPS, code: UNKNOWN })))
    }
    if (Number(end.gone) || !left.length) return { ok: true, value: { files: Number(end.files) || 0, bytes: Number(end.bytes) || 0, left } }
    return { ...said(yes, 'Nie udało się usunąć.'), left, named: true }
  }

  /**
   * One removal, though Windows asks once about this computer and once about the network. The network goes first: its „Tak” is
   * only written down, so until both are said nothing has left, and a „Nie” to either leaves everything. `seen`: what the person
   * was told, null = these were moved for it a moment ago, and the consent of Windows says what they are. `first`: what there is to
   * know of the server has to be in `seen` before any question; without it it is said while Windows asks.
   */
  const purge = async (ids: string[], seen: RemovedTotals | null, first = false): Promise<Removal> => {
    const parts = split(ids, sideOf)
    removal = newRemoval()
    counted_ = sumOf(ids.flatMap((id) => brought.get(id) ?? []))
    note = undefined
    /** Nobody has begun. But where a thing is missing already, somebody else has been at work, and only the list says what lies there. */
    const untouched = (side: Side, r: Fail): Removal => {
      if (r.code !== MISSING) return { ...r, whole: true }
      removal.asked.add(side)
      return r
    }
    let near: Ticketed | null = null
    let far: NetWeighed | null = null
    /** The agent weighs it all once more after the consent and before it uses it, so the consent has to last also that long. */
    let weighing = 0
    if (parts.near.length) {
      const r = await prepare(parts.near, ids.length)
      if (!r.ok) return untouched('near', r)
      near = r.value
      lieThere(near.left)
    }
    if (parts.far.length) {
      const since = Date.now()
      tell({ what: 'liczenie', done: parts.near.length, total: ids.length, far: true })
      const r = silent.far === null ? await net.weigh(parts.far) : said({ code: 'blad' }, silent.far)
      if (!r.ok) return untouched('far', r)
      weighing = Date.now() - since
      far = r.value
      note = far.note
    }
    const sum = (counted_ = sumOf([near, far].filter((x) => x !== null)))
    const stays = near?.left ?? []
    if (seen && (stays.length || sum.files !== seen.files || sum.bytes !== seen.bytes)) return { ok: false, code: 'zmienione', error: `Na dysku jest teraz co innego, niż pokazywała lista: ${counted(sum.files, 'plik', 'pliki', 'plików')}, ${formatSize(sum.bytes)}. ${NOTHING}`, now: sum, left: stays, whole: true }
    if (first && note !== undefined && note !== seen?.note) return { ok: false, code: NOTED, error: note, whole: true }
    const asked = Date.now()
    let ticket = far && (await net.ticket(parts.far.length, far))
    if (ticket && !ticket.ok) return { ...ticket, whole: true }
    // The last moment: once Windows asks, only its own window can say no.
    if (stopping) return { ok: false, code: STOPPED, error: `Przerwano. ${NOTHING}`, whole: true }
    const lost = far && (await net.intend(parts.far, far.note !== undefined))
    if (lost) return { ...lost, whole: true }
    /** The agent was not asked to remove anything. */
    const back = async <R>(r: R): Promise<R> => {
      if (far) await net.forget()
      return r
    }
    const before = [near && far && TWICE, far?.note].filter(Boolean).join(' ')
    tell({ what: 'zgoda', done: 0, total: ids.length, ...(before && { note: before }) })
    if (ticket) {
      asking = 'far'
      const yes = await agree(ticket.value.ticketId, ticket.value.summary)
      if (!yes.ok) return back({ ...said(yes, 'Nie udało się zapytać o zgodę.'), whole: true })
    }
    let removed: Purged = { files: 0, bytes: 0, left: [] }
    if (near) {
      asking = far && 'both'
      // The ticket is not about what was named while it was made.
      const apart = new Set(stays.map((l) => l.id))
      const done = await removeNear(parts.near.filter((id) => !apart.has(id)), near)
      asking = null
      if (!done.ok) {
        // Also what never got to the ticket, and what the network would have been asked for next.
        const after = done.code === STOPPED ? { error: STOPPED_WHY, code: STOPPED } : { error: NOT_FAR }
        const left = done.named && [...stays, ...(done.left ?? []), ...parts.far.map((id) => ({ id, path: pathOf(id), ...after }))]
        return back({ ...done, ...(left && { left }), ...(far && !done.whole && { error: `${done.error} Z dysku sieciowego nic nie zniknęło.` }) })
      }
      removed = { ...done.value, left: [...stays, ...done.value.left] }
    }
    if (far && ticket) {
      const half = (error: string): Removal => ({ ok: false, code: 'czesciowo', error: `Z dysków tego komputera usunięto trwale: ${counted(removed.files, 'plik', 'pliki', 'plików')}, ${formatSize(removed.bytes)}. ${error}`, left: removed.left })
      const stay = async (why: string): Promise<Removal> => {
        await back(null)
        return half(`Z dysku sieciowego nic nie zniknęło. ${why}`)
      }
      if (near && stopping) return stay('Przerwano.')
      // The part of this computer goes with its own consent at once and may take long. A consent that ran out meanwhile is asked for anew.
      const age = Date.now() - asked
      if (near && (age < 0 || age + weighing > FRESH_MS)) {
        const again = await net.weigh(parts.far)
        if (!again.ok) return stay(again.error)
        if (again.value.files !== far.files || again.value.bytes !== far.bytes) return stay('Jego kwarantanna zmieniła się w tym czasie.')
        ticket = await net.ticket(parts.far.length, again.value)
        if (!ticket.ok) return stay(ticket.error)
        tell({ what: 'zgoda', done: 0, total: parts.far.length, note: [AGAIN, again.value.note].filter(Boolean).join(' ') })
        asking = 'far'
        const yes = await agree(ticket.value.ticketId, ticket.value.summary)
        if (!yes.ok) return stay(yes.error ?? 'Nie udało się zapytać o zgodę.')
      }
      asking = null
      tell({ what: 'usuwanie', done: 0, total: parts.far.length, far: true })
      const end = await net.purge(ticket.value.ticketId, parts.far)
      if (end.ok || end.unknown || end.code === 'czesciowo') removal.asked.add('far')
      for (const id of end.ok ? parts.far : end.gone) removal.gone.add(id)
      await changed(touched(parts))
      if (!end.ok) {
        d.log('warn', 'usuwanie z dysku sieciowego nie skończyło się', end.error)
        return near ? half(end.error) : { ok: false, code: end.code ?? 'blad', error: end.error }
      }
      note = end.value.note ?? note
      removed = { files: removed.files + far.files, bytes: removed.bytes + far.bytes, left: removed.left }
    }
    d.log(removed.left.length ? 'warn' : 'info', `usunięto trwale: ${removed.files} plików, ${removed.bytes} B${removed.left.length ? `; zostało rzeczy: ${removed.left.length}` : ''}`)
    return { ok: true, value: { ...removed, ...(note && { note }) } }
  }

  /** A damaged list may lack an entry: the quarantine gives a thing back, a permanent removal does not. */
  const noErase = (count: number): Fail | null => {
    if (d.settings().problem === 'damaged') return { ok: false, code: 'odmowa', error: 'Plik ustawień był uszkodzony i lista „nie ruszać” może być niepełna. Sprawdź ją w ustawieniach i uruchom program ponownie. Do tego czasu działa tylko kwarantanna.' }
    return count > ERASED ? { ok: false, code: 'odmowa', error: `Trwale usuniesz naraz najwyżej ${counted(ERASED, 'rzecz', 'rzeczy', 'rzeczy')}, a tu jest ich ${formatNumber(count)}. ${NOTHING} Zaznacz mniej albo przenieś wszystko do kwarantanny i opróżnij ją częściami.` } : null
  }

  const erase = async (scanId: string, nodes: number[], seen: BinTotals): Promise<Erasure> => {
    const no = noErase(nodes.length)
    if (no) return no
    const { items, refused } = await pick(scanId, nodes)
    const sum = sumOf(items)
    if (!items.length) return { ok: true, value: { removed: { ...sum, places: 0 }, refused } }
    if (sum.files !== seen.files || sum.bytes !== seen.bytes) return { ok: false, code: 'zmienione', error: `Lista zmieniła się od otwarcia tego okna. ${NOTHING}` }
    const moved = await moveScanned(items, FOR_GOOD)
    return moved.ok ? withOdd([...refused, ...moved.value], await eraseMoved(moved.value, refused)) : moved
  }

  /** A failure is one sentence, so it also has to say what did not go the way of the rest. */
  const withOdd = (all: readonly PutResult[], { held = [], ...r }: Erasing): Erasure => {
    if (r.ok) return r
    const odd = all.filter((m) => m.id && m.error).map((m) => m.path)
    // Otherwise the rest is back, so everything is at its place and there is nothing to tell apart.
    const stayed = r.code === 'czesciowo' || r.waiting || r.unsure ? all.filter((m) => !m.id && m.code !== 'brak' && m.code !== UNKNOWN).map((m) => m.path) : []
    const unknown = all.filter((m) => m.code === UNKNOWN).map((m) => m.path)
    const nowhere = [...unknown, ...(r.nowhere ?? [])]
    const unasked = r.unsure ? [...unknown, ...(r.unasked ?? [])] : []
    const error = [
      r.error,
      odd.length && `W kwarantannie leży to, co zmieniło się po drodze: ${someOf(odd)}.`,
      // All of them together have been named as „pliki”.
      held.length && held.length < all.filter((m) => m.id && !m.error).length && `W kwarantannie ${r.waiting ? 'leży też to, przy czym pomocnik przerwał pracę' : 'zostało'}: ${someOf(held.map((h) => h.path))}.`,
      stayed.length && `Na swoim miejscu zostało: ${someOf(stayed)}.`,
      unknown.length && `Nie wiadomo, czy w kwarantannie, czy na swoim miejscu jest: ${someOf(unknown)}.`
    ].filter(Boolean).join(' ')
    return { ...r, error, ...(stayed.length && { stayed }), ...(nowhere.length && { nowhere }), ...(unasked.length && { unasked }) }
  }

  const eraseMeasured = async (items: PutItem[], reason: string): Promise<Erasure> => {
    const no = noErase(items.length)
    if (no) return no
    const moved = await move(items, reason)
    return moved.ok ? withOdd(moved.value, await eraseMoved(moved.value)) : moved
  }

  /**
   * Everything back to where it was, whatever „Przerwij” said about the way there. A database of which only a part came back is a damaged
   * one, so the rest of it is tried once more.
   */
  const bring = async (ids: string[], from: ReadonlyMap<string, string>, sets: ReadonlyMap<string, string>): Promise<RestoreResult[]> => {
    const go = async (some: string[]): Promise<RestoreResult[]> => {
      stopping = false
      const r = await restore(some, some.map((id) => from.get(id)!), false)
      return r.ok ? r.value : some.map((id) => ({ id, code: r.code ?? 'blad', error: r.error }))
    }
    const first = await go(ids)
    // Not beside a new one that has taken the name meanwhile.
    const begun = new Set(first.flatMap((b) => (b.error || renamed(b, from) ? [] : (sets.get(b.id) ?? []))))
    const rest = first.flatMap((b) => (b.error && b.code !== UNKNOWN && begun.has(sets.get(b.id) ?? '') ? [b.id] : []))
    const again = new Map((rest.length ? await go(rest) : []).map((b) => [b.id, b]))
    return first.map((b) => again.get(b.id) ?? b).map((b) => (b.code === MISSING ? { ...b, code: UNKNOWN } : b))
  }

  const eraseMoved = async (moved: readonly PutResult[], refused: readonly PutResult[] = [], { mates = new Map(), sets = new Map() }: Ties = {}): Promise<Erasing> => {
    // One that changed at the last moment lies there with an error: it is not what the user saw, so it is not removed.
    const ids = moved.flatMap((m) => (m.id && !m.error ? [m.id] : []))
    // Nor is one that only the list knows of, as nobody has said whether it changed, nor what belongs to it.
    const held = ids.flatMap((id): LeftBehind[] => (found.has(id) || mates.has(id) ? [{ id, path: pathOf(id), error: found.has(id) ? FOUND : mates.get(id)! }] : []))
    const kept = new Set(held.map((h) => h.id))
    const going = ids.filter((id) => !kept.has(id))
    const stayed = [...refused, ...moved.filter((m) => !m.id || m.error)]
    /** `rest`: what else lies in the quarantine still, each with its reason. */
    const over = (removed: RemovedTotals, rest: readonly LeftBehind[], left = [...rest, ...held]): Erasure => ({ ok: true, value: { removed: { files: removed.files, bytes: removed.bytes, ...(removed.note && { note: removed.note }), places: ids.length - left.length }, refused: [...stayed, ...left.map(({ id, path, error, code }): PutResult => ({ path, id, code: code ?? LEFT, error }))] } })
    let done: Removal
    // Also a click that came during the last part: after „Przerwij” nobody is asked for a consent.
    if (stopping || moved.some((m) => m.code === STOPPED)) done = { ok: false, code: STOPPED, error: `Przerwano. ${NOTHING}`, whole: true }
    else if (!going.length) return over({ files: 0, bytes: 0 }, [])
    else done = await purge(going, null)
    if (!ids.length && !done.ok) return { ok: false, code: done.code, error: done.error }
    const { error, code } = done.ok ? { error: '', code: undefined } : done
    if (done.ok || !done.whole) {
      const now = await judge(going)
      const why = new Map((done.ok ? done.value.left : (done.left ?? [])).flatMap((l) => (l.code === UNKNOWN ? [] : [[l.id, l]])))
      const lies = now.lies.map((id) => why.get(id) ?? removal.lies.get(id)!)
      if (!now.unknown.length && (done.ok || done.named || !lies.length)) return over(done.ok ? done.value : lies.length ? { files: 0, bytes: 0 } : { ...counted_, note }, lies)
      const halves = new Set([...lying.near, ...lying.far].flatMap((q) => (cut(q) ? [q.id] : [])))
      // That a thing was left there does not say that all of it was: only a list read since then does.
      const seen = new Set(SIDES.flatMap((side) => (last[side]?.ok ? lying[side].map((q) => q.id) : [])))
      const doubted = lies.some((l) => removal.asked.has(sideOf(l.id)) && !seen.has(l.id))
      const some = now.gone.length > 0 || lies.some((l) => halves.has(l.id))
      const count = now.gone.length ? `Usunięto trwale: ${positions(now.gone.length)} z ${ids.length}.` : some ? 'Część plików jest już usunięta trwale.' : ''
      if (now.unknown.length) {
        const unasked = now.unknown.filter((id) => !removal.asked.has(sideOf(id)))
        const perhaps = doubted || unasked.length < now.unknown.length
        const unsure = some || perhaps
        const doubt = perhaps ? `Nie wiadomo, czy coś ${some ? 'jeszcze ' : ''}zostało usunięte.` : `${unsure ? '' : `${NOTHING} `}Nie udało się sprawdzić, czy reszta leży w kwarantannie.`
        return { ok: false, code, error: [error, count, doubt, 'Sprawdź to na ekranie „Kwarantanna”.'].filter(Boolean).join(' '), ...(unsure && { unsure }), nowhere: now.unknown.map(pathOf), ...(unsure && unasked.length && { unasked: unasked.map(pathOf) }), held: [...held, ...lies] }
      }
      if (some) {
        d.log('warn', 'usunięto trwale tylko część', error)
        return { ok: false, code: 'czesciowo', error: `Nie wszystko dało się usunąć. ${count} Reszta leży w kwarantannie: stamtąd możesz ją usunąć jeszcze raz albo przywrócić.`, unsure: true, held: [...held, ...lies] }
      }
    }
    // Nobody has said „Nie”: to carry it all back would undo work that only wants another question.
    if (code !== 'zgoda' && code !== STOPPED) return { ok: false, code, error: `${error}${error.includes(NOTHING) ? '' : ` ${NOTHING}`} Pliki leżą teraz w kwarantannie.`, waiting: going.map((id) => brought.get(id) ?? { id, path: pathOf(id), files: 0, bytes: 0 }), held }
    // Nothing was removed: everything goes back to where it was.
    const from = new Map(moved.flatMap((m) => (m.id ? [[m.id, m.path] as const] : [])))
    const back = await bring(ids, from, sets)
    removal.lies.clear()
    for (const b of back) {
      if (!b.error) removal.home.add(b.id)
      else if (b.code !== UNKNOWN) removal.lies.set(b.id, { id: b.id, path: from.get(b.id)!, error: b.error })
    }
    const now = fatesOf(ids)
    const others = new Map(back.flatMap((b) => ((as) => (as ? [[b.id, nameOf(as)] as const] : []))(renamed(b, from))))
    const apart = new Map([...now.unknown, ...now.home, ...others.keys()].map((id) => [sets.get(id), id]))
    const left = now.lies.map((id) => {
      const mate = sets.has(id) ? apart.get(sets.get(id)) : undefined
      return { ...removal.lies.get(id)!, ...(mate !== undefined && { error: torn(nameOf(from.get(mate)!), removal.home.has(mate), others.get(mate)) }) }
    })
    return { ok: false, code, error: `${error} ${backWords(back, from)}`, ...(now.unknown.length && { nowhere: now.unknown.map((id) => from.get(id)!) }), ...(left.length && { held: left }) }
  }

  const NO_NEAR = 'Brakuje wpisów o dyskach tego komputera i o zmianach w systemie.'
  const NO_FAR = 'Brakuje wpisów o dyskach sieciowych: inny program trzyma teraz ich plik.'
  /**
   * The journal of the service and that of the window as one, by time. Of n entries of the window at most n stand before any place
   * of the whole, so a page needs those of the service from n earlier on.
   */
  const journal: BinApi['journal'] = async ({ offset, limit }) => {
    const far = d.books.entries()
    const gap = d.books.ready() ? {} : { gap: NO_FAR }
    const from = Math.max(0, offset - far.length)
    const near: JournalEntry[] = []
    let total = from + 1
    while (near.length < offset + limit - from && from + near.length < total) {
      const r = await d.link.service('journal.list', { offset: from + near.length, limit: Math.min(JOURNAL_PAGE, offset + limit - from - near.length) })
      if (!r.ok || !Array.isArray(r.entries)) {
        const f = said(r, 'Nie udało się odczytać dziennika.')
        return far.length ? { ok: true, value: { rows: far.slice(offset, offset + limit), total: far.length, gap: `${NO_NEAR} ${f.error}` } } : f
      }
      total = Number(r.total) || 0
      near.push(...(r.entries as JournalEntry[]))
      if (!r.entries.length) break
    }
    const rows: JournalEntry[] = []
    for (let [i, k] = [0, 0]; i < near.length || k < far.length; ) rows.push(k >= far.length || (i < near.length && near[i]!.at >= far[k]!.at) ? near[i++]! : far[k++]!)
    return { ok: true, value: { rows: rows.slice(offset - from, offset - from + limit), total: total + far.length, ...gap } }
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
    restore: (ids, expect, ask) =>
      step(async () => {
        const was = stopping
        stopping = false
        try {
          return await restore(ids, expect, ask)
        } finally {
          stopping ||= was
        }
      }),
    eraseMoved: (moved, ties) => step(() => eraseMoved(moved, [], ties)),
    found: (id) => found.has(id)
  }

  return {
    list,
    moved: () => content,
    busy: () => {
      if (!working) return null
      if (asking && now?.what === 'zgoda') return { what: asking === 'far' ? WHAT_FAR : WHAT.zgoda, loss: asking === 'far' ? LOSS_FAR : LOSS_BOTH }
      if (now?.what === 'usuwanie' && now.far) return REMOVES_FAR
      if (asking && now) return { what: WHAT[now.what], loss: `${LOSS[now.what]} Z dysku sieciowego nic nie zniknie.` }
      return { what: WHAT[now?.what ?? 'przeniesienie'], loss: LOSS[now?.what ?? 'przeniesienie'] }
    },
    dispose: halt,
    stop: async () => {
      halt()
      stopRemoval?.()
    },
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
    restore: (ids, expect, ask) => alone(() => restore(ids, expect, ask)),
    purge: (ids, seen) =>
      alone(async () => {
        const r = await purge(ids, seen, true)
        if (r.ok) return r
        const { whole: _, ...rest } = r
        return rest
      }),
    erase: (scanId, nodes, seen) => alone(() => erase(scanId, nodes, seen)),
    eraseMeasured: (items, reason) => alone(() => eraseMeasured(items, reason)),
    noErase,
    together: (work) => alone(() => work(steps)),
    journal
  }
}
