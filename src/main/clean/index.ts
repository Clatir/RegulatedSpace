/**
 * `window.rs.clean` (D32–D37): the catalog over the newest scans, the owners open right now, the same places measured on
 * the disk before the question, and the cleaning held to exactly those numbers.
 */
import type { Outcome, Settings } from '@shared/api'
import { LEFT, nowhereOf, STOPPED, UNKNOWN } from '@shared/bin'
import { CATALOG, categoryOf, ownersOf, programName } from '@shared/catalog'
import type { CleanCategory, Places } from '@shared/catalog/types'
import { whereOf, type CleanApi, type CleanDone, type CleanReady, type CleanRow, type CleanStep, type Closed, type LeftWhy, type RunningApp } from '@shared/clean'
import { counted } from '@shared/format'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import { onNetwork } from '@shared/net'
import type { PutItem, PutResult } from '@shared/quarantine'
import type { Busy } from '../features'
import { someOf, type Bin, type BinSteps } from '../quarantine'
import type { CleanItem } from '../../scan/catalog'
import type { CleanDisk, RemoteEngine } from '../scan/engine'
import { disksNow, type DisksNow, disksOf, isCounted, needScan, withoutBin, withoutScan } from './disks'
import { createMeter, type Measured, nameOf, type Together } from './meter'

const DAY = 24 * 60 * 60_000
/** How long a tool of Windows is waited for; then it works on by itself. The rest of the time is for the consent. */
const TOOL_SECONDS = 30 * 60
const TOOL_MS = (TOOL_SECONDS + 30 * 60) * 1000
const DROPPED = 50
/** For a bin with tens of thousands of things on an old disk. */
const BIN_MS = 120_000
/** The longest reason of a move the service takes. */
const REASON = 1000
/** The code of what only an administrator may move. */
const ADMIN = 'uprawnienia'
/** A window that asks about an unsaved file keeps its program open for a while. */
const CLOSING = { times: 8, every: 500 }

const BY_WINDOWS = 'Ile się zwolni, wiadomo dopiero po sprzątaniu: część tych plików to te same pliki, których używa Windows.'
const NO_ACCOUNT = 'Nie udało się ustalić, który Kosz należy do Twojego konta.'
const NO_DISKS = 'Nie udało się sprawdzić, które dyski są teraz w komputerze.'
const STOP = 'Przerwano, zanim przyszła na to kolej.'
/** What Windows removes does not come back, so the list „nie ruszać” has to be whole; the quarantine says the same. */
const UNSURE: Record<NonNullable<Settings['problem']>, string> = {
  damaged: 'Plik ustawień był uszkodzony i lista „nie ruszać” może być niepełna. Sprawdź ją w ustawieniach i uruchom program ponownie. Do tego czasu działa tylko kwarantanna.',
  unreadable: 'Nie udało się odczytać listy „nie ruszać”, więc nic nie zostało usunięte. Uruchom program ponownie.'
}
/** Windows removes these whole, so one thing to be left alone in them stops the rest. */
const HELD: Record<LeftWhy, string> = {
  'nie ruszać': 'jest tam coś oznaczonego „nie ruszać”',
  chmura: 'są tam pliki z chmury',
  kod: 'jest tam folder z kodem',
  przenoszenie: 'jest tam kopia z niedokończonego przenoszenia na inny dysk',
  kwarantanna: 'jest tam kwarantanna tego programu',
  nieodczytane: 'części nie udało się odczytać, więc nie wiadomo, co by zniknęło',
  dowiązanie: 'to dowiązanie do innego miejsca'
}

/** What closing the program in the middle of it means. */
const LOSS: Record<Exclude<CleanStep['what'], 'sprawdzanie'>, string> = {
  przeniesienie: 'To, co już zostało sprzątnięte, zostanie sprzątnięte. Reszta zostanie na swoim miejscu.',
  pozwolenie: 'Okno zgody Windowsa zostanie otwarte. To, co już trafiło do kwarantanny, zostanie w niej, a reszta się nie ruszy.',
  zgoda: 'Okno zgody Windowsa zostanie otwarte. Jeśli się zgodzisz, pliki znikną na stałe, ale wyniku już nie zobaczysz. Jeśli nie, zostaną w kwarantannie.',
  windows: 'Po Twojej zgodzie Windows sprząta do końca sam, także bez tego programu, ale wyniku już nie zobaczysz. Okno zgody, jeśli jest otwarte, zostanie.'
}

export interface CleanDeps {
  link: {
    agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>
    service(cmd: string, args?: CommandArgs): Promise<HelperReply>
    consent(ticketId: string, summary: string, ms?: number): Promise<HelperReply>
  }
  engine: Pick<RemoteEngine, 'clean' | 'list' | 'crowdCategories'>
  /** The one way into the quarantine and through it, with its questions for a consent and its „nie ruszać”. */
  together: Bin['together']
  noErase: Bin['noErase']
  settings(): Pick<Settings, 'keep' | 'problem'>
  onStop(cb: () => void): void
  /** Windows has removed these for good: a scan from before still has them, and its rows say so. */
  removed(paths: string[]): Promise<void>
  places: Omit<Places, 'sid'>
  now(): number
  wait?(ms: number): Promise<void>
  /** The computer does not fall asleep while this goes on. */
  awake<T>(work: () => Promise<T>): Promise<T>
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

/** `set`: the files that go together or not at all. */
interface Item extends PutItem {
  pattern: number
  set: string
}

/** What was measured for the question; the cleaning takes this and nothing else. */
interface Prepared {
  category: CleanCategory
  ready: CleanReady
  items: Item[]
  /** Where a tool of Windows is to work, and when those disks were scanned. */
  at: { letter: string; seenAt: number }[]
}

/** What became of each thing that was to go, by its path. */
interface Moving {
  category: CleanCategory
  items: Item[]
  went: Map<string, PutResult>
  skipped: string | null
  why?: CleanDone['why']
}

const low = (s: string): string => s.toLowerCase()
const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()
const names = (apps: readonly RunningApp[]): string => [...new Set(apps.map((a) => programName(a.name)))].join(', ')
const mainFile = (path: string): string => path.replace(/(?<=[^\\])(-(wal|shm|journal))+$/i, '')
const within = (path: string, top: string): boolean => `${low(path)}\\`.startsWith(`${low(top).replace(/\\$/, '')}\\`)
const together = (name: string): string => `Zostaje razem z plikiem „${name}”, bo to jedna baza danych.`
/** Of the other parts of a database, when of one nobody knows where it is: they are not carried to and fro on a guess. */
const unknownMate = (name: string): string => `nie wiadomo, gdzie jest plik „${name}” z tej samej bazy danych`

export function createClean(d: CleanDeps): CleanApi & { busy(): Busy | null } {
  const wait = d.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)))
  let working = false
  /** „Przerwij” of this whole cleaning: the quarantine forgets it between two categories. */
  let stopped = false
  d.onStop(() => (stopped = true))
  /** The user's account, told by the agent beside the open programs; null = nie wiadomo. */
  let sid: string | null = null
  let prepared: Prepared[] | null = null
  let round = 0
  const meter = createMeter(d.link)
  let step: CleanStep | null = null
  const listeners = new Set<(s: CleanStep | null) => void>()
  const tell = (s: CleanStep | null): void => {
    step = s
    for (const cb of [...listeners]) cb(s)
  }

  const disks = async (): Promise<DisksNow | null> => disksNow(await d.engine.list(), await d.link.agent('volumes'))
  const scanned = (scans: string[], days: number, only?: string[]): Promise<CleanDisk[]> => d.engine.clean(scans, { ...d.places, sid }, d.now(), days, only)

  /** Who of the owners is open; null = the agent did not say. */
  const open = async (categories: readonly CleanCategory[]): Promise<RunningApp[] | null> => {
    const wanted = [...new Set(categories.flatMap((c) => c.owner))]
    if (!wanted.length) return []
    const r = await d.link.agent('app.list', { names: wanted })
    if (r.ok && typeof r.account === 'string') sid = r.account
    return r.ok && Array.isArray(r.apps) ? (r.apps as RunningApp[]) : null
  }
  const ofCategory = (c: CleanCategory, apps: RunningApp[] | null): RunningApp[] | null => {
    if (!c.owner.length) return []
    return apps && apps.filter((a) => c.owner.some((o) => sameName(o, a.name)))
  }
  /** Each program holds only its own places: an open Edge says nothing about the files of Chrome. */
  const isHeld = (c: CleanCategory, pattern: number, apps: RunningApp[] | null): boolean => {
    const owners = ownersOf(c, c.places[pattern]!)
    return owners.length > 0 && (apps === null || apps.some((a) => owners.some((o) => sameName(o, a.name))))
  }
  const heldWords = (apps: RunningApp[] | null): string => (apps ? `otwarty jest program: ${names(apps)}.` : 'nie udało się sprawdzić, czy program jest otwarty.')

  const list: CleanApi['list'] = async (days) => {
    const [apps, now] = [await open(CATALOG), await disks()]
    const found = now ? await scanned(now.scans, days) : []
    const gaps = [...(apps ? [] : ['Nie udało się sprawdzić, które programy są otwarte, dlatego ich pliki zostaną pominięte.']), ...(now ? now.gaps : [NO_DISKS])]
    const rows = CATALOG.map((category): CleanRow => {
      const mine = found.flatMap((x) => x.found.filter((f) => f.id === category.id))
      const sum = (pick: (f: (typeof mine)[number]) => number): number => mine.reduce((a, f) => a + pick(f), 0)
      const heldSum = (key: 'alloc' | 'files' | 'count'): number => sum((f) => f.by.reduce((a, b, i) => a + (isHeld(category, i, apps) ? b[key] : 0), 0))
      const needed = disksOf(category, { ...d.places, sid }, now ?? { here: [], network: [] })
      const missing = needed.filter((x) => !found.some((f) => `${f.letter}:` === x))
      const left = mine.flatMap((f) => f.left)
      const nothing = sum((f) => f.count) === 0
      const why = ((): string | null => {
        if (!now) return NO_DISKS
        if (missing.length && (nothing || missing.length === needed.length)) return needScan(missing)
        if (category.how === 'component-cleanup') return BY_WINDOWS
        if (category.how === 'recycle-bin' && !sid) return NO_ACCOUNT
        const unread = left.find((l) => l.why === 'nieodczytane')
        return nothing && unread ? `Skan nie odczytał tego miejsca: ${unread.path}` : null
      })()
      return {
        category,
        bytes: why ? null : sum((f) => f.alloc),
        files: sum((f) => f.files),
        places: sum((f) => f.count),
        held: { bytes: heldSum('alloc'), files: heldSum('files'), places: heldSum('count') },
        disks: needed.filter((x) => !missing.includes(x)),
        partial: why ? null : [missing.length && withoutScan(missing), category.how === 'recycle-bin' && now?.network.length && withoutBin(now.network)].filter(Boolean).join(' ') || null,
        tooNew: sum((f) => f.tooNew),
        date: mine.length && mine.every((f) => f.date === 'otwarcie') ? 'otwarcie' : 'zmiana',
        special: sum((f) => f.special),
        left,
        leftCount: sum((f) => f.leftCount),
        why,
        running: ofCategory(category, apps)
      }
    })
    // A zero is from somewhere too: only a disk that no row with a number names says nothing about the numbers.
    const named = new Set(rows.flatMap((r) => (r.bytes === null ? [] : r.disks)))
    const giving = found.filter((x) => named.has(`${x.letter}:`))
    return { ok: true, value: { rows, scannedAt: (giving.length ? giving : found).map((x) => x.at), gaps } }
  }

  // ------------------------------------------------------------ before the question

  /** The folder on a disk that Windows removes whole. */
  const placeOf = (c: CleanCategory): string => (c.how === 'windows-old' ? 'Windows.old' : `$Recycle.Bin\\${sid}`)
  const nothingOf = (id: string): CleanReady => ({ id, bytes: 0, files: 0, places: 0, disks: [], where: [], items: [], dropped: [], droppedCount: 0, waiting: null, special: 0, skipped: null })

  /**
   * The paths to measure, those of one database together: also of a part the scan did not see, for it may have been born since.
   * A folder is a thing of its own, and beside a file in the folder of Windows itself the helper looks at nothing else.
   */
  const setsOf = (named: readonly CleanItem[]): Together[] => {
    const sets = new Map<string, Together>()
    for (const i of named) {
      const alone = i.dir || sameName(i.path.slice(0, i.path.lastIndexOf('\\')), d.places.WINDIR)
      const main = alone ? i.path : mainFile(i.path)
      const id = i.dir ? `${low(main)}\\` : low(main)
      const set = sets.get(id) ?? { id, asked: new Set<string>(), pattern: i.pattern, main: alone ? null : main, paths: [] }
      set.paths.push(i.path)
      set.asked.add(i.path)
      sets.set(id, set)
    }
    for (const s of sets.values()) if (s.main && !s.paths.some((p) => sameName(p, s.main!))) s.paths.unshift(s.main)
    return [...sets.values()]
  }

  /** What of a category is to be measured, and what of it stays without that. */
  interface Plan {
    category: CleanCategory
    ready: CleanReady
    named: CleanItem[]
    sets: Together[]
  }
  const dropFrom = (ready: CleanReady, path: string, why: string): void => {
    ready.droppedCount++
    if (ready.dropped.length < DROPPED) ready.dropped.push({ path, why })
  }

  const planOf = (c: CleanCategory, found: CleanDisk[], apps: RunningApp[] | null, only: string[] | undefined): Plan => {
    const ready = nothingOf(c.id)
    let named = found.flatMap((x) => x.found.flatMap((f) => (f.id === c.id ? f.items : [])))
    if (only) {
      const there = new Set(named.map((i) => i.path))
      for (const path of only) if (!there.has(path)) dropFrom(ready, path, 'Nie ma tego na liście, bo zmienił się skan albo wybrany wiek.')
      const wanted = new Set(only)
      named = named.filter((i) => wanted.has(i.path))
    }
    if (named.some((i) => isHeld(c, i.pattern, apps))) {
      ready.waiting = heldWords(ofCategory(c, apps))
      named = named.filter((i) => !isHeld(c, i.pattern, apps))
    }
    return { category: c, ready, named, sets: setsOf(named) }
  }

  /** The places as they are on the disk at this moment: a scan may be a hundred days old. */
  const onDisk = ({ category: c, ready, named, sets }: Plan, { measured, lost }: Awaited<ReturnType<typeof meter.run>>, days: number, network: readonly string[]): Prepared => {
    const items: Item[] = []
    const drop = (path: string, why: string): void => dropFrom(ready, path, why)
    const age = c.pick ? days : c.minAgeDays
    const keep = d.settings().keep
    const whyStays = (path: string, m: Measured | undefined): string | null => {
      if (keep.some((k) => within(path, k) || within(k, path))) return 'Oznaczone „nie ruszać”.'
      if (!m || m.error) return m?.error ?? (lost.get(path) || 'Nie udało się zmierzyć.')
      if (age > 0 && !(typeof m.newest === 'number' && m.newest > 0)) return 'Nie wiadomo, kiedy coś się tam ostatnio zmieniło.'
      return age > 0 && m.newest! > d.now() - age * DAY ? `Zmienione w ostatnich ${counted(age, 'dniu', 'dniach', 'dniach')}.` : null
    }
    if (sets.length && sets.every((s) => s.paths.every((p) => lost.has(p)))) return { category: c, items: [], at: [], ready: { ...nothingOf(c.id), skipped: `Nie udało się zmierzyć tych miejsc na dysku. ${[...lost.values()][0]}`.trim() } }
    for (const { id, asked, pattern, main, unsure, paths: parts } of sets) {
      // What is no longer there does not stay either. A folder with the name of a database is not one.
      const now = parts.map((path) => ({ path, m: measured.get(path) })).filter(({ m }) => m?.code !== 'brak')
      const folder = (x: (typeof now)[number]): boolean => x.m?.dir === true && main !== null
      for (const x of now) if (folder(x) && asked.has(x.path)) drop(x.path, 'Teraz jest tu folder, a skan widział plik.')
      const there = now.filter((x) => !folder(x))
      // The rest of a set goes only with a file that was asked about.
      if (!there.some((x) => asked.has(x.path))) continue
      const why = there.map(({ path, m }) => whyStays(path, m))
      const bad = why.findIndex((w) => w !== null)
      there.forEach(({ path, m }, k) => {
        if (bad >= 0) drop(path, why[k] ?? together(nameOf(there[bad]!.path)))
        else if (unsure !== undefined) drop(path, `Nie udało się sprawdzić, czy obok nie leży reszta tej samej bazy danych. ${unsure}`.trim())
        else items.push({ path, record: m!.record, seq: m!.seq, bytes: m!.bytes, files: m!.files, ...(m!.stamp && { stamp: m!.stamp }), pattern, set: id })
      })
    }
    ready.places = items.length
    ready.where = whereOf(items)
    ready.files = items.reduce((a, i) => a + i.files, 0)
    ready.bytes = items.reduce((a, i) => a + i.bytes, 0)
    ready.disks = [...new Set(items.map((i) => i.path.slice(0, 2)))].sort()
    const net = items.filter((i) => network.includes(i.path.slice(0, 2).toUpperCase())).length
    if (net) ready.net = net
    const note = items.map((i) => measured.get(i.path)?.note).find(Boolean)
    if (note) ready.note = note
    if (c.pick) {
      const ticked = new Set(named.map((i) => i.path))
      const first = new Map(items.filter((i) => ticked.has(i.path)).map((i) => [i.set, nameOf(i.path)]))
      ready.items = items.map(({ path, bytes, files, set }) => ({ path, bytes, files, ...(!ticked.has(path) && { along: first.get(set)! }) }))
    }
    if (!items.length) ready.skipped = ready.waiting ? `Pominięte teraz: ${ready.waiting}` : 'Nie ma tu już nic do wyczyszczenia.'
    return { category: c, ready, items, at: [] }
  }

  const checkBin = async (bins: Prepared['at']): Promise<string | null> => {
    const same = await d.link.agent('bin.check', { bins }, BIN_MS)
    return same.ok ? null : (same.error ?? 'Nie udało się sprawdzić, czy Kosz się nie zmienił.')
  }

  /** What Windows removes whole: its numbers are the scan's, and the helper refuses when anything came after it. */
  const forWindows = async (c: CleanCategory, found: CleanDisk[], apps: RunningApp[] | null): Promise<Prepared> => {
    const ready = nothingOf(c.id)
    const no = (skipped: string): Prepared => ({ category: c, ready: { ...ready, skipped }, items: [], at: [] })
    const mine = ofCategory(c, apps)
    if (mine === null || mine.length) return no(`Pominięte teraz: ${heldWords(mine)}`)
    if (c.how === 'component-cleanup') return { category: c, ready: { ...ready, bytes: null, disks: [d.places.WINDIR.slice(0, 2)], where: [{ path: `${d.places.WINDIR}\\WinSxS`, places: 1, bytes: 0 }] }, items: [], at: [] }
    const problem = d.settings().problem
    if (problem) return no(UNSURE[problem])
    const all = found.map((x) => ({ x, f: x.found.find((f) => f.id === c.id)! }))
    const held = all.flatMap(({ f }) => f.left)[0]
    if (held) return no(`Pominięte, bo ${HELD[held.why]}: ${held.path}`)
    const full = all.filter(({ x, f }) => x.letter && f.items.length)
    if (!full.length) return no('Pominięte, bo w ostatnim skanie nic tu nie było.')
    const at = full.map(({ x }) => ({ letter: x.letter!, seenAt: x.startedAt }))
    const changed = c.how === 'recycle-bin' ? await checkBin(at) : null
    if (changed) return no(changed)
    const sum = (pick: (f: (typeof all)[number]['f']) => number): number => full.reduce((a, { f }) => a + pick(f), 0)
    return { category: c, items: [], at, ready: { ...ready, bytes: sum((f) => f.alloc), files: sum((f) => f.files), places: sum((f) => f.count), special: sum((f) => f.special), disks: at.map((x) => `${x.letter}:`), where: full.map(({ x, f }) => ({ path: `${x.letter}:\\${placeOf(c)}`, places: 1, bytes: f.alloc })) } }
  }

  const measure: CleanApi['measure'] = async (asks, days) => {
    const mine = ++round
    prepared = null
    meter.stop()
    if (step?.what === 'sprawdzanie') tell(null)
    if (!asks.length) return { ok: true, value: [] }
    const chosen = asks.map((a) => ({ ...a, category: categoryOf(a.id)! }))
    if (chosen.some((c) => !c.category || c.category.pick !== (c.only !== undefined)) || new Set(asks.map((a) => a.id)).size !== asks.length) return { ok: false, code: 'argument', error: 'Nie ma takiej kategorii.' }
    if (working) return { ok: false, code: 'zajete', error: 'Czyszczenie już trwa. Poczekaj, aż się skończy.' }
    const [apps, now] = [await open(CATALOG), await disks()]
    if (!now) return { ok: false, error: NO_DISKS }
    const found = await scanned(now.scans, days, asks.map((a) => a.id))
    const going = (): boolean => mine === round
    const plans = new Map(chosen.filter((c) => c.category.how === 'kwarantanna').map(({ category, only }) => [category.id, planOf(category, found, apps, only)]))
    const total = [...plans.values()].reduce((a, p) => a + p.sets.reduce((b, s) => b + s.asked.size, 0), 0)
    const since = d.now()
    const counts = total && going() ? await meter.run([...plans.values()].flatMap((p) => p.sets), going, (done) => tell({ id: asks[0]!.id, what: 'sprawdzanie', since, done, total })) : { measured: new Map(), lost: new Map() }
    const out: Prepared[] = []
    for (const { category } of chosen) {
      if (!going()) break
      const plan = plans.get(category.id)
      out.push(plan ? onDisk(plan, counts, days, now.network) : await forWindows(category, found.map((x) => ({ ...x, found: x.found.filter((f) => f.id === category.id) })), apps))
    }
    if (going() && total) tell(null)
    if (mine !== round) return { ok: false, code: STOPPED, error: 'Przerwano.' }
    const ours = out.filter((p) => p.category.how === 'kwarantanna')
    const no = d.noErase(placesOf(ours))
    if (no) for (const p of ours) p.ready.noErase = no.error
    prepared = out
    return { ok: true, value: out.map((p) => p.ready) }
  }

  // ------------------------------------------------------------ the cleaning

  const wishes = (items: readonly Item[]): PutItem[] => items.map(({ pattern: _, set: _set, ...i }) => i)

  /** What goes without a consent; the rest waits for one question about all the categories. */
  const move = async (bin: BinSteps, { category: c, items: all }: Prepared, apps: RunningApp[] | null): Promise<Moving> => {
    const items = all.filter((i) => !isHeld(c, i.pattern, apps))
    const m: Moving = { category: c, items, went: new Map(), ...(items.length < all.length ? { skipped: `Pominięte, bo ${heldWords(ofCategory(c, apps))}`, why: 'pominiete' } : { skipped: null }) }
    if (!items.length) return m
    const r = await bin.put(wishes(items), `Czyszczenie: ${c.name}`, false)
    if (!r.ok) return { category: c, items: [], went: m.went, skipped: r.error }
    for (const p of r.value) m.went.set(p.path, p)
    return m
  }

  /**
   * The sets of which a part stays, each with the first such part; `known` = false: nobody knows whether it stays. What only waits
   * for a consent has not stayed yet.
   */
  const broken = (m: Moving): Map<string, { path: string; known: boolean }> => {
    const out = new Map<string, { path: string; known: boolean }>()
    for (const i of m.items) {
      const p = m.went.get(i.path)
      if (p?.id || p?.code === ADMIN || p?.code === 'brak' || out.get(i.set)?.known) continue
      const known = p?.code !== UNKNOWN
      if (known || !out.has(i.set)) out.set(i.set, { path: i.path, known })
    }
    return out
  }

  /** What belongs to the administrator, of all the categories together: Windows asks once. */
  const askOnce = async (bin: BinSteps, all: readonly Moving[]): Promise<void> => {
    let asked = all.flatMap((m) => m.items.flatMap((i) => (m.went.get(i.path)?.code === ADMIN ? [{ m, i }] : [])))
    if (!asked.length) return
    const stay = (some: typeof asked, code: string, error: string): void => some.forEach(({ m, i }) => m.went.set(i.path, { path: i.path, code, error }))
    // The categories before took their time, and a program can have been opened meanwhile.
    const apps = await open([...new Set(asked.map(({ m }) => m.category))])
    const held = asked.filter(({ m, i }) => isHeld(m.category, i.pattern, apps))
    for (const x of held) stay([x], 'otwarty', `Pominięte, bo ${heldWords(ofCategory(x.m.category, apps))}`)
    asked = asked.filter((x) => !held.includes(x))
    if (stopped) return stay(asked, STOPPED, STOP)
    if (!asked.length) return
    tell({ id: asked[0]!.m.category.id, what: 'pozwolenie', since: d.now(), total: asked.length })
    const about = [...new Set(asked.map(({ m }) => m.category.name))].join(', ')
    const r = await bin.put(wishes(asked.map(({ i }) => i)), `Czyszczenie: ${about}`.slice(0, REASON))
    if (!r.ok) return stay(asked, r.code ?? 'blad', r.error)
    const after = new Map(r.value.map((p) => [p.path, p]))
    for (const { m, i } of asked) m.went.set(i.path, after.get(i.path) ?? { path: i.path, code: 'blad', error: 'Kwarantanna nie powiedziała, co się z tym stało.' })
  }

  /** A database without its journal, or a journal without its database, is a damaged one: when a part stays, the rest comes back. */
  const mend = async (bin: BinSteps, all: readonly Moving[]): Promise<void> => {
    const torn = all.flatMap((m) => {
      const lost = broken(m)
      return m.items.flatMap((i) => (lost.has(i.set) ? [{ m, i, p: m.went.get(i.path), known: lost.get(i.set)!.known, why: nameOf(lost.get(i.set)!.path) }] : []))
    })
    // Not asked about, because another part of it had stayed already.
    for (const { m, i, p, why, known } of torn) if (p?.code === ADMIN) m.went.set(i.path, { path: i.path, code: 'zestaw', error: known ? together(why) : `Zostaje na swoim miejscu, bo ${unknownMate(why)}.` })
    const lying = torn.flatMap(({ p, ...x }) => (p?.id ? [{ ...x, p, id: p.id }] : []))
    for (const { m, i, p, why, known } of lying) if (!known) m.went.set(i.path, { ...p, error: `Leży w kwarantannie, ale ${unknownMate(why)}. Sprawdź to na ekranie „Kwarantanna”, zanim otworzysz program.` })
    const away = lying.filter((x) => x.known)
    if (!away.length) return
    // Without a question: what would need one stays in the quarantine, and the result says so.
    const r = await bin.restore(away.map((x) => x.id), away.map((x) => x.i.path), false)
    const back = new Map(r.ok ? r.value.map((b) => [b.id, b]) : [])
    for (const { m, i, p, id, why } of away) {
      const b = back.get(id)
      if (b?.code === UNKNOWN) m.went.set(i.path, { path: i.path, code: UNKNOWN, error: b.error! })
      else if (!b || b.error) m.went.set(i.path, { ...p, error: `Leży w kwarantannie, choć plik „${why}” z tej samej bazy danych został na miejscu. Przywróć go stamtąd, zanim otworzysz program.` })
      else m.went.set(i.path, { path: i.path, code: 'zestaw', error: `Wróciło ${b.path && b.path !== i.path ? `jako „${nameOf(b.path)}”` : 'na swoje miejsce'}, bo plik „${why}” z tej samej bazy danych zostaje.` })
    }
  }

  /**
   * A database is never split. With a part that changed on its way all of it stays in the quarantine, whatever Windows is told. With one
   * that only the list knows of none of it is removed, but after a „Nie” it all goes back: those are given, each with the reason.
   */
  const keepWhole = (bin: BinSteps, m: Moving): [id: string, why: string][] => {
    const changed = new Map<string, string>()
    const unseen = new Map<string, string>()
    const lying = m.items.flatMap((i) => ((p) => (p?.id ? [{ i, p, id: p.id }] : []))(m.went.get(i.path)))
    for (const { i, p, id } of lying) {
      if (p.error) changed.set(i.set, nameOf(i.path))
      else if (bin.found(id)) unseen.set(i.set, nameOf(i.path))
    }
    return lying.flatMap(({ i, p, id }): [string, string][] => {
      if (p.error) return []
      if (changed.has(i.set)) m.went.set(i.path, { ...p, code: 'zestaw', error: `Leży w kwarantannie, bo plik „${changed.get(i.set)!}” z tej samej bazy danych zmienił się po drodze.` })
      else if (unseen.has(i.set) && !bin.found(id)) return [[id, `Leży w kwarantannie, bo plik „${unseen.get(i.set)!}” z tej samej bazy danych też w niej został.`]]
      return []
    })
  }

  const doneFrom = ({ category, items, went, skipped, why }: Moving): CleanDone => {
    const done: CleanDone = { ...doneOf(category.id), skipped, ...(why && { why }) }
    for (const i of items) {
      const p = went.get(i.path) ?? { path: i.path, code: 'blad', error: 'Kwarantanna nie powiedziała, co się z tym stało.' }
      if (p.id) done.ids.push(p.id)
      if (p.id && p.shared) done.shared = true
      // One that changed on its way lies there too, but its numbers are no longer these.
      if (!p.id || p.error) done.refused.push(p)
      else done.moved = { files: done.moved.files + i.files, bytes: done.moved.bytes + i.bytes }
    }
    return done
  }

  /** What all the categories have moved goes for good with one consent. After a „Nie” everything is back at its place, without an answer it waits in the quarantine. */
  const eraseAll = async (bin: BinSteps, all: readonly Moving[], out: CleanDone[], mates: ReadonlyMap<string, string>): Promise<void> => {
    const went = all.flatMap((m) => m.items.flatMap((i) => m.went.get(i.path) ?? []))
    const those = out.filter((o) => o.moved.files || o.ids.length)
    if (!those.length) return
    if (!stopped) tell({ id: those[0]!.id, what: 'zgoda', since: d.now() })
    const r = await bin.eraseMoved(went, mates)
    const held = new Map((r.held ?? []).map(({ id, path, error }) => [id, { id, path, code: LEFT, error }]))
    if (!r.ok && r.waiting) {
      const waits = new Map(r.waiting.map((w) => [w.id, w]))
      for (const o of those) {
        o.waiting = o.ids.flatMap((id) => waits.get(id) ?? [])
        o.refused.push(...o.ids.flatMap((id) => held.get(id) ?? []))
        if (o.waiting.length) o.skipped = [o.skipped, r.error].filter(Boolean).join(' ')
      }
      return
    }
    // One that changed on its way is not what was asked about, and what could not be removed lies there still.
    const stuck = new Map(r.ok ? r.value.refused.flatMap((p) => (p.id && (p.code === LEFT || p.code === STOPPED) ? [[p.id, p] as const] : [])) : held)
    const lying = new Set([...went.filter((p) => p.id && p.error).map((p) => p.id!), ...stuck.keys()])
    const sizes = new Map(all.flatMap((m) => m.items.flatMap((i) => (m.went.get(i.path)?.id ? [[m.went.get(i.path)!.id!, i] as const] : []))))
    const nowhere = r.ok ? [] : nowhereOf(r.nowhere, r.unsure)
    for (const o of those) {
      const ids = o.ids.filter((id) => lying.has(id))
      // Those without an id have said it already.
      const other = new Set(o.ids.flatMap((id) => (lying.has(id) ? [] : (sizes.get(id)?.path ?? []))))
      o.refused.push(...nowhere.filter((p) => other.has(p.path)))
      const kept = ids.filter((id) => stuck.has(id))
      o.refused.push(...kept.map((id) => stuck.get(id)!))
      const left = kept.reduce((s, id) => ({ files: s.files + sizes.get(id)!.files, bytes: s.bytes + sizes.get(id)!.bytes }), { files: 0, bytes: 0 })
      if (r.ok) o.removed = { files: o.moved.files - left.files, bytes: o.moved.bytes - left.bytes, places: o.ids.length - ids.length, ...(r.value.removed.note && o.ids.some(onNetwork) && { note: r.value.removed.note }) }
      // Where all of it lies in the quarantine, nothing of this one came back.
      else if (ids.length < o.ids.length) {
        if (!o.skipped && !r.unsure && (r.code === 'zgoda' || r.code === STOPPED)) o.why = r.code
        else delete o.why
        if (r.unsure) o.unsure = true
        o.skipped = [o.skipped, r.error, ids.length && `W kwarantannie zostało: ${someOf(ids.map((id) => nameOf(sizes.get(id)!.path)))}.`].filter(Boolean).join(' ')
      }
      o.moved = { files: 0, bytes: 0 }
      o.ids = ids
    }
  }

  const byWindows = async ({ category: c, at }: Prepared): Promise<CleanDone> => {
    const done = doneOf(c.id)
    // Asked before the consent: rs-admin checks the same again after it.
    const changed = c.how === 'recycle-bin' ? await checkBin(at) : null
    if (changed) return { ...done, skipped: changed, why: 'pominiete' }
    if (stopped) return { ...done, skipped: STOP, why: 'przerwane' }
    const problem = d.settings().problem
    if (problem && c.how !== 'component-cleanup') return { ...done, skipped: UNSURE[problem], why: 'pominiete' }
    const t = await d.link.service('clean.ticket', { what: c.how, ...(c.how === 'recycle-bin' ? { bins: at } : { waitSeconds: TOOL_SECONDS }), ...(c.how === 'windows-old' && at[0]) })
    if (!t.ok || typeof t.ticketId !== 'string' || typeof t.summary !== 'string') return { ...done, skipped: t.error ?? 'Nie udało się przygotować sprzątania.', why: 'pominiete' }
    if (stopped) return { ...done, skipped: STOP, why: 'przerwane' }
    const r = await d.link.consent(t.ticketId, t.summary, TOOL_MS)
    // Without the consent nothing ran and there is nothing to read.
    if (!r.ok && r.code === 'zgoda') return { ...done, skipped: r.error ?? 'Nie wyrażono zgody.', why: 'zgoda' }
    // A failed question takes only the number away, not the cleaning.
    const won = await d.link.service('clean.result', { ticketId: t.ticketId })
    if (won.ok && typeof won.freed === 'number' && won.freed >= 0) done.freed = won.freed
    if (r.ok) {
      const gone = c.how === 'windows-old' || (c.how === 'recycle-bin' && sid) ? placeOf(c) : null
      // It is gone whether the scans can say so or not, and the result of the other categories must not be lost with it.
      if (gone) await d.removed(at.map((x) => `${x.letter}:\\${gone}`)).catch((e: unknown) => d.log('warn', 'nie udało się oznaczyć usuniętych miejsc w skanach', e))
      return done
    }
    if (r.code === 'trwa') return { ...done, going: r.error ?? 'Windows nadal sprząta w tle.' }
    return { ...done, skipped: r.error ?? 'Windows nie dokończył sprzątania.' }
  }

  /** Two cleanings at once would count each other's files. */
  const alone = async (work: () => Promise<Outcome<CleanDone[]>>): Promise<Outcome<CleanDone[]>> => {
    if (working) return { ok: false, code: 'zajete', error: 'Czyszczenie już trwa. Poczekaj, aż się skończy.' }
    working = true
    stopped = false
    try {
      return await d.awake(work)
    } finally {
      working = false
      tell(null)
    }
  }

  return {
    list,
    places: async (id, days) => {
      const now = await disks()
      if (!now) return { ok: false, error: NO_DISKS }
      const found = await scanned(now.scans, days, [id])
      return { ok: true, value: found.flatMap((x) => x.found.flatMap((f) => f.items.map((i) => ({ scanId: x.scanId, node: i.node, path: i.path, dir: i.dir, bytes: i.alloc, files: i.files, used: i.used ? i.used * 1000 : null })))) }
    },
    measure,
    busy: () => (working ? { what: 'Trwa czyszczenie.', loss: LOSS[!step || step.what === 'sprawdzanie' ? 'przeniesienie' : step.what] } : null),
    onStep: (cb) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
    run: (seen, forGood) => alone(async () => {
      const mine = prepared
      const chosen = seen.flatMap((s) => mine?.filter(({ ready: r }) => r.id === s.id && !r.skipped && r.files === s.files && (r.bytes ?? 0) === s.bytes) ?? [])
      if (!seen.length || chosen.length !== seen.length || new Set(chosen).size !== seen.length) {
        prepared = null
        return { ok: false, code: 'zmienione', error: 'Lista zmieniła się od otwarcia tego okna. Nic nie zostało usunięte. Sprawdź ją jeszcze raz.' }
      }
      // Asked again for each: a browser can be opened while the ones before are being moved.
      const appsFor = async (c: CleanCategory): Promise<RunningApp[] | null> => (stopped ? [] : ofCategory(c, await open([c])))
      const ours = chosen.filter((x) => x.category.how === 'kwarantanna')
      const no = forGood ? d.noErase(placesOf(ours)) : null
      // Nothing has moved, so what was measured still holds for the other button.
      if (no) return no
      prepared = null
      const first = !ours.length ? null : await d.together<CleanDone[]>(async (bin) => {
        const moving: Moving[] = []
        for (const p of ours) {
          const apps = await appsFor(p.category)
          if (!stopped) tell({ id: p.category.id, what: 'przeniesienie', since: d.now() })
          moving.push(stopped ? { category: p.category, items: [], went: new Map(), skipped: STOP, why: 'przerwane' } : await move(bin, p, apps))
        }
        // What asks for Windows' consent comes last, so its window does not hold the rest up.
        // What is torn already does not wait for the consent, nor is a consent asked for the rest of it.
        await mend(bin, moving)
        await askOnce(bin, moving)
        await mend(bin, moving)
        const mates = new Map(forGood ? moving.flatMap((m) => keepWhole(bin, m)) : [])
        const done = moving.map(doneFrom)
        if (forGood) await eraseAll(bin, moving, done, mates)
        return { ok: true, value: done }
      })
      if (first && !first.ok) return first
      const out = first?.value ?? []
      for (const p of chosen.filter((x) => x.category.how !== 'kwarantanna')) {
        const { id } = p.category
        const apps = await appsFor(p.category)
        if (!stopped) tell({ id, what: 'windows', since: d.now() })
        out.push(stopped ? { ...doneOf(id), skipped: STOP, why: 'przerwane' } : apps === null || apps.length ? { ...doneOf(id), skipped: `Pominięte, bo ${heldWords(apps)}`, why: 'pominiete' } : await byWindows(p))
      }
      d.log('info', `czyszczenie: ${out.map((o) => `${o.id} ${o.skipped ? 'pominięte' : 'zrobione'}`).join(', ')}`)
      return { ok: true, value: out }
    }),
    // A disk the cleaning does not count has categories with nothing in them.
    crowds: async (scanId) => (isCounted(await d.engine.list(), scanId, await d.link.agent('volumes')) ? d.engine.crowdCategories(scanId, { ...d.places, sid }, d.now()) : []),
    close: async ({ pid, born, name }, force) => {
      if (!CATALOG.some((c) => c.owner.some((o) => sameName(o, name)))) return { ok: false, code: 'argument', error: 'Tego programu nie da się stąd zamknąć.' }
      const r = await d.link.agent(force ? 'app.kill' : 'app.close', { pid, born })
      // „brak” = gone in the meantime, which the list below confirms.
      if (!r.ok && r.code !== 'brak') return { ok: false, error: r.error ?? 'Nie udało się zamknąć programu.', ...(r.code && { code: r.code }) }
      let now: Closed = 'nie wiadomo'
      for (let k = 0; k < CLOSING.times && now !== 'zamknięty'; k++) {
        await wait(CLOSING.every)
        const l = await d.link.agent('app.list', { names: [name] })
        now = l.ok && Array.isArray(l.apps) ? ((l.apps as RunningApp[]).some((a) => a.pid === pid && a.born === born) ? 'otwarty' : 'zamknięty') : 'nie wiadomo'
      }
      return { ok: true, value: now }
    }
  }
}

const placesOf = (all: readonly Prepared[]): number => all.reduce((a, p) => a + p.items.length, 0)
const doneOf = (id: string): CleanDone => ({ id, moved: { files: 0, bytes: 0 }, removed: { files: 0, bytes: 0, places: 0 }, ids: [], refused: [], skipped: null, going: null, freed: null, shared: false })
