/**
 * `window.rs.doubles`: finds files with the same content and moves the chosen ones to the quarantine. Lengths come from the
 * saved scans; then the ends of the files are read, and only files whose ends agree are read whole. The service seals each
 * file before it is read (`files.measure`), so a file changed later never goes as a double of what it was.
 */
import { randomBytes } from 'node:crypto'
import type { Outcome, ScanSummary } from '@shared/api'
import { LEFT, nowhereOf, STOPPED, type AwayPlace } from '@shared/bin'
import { gainOf, type DoubleFile, type DoubleGroup, type DoublesApi, type DoublesFound, type DoublesProgress, type DoublesTaken, type LeftOut } from '@shared/doubles'
import type { PutItem, PutResult } from '@shared/quarantine'
import { behind, letterOf, netLetters, type NetLetter } from '@shared/shares'
import type { DoubleCandidate } from '@scan/doubles'
import type { ProgramFolders } from '@scan/owned'
import type { Busy } from '../features'
import type { Bin, BinSteps } from '../quarantine'
import type { Fail } from '../quarantine/pages'
import type { HelperLink } from '../helper'

export interface DoublesDeps {
  link: Pick<HelperLink, 'agent' | 'service' | 'onEvent'>
  engine: {
    doubles(ids: string[], minBytes: number, programs: ProgramFolders): Promise<{ files: DoubleCandidate[]; left: LeftOut }>
    list(): Promise<ScanSummary[]>
  }
  programs(): Promise<ProgramFolders>
  /** The way into the quarantine and through it, and why nothing may be removed for good now. */
  together: Bin['together']
  noErase: Bin['noErase']
  /** What the quarantine holds and what was removed for good. */
  away(): readonly AwayPlace[]
  /** The paths marked „nie ruszać”, as they are now. */
  keep(): readonly string[]
  log: (level: 'info' | 'warn' | 'error', msg: string, e?: unknown) => void
}

/** Read from each end of a file before the whole of it; the agent uses the same number (FileDigest.cs). */
const END = 64 * 1024
const PART = 200
/** So much is read in one command: „Przerwij” and the progress come between. */
const PART_BYTES = 1024 ** 3
/** The helper reads several files at once, so large ones come sooner together. Only where a part is quickly read: „Przerwij” throws away the one it breaks off. */
const MOST_BYTES = 4 * PART_BYTES
const QUICK_MS = 8000
const SLOW_MS = 20_000
/** A line to the helper ends at 1 MiB; a letter may take six bytes of it. */
const PART_LETTERS = 150_000
const UNREAD_SHOWN = 200
/** After so many failed parts in a row the helper is not asked any more. */
const GIVE_UP = 2
/** Digests kept while the program runs. */
const REMEMBERED = 50_000
/** An old disk reads about 50 MB a second; one that also does other work, much less. */
const waitFor = (bytes: number): number => 120_000 + (bytes / (5 * 1024 ** 2)) * 1000

interface Sealed {
  c: DoubleCandidate
  item: PutItem
}
interface Digest {
  path: string
  size?: number
  digest?: string
  /** The same for one file whatever way leads to it, another for every copy; missing = its disk does not say. */
  mark?: string
  error?: string
}
interface Measured extends PutItem {
  error?: string
}

class Stopped extends Error {}

/** What is known of one way to a file. `at`: its letter, when that is a network one; `mark` as in `Digest`. */
interface Way {
  path: string
  far: boolean
  at?: NetLetter
  mark?: string
}
const wayOf = (path: string, far: boolean, letters: readonly NetLetter[], mark?: string): Way => ({ path, far, mark, at: far ? letters.find((l) => l.letter === letterOf(path)) : undefined })
/** The full address of a file on a network disk; null = Windows does not say it. */
const addressOf = (w: Way): string | null => (w.at?.share ? `${w.at.share.replace(/\\+$/, '')}${w.path.slice(2)}`.toLowerCase() : null)
/**
 * A disk without a time of the last change of its own (FAT, exFAT, some servers) gives that of the last writing: a copy that kept
 * the dates has the same mark then. The mark is "<change> <created> <written> <size>".
 */
const vague = (mark: string): boolean => {
  const [change, , written, size] = mark.split(' ')
  return size !== undefined && change === written
}
/** Where the file lies on an ordinary disk of this computer; null = on another computer, or not known. */
const placeOf = (w: Way): string | null => (w.far ? behind(w.path, w.at) : w.path)?.toLowerCase() ?? null
/**
 * Whether a way through a share of this computer and one through an ordinary disk end alike, so that with the same dates it is one
 * file and not a copy. Only for a share whose folder is not known; it may have another name than the share.
 */
const endAlike = (a: Way, b: Way): boolean => {
  const way = (w: Way): string[] => {
    const all = (addressOf(w) ?? w.path.toLowerCase()).split('\\').filter(Boolean)
    return all.slice(w.far && all.length > 3 ? 2 : 1)
  }
  const [p, q] = [way(a), way(b)]
  const [short, long] = p.length < q.length ? [p, q] : [q, p]
  return short.every((n, k) => n === long[long.length - short.length + k])
}
/**
 * One file or two, of two with the same content of which at least one is on a network disk. A disk of another computer and one of
 * this computer never hold one file, unless the marks say that the other computer is this one under another name.
 */
function sameFile(a: Way, b: Way): 'tak' | 'nie' | 'nie wiadomo' {
  const [x, y] = [addressOf(a), addressOf(b)]
  if (a.far && b.far && x !== null && x === y) return 'tak'
  const [p, q] = [placeOf(a), placeOf(b)]
  if (p !== null && p === q) return 'tak'
  if (a.mark && b.mark) {
    if (a.mark !== b.mark) return 'nie'
    if (!vague(a.mark)) return 'tak'
  }
  // Two shares of one server may be one folder or two with the same names in them, and a folder of this computer may be reached through a link: nothing here tells which.
  if ((a.far && b.far) || (p !== null && q !== null)) return 'nie wiadomo'
  const own = (a.at ?? b.at)?.own
  if (own === false) return 'nie'
  return a.mark && b.mark && own && endAlike(a, b) ? 'tak' : 'nie wiadomo'
}

export function createDoubles(d: DoublesDeps): DoublesApi & { busy(): Busy | null; dispose(): void } {
  const watchers = new Set<(p: DoublesProgress | null) => void>()
  let now: DoublesProgress | null = null
  let searching: string | null = null
  /** The number under which files are being read now: `searching`, or another one after a part that failed. */
  let reading: string | null = null
  let parted = 0
  let taking = false
  let stopping = false
  /** The files are being counted under this number, until `given`: null once the person has given the search up. */
  let measuring: string | null = null
  let given = new Promise<null>(() => undefined)
  let giveUp: () => void = () => undefined
  let runs = 0
  let found: DoublesFound | null = null
  let foundAt = 0
  let foundMin = 0
  let sealed = new Map<number, PutItem>()
  /** Those of the found files that lie on a network disk. */
  let far = new Set<number>()

  const tell = (p: DoublesProgress | null): void => {
    now = p
    for (const cb of [...watchers]) cb(p)
  }

  /** Whether a file is one of these places or lies in one. The list is read once for all the files asked about. */
  const inside = (places: readonly string[]): ((path: string) => boolean) => {
    const known = new Set(places.map((p) => p.toLowerCase().replace(/\\$/, '')))
    return (path) => {
      if (!known.size) return false
      const low = path.toLowerCase()
      for (let end = low.length; end > 1; end = low.lastIndexOf('\\', end - 1)) if (known.has(low.slice(0, end))) return true
      return false
    }
  }

  /** `most`: of a part with this file in it, asked anew for every part. Files of several disks go by the one that may have least. */
  function* parts(list: DoubleCandidate[], bytesOf: (c: DoubleCandidate) => number, most: (c: DoubleCandidate) => number = () => PART_BYTES): Generator<DoubleCandidate[]> {
    let part: DoubleCandidate[] = []
    let bytes = 0
    let letters = 0
    let room = Infinity
    for (const c of list) {
      if (part.length && (part.length >= PART || bytes + bytesOf(c) > Math.min(room, most(c)) || letters + c.row.path.length > PART_LETTERS)) {
        yield part
        part = []
        bytes = letters = 0
        room = Infinity
      }
      part.push(c)
      room = Math.min(room, most(c))
      bytes += bytesOf(c)
      letters += c.row.path.length
    }
    if (part.length) yield part
  }

  /**
   * Files with the same content, each once. A network letter may show a folder that another letter or an ordinary disk shows
   * too, and the numbers of files say nothing there: only the address and the mark tell one file from its copy (`sameFile`). The
   * way through an ordinary disk comes first, so it is the one on the list.
   */
  const apart = (same: DoubleCandidate[], { network, letters, marks, seals }: { network: ReadonlySet<string>; letters: readonly NetLetter[]; marks: ReadonlyMap<DoubleCandidate, string>; seals: ReadonlyMap<DoubleCandidate, PutItem> }, unknown: (c: DoubleCandidate, other: string, dated: boolean) => void): Sealed[] => {
    const rank = (c: DoubleCandidate): number => (network.has(c.scanId) ? (marks.has(c) ? 1 : 2) : 0)
    const files: Sealed[] = []
    const names = new Set<string>()
    /** On the network and on the disks of this computer. */
    const places = new Set<string>()
    /** Those kept, by their marks; and the first of each disk and of those without a mark: with thousands of files not every pair is looked at. */
    const marked = new Map<string, Way[]>()
    const first = new Map<string, Way>()
    for (const c of [...same].sort((a, b) => rank(a) - rank(b))) {
      const item = seals.get(c)!
      const mark = marks.get(c)
      const way = wayOf(c.row.path, network.has(c.scanId), letters, mark)
      const here = [way.far ? addressOf(way) : null, placeOf(way)].filter((x) => x !== null)
      const met = here.some((x) => places.has(x))
      for (const x of here) places.add(x)
      if (way.far) {
        if (met) continue
        const near = [...((mark && marked.get(mark)) || []), ...[...first].flatMap(([key, w]) => (!mark || key.endsWith('niemy') ? [w] : []))]
        const said = near.map((other) => ({ other, is: sameFile(way, other) }))
        if (said.some((s) => s.is === 'tak')) continue
        const doubt = said.find((s) => s.is === 'nie wiadomo')
        if (doubt) {
          unknown(c, doubt.other.path, !!mark && !!doubt.other.mark)
          continue
        }
      } else {
        // A second name given to a file after the scan: the same file, not a double. A disk without numbers of files (exFAT) has no second names.
        const name = item.record || item.seq ? `${c.row.path.slice(0, 2)} ${item.record} ${item.seq}`.toLowerCase() : c.row.path.toLowerCase()
        if (names.has(name)) continue
        names.add(name)
      }
      if (mark) marked.set(mark, [...(marked.get(mark) ?? []), way])
      const key = `${way.far ? c.row.path[0] : ''} ${mark ? '' : 'niemy'}`
      if (!first.has(key)) first.set(key, way)
      files.push({ c, item })
    }
    return files
  }

  /** The digests of whole files read since the program started. A file with another seal is another file, so it is read again. */
  const read = new Map<string, { seal: string; digest: string }>()
  const sealOf = (i: PutItem): string => `${i.record} ${i.seq} ${i.bytes} ${i.stamp}`
  const remember = (path: string, seal: string, digest: string): void => {
    read.delete(path)
    read.set(path, { seal, digest })
    if (read.size > REMEMBERED) read.delete(read.keys().next().value!)
  }

  /** `network`: those of the scans that are of network disks. */
  const search = async (runId: string, scanIds: string[], minBytes: number, network: ReadonlySet<string>): Promise<{ groups: { size: number; files: Sealed[] }[]; compared: number; left: LeftOut; unread: { path: string; error: string }[]; unfinished: number; whole: boolean }> => {
    const goOn = (): void => {
      if (stopping) throw new Stopped()
    }
    tell({ phase: 'lista', done: 0, total: 0 })
    const programs = await d.programs()
    const letters = network.size ? (netLetters(await d.link.agent('volumes')) ?? []) : []
    goOn()
    const { files: all, left } = await d.engine.doubles(scanIds, minBytes, programs)
    goOn()
    const unread: { path: string; error: string }[] = []
    const marks = new Map<DoubleCandidate, string>()
    const seals = new Map<DoubleCandidate, PutItem>()
    let why = ''

    /** Asks part after part. A part that failed takes only its own files; after some in a row nobody is asked any more. */
    const each = async <T>(list: Iterable<DoubleCandidate[]>, ask: (part: DoubleCandidate[]) => Promise<T[] | string>, use: (part: DoubleCandidate[], items: T[]) => void): Promise<void> => {
      let failed = 0
      for (const part of list) {
        if (stopping) return
        const items = failed < GIVE_UP ? await ask(part) : why
        if (typeof items !== 'string') {
          failed = 0
          use(part, items)
        } else if (!stopping) {
          failed++
          why = items
          for (const c of part) unread.push({ path: c.row.path, error: items })
        }
      }
    }

    const digestOf = new Map<DoubleCandidate, string>()
    /** Files grouped by length and digest, those that give back the most first; a group of one is dropped. */
    const alike = async (list: DoubleCandidate[], phase: 'poczatek' | 'tresc'): Promise<DoubleCandidate[][]> => {
      const whole = phase === 'tresc'
      const bytesOf = (c: DoubleCandidate): number => (whole ? c.row.size : Math.min(c.row.size, 2 * END))
      const known = (c: DoubleCandidate): string | undefined => {
        const r = whole && !network.has(c.scanId) ? read.get(c.row.path) : undefined
        return r && r.seal === sealOf(seals.get(c)!) ? r.digest : undefined
      }
      digestOf.clear()
      const asked = list.filter((c) => {
        const digest = known(c)
        if (digest) digestOf.set(c, `${c.row.size} ${digest}`)
        return !digest
      })
      const total = asked.reduce((s, c) => s + bytesOf(c), 0)
      let done = 0
      let inPart = 0
      /** Of every disk, by its letter: what a quick one reads in a moment would keep a slow one busy for minutes. */
      const most = new Map<string, number>()
      const mostOf = (letter: string): number => most.get(letter) ?? PART_BYTES
      const off = d.link.onEvent((e) => {
        if (e.type !== 'digest.progress' || e.runId !== reading) return
        inPart = Math.max(inPart, Number(e.bytes) || 0)
        tell({ phase, done: Math.min(total, done + inPart), total })
      })
      const ask = async (part: DoubleCandidate[]): Promise<Digest[] | string> => {
        inPart = 0
        tell({ phase, done, total })
        const bytes = part.reduce((s, c) => s + bytesOf(c), 0)
        const since = performance.now()
        const r = await d.link.agent('files.digest', { runId: reading!, paths: part.map((c) => c.row.path), whole }, waitFor(bytes))
        const took = performance.now() - since
        const its = new Map<string, number>()
        for (const c of part) its.set(letterOf(c.row.path), (its.get(letterOf(c.row.path)) ?? 0) + bytesOf(c))
        for (const [letter, own] of its) {
          const had = mostOf(letter)
          if (!r.ok || took > SLOW_MS) most.set(letter, Math.max(PART_BYTES, had / 2))
          // A part with little of this disk in it says nothing about a larger one.
          else if (took < QUICK_MS && own > had / 2) most.set(letter, Math.min(MOST_BYTES, had * 2))
        }
        done += bytes
        if (r.ok && Array.isArray(r.items)) return r.items as Digest[]
        if (!stopping) {
          // It may still be at it, and the next part would wait behind. The number is spent with that.
          void d.link.agent('files.digest.stop', { runId: reading! })
          reading = `${runId}-${++parted}`
        }
        return r.error ?? 'Program pomocniczy nie odczytał plików.'
      }
      try {
        await each(parts(asked, bytesOf, (c) => mostOf(letterOf(c.row.path))), ask, (part, answer) => {
          const items = new Map(answer.map((i) => [i.path, i]))
          for (const c of part) {
            const i = items.get(c.row.path)
            if (!i?.digest) unread.push({ path: c.row.path, error: i?.error ?? 'Nie udało się odczytać.' })
            // Another length than in the scan: another file by now.
            else if (i.size !== c.row.size) unread.push({ path: c.row.path, error: 'Zmienił się od skanu.' })
            else {
              if (i.mark) marks.set(c, i.mark)
              else marks.delete(c)
              digestOf.set(c, `${i.size} ${i.digest}`)
              const seal = whole && !network.has(c.scanId) ? seals.get(c)! : null
              if (seal && (seal.record || seal.seq)) remember(c.row.path, sealOf(seal), i.digest)
            }
          }
        })
      } finally {
        off()
      }
      const groups = new Map<string, DoubleCandidate[]>()
      for (const c of list) {
        const key = digestOf.get(c)
        const g = key && groups.get(key)
        if (g) g.push(c)
        else if (key) groups.set(key, [c])
      }
      return [...groups.values()].filter((g) => g.length > 1).sort((a, b) => (b.length - 1) * b[0]!.row.size - (a.length - 1) * a[0]!.row.size)
    }

    const maybe = (await alike(all, 'poczatek')).flat()
    goOn()
    let checked = 0
    tell({ phase: 'sprawdzanie', done: 0, total: maybe.length })
    const measure = async (part: DoubleCandidate[]): Promise<Measured[] | string> => {
      measuring = randomBytes(16).toString('hex')
      const r = await Promise.race([d.link.agent('files.measure', { paths: part.map((c) => c.row.path), measureId: measuring }, 20 * 60_000), given])
      if (!r) return STOPPED
      measuring = null
      tell({ phase: 'sprawdzanie', done: (checked += part.length), total: maybe.length })
      return r.ok && Array.isArray(r.items) ? (r.items as Measured[]) : (r.error ?? 'Pomocnik nie sprawdził plików.')
    }
    await each(parts(maybe, () => 0), measure, (part, answer) => {
      const items = new Map(answer.map((i) => [i.path, i]))
      for (const c of part) {
        const i = items.get(c.row.path)
        if (!i || i.error || !i.stamp) unread.push({ path: c.row.path, error: i?.error ?? 'Nie udało się sprawdzić.' })
        else seals.set(c, { path: i.path, record: i.record, seq: i.seq, bytes: i.bytes, files: i.files, stamp: i.stamp })
      }
    })
    goOn()
    if (why && unread.length >= all.length) throw new Error(why)
    const ready = maybe.filter((c) => seals.has(c))
    const before = unread.length
    const same = await alike(ready, 'tresc')
    const unfinished = ready.length - digestOf.size - (unread.length - before)
    const groups = same
      .map((g) => ({
        size: g[0]!.row.size,
        files: apart(g, { network, letters, marks, seals }, (c, other, dated) => unread.push({ path: c.row.path, error: `Nie wiadomo, czy to nie ten sam plik co ${other}. ${dated ? 'Mają te same daty, a ich dysk nie podaje niczego, co by je rozróżniło.' : 'Dysk nie podaje, kiedy plik ostatnio się zmienił.'}` }))
      }))
      .filter((g) => g.files.length > 1)
    if (stopping && !groups.length) throw new Stopped()
    if (why && unread.length >= all.length) throw new Error(why)
    return { groups, compared: all.length - unread.length - unfinished, left, unread, unfinished, whole: programs.whole }
  }

  const find = async ({ scanIds, minBytes }: { scanIds: string[]; minBytes: number }): Promise<Outcome<DoublesFound>> => {
    if (searching || taking) return { ok: false, code: 'zajete', error: taking ? 'Trwa przenoszenie duplikatów. Poczekaj, aż się skończy.' : 'Szukanie duplikatów już trwa.' }
    const run = ++runs
    searching = reading = `${run}-${Date.now()}`
    stopping = false
    given = new Promise((r) => (giveUp = () => r(null)))
    const since = Date.now()
    try {
      const scans = (await d.engine.list()).filter((s) => scanIds.includes(s.id))
      const network = new Set(scans.flatMap((s) => (s.volume.kind === 'network' ? [s.id] : [])))
      const r = await search(searching, scans.map((s) => s.id), minBytes, network)
      if (r.unfinished && found && !found.unfinished && foundMin === minBytes && found.scans.map((s) => s.id).join() === scans.map((s) => s.id).join()) throw new Stopped()
      const seals = new Map<number, PutItem>()
      const onNetwork = new Set<number>()
      let id = 0
      const groups = r.groups
        .map((g): DoubleGroup => ({
          id: 0,
          size: g.size,
          files: g.files.map(({ c, item }): DoubleFile => {
            seals.set(++id, item)
            if (network.has(c.scanId)) onNetwork.add(id)
            return { id, scanId: c.scanId, node: c.row.id, path: c.row.path, alloc: c.row.alloc, mtime: c.row.mtime, ctime: c.ctime, kind: c.row.kind, keep: c.row.keep, byHand: c.byHand, shared: c.row.otherNames > 0, away: false }
          })
        }))
        .sort((a, b) => gainOf(b) - gainOf(a))
        .map((g, k) => ({ ...g, id: k + 1 }))
      sealed = seals
      far = onNetwork
      foundAt = since
      foundMin = minBytes
      found = { run, groups, compared: r.compared, left: r.left, unread: r.unread.slice(0, UNREAD_SHOWN), unreadTotal: r.unread.length, ...(r.unfinished && { unfinished: r.unfinished }), programsKnown: r.whole, scans: scans.map((s) => ({ id: s.id, path: s.volume.path, finishedAt: s.finishedAt })) }
      return { ok: true, value: found }
    } catch (e) {
      if (e instanceof Stopped) return { ok: false, code: STOPPED, error: 'Szukanie przerwane.' }
      d.log('error', 'szukanie duplikatów nie udało się', e)
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    } finally {
      searching = reading = measuring = null
      tell(null)
    }
  }
  const current = (): DoublesFound | null => {
    if (!found) return null
    const gone = inside(d.away().filter((a) => a.movedAt >= foundAt).map((a) => a.path))
    const kept = inside(d.keep())
    return { ...found, groups: found.groups.map((g) => ({ ...g, files: g.files.map((f) => ({ ...f, away: gone(f.path), keep: kept(f.path) })) })) }
  }

  /**
   * Those of the files that are there now exactly as they were when they were read. `unknown`: about these nobody answered, with the
   * reason; after some failures in a row nobody is asked any more.
   */
  const unchanged = async (files: DoubleFile[]): Promise<{ same: Set<number>; unknown: Map<number, Pick<PutResult, 'code' | 'error'>> }> => {
    const same = new Set<number>()
    const unknown = new Map<number, Pick<PutResult, 'code' | 'error'>>()
    let failed = 0
    let bad: Pick<PutResult, 'code' | 'error'> = {}
    for (let at = 0; at < files.length; at += PART) {
      const part = files.slice(at, at + PART)
      tell({ phase: 'zostaja', done: at, total: files.length })
      const r = failed < GIVE_UP ? await d.link.agent('files.measure', { paths: part.map((f) => f.path) }, 20 * 60_000) : null
      if (r?.ok && Array.isArray(r.items)) {
        failed = 0
        const items = new Map((r.items as Measured[]).map((i) => [i.path, i]))
        for (const f of part) if (items.get(f.path)?.stamp === sealed.get(f.id)!.stamp) same.add(f.id)
      } else {
        failed++
        if (r) bad = { ...(r.code && { code: r.code }), error: r.error ?? 'Pomocnik nie sprawdził plików.' }
        for (const f of part) unknown.set(f.id, bad)
      }
    }
    if (files.length) tell({ phase: 'zostaja', done: files.length, total: files.length })
    return { same, unknown }
  }

  /** Of each group the files that stay and surely are not one of those that go, asked of the disks themselves just before the move. */
  const others = async <T extends { go: DoubleFile[]; stay: DoubleFile[] }>(groups: T[], aside: (g: T, why: string) => void): Promise<T[]> => {
    const asked = groups.filter((g) => [...g.go, ...g.stay].some((f) => far.has(f.id))).flatMap((g) => [...g.go, ...g.stay])
    const now = new Map<string, Digest>()
    const letters = asked.length ? (netLetters(await d.link.agent('volumes')) ?? []) : []
    for (let at = 0; at < asked.length; at += PART) {
      const part = asked.slice(at, at + PART)
      const r = await d.link.agent('files.digest', { runId: `przeniesienie-${Date.now()}`, paths: part.map((f) => f.path), whole: false }, waitFor(part.length * 2 * END))
      const items = r.ok && Array.isArray(r.items) ? (r.items as Digest[]) : part.map((f): Digest => ({ path: f.path, error: r.error ?? 'Program pomocniczy nie odczytał pliku.' }))
      for (const i of items) now.set(i.path, i)
    }
    const is = (f: DoubleFile, stays: DoubleFile): ReturnType<typeof sameFile> => {
      if (!far.has(f.id) && !far.has(stays.id)) return 'nie'
      const [a, b] = [now.get(f.path), now.get(stays.path)]
      return !a?.digest || !b?.digest ? 'nie wiadomo' : sameFile(wayOf(f.path, far.has(f.id), letters, a.mark), wayOf(stays.path, far.has(stays.id), letters, b.mark))
    }
    return groups.flatMap((g) => {
      const stay = g.stay.filter((s) => g.go.every((f) => is(f, s) === 'nie'))
      if (stay.length) return [{ ...g, stay }]
      const s = g.stay[0]!
      const f = g.go.find((x) => is(x, s) !== 'nie')!
      const bad = [f, s].map((x) => now.get(x.path)).find((i) => i?.error)
      aside(g, bad ? `${bad.path}: ${bad.error}` : is(f, s) === 'tak' ? `${f.path} i ${s.path} to ten sam plik, widziany dwiema drogami.` : `Nie wiadomo, czy ${f.path} i ${s.path} to nie ten sam plik.`)
      return []
    })
  }

  const take = async (run: number, ids: number[], forGood: boolean, bin: BinSteps): Promise<Outcome<DoublesTaken>> => {
    const no = forGood ? d.noErase(ids.length) : null
    if (no) return no
    const now = current()
    if (!now || now.run !== run || searching) return { ok: false, code: 'zmienione', error: 'To wynik starszego szukania. Poszukaj jeszcze raz.' }
    const want = new Set(ids)
    let groups = now.groups.map((g) => ({ go: g.files.filter((f) => want.has(f.id)), stay: g.files.filter((f) => !want.has(f.id) && !f.away) })).filter((g) => g.go.length)
    if (groups.reduce((s, g) => s + g.go.length, 0) !== want.size || !want.size) return { ok: false, code: 'argument', error: 'Nie ma takiego pliku w wyniku szukania.' }
    if (groups.some((g) => !g.stay.length)) return { ok: false, code: 'odmowa', error: 'Z każdej grupy musi zostać co najmniej jeden plik. Nic nie zostało przeniesione.' }
    /** Each group stands for itself: what is wrong with one keeps only its own copies where they are. */
    const left: PutResult[] = []
    /** What to say when nothing at all can go. */
    let nothing: Fail | null = null
    const aside = (files: DoubleFile[], code: string, error: string, said = `${error} Nic nie zostało przeniesione. Poszukaj jeszcze raz.`): void => {
      left.push(...files.map((f) => ({ path: f.path, code, error })))
      nothing ??= { ok: false, code, error: said }
    }
    for (const f of groups.flatMap((g) => g.go)) if (f.keep) aside([f], 'odmowa', 'Oznaczony „nie ruszać”.', `${f.path} jest oznaczony „nie ruszać”. Nic nie zostało przeniesione.`)
    groups = groups.map((g) => ({ ...g, go: g.go.filter((f) => !f.keep) })).filter((g) => g.go.length)
    // The one that stays has to be there now, exactly as it was when it was read.
    const before = await unchanged(groups.flatMap((g) => g.stay))
    groups = groups.flatMap((g) => {
      const stay = g.stay.filter((f) => before.same.has(f.id))
      if (stay.length) return [{ ...g, stay }]
      const bad = g.stay.find((f) => before.unknown.has(f.id))
      const why = bad && before.unknown.get(bad.id)!
      if (why) {
        const said = `Nie udało się sprawdzić pliku, który miał zostać: ${bad.path}. ${why.error}`
        aside(g.go, why.code ?? 'blad', said, `${said} Nic nie zostało przeniesione.`)
      }
      else aside(g.go, 'zmienione', `Plik, który miał zostać, zmienił się albo zniknął: ${g.stay[0]!.path}.`)
      return []
    })
    const kept = await others(groups, (g, why) => aside(g.go, 'odmowa', why))
    tell(null)
    if (!kept.length) return nothing!
    const put = await bin.put(kept.flatMap((g) => g.go.map((f) => sealed.get(f.id)!)), 'Duplikat')
    if (!put.ok) return put
    // Moving many files takes minutes, and nothing holds the one that stays.
    const moved = new Set(put.value.filter((r) => r.id && !r.error).map((r) => r.path))
    const touched = kept.map((g) => ({ stay: g.stay, gone: g.go.filter((f) => moved.has(f.path)) })).filter((g) => g.gone.length)
    const after = await unchanged(touched.flatMap((g) => g.stay))
    tell(null)
    const lost = touched
      .filter((g) => !g.stay.some((f) => after.same.has(f.id)))
      .flatMap((g) => g.gone.map((f) => ({ path: f.path, why: !g.stay.some((s) => after.unknown.has(s.id)) ? `Plik, który miał zostać, zmienił się albo zniknął: ${g.stay[0]!.path}` : `Nie udało się sprawdzić, czy został: ${g.stay[0]!.path}` })))
    const done: DoublesTaken = { results: [...put.value, ...left], lost, removed: null, notRemoved: null }
    if (!forGood) return { ok: true, value: done }
    // A copy that may be the only one now stays in the quarantine, whatever the button said.
    const only = new Set(lost.map((l) => l.path))
    const r = await bin.eraseMoved(put.value.filter((p) => !only.has(p.path)))
    const astray = new Map(r.ok ? [] : nowhereOf(r).map((p) => [p.path, p]))
    // Not asked about with the others, so each has to say why it lies there.
    const held = new Map((r.held ?? []).map(({ id, path, error }) => [id, { id, path, code: LEFT, error }]))
    if (!r.ok) return { ok: true, value: { ...done, results: done.results.map((p) => (p.id && (astray.get(p.path) ?? held.get(p.id))) || p), notRemoved: r.error, ...(r.code && { code: r.code }), ...(r.unsure && { unsure: true }), ...(r.waiting && { waiting: r.waiting }) } }
    const lies = new Map(r.value.refused.flatMap((p) => (p.id ? [[p.id, p] as const] : [])))
    return { ok: true, value: { ...done, results: done.results.map((p) => (p.id && lies.get(p.id)) || p), removed: r.value.removed } }
  }

  const stop = async (): Promise<void> => {
    if (!searching) return
    stopping = true
    // A disk that is silent is not waited for.
    giveUp()
    if (measuring) void d.link.service('files.measureStop', { measureId: measuring })
    await d.link.agent('files.digest.stop', { runId: reading ?? searching })
  }

  return {
    find,
    stop,
    progress: async () => now,
    onProgress: (cb) => {
      watchers.add(cb)
      return () => void watchers.delete(cb)
    },
    last: async () => current(),
    take: async (run, ids, forGood) => {
      if (taking) return { ok: false, code: 'zajete', error: 'Poprzednie przenoszenie jeszcze trwa.' }
      taking = true
      try {
        return await d.together((bin) => take(run, ids, forGood, bin))
      } finally {
        taking = false
      }
    },
    busy: () => (searching ? { what: 'Trwa szukanie duplikatów.', loss: 'Trzeba będzie zacząć je od nowa.' } : null),
    dispose: () => void (stopping = true)
  }
}
