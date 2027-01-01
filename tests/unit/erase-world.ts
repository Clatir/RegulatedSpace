/** A world for a removal for good, the same for the same seed: disks go away, and the service, the agent and rs-admin fall at any moment. `things` is what is true. */
import { vi } from 'vitest'
import type { HelperReply } from '@shared/protocol'
import type { JournalEntry, PutItem } from '@shared/quarantine'
import { createBin } from '../../src/main/quarantine'
import type { NetBooks } from '../../src/main/quarantine/netBooks'

type Place = 'home' | 'bin' | 'gone'
export interface T { path: string; disk: 'C' | 'D' | 'Z'; dir: boolean; files: number; bytes: number; place: Place; partial: boolean; id?: string; told: Set<string>; movedAt: number; cameBackAs?: string; begun?: boolean }
const SHARE = '\\\\serwer\\dane'
const ok = (o: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: true, ...o }) as HelperReply
const no = (code: string, error: string, o: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: false, code, error, ...o }) as HelperReply
const sleep = (ms: number) => new Promise<void>((d) => setTimeout(d, ms))
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const memBooks = (): NetBooks => {
  let [e, b, p, m, n] = [[] as JournalEntry[], [] as never[], [] as never[], [] as never[], 0]
  return {
    entries: () => e, ready: () => true,
    note: async (x) => void (e = [...x.map((y) => ({ id: `n${++n}`, ...y })), ...e].sort((a, c) => c.at - a.at)),
    flush: async () => undefined, written: () => true,
    bins: () => b, setBins: async (x) => void (b = x as never[]),
    purges: () => p, setPurges: async (x) => ((p = x as never[]), true),
    moves: () => m, changeMoves: async (f) => ((m = f(m) as never[]), true)
  }
}

interface Opt { seed: number; log?: (s: string) => void; other?: boolean }
export function world(o: Opt) {
  const r = rng(o.seed)
  const chance = (p: number) => r() < p
  const pick = <X>(a: readonly X[]): X => a[Math.floor(r() * a.length)]!
  const say = (s: string) => o.log?.(s)
  const things: T[] = []
  const nC = Math.floor(r() * 4), nD = Math.floor(r() * 3), nZ = Math.floor(r() * 4)
  const add = (disk: T['disk'], k: number) => { const files = chance(0.3) ? 4 : 1; things.push({ path: `${disk}:\\t\\${disk.toLowerCase()}${k}`, disk, dir: files > 1, files, bytes: 10 * (k + 1), place: 'home', partial: false, told: new Set(), movedAt: 0 }) }
  for (let i = 0; i < nC; i++) add('C', i)
  for (let i = 0; i < nD; i++) add('D', i)
  for (let i = 0; i < nZ; i++) add('Z', i)
  if (!things.length) add('C', 0)
  const disk: Record<string, 'ok' | 'away' | 'unread'> = { C: 'ok', D: 'ok', Z: 'ok' }
  const phase = { erasing: false }
  let asking = false
  const wobble = () => {
    if (!phase.erasing) return
    // Another account or another computer puts a thing back.
    if (o.other && asking && chance(0.9)) { const t = things.find((x) => x.place === 'bin'); if (t) { t.place = 'home'; if (t.disk !== 'Z') line('przywrocenie', t); say(`   somebody else put back ${t.id}`) } }
    for (const l of ['D', 'Z']) if (chance(0.06)) { disk[l] = pick(['ok', 'away', 'unread']); say(`   disk ${l}: ${disk[l]}`) }
  }
  const journal: JournalEntry[] = []
  let n = 0
  const line = (what: JournalEntry['what'], t: T, good = true, at = Date.now()) => {
    if (good) t.told.add(what)
    journal.unshift({ id: `j${++n}`, at, what, summary: '', path: what === 'przywrocenie' ? (t.cameBackAs ?? t.path) : t.path, files: t.files, bytes: t.bytes, ok: good, undo: null, item: t.id! } as JournalEntry)
  }
  const reconcile = () => {
    for (const t of things) if (t.id && t.disk !== 'Z' && disk[t.disk] === 'ok') {
      if (!t.told.has('przeniesienie')) line('przeniesienie', t, true, t.movedAt)
      if (t.place === 'gone' && !t.told.has('usuniecie')) line('usuniecie', t)
      if (t.place === 'home' && !t.told.has('przywrocenie')) line('przywrocenie', t)
    }
  }
  // ---- who is alive
  let agentDead = 0 // until
  let serviceDead = 0
  let serviceSlow = false
  let lock: Promise<void> = Promise.resolve()
  let agentGen = 0
  const now = () => performance.now()
  const killAgent = (why: string) => { agentDead = chance(0.3) ? Infinity : now() + 5000 + r() * 10000; agentGen++; say(`   agent dies (${why}) until ${agentDead}`) }
  /** An answer that gets lost when the agent falls meanwhile. */
  const viaAgent = async (work: () => Promise<HelperReply>, ms = 130_000): Promise<HelperReply> => {
    const since = now()
    if (now() < agentDead) return no('blad', 'Agent nie działa.', { sent: false })
    const gen = agentGen
    let done = false
    const res = work().finally(() => (done = true))
    while (!done) {
      await Promise.race([res, sleep(500)])
      if (gen !== agentGen) return no('blad', 'Agent przestał działać.', { lost: true })
      if (now() - since > ms) return no('blad', 'Program pomocniczy nie odpowiedział na czas.', { lost: true })
    }
    return gen !== agentGen ? no('blad', 'Agent przestał działać.', { lost: true }) : res
  }
  type Fail = { kind: 'none' } | { kind: 'mid'; k: number; who: 'service' | 'agent' | 'slow' }
  const failure = (len: number, p = 0.12): Fail => {
    if (!phase.erasing) return { kind: 'none' }
    return chance(p) ? { kind: 'mid', k: Math.floor(r() * (len + 1)), who: pick(['service', 'agent', 'slow'] as const) } : { kind: 'none' }
  }
  const serial = async <X>(f: () => Promise<X>): Promise<X> => {
    const before = lock
    let free!: () => void
    lock = new Promise<void>((d) => (free = d))
    await before
    try { return await f() } finally { free() }
  }
  let farLock: Promise<void> = Promise.resolve()
  const serialFar = async <X>(f: () => Promise<X>): Promise<X> => {
    const before = farLock
    let free!: () => void
    farLock = new Promise<void>((d) => (free = d))
    await before
    try { return await f() } finally { free() }
  }
  const putAll = async (items: PutItem[], pre: string, f: Fail): Promise<HelperReply> => {
    const results: unknown[] = []
    for (const [k, i] of items.entries()) {
      if (f.kind === 'mid' && f.k === k) {
        if (f.who === 'service' && pre === 'q') { serviceDead = chance(0.3) ? Infinity : now() + r() * 3000; say(`   service dies in put at ${k}`); return no('blad', 'Usługa przerwała połączenie.') }
        if (f.who === 'agent') { killAgent('put'); if (pre !== 'q') return no('blad', 'x', { lost: true }) }
        if (f.who === 'slow') await sleep(200_000)
      }
      await sleep(10)
      const t = things.find((x) => x.path === i.path)!
      if (disk[t.disk] !== 'ok') { results.push({ path: i.path, code: 'blad', error: 'Dysk nie odpowiada.' }); continue }
      chance(0) // keeps the numbers of the seeds
      t.id = `${pre}${++n}`; t.place = 'bin'; t.movedAt = Date.now(); t.told.clear()
      if (pre === 'q') line('przeniesienie', t)
      results.push({ path: i.path, id: t.id })
    }
    return ok({ results })
  }
  const restoreAll = async (ids: string[], pre: string, f: Fail): Promise<HelperReply> => {
    const results: unknown[] = []
    for (const [k, id] of ids.entries()) {
      if (f.kind === 'mid' && f.k === k) {
        if (f.who === 'service' && pre === 'q') { serviceDead = chance(0.3) ? Infinity : now() + r() * 3000; say(`   service dies in restore at ${k}`); return no('blad', 'Usługa przerwała połączenie.') }
        if (f.who === 'agent') { killAgent('restore'); if (pre !== 'q') return no('blad', 'x', { lost: true }) }
        if (f.who === 'slow') await sleep(200_000)
      }
      await sleep(10)
      const t = things.find((x) => x.id === id)
      if (!t || t.place !== 'bin') { results.push({ id, code: 'brak', error: 'Nie ma tej rzeczy w kwarantannie.' }); continue }
      if (disk[t.disk] !== 'ok') { results.push({ id, code: 'blad', error: 'Ta rzecz leży w kwarantannie na dysku, który nie jest teraz podłączony.' }); continue }
      if (chance(0.1)) { results.push({ id, code: pick(['blad', 'uprawnienia']), error: 'Nie da się przywrócić.' }); continue }
      t.place = 'home'
      if (chance(0.1)) t.cameBackAs = `${t.path} (przywrócone)`
      if (pre === 'q') line('przywrocenie', t)
      results.push({ id, path: t.cameBackAs ?? t.path, ...(t.cameBackAs && pre !== 'q' && { renamed: true }) })
    }
    return ok({ results })
  }
  // ---- rs-admin
  let admin: { state: 'kolejka' | 'usuwanie' | null; result: Record<string, unknown> | null; stop: boolean } = { state: null, result: null, stop: false }
  const runAdmin = async (ids: string[]): Promise<HelperReply> =>
    serial(async () => {
      admin.state = 'usuwanie'
      const dies = chance(0.3) ? Math.floor(r() * (ids.length + 1)) : -1
      const noResult = chance(0.05)
      const left: unknown[] = []
      let [gone, files, bytes] = [0, 0, 0]
      const mine: T[] = []
      for (const [k, id] of ids.entries()) {
        await sleep(300)
        wobble()
        const t = things.find((x) => x.id === id)!
        if (dies === k) {
          if (t.dir && chance(0.6) && disk[t.disk] === 'ok') { t.partial = true; t.begun = true } else if (chance(0.5) && disk[t.disk] === 'ok') t.begun = true
          say(`   rs-admin dies at ${k}`)
          admin.state = null
          for (const m of mine) if (chance(0.5)) line('usuniecie', m)
          return no('blad', 'rs-admin zakończył się kodem 1.')
        }
        if (admin.stop) { left.push({ id, path: t.path, error: 'usuwanie zostało przerwane' }); continue }
        if (disk[t.disk] !== 'ok') { left.push({ id, path: null, error: `na dysku ${t.disk}: nie ma teraz tej kwarantanny` }); continue }
        if (t.place !== 'bin') { left.push({ id, path: null, error: 'nie ma tego w kwarantannie' }); continue }
        if (chance(0.1)) { if (t.dir && chance(0.5)) { t.partial = true; t.begun = true } left.push({ id, path: t.path, error: 'plik jest zajęty' }); continue }
        t.place = 'gone'; gone++; files += t.files; bytes += t.bytes; mine.push(t)
      }
      for (const m of mine) if (disk[m.disk] === 'ok' && chance(0.9)) line('usuniecie', m)
      if (dies === ids.length) { admin.state = null; say('   rs-admin dies at the end'); return no('blad', 'rs-admin zakończył się kodem 1.') }
      const most = chance(0.3) ? Math.floor(r() * 2) : 99
      if (!noResult) admin.result = { state: 'koniec', gone, files, bytes, left: left.slice(0, most), ...(left.length > most && { moreLeft: left.length - most }) }
      else say('   no result file')
      admin.state = null
      return left.length ? no(admin.stop ? 'przerwane' : 'blad', admin.stop ? 'Usuwanie przerwane.' : 'rs-admin zakończył się kodem 7.') : ok()
    })
  let ticket: string[] = []
  const nearDo = async (cmd: string, args: Record<string, unknown>): Promise<HelperReply> => {
    if (now() < serviceDead) return serviceDead === Infinity && chance(0.5) ? no('blad', 'Usługa przerwała połączenie.') : no('blad', 'Usługa nie była gotowa.', { sent: false })
    wobble()
    if (cmd === 'q.purging') return ok(admin.result ?? { state: admin.state ?? 'zgoda', things: 0, ofThings: 0, files: 0, ofFiles: 0 })
    if (cmd === 'q.purgeStop') { admin.stop = true; return ok() }
    if (cmd === 'net.ticket') return ok({ ticketId: 't-far', summary: 'Sieć' })
    if (cmd === 'journal.list') { if (chance(0.08)) return no('blad', 'Dziennika nie da się odczytać.'); return ok({ entries: journal.slice(args.offset as number, (args.offset as number) + 2), total: journal.length }) }
    if (cmd === 'q.list') return serial(async () => {
      reconcile()
      const offset = args.offset as number
      const all = things.filter((t) => t.id && t.disk !== 'Z' && t.place === 'bin' && disk[t.disk] === 'ok')
      const f = failure(1, 0.06)
      if (f.kind === 'mid') { if (f.who === 'slow') await sleep(20_000); else return no('blad', 'Nie udało się odczytać kwarantanny.') }
      return ok({ items: all.slice(offset, offset + 50).map((t) => ({ id: t.id, path: t.path, dir: t.dir, files: t.files, bytes: t.bytes, movedAt: t.movedAt, expired: false, reason: '', ...(t.begun && { partial: true }) })), total: all.length, version: 1, gaps: disk.D === 'unread' ? ['Nie udało się odczytać kwarantanny na dysku D:.'] : [] })
    })
    if (cmd === 'q.allowBack') return serial(async () => no('nie-wiadomo', 'Nie wiadomo, gdzie jest ta rzecz.'))
    if (cmd === 'q.put') return serial(() => putAll(args.items as PutItem[], 'q', failure((args.items as unknown[]).length)))
    if (cmd === 'q.restore') return serial(() => restoreAll(args.ids as string[], 'q', failure((args.ids as unknown[]).length, 0.25)))
    if (cmd === 'q.ticket') return serial(async () => {
      const ids = args.ids as string[]
      const left: { id: string; code: string; error: string }[] = []
      const good: T[] = []
      for (const id of ids) {
        const t = things.find((x) => x.id === id)!
        if (t.place !== 'bin') left.push({ id, code: 'brak', error: 'Nie ma tej rzeczy w kwarantannie.' })
        else if (disk[t.disk] !== 'ok') left.push({ id, code: 'blad', error: 'Ta rzecz leży w kwarantannie na dysku, który nie jest teraz podłączony.' })
        else if (chance(0.05)) left.push({ id, code: 'zmienione', error: 'W kwarantannie przybyło plików.' })
        else good.push(t)
      }
      if (!good.length) return no(left[0]!.code, left[0]!.error)
      ticket = good.map((t) => t.id!)
      admin = { state: null, result: null, stop: false }
      return ok({ ticketId: 't-near', summary: 'Usuń', left, files: good.reduce((a, t) => a + t.files, 0), bytes: good.reduce((a, t) => a + t.bytes, 0), paths: good.map((t) => t.path) })
    })
    return no('nieznane', cmd)
  }
  const farDo = async (cmd: string, args: Record<string, unknown>): Promise<HelperReply> => {
    wobble()
    if (cmd === 'volumes') return ok({ volumes: disk.Z === 'ok' ? [{ letter: 'Z', path: 'Z:\\', label: SHARE, kind: 'network', share: SHARE, own: false, ownFolder: null }] : [], silent: disk.Z === 'unread' ? [{ letter: 'Z', path: 'Z:\\', share: SHARE, own: false, ownFolder: null }] : [] })
    const mine = (ids: string[]) => things.filter((t) => t.id && ids.includes(t.id))
    if (cmd === 'net.list') {
      const offset = args.offset as number
      const all = disk.Z === 'ok' ? things.filter((t) => t.id && t.disk === 'Z' && t.place === 'bin') : []
      const gone = disk.Z === 'unread'
      await sleep(chance(0.05) ? 30_000 : 20)
      return ok({ items: all.slice(offset, offset + 50).map((t) => ({ id: t.id, path: t.path, dir: t.dir, files: t.files, bytes: t.bytes, movedAt: t.movedAt, expired: false, reason: '', share: SHARE, ...(t.begun && { partial: true }) })), total: all.length, version: 1, gaps: gone ? ['Dysk Z: nie odpowiada.'] : [], ...(gone && { gapsOf: [{ share: SHARE, text: 'Dysk Z: nie odpowiada.' }] }) })
    }
    return serialFar(async () => {
      if (cmd === 'net.put') return putAll(args.items as PutItem[], 'siec-', failure((args.items as unknown[]).length))
      if (cmd === 'net.restore') return restoreAll(args.ids as string[], 'siec-', failure((args.ids as unknown[]).length, 0.25))
      if (cmd === 'net.weigh') {
        const all = mine(args.ids as string[])
        if (!all.length || all.some((t) => t.place !== 'bin')) return no('brak', 'Nie ma tej rzeczy w kwarantannie.')
        if (disk.Z !== 'ok') return no('blad', 'Dysk sieciowy nie odpowiada.')
        return ok({ files: all.reduce((a, t) => a + t.files, 0), bytes: all.reduce((a, t) => a + t.bytes, 0), paths: all.map((t) => t.path), proof: 'x' })
      }
      if (cmd === 'net.purge') {
        const ids = args.ids as string[]
        if (disk.Z !== 'ok') return no('zmienione', 'Kwarantanna na dysku sieciowym jest teraz inna.')
        const f = failure(ids.length, 0.4)
        const results: unknown[] = []
        let [files, bytes, broken] = [0, 0, false]
        for (const [k, t] of ids.map((id) => things.find((x) => x.id === id)!).entries()) {
          if (f.kind === 'mid' && f.k === k) {
            if (f.who === 'agent') { if (t.dir && chance(0.5)) { t.partial = true; t.begun = true } killAgent('purge'); return no('blad', 'x', { lost: true }) }
            if (f.who === 'slow') { killAgent('slow purge'); agentDead = 0; await sleep(20_000) }
            if (f.who === 'service') { disk.Z = pick(['away', 'unread']); say(`   Z falls silent in purge at ${k}: ${disk.Z}`) }
          }
          await sleep(200)
          if (broken) { results.push({ id: t.id, code: 'blad', error: 'Nietknięte.' }); continue }
          if (disk.Z !== 'ok') { broken = true; const how = r(); if (how < 0.3) t.place = 'gone'; else if (how < 0.6 && t.dir) { t.partial = true; t.begun = true } results.push({ id: t.id, code: 'czesciowo', error: 'Dysk sieciowy przestał odpowiadać.' }); continue }
          if (chance(0.1)) { results.push({ id: t.id, code: 'zajete', error: 'Plik jest otwarty.' }); continue }
          t.place = 'gone'; files += t.files; bytes += t.bytes
          results.push({ id: t.id })
        }
        if (f.kind === 'mid' && f.k === ids.length) { killAgent('purge end'); return no('blad', 'x', { lost: true }) }
        return ok({ files, bytes, results })
      }
      return no('nieznane', cmd)
    })
  }
  const trace = async (cmd: string, work: () => Promise<HelperReply>): Promise<HelperReply> => {
    const a = await work()
    say(`${Math.round(now())} ${cmd} -> ${a.ok ? 'ok' : `${a.code} ${a.error} ${a.lost ? 'lost' : ''}${a.sent === false ? 'unsent' : ''}`}`)
    return a
  }
  const consent = async (id: string): Promise<HelperReply> => {
    const how = r()
    await sleep(3000)
    asking = true
    wobble()
    asking = false
    if (how < 0.2) return no('zgoda', 'Okno zgody zostało odrzucone.')
    if (how < 0.25) { await sleep(118_000); return no('zgoda', 'Okno zgody zostało odrzucone.') }
    if (how < 0.28) return no('zajete', 'Kwarantanna jest zajęta.')
    if (id === 't-far') return ok()
    const run = runAdmin(ticket)
    if (chance(0.12)) { await sleep(200); killAgent('consent') }
    return run
  }
  const link = {
    service: (cmd: string, args: Record<string, unknown> = {}) => trace(cmd, () => viaAgent(() => nearDo(cmd, args))),
    agent: (cmd: string, args: Record<string, unknown> = {}) => trace(cmd, () => viaAgent(() => farDo(cmd, args), cmd === 'net.list' ? 60_000 : 20 * 60_000)),
    consent: (id: string) => trace(`zgoda ${id}`, () => viaAgent(() => consent(id), 24 * 60 * 60_000))
  }
  const b = createBin({ link: link as never, books: memBooks(), engine: { items: async () => [], bin: async () => undefined } as never, settings: () => ({ keep: [], problem: undefined }), awake: (w) => w(), log: () => undefined })
  return { b, things, r, chance, disk, phase }
}
export const until = async <X>(work: Promise<X>, max = 20_000): Promise<X> => {
  let done = false
  let out: X | undefined
  let err: unknown
  work.then((x) => ((out = x), (done = true)), (e: unknown) => ((err = e), (done = true)))
  for (let i = 0; i < max && !done; i++) await vi.advanceTimersByTimeAsync(500)
  if (!done) throw new Error('wisi')
  if (err) throw err as Error
  return out as X
}
