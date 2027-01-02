/** What the service remembers of the list of the quarantine, and the difference between two lists (docs/kontrakty.md 6, T758–T760). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { able, Tool, type Answer } from './quarantine-tool'

let tool: Tool
beforeAll(() => {
  if (able) tool = new Tool()
}, 180_000)
afterAll(() => tool?.remove())

const id = (n: number): string => n.toString(16).padStart(32, '0')
/** References of NTFS: the number in the file table below, how often it was used above. */
const ref = (record: number, used = 1): string => ((BigInt(used) << 48n) | BigInt(record)).toString()

describe.skipIf(!able)('the changes of a disk', () => {
  /** USN_RECORD_V2 without what the program does not read. */
  const record = (file: string, parent: string, name = 'plik.txt', major = 2): Buffer => {
    const b = Buffer.alloc((60 + 2 * name.length + 7) & ~7)
    b.writeUInt32LE(b.length, 0)
    b.writeUInt16LE(major, 4)
    b.writeBigUInt64LE(BigInt(file), 8)
    b.writeBigUInt64LE(BigInt(parent), 16)
    b.writeUInt16LE(2 * name.length, 56)
    b.writeUInt16LE(60, 58)
    b.write(name, 60, 'utf16le')
    return b
  }
  const answer = (next: number, ...records: Buffer[]): Buffer => {
    const head = Buffer.alloc(8)
    head.writeBigInt64LE(BigInt(next))
    return Buffer.concat([head, ...records])
  }
  const read = (b: Buffer, length = b.length, room = 64): Answer => tool.ask({ of: 'changes', answer: Buffer.concat([b, Buffer.alloc(room)]).toString('base64'), length })[0]!

  it('each of them names the file and the folder it lies in', () => {
    expect(read(answer(4096, record(ref(77, 3), ref(5, 5)), record(ref(78), ref(77, 3), 'dłuższa nazwa.docx')))).toMatchObject({ next: 4096, touched: [[ref(77, 3), ref(5, 5)], [ref(78), ref(77, 3)]] })
    expect(read(answer(8))).toMatchObject({ next: 8, touched: [] })
  })

  it('a record that is not as it should be is no reason to believe that nothing happened', () => {
    const one = record(ref(77), ref(5))
    const long = Buffer.from(one), none = Buffer.from(one), odd = Buffer.from(one)
    long.writeUInt32LE(one.length + 8, 0)
    none.writeUInt32LE(0, 0)
    odd.writeUInt32LE(one.length - 4, 0)
    for (const b of [long, none, odd, record(ref(77), ref(5), 'x', 3)]) expect(read(answer(4096, one, b)).error, b.toString('hex', 0, 8)).toBeTruthy()
    for (const length of [0, 7, 8 + one.length - 1, 12]) expect(read(answer(4096, one), length).error, `${length}`).toBeTruthy()
    // Cut off where the memory for it ends, too: an error the service knows, and not one that ends the whole command.
    for (const rest of [1, 3, 8]) expect(read(answer(4096, one, one.subarray(0, rest)), undefined, 0).error, `${rest}`).toContain('nieznany zapis')
  })
})

interface Place { name: string; number: string }
type Step = Record<string, unknown>
const STORE = ref(40)
const at = (n: number, used = 1): Place => ({ name: id(n), number: ref(100 + n, used) })
/** A look at a disk: `touched` since the last one (file, folder); null = the log does not reach back that far. */
const look = (places: Place[], touched: [string, string][] | null = [], more: Step = {}): Step => ({ look: 'd1', log: 'l1', touched, places, ...more })
const keep = (n: number, more: Step = {}): Step => ({ keep: id(n), things: [id(n)], done: true, ...more })

describe.skipIf(!able)('what the service remembers', () => {
  /** For every look: what has to be read, what has to be put in order, and the things that are known. */
  const run = (...steps: Step[]): { read: string[]; due: string[]; things: string[] }[] => {
    const a = tool.ask({ of: 'memory', steps })[0]!
    expect(a.error).toBeUndefined()
    return a.looks as never
  }
  const all = (...n: number[]): { read: string[]; due: string[]; things: string[] } => ({ read: n.map(id), due: n.map(id), things: [] })
  const known = (...n: number[]): { read: string[]; due: string[]; things: string[] } => ({ read: [], due: [], things: n.map(id) })

  it('what was read once is not read again until somebody touches it', () => {
    const places = [at(1), at(2), at(3)]
    expect(run(look(places), keep(1), keep(2), keep(3), look(places), look(places, [[ref(900), ref(901)]]), look(places, [[ref(900), places[1]!.number]]), look(places))).toEqual([all(1, 2, 3), known(1, 2, 3), known(1, 2, 3), { read: [id(2)], due: [id(2)], things: [id(1), id(3)] }, { read: [id(2)], due: [id(2)], things: [id(1), id(3)] }])
  })

  it('a change of the folder itself counts like one of what lies in it', () => {
    expect(run(look([at(1)]), keep(1), look([at(1)], [[at(1).number, STORE]]))[1]).toEqual(all(1))
  })

  it('a group is known by the folder of its things as well', () => {
    const items = ref(700, 2), things = [id(11), id(12)]
    expect(run(look([at(1)]), keep(1, { items, things }), look([at(1)]), look([at(1)], [[ref(5000), items]]))).toEqual([all(1), { read: [], due: [], things }, all(1)])
    expect(run(look([at(1)]), keep(1, { items, things }), look([at(1)], [[items, at(1).number]]))[1]).toEqual(all(1))
  })

  it('a folder that came or went is seen without the log, and another one under an old name is another one', () => {
    expect(run(look([at(1), at(2)]), keep(1), keep(2), look([at(2), at(3)]), look([at(2), at(3)]))).toEqual([all(1, 2), { read: [id(3)], due: [id(3)], things: [id(2)] }, { read: [id(3)], due: [id(3)], things: [id(2)] }])
    expect(run(look([at(1)]), keep(1), look([at(1, 2)]))[1]).toEqual(all(1))
    // Gone and back again under the same number: nobody says what happened to it meanwhile.
    expect(run(look([at(1)]), keep(1), look([]), look([at(1)]))[2]).toEqual(all(1))
  })

  it('without the whole log everything is read: another one, one that is too short, none at all, another disk', () => {
    for (const more of [{ log: 'l2' }, { touched: null }, { log: null }, { look: 'd2' }]) expect(run(look([at(1)]), keep(1), look([at(1)], [], more))[1], JSON.stringify(more)).toEqual(all(1))
    // On a disk without one nothing is remembered.
    expect(run(look([at(1)], [], { log: null }), keep(1), look([at(1)], [], { log: null }))[1]).toEqual(all(1))
    // And each disk has its own.
    expect(run(look([at(1)]), keep(1), look([at(1)], [], { look: 'd2' }), keep(1), look([at(1)]), look([at(1)], [], { look: 'd2' })).slice(2)).toEqual([known(1), known(1)])
  })

  it('a disk without a log takes no room in the memory from the others, however often it is looked at', () => {
    const bare = [1, 2].flatMap(() => [look([at(1), at(2)], [], { look: 'd2', log: null }), keep(1, { things: [id(1), id(11)] }), keep(2)])
    const many = Array.from({ length: 500 }, () => bare).flat()
    expect(run({ most: 5 }, ...many, look([at(3), at(4)]), keep(3), keep(4), look([at(3), at(4)])).at(-1)).toEqual(known(3, 4))
  })

  it('a disk that was away is read anew, and so is everything after a failure nobody foresaw', () => {
    expect(run(look([at(1)]), keep(1), { only: ['d1'] }, look([at(1)]), { only: ['d2'] }, look([at(1)]))).toEqual([all(1), known(1), all(1)])
    expect(run(look([at(1)]), keep(1), { forget: true }, look([at(1)]))[1]).toEqual(all(1))
  })

  it('what was read before a change is not remembered as if it had been read after it', () => {
    // Another command has looked meanwhile, and the change is told only once.
    expect(run(look([at(1)]), look([at(1)], [[ref(900), at(1).number]]), keep(1, { look: 0 }), look([at(1)]))[2]).toEqual(all(1))
    // Of the folder with the things of a group nobody knew at that moment that it belongs to it.
    expect(run(look([at(1)]), look([at(1)], [[ref(900), ref(700)]]), keep(1, { look: 0, items: ref(700) }), look([at(1)]))[2]).toEqual(all(1))
    expect(run(look([at(1)]), { forget: true }, look([at(1)]), keep(1, { look: 0 }), look([at(1)]))[2]).toEqual(all(1))
  })

  it('another look in between, at which nothing had changed, does not make an entry be read twice', () => {
    expect(run(look([at(1), at(2)]), look([at(1), at(2)], [[ref(900), at(2).number]]), keep(1, { look: 0 }), keep(2, { look: 0 }), look([at(1), at(2)]))[2]).toEqual({ read: [id(2)], due: [id(2)], things: [id(1)] })
  })

  it('what has to be counted each time is read each time, and what is not finished is looked after each time', () => {
    expect(run(look([at(1), at(2)]), keep(1, { things: null }), keep(2, { done: false }), look([at(1), at(2)]))[1]).toEqual({ read: [id(1)], due: [id(2)], things: [id(2)] })
  })

  it('above the limit it is as it was before: what does not fit is read each time', () => {
    const places = [at(1), at(2), at(3)], two = (n: number): Step => keep(n, { things: [id(10 * n), id(10 * n + 1)] })
    expect(run({ most: 4 }, look(places), two(1), two(2), two(3), look(places))[1]).toEqual({ read: [id(3)], due: [], things: [1, 2].flatMap((n) => [id(10 * n), id(10 * n + 1)]) })
    // What goes makes room.
    expect(run({ most: 4 }, look(places), two(1), two(2), look([at(2), at(3)]), two(3), look([at(2), at(3)]))[2]!.read).toEqual([])
    // So many folders are not even remembered by name.
    expect(run({ most: 2 }, look(places), keep(1), look(places))[1]).toEqual(all(1, 2, 3))
  })
})

const DAY = 86_400_000
interface Shown { id: string; path: string; dir: boolean; bytes: number; files: number; movedAt: number; reason: string; ends: number; shared?: boolean; partial?: boolean }
const shown = (n: number, more: Partial<Shown> = {}): Shown => ({ id: id(n), path: `C:\\Próba\\plik ${n}.txt`, dir: false, bytes: 1000 + n, files: 1, movedAt: 5000 - n, reason: 'Powód', ends: 30 * DAY, ...more })

describe.skipIf(!able)('the list', () => {
  const lists = (...l: { items: Shown[]; now?: number }[]): Answer => tool.ask({ of: 'lists', lists: l.map((x) => ({ now: 1000, ...x })) })[0]!
  const since = (was: Shown[], is: Shown[], times: [number, number] = [1000, 1000]): { changed: Answer[]; gone: string[] } => lists({ items: was, now: times[0] }, { items: is, now: times[1] }).since as never
  const versions = (...l: { items: Shown[]; now?: number }[]): string[] => lists(...l).versions as string[]

  it('is from the one that came last to the one that came first, and two of one moment by their number', () => {
    const a = lists({ items: [shown(3, { movedAt: 7 }), shown(1, { movedAt: 7 }), shown(2, { movedAt: 9 }), shown(4, { movedAt: 8 })] })
    expect((a.items as Answer[]).map((i) => i.id)).toEqual([2, 4, 1, 3].map(id))
  })

  it('says of a thing what the window knows, and nothing more', () => {
    const a = lists({ items: [shown(1), shown(2, { shared: true }), shown(3, { partial: true, dir: true, files: 7 })], now: 30 * DAY })
    expect(a.items).toEqual([
      { id: id(1), path: 'C:\\Próba\\plik 1.txt', dir: false, bytes: 1001, files: 1, movedAt: 4999, expired: true, reason: 'Powód' },
      { id: id(2), path: 'C:\\Próba\\plik 2.txt', dir: false, bytes: 1002, files: 1, movedAt: 4998, expired: true, reason: 'Powód', shared: true },
      { id: id(3), path: 'C:\\Próba\\plik 3.txt', dir: true, bytes: 1003, files: 7, movedAt: 4997, expired: true, reason: 'Powód', partial: true },
    ])
  })

  it('has the same version for the same things, in whatever order they were read, and another for any difference', () => {
    const [a, b, c] = [shown(1), shown(2), shown(3)]
    const v = versions({ items: [a, b, c] }, { items: [c, a, b] })
    expect(v[0]).toMatch(/^[0-9a-f]{32}$/)
    expect(v[1]).toBe(v[0])
    const others: Partial<Shown>[] = [{ bytes: 5 }, { files: 2 }, { path: 'D:\\Próba\\plik 2.txt' }, { reason: 'Inny' }, { shared: true }, { partial: true }, { dir: true }, { movedAt: 4990 }, { id: id(9) }]
    const all = versions({ items: [a, b, c] }, { items: [a, c] }, { items: [] }, ...others.map((o) => ({ items: [a, { ...b, ...o }, c] })), { items: [a, b, c], now: 30 * DAY })
    expect(new Set(all).size).toBe(all.length)
    // What one field loses another does not make up for.
    expect(new Set(versions({ items: [shown(1, { path: 'C:\\ab', reason: 'c' })] }, { items: [shown(1, { path: 'C:\\a', reason: 'bc' })] })).size).toBe(2)
  })

  it('the difference to an earlier one is what came, what changed and what went', () => {
    const [a, b, c, d] = [shown(1), shown(2), shown(3), shown(4)]
    expect(since([a, b, c], [a, b, c])).toEqual({ changed: [], gone: [] })
    const r = since([a, b, c], [a, { ...c, bytes: 7 }, d])
    expect(r.gone).toEqual([b.id])
    expect(r.changed.map((i) => [i.id, i.bytes])).toEqual([[c.id, 7], [d.id, d.bytes]])
    expect(since([], [a]).changed).toHaveLength(1)
    expect(since([a], [])).toEqual({ changed: [], gone: [a.id] })
    for (const o of [{ shared: true }, { partial: true }, { path: 'D:\\x' }, { reason: 'Inny' }, { files: 3 }, { dir: true }, { movedAt: 1 }]) expect(since([a], [{ ...a, ...o }]).changed, JSON.stringify(o)).toHaveLength(1)
  })

  it('a thing whose time is over in between is in the difference though nobody touched it', () => {
    const r = since([shown(1), shown(2, { ends: 60 * DAY })], [shown(1), shown(2, { ends: 60 * DAY })], [30 * DAY - 1, 30 * DAY])
    expect(r).toMatchObject({ changed: [{ id: id(1), expired: true }], gone: [] })
  })

  it('applied to the earlier list it gives the later one, whatever happened', () => {
    let seed = 7
    const random = (n: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
    for (let round = 0; round < 20; round++) {
      const was = Array.from({ length: 60 }, (_, i) => shown(i)).filter(() => random(3))
      const is = Array.from({ length: 60 }, (_, i) => shown(i, random(4) ? {} : { bytes: random(3) })).filter(() => random(3))
      const a = lists({ items: was }, { items: is }), r = a.since as { changed: Answer[]; gone: string[] }
      const mine = new Map((lists({ items: was }).items as Answer[]).map((i) => [i.id, i]))
      for (const g of r.gone) expect(mine.delete(g)).toBe(true)
      for (const i of r.changed) mine.set(i.id, i)
      expect([...mine.values()].sort((x, y) => (y.movedAt as number) - (x.movedAt as number))).toEqual(a.items)
    }
  })

  it('two of them are remembered, and the same one again does not push out the other', () => {
    const [a, b, c] = [shown(1), shown(2), shown(3)]
    const found = (...l: Shown[][]): boolean[] => lists(...l.map((items) => ({ items }))).found as boolean[]
    expect(found([a], [a, b], [a, b, c])).toEqual([false, true, true])
    expect(found([a], [a, b], [a, b], [a, b])).toEqual([true, true, true, true])
    expect(tool.ask({ of: 'lists', most: 2, lists: [{ items: [a, b, c], now: 1 }] })[0]!.found).toEqual([false])
  })
})
