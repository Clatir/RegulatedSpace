import { describe, expect, it } from 'vitest'
import { PageCache, wholeRange } from '../../src/renderer/lib/pagedRows'

const settled = () => new Promise((r) => setTimeout(r, 0))

function source(total: number) {
  const asked: number[] = []
  const fetch = async (offset: number, limit: number) => {
    asked.push(offset)
    return { total, rows: Array.from({ length: Math.min(limit, total - offset) }, (_, i) => offset + i) }
  }
  return { asked, fetch }
}

describe('strony długiej listy', () => {
  it('pyta raz o stronę, także gdy o nią proszą dwa razy, zanim dojdzie', async () => {
    const s = source(1000)
    const c = new PageCache(s.fetch, 100)
    expect(c.total).toBeNull()
    c.ensure(0, 30)
    c.ensure(10, 40)
    await settled()
    expect(s.asked).toEqual([0])
    expect(c.total).toBe(1000)
    expect(c.rowAt(42)).toBe(42)
    expect(c.rowAt(100)).toBeUndefined()
  })

  it('cały zakres przychodzi także spoza widoku, a błąd kończy czekanie', async () => {
    const s = source(1000)
    const c = new PageCache(s.fetch, 100)
    c.ensure(0, 10)
    await wholeRange(c, 50, 640, (i) => c.rowAt(i) !== undefined)
    expect([c.rowAt(50), c.rowAt(333), c.rowAt(639)]).toEqual([50, 333, 639])
    const bad = new PageCache<number>(async () => Promise.reject(new Error('Dysk nie odpowiada.')), 100)
    await wholeRange(bad, 0, 300, () => false)
    expect(bad.error).toContain('Dysk nie odpowiada.')
  })

  it('długi zakres sprawdza każdy wiersz raz, a nie od początku po każdej stronie', async () => {
    let here = 0
    let looked = 0
    let tell = (): void => undefined
    const list = { error: null, ensure: () => queueMicrotask(() => ((here += 100), tell())), subscribe: (cb: () => void) => ((tell = cb), () => undefined) }
    await wholeRange(list, 0, 20_000, (i) => (looked++, i < here))
    expect(looked).toBeLessThan(21_000)
  })

  it('zakres na granicy stron bierze obie', async () => {
    const s = source(1000)
    const c = new PageCache(s.fetch, 100)
    c.ensure(95, 105)
    await settled()
    expect(s.asked).toEqual([0, 100])
    expect([c.rowAt(99), c.rowAt(100)]).toEqual([99, 100])
  })

  it('trzyma tylko ostatnio używane strony', async () => {
    const s = source(10_000)
    const c = new PageCache(s.fetch, 100, 2)
    for (const at of [0, 100]) c.ensure(at, at + 1)
    await settled()
    c.ensure(0, 1)
    c.ensure(200, 201)
    await settled()
    expect(c.rowAt(0)).toBe(0)
    expect(c.rowAt(200)).toBe(200)
    expect(c.rowAt(100)).toBeUndefined()
  })

  it('błąd zostaje zdaniem i nie jest ponawiany w kółko; reset pyta od nowa', async () => {
    let fail = true
    let calls = 0
    const c = new PageCache(async () => {
      calls++
      if (fail) throw new Error("Error invoking remote method 'rs:scan.children': Error: Skan został usunięty.")
      return { total: 1, rows: ['a'] }
    })
    c.ensure(0, 1)
    await settled()
    c.ensure(0, 1)
    expect([c.error, calls]).toEqual(['Skan został usunięty.', 1])
    fail = false
    c.reset()
    c.ensure(0, 1)
    await settled()
    expect([c.error, c.rowAt(0)]).toEqual([null, 'a'])
  })

  it('odświeżenie zostawia stare wiersze na widoku, aż dojdą nowe, i pyta tylko o te, które widać', async () => {
    let mark = 'a'
    const asked: number[] = []
    const c = new PageCache(async (offset: number, limit: number) => (asked.push(offset), { total: 300, rows: Array.from({ length: limit }, (_, i) => `${mark}${offset + i}`) }), 100)
    c.ensure(0, 201)
    await settled()
    mark = 'b'
    c.refresh()
    expect([c.total, c.rowAt(205)]).toEqual([300, 'a205'])
    c.ensure(200, 210)
    expect(c.rowAt(205)).toBe('a205')
    await settled()
    expect([c.rowAt(205), c.rowAt(5)]).toEqual(['b205', 'a5'])
    expect(asked).toEqual([0, 100, 200, 200])
    c.ensure(0, 1)
    await settled()
    expect(c.rowAt(5)).toBe('b5')
  })

  it('odpowiedź sprzed resetu jest porzucana', async () => {
    let answer: (v: { total: number; rows: string[] }) => void = () => undefined
    const c = new PageCache<string>(() => new Promise((r) => (answer = r)))
    c.ensure(0, 1)
    const late = answer
    c.reset()
    late({ total: 5, rows: ['stary'] })
    await settled()
    expect([c.total, c.rowAt(0)]).toEqual([null, undefined])
  })
})
