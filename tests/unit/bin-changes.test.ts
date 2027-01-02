/** The list of the quarantine as a difference: what it is made of, and that the window asks the service for nothing more (T760). */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applied, differenceOf, newestFirst } from '@shared/binNews'
import { CH } from '@shared/channels'
import type { HelperReply } from '@shared/protocol'
import type { PutItem, QuarantineItem } from '@shared/quarantine'
import { registerBin } from '../../src/main/ipc/bin'
import { createBin } from '../../src/main/quarantine'
import { createNetBooks } from '../../src/main/quarantine/netBooks'

const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000)
/** mulberry32 */
function dice(seed: number): (n: number) => number {
  let a = seed
  return (n) => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * n)
  }
}
const thing = (n: number, o: Partial<QuarantineItem> = {}): QuarantineItem => ({ id: n.toString(16).padStart(32, '0'), path: `C:\\x\\${n}.tmp`, dir: false, bytes: 10 + n, files: 1, movedAt: 1000 + (n >> 2), expired: false, reason: 'Próba', ...o })
/** What a list may look like a while later: something came, something went, something is different. */
function later(roll: (n: number) => number, was: readonly QuarantineItem[], from: number): QuarantineItem[] {
  const now = was.filter(() => roll(5) > 0).map((i) => (roll(6) ? i : roll(2) ? { ...i, bytes: i.bytes + 1, partial: true } : { ...i, expired: !i.expired }))
  for (let i = roll(4); i > 0; i--) now.push(thing(from + i, { movedAt: 1000 + roll(8) }))
  return now.sort(newestFirst)
}

describe('the difference of two lists', () => {
  it(`laid on the first one gives the second, whatever happened (seed ${SEED})`, () => {
    const roll = dice(SEED)
    let was = Array.from({ length: 30 }, (_, n) => thing(n)).sort(newestFirst)
    for (let step = 1; step < 300; step++) {
      const now = later(roll, was, 100 * step)
      const d = differenceOf(was, structuredClone(now))
      expect(applied(structuredClone(was), d), `krok ${step}`).toEqual(now)
      was = now
    }
  })

  it('names only what is different, by everything a thing has', () => {
    const was = [thing(1), thing(2), thing(3)].sort(newestFirst)
    expect(differenceOf(was, structuredClone(was))).toEqual({ changed: [], gone: [], total: 3 })
    for (const o of [{ path: 'D:\\x' }, { dir: true }, { bytes: 1 }, { files: 2 }, { movedAt: 5 }, { expired: true }, { reason: 'Inny' }, { partial: true }, { shared: true }, { share: '\\\\serwer\\a' }, { foreign: 'obca' as const }]) {
      expect(differenceOf(was, [thing(1), thing(2, o), thing(3)]).changed, JSON.stringify(o)).toEqual([thing(2, o)])
      // And back: what it no longer has is a difference too.
      expect(differenceOf([thing(1), thing(2, o), thing(3)], was).changed, JSON.stringify(o)).toEqual([thing(2)])
    }
    expect(differenceOf(was, [thing(3), thing(4)])).toEqual({ changed: [thing(4)], gone: [thing(1).id, thing(2).id].sort(), total: 2 })
  })

  it('has the order of the service: the newest first, and of one moment by the number', () => {
    expect([thing(2, { movedAt: 5 }), thing(3, { movedAt: 9 }), thing(1, { movedAt: 5 })].sort(newestFirst).map((i) => i.id)).toEqual([3, 1, 2].map((n) => thing(n).id))
  })

  it('that does not fit the list is none: what it takes away was not there, or the number is another', () => {
    const was = [thing(1), thing(2)]
    expect(applied(was, { changed: [], gone: [thing(3).id], total: 2 })).toBeNull()
    expect(applied(was, { changed: [], gone: [], total: 3 })).toBeNull()
    expect(applied(was, { changed: [thing(3)], gone: [thing(1).id], total: 3 })).toBeNull()
    // Nothing to do: the same list, so that nobody draws it again.
    expect(applied(was, { changed: [], gone: [], total: 2 })).toBe(was)
  })
})

let dir: string
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'rs-bin-zmiany-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/**
 * A service that remembers the last two lists, as the real one; `old`: that of 1.1.5, which passes over `since`. `page`: things in a page.
 * `asks`: happens before the list is looked at; `part`: what a part on its way to the quarantine waits for.
 */
function service(o: { old?: true; page?: number; answer?: (args: Record<string, unknown>) => HelperReply | null; asks?: (args: Record<string, unknown>) => Promise<void>; part?: () => Promise<void> } = {}) {
  const { page = 4 } = o
  const ok = (r: Record<string, unknown>): HelperReply => ({ re: 1, ok: true, ...r })
  const state = { lying: [] as QuarantineItem[], gaps: [] as string[], version: 1 }
  let told: { version: string; items: QuarantineItem[] }[] = []
  const asked: Record<string, unknown>[] = []
  const answer = async (cmd: string, args: Record<string, unknown> = {}): Promise<HelperReply> => {
    if (cmd === 'journal.list') return ok({ entries: [], total: 0 })
    if (cmd === 'q.restore') {
      const ids = args.ids as string[]
      const results = state.lying.filter((i) => ids.includes(i.id)).map(({ id, path }) => ({ id, path }))
      Object.assign(state, { lying: state.lying.filter((i) => !ids.includes(i.id)), version: state.version + 1 })
      return ok({ results })
    }
    if (cmd === 'q.put') {
      await o.part?.()
      const came = (args.items as PutItem[]).map((i) => thing(i.record, { path: i.path, movedAt: Date.now() }))
      Object.assign(state, { lying: [...state.lying, ...came].sort(newestFirst), version: state.version + 1 })
      return ok({ results: came.map(({ id, path }) => ({ id, path })) })
    }
    if (cmd !== 'q.list') throw new Error(cmd)
    asked.push(args)
    await o.asks?.(args)
    const version = `${state.version}`.padStart(32, 'a')
    const was = told.find((t) => t.version === args.since)
    const ordinary = (): HelperReply => ok({ items: state.lying.slice(args.offset as number, (args.offset as number) + page), total: state.lying.length, version, gaps: state.gaps })
    const own = o.answer?.(args)
    if (own) return own
    if (!o.old && told[0]?.version !== version) told = [{ version, items: [...state.lying] }, ...told].slice(0, 2)
    return was ? ok({ ...differenceOf(was.items, state.lying), since: was.version, version, gaps: state.gaps }) : ordinary()
  }
  const b = createBin({ link: { service: answer, consent: async () => ok({}), agent: async (cmd) => ok(cmd === 'volumes' ? { volumes: [], silent: [] } : { items: [], total: 0, version: 1, gaps: [] }) }, books: createNetBooks({ journal: join(dir, 'j.json'), bins: join(dir, 'b.json'), purges: join(dir, 'p.json'), moves: join(dir, 'm.json'), log: () => undefined }), engine: { items: async () => [], bin: async () => undefined } as never, settings: () => ({ keep: [], problem: undefined }), awake: (w) => w(), log: () => undefined })
  return {
    asked,
    forget: () => void (told = []),
    lie: (items: QuarantineItem[], gaps: string[] = []) => void Object.assign(state, { lying: [...items].sort(newestFirst), gaps, version: state.version + 1 }),
    lying: () => state.lying,
    restore: (ids: string[]) => b.restore(ids),
    put: (items: PutItem[]) => b.putMeasured(items, 'Próba'),
    async read(): Promise<{ items: QuarantineItem[]; gaps: string[] }> {
      asked.length = 0
      const r = await b.list()
      if (!r.ok) throw new Error(r.error)
      return r.value
    }
  }
}

describe('a list that is known already', () => {
  it(`is asked for as a difference, in one question, and is the same as one read whole (seed ${SEED})`, async () => {
    const roll = dice(SEED)
    const t = service()
    t.lie(Array.from({ length: 11 }, (_, n) => thing(n)), ['Dysk D nie jest podłączony.'])
    expect(await t.read()).toMatchObject({ items: t.lying(), gaps: ['Dysk D nie jest podłączony.'] })
    expect(t.asked).toEqual([{ offset: 0 }, { offset: 4 }, { offset: 8 }])
    for (let step = 1; step < 40; step++) {
      t.lie(later(roll, t.lying(), 100 * step), step % 3 ? [] : [`Zdanie ${step}.`])
      const now = await t.read()
      expect(now.items, `krok ${step}`).toEqual(t.lying())
      expect(now.gaps).toEqual(step % 3 ? [] : [`Zdanie ${step}.`])
      expect(t.asked).toEqual([{ offset: 0, since: expect.any(String) as string }])
    }
  })

  it('a service that no longer knows it gives the first page, and the reading goes on from there', async () => {
    const t = service()
    t.lie(Array.from({ length: 6 }, (_, n) => thing(n)))
    await t.read()
    t.lie(Array.from({ length: 9 }, (_, n) => thing(n + 20)))
    t.forget()
    expect((await t.read()).items).toEqual(t.lying())
    expect(t.asked).toEqual([{ offset: 0, since: expect.any(String) as string }, { offset: 4 }, { offset: 8 }])
    await t.read()
    expect(t.asked).toHaveLength(1)
  })

  it('an older service, which knows no differences, gives the first page, and the reading goes on from there', async () => {
    const t = service({ old: true })
    t.lie(Array.from({ length: 6 }, (_, n) => thing(n)))
    expect((await t.read()).items).toEqual(t.lying())
    for (const things of [11, 9, 1]) {
      t.lie(Array.from({ length: things }, (_, n) => thing(n + 20)))
      expect((await t.read()).items, `${things}`).toEqual(t.lying())
      // Nothing is read twice: that page is the first one.
      expect(t.asked, `${things}`).toEqual([{ offset: 0, since: expect.any(String) as string }, ...[4, 8].filter((offset) => offset < things).map((offset) => ({ offset }))])
    }
  })

  it('is read whole by whoever comes to look at it, when that was last done ten minutes ago, and not after an operation', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 })
    try {
      const minutes = (n: number): void => void vi.setSystemTime(Date.now() + n * 60_000)
      const t = service(), whole = [{ offset: 0 }, { offset: 4 }], difference = [{ offset: 0, since: expect.any(String) as string }]
      t.lie(Array.from({ length: 8 }, (_, n) => thing(n)))
      await t.read()
      expect(t.asked).toEqual(whole)
      minutes(9)
      await t.read()
      expect(t.asked).toEqual(difference)
      minutes(2)
      t.asked.length = 0
      expect(await t.restore([thing(7).id])).toMatchObject({ ok: true })
      expect(t.asked.length).toBeGreaterThan(0)
      for (const a of t.asked) expect([a]).toEqual(difference)
      await t.read()
      expect(t.asked).toEqual(whole)
      await t.read()
      expect(t.asked).toEqual(difference)
      // The clock of the computer was put right.
      minutes(-60)
      await t.read()
      expect(t.asked).toEqual(whole)
      // A page that came because the service had forgotten the list may be from its memory as well.
      minutes(9)
      t.forget()
      await t.read()
      minutes(2)
      await t.read()
      expect(t.asked).toEqual(whole)
    } finally {
      vi.useRealTimers()
    }
  })

  it('is not read whole while an operation goes on: between two pages there would be another part each time', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 })
    try {
      let waiting: (() => void) | null = null
      const turn = (): Promise<void> => new Promise((go) => setImmediate(go))
      /** The part that waits goes in, and the next one comes to wait. */
      const letIn = async (): Promise<void> => {
        const go = waiting
        waiting = null
        go?.()
        for (let i = 0; i < 20 && !waiting; i++) await turn()
      }
      const t = service({ page: 5000, part: () => new Promise((go) => (waiting = go)), asks: async (args) => (args.offset ? letIn() : undefined) })
      t.lie(Array.from({ length: 12_000 }, (_, n) => thing(n)))
      await t.read()
      vi.setSystemTime(Date.now() + 11 * 60_000)
      let over = false
      const put = t.put(Array.from({ length: 4000 }, (_, n) => ({ path: `C:\\y\\${n}.tmp`, record: 20_000 + n, seq: 1, bytes: 10, files: 1, stamp: 's' }))).finally(() => (over = true))
      while (!waiting) await turn()
      await letIn()
      expect((await t.read()).items).toEqual(t.lying())
      expect(t.lying().length).toBeGreaterThan(12_000)
      expect(t.lying().length).toBeLessThan(16_000)
      expect(t.asked).toEqual([{ offset: 0, since: expect.any(String) as string }])
      while (!over) await letIn()
      expect(await put).toMatchObject({ ok: true })
      // It is owed still, and nothing stands in its way now.
      expect((await t.read()).items).toEqual(t.lying())
      expect(t.lying()).toHaveLength(16_000)
      expect(t.asked).toEqual([0, 5000, 10_000, 15_000].map((offset) => ({ offset })))
    } finally {
      vi.useRealTimers()
    }
  })

  it('a difference that does not fit is not believed: everything is read once more', async () => {
    let wrong: Partial<HelperReply> | null = null
    const t = service({ answer: (args) => (wrong && args.since ? { re: 1, ok: true, since: args.since, version: 'b'.repeat(32), changed: [], gone: [], total: 2, gaps: [], ...wrong } : null) })
    const all = [thing(1), thing(2), thing(3)]
    for (const w of [{ total: 2 }, { gone: [thing(9).id], total: 3 }, { total: undefined }, { changed: undefined, total: 3 }, { gone: undefined, total: 3 }, { since: 'c'.repeat(32), total: 3 }]) {
      wrong = null
      t.lie(all)
      t.forget()
      await t.read()
      wrong = w
      expect((await t.read()).items, JSON.stringify(w)).toEqual(t.lying())
      expect(t.asked, JSON.stringify(w)).toEqual([{ offset: 0, since: expect.any(String) as string }, { offset: 0 }])
    }
  })

  it('after an error it is read whole', async () => {
    let broken = false
    const t = service({ answer: () => (broken ? { re: 1, ok: false, code: 'argument', error: 'Nieprawidłowa wersja listy.' } : null) })
    t.lie([thing(1)])
    await t.read()
    broken = true
    await expect(t.read()).rejects.toThrow('Nieprawidłowa wersja listy.')
    broken = false
    expect((await t.read()).items).toEqual([thing(1)])
    expect(t.asked).toEqual([{ offset: 0 }])
  })
})

it('the window gets a number with each list, and a change as the difference to the last one', async () => {
  const handlers = new Map<string, () => Promise<unknown>>()
  const sent: [string, unknown][] = []
  let change: (now: unknown) => void = () => undefined
  const all = [thing(1), thing(2), thing(3)].sort(newestFirst)
  const none = new Proxy({}, { get: () => () => undefined }) as never
  const bin = { list: async () => ({ ok: true, value: { items: all, gaps: [] } }), onChange: (cb: typeof change) => void (change = cb), onProgress: () => undefined } as never
  registerBin({ handle: ((channel: string, _: unknown, work: () => Promise<unknown>) => void handlers.set(channel, work)) as never, send: (channel, what) => void sent.push([channel, what]), bin, programs: none, clean: none, files: none })
  expect(await handlers.get(CH.binList)!()).toEqual({ ok: true, value: { items: all, gaps: [], version: 1 } })
  change({ ok: true, value: { items: all.slice(1), gaps: ['Zdanie.'] } })
  expect(sent).toEqual([[CH.binChanged, { since: 1, version: 2, changed: [], gone: [all[0]!.id], total: 2, rest: { gaps: ['Zdanie.'] } }]])
})
