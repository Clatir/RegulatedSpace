/** What the window hears after a change is the difference to what it has, and its page shows the same as a list read whole (T760). */
import { beforeEach, describe, expect, it } from 'vitest'
import type { Outcome } from '@shared/api'
import type { BinContent } from '@shared/bin'
import { createNews, type BinNews } from '@shared/binNews'
import type { QuarantineItem } from '@shared/quarantine'

const thing = (n: number, o: Partial<QuarantineItem> = {}): QuarantineItem => ({ id: n.toString(16).padStart(32, '0'), path: `C:\\x\\${n}.tmp`, dir: false, bytes: 10, files: 1, movedAt: 1000 - n, expired: false, reason: 'Próba', ...o })
const many = (n: number): QuarantineItem[] => Array.from({ length: n }, (_, i) => thing(i))
const ok = (items: QuarantineItem[], o: Partial<BinContent> = {}): Outcome<BinContent> => ({ ok: true, value: { items, gaps: [], ...o } })

/** The main process: what it has read last, and how it tells the window (src/main/ipc/bin.ts). Whatever arrives is a copy. */
let content: Outcome<BinContent> = ok([])
const { whole, news } = createNews()
const sent: BinNews[] = []
let lists = 0
/** A reading that takes a while: what it brings is what is there at its end. */
let slow: Promise<void> | null = null
let hear: (news: BinNews) => void = () => undefined
/** A message that gets lost on its way. */
let lost = false
const change = (now: Outcome<BinContent>): void => {
  sent.push(structuredClone(news((content = now))))
  if (!lost) hear(structuredClone(sent.at(-1)!))
}
;(globalThis as { window?: unknown }).window = {
  rs: { bin: { list: async () => (lists++, slow && (await slow), structuredClone(whole(content))), onChange: (cb: typeof hear) => void (hear = cb), onProgress: () => undefined } }
}
const { listenToBin, reloadBin, useBin } = await import('../../src/renderer/features/quarantine/store')
const settled = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
  await new Promise((r) => setTimeout(r, 5))
}

beforeEach(async () => {
  lost = false
  listenToBin()
  content = ok(many(50))
  await reloadBin()
  sent.length = 0
  lists = 0
})

describe('a change of the quarantine', () => {
  it('comes to the window as the difference alone, and the page shows what was read', () => {
    const before = useBin.getState().changes
    const now = [...many(50).slice(2), thing(60), thing(5, { bytes: 11 })].filter((i, at, all) => all.findLastIndex((x) => x.id === i.id) === at).sort((a, b) => b.movedAt - a.movedAt)
    change(ok(now, { gaps: ['Dysk D nie jest podłączony.'] }))
    expect(sent).toMatchObject([{ gone: [thing(0).id, thing(1).id], changed: [thing(5, { bytes: 11 }), thing(60)], total: 49 }])
    expect(JSON.stringify(sent)).not.toContain(thing(7).id)
    expect(useBin.getState()).toMatchObject({ items: now, gaps: ['Dysk D nie jest podłączony.'], error: null, changes: before + 1 })
    change(ok(now))
    expect(useBin.getState()).toMatchObject({ items: now, gaps: [], changes: before + 2 })
    expect(lists).toBe(0)
  })

  it('that is most of the list comes as the whole list', () => {
    change(ok(many(200)))
    expect(sent[0]).not.toHaveProperty('since')
    expect(useBin.getState().items).toEqual(many(200))
    change(ok(many(201)))
    expect(sent[1]).toMatchObject({ changed: [thing(200)] })
    expect(useBin.getState().items).toEqual(many(201))
    expect(lists).toBe(0)
  })

  it('a message that got lost is noticed with the next one, and the list is read', async () => {
    lost = true
    change(ok(many(49)))
    lost = false
    const before = useBin.getState().changes
    change(ok(many(48)))
    // Not a list that somebody would count with.
    expect(useBin.getState()).toMatchObject({ items: many(50), changes: before })
    await settled()
    expect(useBin.getState()).toMatchObject({ items: many(48), changes: before + 1 })
    expect(lists).toBe(1)
    change(ok(many(47)))
    expect(useBin.getState().items).toEqual(many(47))
    expect(lists).toBe(1)
    // Also when the number of things would be right.
    const other = (...n: number[]): QuarantineItem[] => many(47).map((i, at) => (n.includes(at) ? thing(at, { bytes: 99 }) : i))
    lost = true
    change(ok(other(5)))
    lost = false
    change(ok(other(5, 6)))
    await settled()
    expect(useBin.getState().items).toEqual(other(5, 6))
  })

  it('while the window is reading, whichever comes first, ends with what is there now', async () => {
    const reading = reloadBin()
    change(ok(many(40)))
    await reading
    await settled()
    expect(useBin.getState()).toMatchObject({ items: many(40), error: null })
    change(ok(many(39)))
    await settled()
    expect(useBin.getState().items).toEqual(many(39))
    // A whole list needs nothing else, and the reading from before it comes after it.
    const older = reloadBin()
    change(ok(many(200)))
    await older
    await settled()
    expect(useBin.getState().items).toEqual(many(200))
  })

  it('a list that was read after a change, and not before it, comes to the page although the change was told first', async () => {
    let end: () => void = () => undefined
    slow = new Promise<void>((go) => (end = go))
    const asked = reloadBin()
    change(ok(many(40)))
    change({ ok: false, error: 'Usługa nie odpowiada.' })
    expect(useBin.getState()).toMatchObject({ items: many(40), error: 'Usługa nie odpowiada.' })
    content = ok(many(30))
    slow = null
    end()
    await asked
    expect(useBin.getState()).toMatchObject({ items: many(30), error: null })
    // And it is the one the next difference is about.
    change(ok(many(29)))
    expect(useBin.getState().items).toEqual(many(29))
    expect(lists).toBe(1)
  })

  it('after an error the last content stays with its sentence, and the next one comes whole', () => {
    change({ ok: false, error: 'Usługa nie odpowiada.' })
    expect(useBin.getState()).toMatchObject({ items: many(50), error: 'Usługa nie odpowiada.' })
    change(ok(many(49)))
    expect(sent[1]).not.toHaveProperty('since')
    expect(useBin.getState()).toMatchObject({ items: many(49), error: null })
  })
})
