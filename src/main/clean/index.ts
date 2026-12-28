/**
 * `window.rs.clean` (D32–D37): the catalog over the newest scans, the owners open right now, the same places measured on
 * the disk before the question, and the cleaning held to exactly those numbers.
 */
import type { Outcome } from '@shared/api'
import { STOPPED } from '@shared/bin'
import { CATALOG, categoryOf, ownersOf, programName } from '@shared/catalog'
import type { CleanCategory, Places } from '@shared/catalog/types'
import type { CleanApi, CleanDone, CleanReady, CleanRow, CleanStep, Closed, LeftWhy, RunningApp } from '@shared/clean'
import { counted } from '@shared/format'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { PutItem, PutResult } from '@shared/quarantine'
import type { Busy } from '../features'
import type { CleanDisk, RemoteEngine } from '../scan/engine'
import { disksNow, type DisksNow, disksOf, needScan, withoutScan } from './disks'

const DAY = 24 * 60 * 60_000
/** How long a tool of Windows is waited for; then it works on by itself. The rest of the time is for the consent. */
const TOOL_SECONDS = 30 * 60
const TOOL_MS = (TOOL_SECONDS + 30 * 60) * 1000
/** `files.measure` takes 200 paths; fewer at once keep one answer short. */
const MEASURED = 100
const MEASURE_MS = 120_000
const DROPPED = 50
/** A window that asks about an unsaved file keeps its program open for a while. */
const CLOSING = { times: 8, every: 500 }

const BY_WINDOWS = 'Ile się zwolni, wiadomo dopiero po sprzątaniu: część tych plików to te same pliki, których używa Windows.'
const NO_ACCOUNT = 'Nie udało się ustalić, który Kosz należy do Twojego konta.'
const NO_DISKS = 'Nie udało się sprawdzić, które dyski są teraz w komputerze.'
const STOP = 'Przerwano, zanim przyszła na to kolej.'
/** Windows removes these whole, so one thing to be left alone in them stops the rest. */
const HELD: Record<LeftWhy, string> = {
  'nie ruszać': 'jest tam coś oznaczonego „nie ruszać”',
  chmura: 'są tam pliki z chmury',
  kod: 'jest tam folder z kodem',
  nieodczytane: 'części nie udało się odczytać, więc nie wiadomo, co by zniknęło',
  dowiązanie: 'to dowiązanie do innego miejsca'
}

export interface CleanDeps {
  link: {
    agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>
    service(cmd: string, args?: CommandArgs): Promise<HelperReply>
    consent(ticketId: string, summary: string, ms?: number): Promise<HelperReply>
  }
  engine: Pick<RemoteEngine, 'clean' | 'list' | 'crowdCategories'>
  /** The one way into the quarantine, with its questions for a consent and its „nie ruszać”. */
  put(items: PutItem[], reason: string): Promise<Outcome<PutResult[]>>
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

/** What was measured for the question; the cleaning takes this and nothing else. */
interface Prepared {
  category: CleanCategory
  ready: CleanReady
  items: (PutItem & { pattern: number })[]
  /** Where a tool of Windows is to work, and when those disks were scanned. */
  at: { letter: string; seenAt: number }[]
}

const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()
const names = (apps: readonly RunningApp[]): string => [...new Set(apps.map((a) => programName(a.name)))].join(', ')
/** A database of a browser is one thing in several files. */
const mainFile = (path: string): string | null => /^(.+)-(wal|shm|journal)$/i.exec(path)?.[1] ?? null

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
  const listeners = new Set<(s: CleanStep | null) => void>()
  const tell = (s: CleanStep | null): void => {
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
      const needed = disksOf(category, { ...d.places, sid }, now?.here ?? [])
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
        partial: !why && missing.length ? withoutScan(missing) : null,
        tooNew: sum((f) => f.tooNew),
        date: mine.length && mine.every((f) => f.date === 'otwarcie') ? 'otwarcie' : 'zmiana',
        special: sum((f) => f.special),
        left,
        leftCount: sum((f) => f.leftCount),
        why,
        running: ofCategory(category, apps)
      }
    })
    return { ok: true, value: { rows, scannedAt: found.length ? Math.min(...found.map((x) => x.at)) : null, gaps } }
  }

  // ------------------------------------------------------------ before the question

  const nothingOf = (id: string): CleanReady => ({ id, bytes: 0, files: 0, places: 0, disks: [], items: [], dropped: [], droppedCount: 0, waiting: null, special: 0, skipped: null })

  /** The places as they are on the disk at this moment: a scan may be a hundred days old. */
  const onDisk = async (c: CleanCategory, found: CleanDisk[], apps: RunningApp[] | null, days: number, only: string[] | undefined, going: () => boolean): Promise<Prepared> => {
    const ready = nothingOf(c.id)
    const items: Prepared['items'] = []
    const drop = (path: string, why: string): void => {
      ready.droppedCount++
      if (ready.dropped.length < DROPPED) ready.dropped.push({ path, why })
    }
    let named = found.flatMap((x) => x.found.flatMap((f) => (f.id === c.id ? f.items : [])))
    if (only) {
      const there = new Set(named.map((i) => i.path))
      for (const path of only) if (!there.has(path)) drop(path, 'Nie ma tego na liście, bo zmienił się skan albo wybrany wiek.')
      const wanted = new Set(only)
      named = named.filter((i) => wanted.has(i.path))
    }
    if (named.some((i) => isHeld(c, i.pattern, apps))) {
      ready.waiting = heldWords(ofCategory(c, apps))
      named = named.filter((i) => !isHeld(c, i.pattern, apps))
    }
    const age = c.pick ? days : c.minAgeDays
    for (let at = 0; at < named.length && going(); at += MEASURED) {
      const part = named.slice(at, at + MEASURED)
      const r = await d.link.agent('files.measure', { paths: part.map((i) => i.path) }, MEASURE_MS)
      if (!r.ok || !Array.isArray(r.items)) return { category: c, items: [], at: [], ready: { ...nothingOf(c.id), skipped: `Nie udało się zmierzyć tych miejsc na dysku. ${r.error ?? ''}`.trim() } }
      const measured = new Map((r.items as (PutItem & { newest?: number; error?: string })[]).map((m) => [m.path, m]))
      for (const i of part) {
        const m = measured.get(i.path)
        if (!m || m.error) drop(i.path, m?.error ?? 'Nie udało się zmierzyć.')
        else if (age > 0 && !(typeof m.newest === 'number' && m.newest > 0)) drop(i.path, 'Nie wiadomo, kiedy coś się tam ostatnio zmieniło.')
        else if (age > 0 && m.newest! > d.now() - age * DAY) drop(i.path, `Zmienione w ostatnich ${counted(age, 'dniu', 'dniach', 'dniach')}.`)
        else items.push({ path: m.path, record: m.record, seq: m.seq, bytes: m.bytes, files: m.files, ...(m.stamp && { stamp: m.stamp }), pattern: i.pattern })
      }
    }
    ready.places = items.length
    ready.files = items.reduce((a, i) => a + i.files, 0)
    ready.bytes = items.reduce((a, i) => a + i.bytes, 0)
    ready.disks = [...new Set(items.map((i) => i.path.slice(0, 2)))].sort()
    if (c.pick) ready.items = items.map(({ path, bytes, files }) => ({ path, bytes, files }))
    if (!items.length) ready.skipped = ready.waiting ? `Pominięte teraz: ${ready.waiting}` : 'Nie ma tu już nic do wyczyszczenia.'
    return { category: c, ready, items, at: [] }
  }

  const checkBin = async (bins: Prepared['at']): Promise<string | null> => {
    const same = await d.link.agent('bin.check', { bins })
    return same.ok ? null : (same.error ?? 'Nie udało się sprawdzić, czy Kosz się nie zmienił.')
  }

  /** What Windows removes whole: its numbers are the scan's, and the helper refuses when anything came after it. */
  const forWindows = async (c: CleanCategory, found: CleanDisk[], apps: RunningApp[] | null): Promise<Prepared> => {
    const ready = nothingOf(c.id)
    const no = (skipped: string): Prepared => ({ category: c, ready: { ...ready, skipped }, items: [], at: [] })
    const mine = ofCategory(c, apps)
    if (mine === null || mine.length) return no(`Pominięte teraz: ${heldWords(mine)}`)
    if (c.how === 'component-cleanup') return { category: c, ready: { ...ready, bytes: null, disks: [d.places.WINDIR.slice(0, 2)] }, items: [], at: [] }
    const all = found.map((x) => ({ x, f: x.found.find((f) => f.id === c.id)! }))
    const held = all.flatMap(({ f }) => f.left)[0]
    if (held) return no(`Pominięte, bo ${HELD[held.why]}: ${held.path}`)
    const full = all.filter(({ x, f }) => x.letter && f.items.length)
    if (!full.length) return no('Pominięte, bo w ostatnim skanie nic tu nie było.')
    const at = full.map(({ x }) => ({ letter: x.letter!, seenAt: x.startedAt }))
    const changed = c.how === 'recycle-bin' ? await checkBin(at) : null
    if (changed) return no(changed)
    const sum = (pick: (f: (typeof all)[number]['f']) => number): number => full.reduce((a, { f }) => a + pick(f), 0)
    return { category: c, items: [], at, ready: { ...ready, bytes: sum((f) => f.alloc), files: sum((f) => f.files), places: sum((f) => f.count), special: sum((f) => f.special), disks: at.map((x) => `${x.letter}:`) } }
  }

  const measure: CleanApi['measure'] = async (asks, days) => {
    const mine = ++round
    prepared = null
    if (!asks.length) return { ok: true, value: [] }
    const chosen = asks.map((a) => ({ ...a, category: categoryOf(a.id)! }))
    if (chosen.some((c) => !c.category || c.category.pick !== (c.only !== undefined)) || new Set(asks.map((a) => a.id)).size !== asks.length) return { ok: false, code: 'argument', error: 'Nie ma takiej kategorii.' }
    if (working) return { ok: false, code: 'zajete', error: 'Czyszczenie już trwa. Poczekaj, aż się skończy.' }
    const [apps, now] = [await open(CATALOG), await disks()]
    if (!now) return { ok: false, error: NO_DISKS }
    const found = await scanned(now.scans, days, asks.map((a) => a.id))
    const out: Prepared[] = []
    for (const { category, only } of chosen) {
      if (mine !== round) break
      out.push(category.how === 'kwarantanna' ? await onDisk(category, found, apps, days, only, () => mine === round) : await forWindows(category, found.map((x) => ({ ...x, found: x.found.filter((f) => f.id === category.id) })), apps))
    }
    if (mine !== round) return { ok: false, code: STOPPED, error: 'Przerwano.' }
    prepared = out
    return { ok: true, value: out.map((p) => p.ready) }
  }

  // ------------------------------------------------------------ the cleaning

  const move = async ({ category: c, items: all }: Prepared, apps: RunningApp[] | null): Promise<CleanDone> => {
    const done = doneOf(c.id)
    const items = all.filter((i) => !isHeld(c, i.pattern, apps))
    if (items.length < all.length) done.skipped = `Pominięte, bo ${heldWords(ofCategory(c, apps))}`
    if (!items.length) return done
    const put = async (part: Prepared['items']): Promise<Set<string> | string> => {
      const went = new Set<string>()
      const r = await d.put(part.map(({ pattern: _, ...i }) => i), `Czyszczenie: ${c.name}`)
      if (!r.ok) return r.error
      for (const p of r.value) {
        const item = p.id ? part.find((i) => i.path === p.path) : undefined
        if (p.id) {
          done.ids.push(p.id)
          went.add(p.path)
        }
        if (p.shared) done.shared = true
        // One that changed on its way lies there too, but its numbers are no longer these.
        if (!item || p.error) done.refused.push(p)
        else done.moved = { files: done.moved.files + item.files, bytes: done.moved.bytes + item.bytes }
      }
      return went
    }
    const paths = new Set(items.map((i) => i.path))
    const side = (i: PutItem): boolean => paths.has(mainFile(i.path) ?? '')
    const went = await put(items.filter((i) => !side(i)))
    if (typeof went === 'string') return { ...done, skipped: went }
    // A database without its journal, or a journal without its database, is a damaged one: they go together or not at all,
    // also after „Przerwij”.
    for (const i of items) if (side(i) && !went.has(mainFile(i.path)!)) done.refused.push({ path: i.path, code: 'zestaw', error: 'Zostaje razem z plikiem, do którego należy.' })
    const rest = items.filter((i) => side(i) && went.has(mainFile(i.path)!))
    const more = rest.length ? await put(rest) : null
    if (typeof more === 'string') done.refused.push(...rest.map((i) => ({ path: i.path, code: 'blad', error: more })))
    return done
  }

  const byWindows = async ({ category: c, at }: Prepared): Promise<CleanDone> => {
    const done = doneOf(c.id)
    // Asked before the consent: rs-admin checks the same again after it.
    const changed = c.how === 'recycle-bin' ? await checkBin(at) : null
    if (changed) return { ...done, skipped: changed }
    if (stopped) return { ...done, skipped: STOP }
    const t = await d.link.service('clean.ticket', { what: c.how, ...(c.how === 'recycle-bin' ? { bins: at } : { waitSeconds: TOOL_SECONDS }), ...(c.how === 'windows-old' && at[0]) })
    if (!t.ok || typeof t.ticketId !== 'string' || typeof t.summary !== 'string') return { ...done, skipped: t.error ?? 'Nie udało się przygotować sprzątania.' }
    if (stopped) return { ...done, skipped: STOP }
    const r = await d.link.consent(t.ticketId, t.summary, TOOL_MS)
    // Without the consent nothing ran and there is nothing to read.
    if (!r.ok && r.code === 'zgoda') return { ...done, skipped: r.error ?? 'Nie wyrażono zgody.' }
    // A failed question takes only the number away, not the cleaning.
    const won = await d.link.service('clean.result', { ticketId: t.ticketId })
    if (won.ok && typeof won.freed === 'number' && won.freed >= 0) done.freed = won.freed
    if (r.ok) {
      if (c.how === 'windows-old') await d.removed(at.map((x) => `${x.letter}:\\Windows.old`))
      if (c.how === 'recycle-bin' && sid) await d.removed(at.map((x) => `${x.letter}:\\$Recycle.Bin\\${sid}`))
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
    busy: () => (working ? { what: 'Trwa czyszczenie.', loss: 'To, co już zostało sprzątnięte, zostanie sprzątnięte. Reszta zostanie na swoim miejscu.' } : null),
    onStep: (cb) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
    run: (seen) => alone(async () => {
      const mine = prepared
      prepared = null
      const chosen = seen.flatMap((s) => mine?.filter(({ ready: r }) => r.id === s.id && !r.skipped && r.files === s.files && (r.bytes ?? 0) === s.bytes) ?? [])
      if (!seen.length || chosen.length !== seen.length || new Set(chosen).size !== seen.length) return { ok: false, code: 'zmienione', error: 'Lista zmieniła się od otwarcia tego okna. Nic nie zostało usunięte. Sprawdź ją jeszcze raz.' }
      const out: CleanDone[] = []
      // What asks for Windows' consent comes last, so its window does not hold the rest up.
      for (const p of [...chosen.filter((x) => x.category.how === 'kwarantanna'), ...chosen.filter((x) => x.category.how !== 'kwarantanna')]) {
        const c = p.category
        // Asked again for each: a browser can be opened while the ones before are being moved.
        const apps = stopped ? [] : ofCategory(c, await open([c]))
        if (stopped) {
          out.push({ ...doneOf(c.id), skipped: STOP })
          continue
        }
        const moving = c.how === 'kwarantanna'
        tell({ id: c.id, what: moving ? 'przeniesienie' : 'windows', since: d.now() })
        out.push(moving ? await move(p, apps) : apps === null || apps.length ? { ...doneOf(c.id), skipped: `Pominięte, bo ${heldWords(apps)}` } : await byWindows(p))
      }
      d.log('info', `czyszczenie: ${out.map((o) => `${o.id} ${o.skipped ? 'pominięte' : 'zrobione'}`).join(', ')}`)
      return { ok: true, value: out }
    }),
    crowds: (scanId) => d.engine.crowdCategories(scanId, { ...d.places, sid }, d.now()),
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

const doneOf = (id: string): CleanDone => ({ id, moved: { files: 0, bytes: 0 }, ids: [], refused: [], skipped: null, going: null, freed: null, shared: false })
