/** A group in the quarantine: one description, one list of what happened and one seal for up to a thousand files (docs/kontrakty.md 6, T750–T763). */
import { createHash } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { able, Tool, type Answer } from './quarantine-tool'

let tool: Tool
beforeAll(() => {
  if (able) tool = new Tool()
}, 180_000)
afterAll(() => tool?.remove())

const group = '0123456789abcdef0123456789ab0000'
const thing = (n: number): string => group.slice(0, 28) + (n + 1).toString(16).padStart(4, '0')

describe.skipIf(!able)('numbers of things and groups', () => {
  const ask = (id: string, n = 0): Answer => tool.ask({ of: 'group.id', id, n })[0]!

  it('the number of a thing is that of its group and its own, and looks like any other number', () => {
    for (const n of [0, 1, 14, 15, 999]) {
      expect(ask(group, n)).toMatchObject({ group: true, thing: thing(n), name: n.toString(16).padStart(4, '0') })
      expect(ask(thing(n))).toMatchObject({ group: false, of: group, number: n })
      expect(thing(n)).toMatch(/^[0-9a-f]{32}$/)
    }
    expect(ask(group)).toMatchObject({ of: null, number: -1 })
  })

  it('a number above the last thing of a group belongs to no group', () => {
    expect(ask(`${group.slice(0, 28)}03e8`)).toMatchObject({ of: group, number: 999 })
    for (const end of ['03e9', '0400', 'ffff']) expect(ask(group.slice(0, 28) + end), end).toMatchObject({ of: null, number: -1 })
  })

  it('every new number of a group is another one and ends the same way', () => {
    const made = tool.ask(...Array.from({ length: 50 }, () => ({ of: 'group.new' }))).map((a) => a.id as string)
    expect(new Set(made).size).toBe(50)
    for (const id of made) expect(id).toMatch(/^[0-9a-f]{28}0000$/)
  })

  it('only the names the program gives are names of things', () => {
    const named = (name: string): unknown => tool.ask({ of: 'group.named', name })[0]!.n
    expect(['0000', '0009', '000a', '03e7'].map(named)).toEqual([0, 9, 10, 999])
    for (const name of ['', '0', '000', '00000', '000A', '03e8', 'ffff', '00 1', '-001', '+001', 'item', '0001.txt', '٠٠٠١']) expect(named(name), name).toBe(-1)
  })
})

describe.skipIf(!able)('ranges', () => {
  const written = (n: number[]): Answer => tool.ask({ of: 'ranges', write: n.map(String) })[0]!
  const read = (text: unknown, most = 1000): Answer => tool.ask({ of: 'ranges', read: text, most: most })[0]!

  it('are short for what lies side by side and come back as they were', () => {
    expect(written([0]).text).toBe('0')
    expect(written([7, 0, 1, 2, 205, 3]).text).toBe('0-3,7,205')
    expect(written(Array.from({ length: 1000 }, (_, i) => i)).text).toBe('0-999')
    expect(written([4, 4, 5]).text).toBe('4-5')
    for (const n of [[0], [0, 2, 4], [1, 2, 3, 998, 999], Array.from({ length: 500 }, (_, i) => 2 * i)]) expect(read(written(n).text).n).toEqual(n)
  })

  it('are refused when the program would not have written them so', () => {
    for (const text of ['', ',', '1,', ',1', '1-', '-1', '1-1', '2-1', '1,1', '3,2', '0-5,5', '01', '1 ', ' 1', '+1', '1.0', '1000', '0-1000', '99999999999', '0-99999999999', 'x', '1--2', null, 5]) expect(read(text).error, String(text)).toBeTruthy()
    expect(read('0-9', 10).error).toBeUndefined()
    expect(read('0-10', 10).error).toBeTruthy()
  })
})

const security = [Buffer.alloc(24, 1).toString('base64'), Buffer.alloc(40, 2).toString('base64')]
const times = ['132000000000000001', '132000000000000002', '132000000000000003', '132000000000000004']
const file = (n: number, folder: number, name: string, reference: string, short: string | null = null): unknown[] => [n, folder, name, reference, 4096, 33, ...times, short]
const good = {
  version: 2, id: group, movedAt: 1_000_000, reason: 'Usunięte z ekranu', rights: security,
  folders: [{ path: '\\Dane\\Folder. ', parents: [['', 0], ['Dane', 1], ['Folder. ', 1]] }, { path: '', parents: [['', 0]] }],
  things: [file(0, 0, 'plik.txt', '-9223372036854775807', 'PLIK~1.TXT'), file(1, 0, 'ząb.tmp', '281474976710699'), file(999, 1, '\ud83d', '5')]
}
const parse = (o: unknown, id = group): Answer => tool.ask({ of: 'group.meta', json: typeof o === 'string' ? o : JSON.stringify(o), id })[0]!

describe.skipIf(!able)('description of a group', () => {
  it('comes back as it was written, with every digit', () => {
    const a = parse(good)
    expect(a.error).toBeUndefined()
    expect(JSON.parse(a.json as string)).toEqual(good)
    expect(JSON.parse(parse({ ...good, noLog: true }).json as string)).toEqual({ ...good, noLog: true })
  })

  it('says of each thing what the description of a single one would', () => {
    const one = parse(good).things as string[]
    expect(one.map((j) => JSON.parse(j))).toEqual([
      { version: 1, id: thing(0), path: '\\Dane\\Folder. \\plik.txt', dir: false, reference: '-9223372036854775807', bytes: 4096, files: 1, movedAt: 1_000_000, reason: 'Usunięte z ekranu', shortName: 'PLIK~1.TXT', attributes: 33, times,
        parents: [{ name: '', security: security[0] }, { name: 'Dane', security: security[1] }, { name: 'Folder. ', security: security[1] }] },
      expect.objectContaining({ id: thing(1), path: '\\Dane\\Folder. \\ząb.tmp', shortName: null }),
      expect.objectContaining({ id: thing(999), path: '\\\ud83d', parents: [{ name: '', security: security[0] }] })
    ])
    // And what it says is what the reader of single descriptions takes.
    for (const json of one) expect(tool.ask({ of: 'meta', json, id: JSON.parse(json).id })[0]!.json).toBe(json)
    expect(JSON.parse((parse({ ...good, noLog: true }).things as string[])[0]!).noLog).toBe(true)
  })

  it('is not believed when anything in it is not what the service writes', () => {
    const with_ = (at: number, value: unknown): Record<string, unknown> => ({ things: [good.things[0]!.map((v, i) => (i === at ? value : v)), ...good.things.slice(1)] })
    const folder = (change: Record<string, unknown>): Record<string, unknown> => ({ folders: [{ ...good.folders[0], ...change }, good.folders[1]] })
    const bad: Record<string, unknown>[] = [
      { version: 1 }, { version: 3 }, { version: '2' }, { version: undefined }, { id: 'f'.repeat(32) }, { id: thing(0) }, { id: null }, { movedAt: -1 }, { movedAt: '5' }, { reason: null }, { reason: 7 }, { noLog: 1 }, { noLog: 'tak' },
      { rights: null }, { rights: [] }, { rights: ['x', security[1]] }, { rights: ['AAAA', security[1]] }, { rights: [5, security[1]] }, { rights: {} },
      { folders: null }, { folders: [] }, { folders: [null, good.folders[1]] }, { folders: [good.folders[0]] },
      folder({ path: null }), folder({ path: 'Dane\\Folder. ' }), folder({ path: '\\Dane\\..' }), folder({ path: '\\Dane\\' }), folder({ path: '\\Dane\\\\Folder. ' }), folder({ path: 'C:\\Dane\\Folder. ' }), folder({ path: '\\Dane\\Inny' }), folder({ path: '\\Dane\\Folder. :x' }), folder({ path: '\\' }),
      folder({ path: '\\' + 'x'.repeat(256) }), folder({ parents: null }), folder({ parents: [] }), folder({ parents: [['', 0], ['Dane', 1]] }), folder({ parents: [['', 0], ['Dane', 1], ['Folder. ', 1], ['Folder. ', 1]] }), folder({ parents: [['', 0], ['Folder. ', 1], ['Dane', 1]] }),
      folder({ parents: [['', 0], ['Dane', 2], ['Folder. ', 1]] }), folder({ parents: [['', 0], ['Dane', -1], ['Folder. ', 1]] }), folder({ parents: [['', 0], ['Dane', 0.5], ['Folder. ', 1]] }), folder({ parents: [['', 0], ['Dane'], ['Folder. ', 1]] }), folder({ parents: [['', 0], ['Dane', 1, 1], ['Folder. ', 1]] }), folder({ parents: [['', 0], null, ['Folder. ', 1]] }),
      folder({ parents: [['C:', 0], ['Dane', 1], ['Folder. ', 1]] }),
      { things: null }, { things: [] }, { things: [null] }, { things: {} }, { things: [good.things[1], good.things[0]] }, { things: [good.things[0], good.things[0]] }, { things: [file(0, 0, 'a', '7'), file(1, 0, 'b', '7')] }, { things: [file(1000, 0, 'a', '7')] },
      with_(0, -1), with_(0, '0'), with_(0, 0.5), with_(1, 2), with_(1, -1), with_(1, '0'), with_(1, null), with_(2, ''), with_(2, 'a\\b'), with_(2, '..'), with_(2, 'a:b'), with_(2, 5), with_(2, 'x'.repeat(256)), with_(2, 'a\nb'),
      with_(3, 12), with_(3, '12x'), with_(3, null), with_(4, -1), with_(4, 1.5), with_(4, '5'), with_(5, -1), with_(5, 2 ** 33), with_(5, 33 | 0x10), with_(6, '-1'), with_(7, 5), with_(9, null), with_(10, 'A\\B'), with_(10, 'ZADLUGA~1.TXTX'), with_(10, '..'), with_(10, 5),
      { things: [good.things[0]!.slice(0, 10)] }, { things: [[...good.things[0]!, 1]] }
    ]
    const answers = tool.ask(...bad.map((change) => ({ of: 'group.meta', json: JSON.stringify({ ...good, ...change }), id: group })))
    expect(bad.filter((_, i) => !answers[i]!.error)).toEqual([])
    for (const text of ['', '{', '[]', 'null', JSON.stringify(good).slice(0, -1), JSON.stringify(good) + '{}']) expect(parse(text).error, text.slice(0, 20)).toBeTruthy()
    expect(parse(good, `f${group.slice(1)}`).error).toBeTruthy()
  })

  it('cut off at any place it is no description', () => {
    const json = JSON.stringify(good)
    const answers = tool.ask(...Array.from({ length: json.length }, (_, i) => ({ of: 'group.meta', json: json.slice(0, i), id: group })))
    expect(answers.filter((a) => !a.error)).toEqual([])
  })

  it('a single description is never taken for that of a group, nor the other way round', () => {
    const single = JSON.parse((parse(good).things as string[])[0]!)
    expect(parse({ ...single, id: group }).error).toMatch(/version/)
    expect(tool.ask({ of: 'meta', json: JSON.stringify(good), id: group })[0]!.error).toMatch(/version/)
  })

  it('a thousand things with long names fit into what is read', () => {
    const many = { ...good, things: Array.from({ length: 1000 }, (_, i) => file(i, 0, `${i}${'ą'.repeat(250)}`, String(i + 1))) }
    const a = parse(many)
    expect(a.error).toBeUndefined()
    expect((a.things as string[]).length).toBe(1000)
    expect(Buffer.byteLength(a.json as string)).toBeLessThan(a.most as number)
  })
})

describe.skipIf(!able)('two copies of the description', () => {
  const one = JSON.stringify(good), other = JSON.stringify({ ...good, reason: 'Inny powód' })
  const hash = (text: string): string => createHash('sha256').update(text).digest('hex')
  /** `first` and `second`: the files as they lie there, null = missing or not written by the service; `sealed`: the hash in the seal, null = there is no seal. */
  const chosen = (first: string | null, second: string | null, sealed: string | null): unknown => {
    const a = tool.ask({ of: 'group.copies', id: group, files: { 'meta.json': first, 'meta.kopia.json': second }, sealed })[0]!
    return a.json === null ? null : [JSON.parse(a.json as string).reason === 'Inny powód' ? 'inny' : 'nasz', a.hash === hash(a.json as string), a.read]
  }

  it('the first one is enough while it is whole and the one that was sealed', () => {
    expect(chosen(one, other, hash(one))).toEqual(['nasz', true, 1])
    expect(chosen(one, null, null)).toEqual(['nasz', true, 1])
  })

  it('the second one comes in when the first is gone, damaged or not the sealed one', () => {
    for (const first of [null, '', one.slice(0, 200), '\0'.repeat(one.length), one.replace('"version":2', '"version":1'), other]) expect(chosen(first, one, hash(one)), String(first).slice(0, 12)).toEqual(['nasz', true, 2])
    for (const first of [null, '', one.slice(0, 200)]) expect(chosen(first, one, null), String(first).slice(0, 12)).toEqual(['nasz', true, 2])
  })

  it('when neither is the sealed one, the first that can be read still says where the things came from, and the seal will not fit it', () => {
    expect(chosen(other, other, hash(one))).toEqual(['inny', true, 2])
    expect(chosen(null, other, hash(one))).toEqual(['inny', true, 2])
  })

  it('without any that can be read there is none', () => {
    expect(chosen(null, null, null)).toBe(null)
    expect(chosen('x', '{}', hash(one))).toBe(null)
  })
})

type Step = { what: string; at?: number; n: number[]; names?: Record<string, string>; was?: Record<string, [number, number]> }
type Word = { what: string; at: number; name?: string; was?: [number, number] }

describe.skipIf(!able)('what happened to the things of a group', () => {
  /** The file after these lines were written one after another, as the service does it; then `bytes` replaces what lies there, and it is read. */
  const log = (steps: Step[], spoil: { bytes?: string; cut?: number; damage?: number[] } = {}): { words: Record<string, Word>; end: number; length: number; bytes: string } =>
    tool.ask({ of: 'group.log', steps: steps.map((s) => ({ at: 5, ...s, n: s.n.map(String) })), ...spoil, ...(spoil.damage ? { damage: spoil.damage.map(String) } : {}) })[0] as never
  const text = (b: string): string => Buffer.from(b, 'base64').toString('utf8')

  it('the last line about a thing is the one that counts', () => {
    const a = log([{ what: 'powrot', at: 1, n: [0, 1, 2], names: { 1: 'ząb (przywrócone).tmp' } }, { what: 'koniec', at: 2, n: [0] }, { what: 'usuwanie', at: 3, n: [2, 3] }])
    expect(a.words).toEqual({ 0: { what: 'koniec', at: 2 }, 1: { what: 'powrot', at: 1, name: 'ząb (przywrócone).tmp' }, 2: { what: 'usuwanie', at: 3 }, 3: { what: 'usuwanie', at: 3 } })
    const back = log([{ what: 'usuwanie', at: 1, n: [0] }, { what: 'powrot', at: 2, n: [0] }]).words
    expect(back[0]).toEqual({ what: 'powrot', at: 2 })
  })

  it('has room on the disk from the beginning, and lines take it up one after another', () => {
    const empty = log([])
    expect(empty).toMatchObject({ words: {}, end: 0, length: 4096 })
    expect(text(empty.bytes)).toBe('\n'.repeat(4096))
    const two = log([{ what: 'powrot', n: [0] }, { what: 'koniec', n: [0] }])
    expect(two.length).toBe(4096)
    expect(text(two.bytes).slice(two.end)).toBe('\n'.repeat(4096 - two.end))
    expect(text(two.bytes).split('\n').filter(Boolean).length).toBe(2)
    const long = log([{ what: 'powrot', n: [0, 1], names: { 0: 'x'.repeat(250), 1: 'y'.repeat(250) } }, ...Array.from({ length: 80 }, (_, i) => ({ what: 'powrot', n: [i] }))])
    expect(long.length).toBe(long.end)
    expect(long.length).toBeGreaterThan(4096)
    expect(Object.keys(long.words).length).toBe(80)
  })

  it('a line cut off at any byte says nothing, and those before it stay true', () => {
    const before: Step = { what: 'powrot', at: 1, n: [0, 1] }, last: Step = { what: 'usuwanie', at: 2, n: [1, 2] }
    const a = log([before]), b = log([before, last])
    for (const end of [a.end, a.end + 1, a.end + 2, a.end + 10, a.end + 18, a.end + 30, b.end - 2]) expect(log([before, last], { cut: end }).words, String(end)).toEqual(a.words)
    // All but the sign that ends it: the line is whole.
    expect(log([before, last], { cut: b.end - 1 }).words).toEqual(b.words)
  })

  it('one wrong byte anywhere in a line takes that line away and no other, and the next one is written behind it', () => {
    const steps: Step[] = [{ what: 'powrot', at: 1, n: [0] }, { what: 'usuwanie', at: 2, n: [1] }, { what: 'koniec', at: 3, n: [2] }]
    const first = log(steps.slice(0, 1)).end, second = log(steps.slice(0, 2)).end
    for (let at = first + 1; at < second - 1; at += 3) expect(Object.keys(log(steps, { damage: [at, 88] }).words), String(at)).toEqual(['0', '2'])
    // Zeros, as after a loss of power: the place was given to the file and its content never came.
    const torn = log(steps.slice(0, 1))
    const bytes = Buffer.concat([Buffer.from(torn.bytes, 'base64').subarray(0, torn.end), Buffer.alloc(300), Buffer.from('\n'.repeat(100))])
    const after = tool.ask({ of: 'group.log', bytes: bytes.toString('base64'), steps: [{ what: 'koniec', at: 9, n: ['5'] }] })[0] as unknown as { words: Record<string, Word>; end: number }
    expect(Object.keys(after.words)).toEqual(['0', '5'])
    expect(after.end).toBeGreaterThan(torn.end + 300)
    // Cut off at the very end of the file, without the sign that ends a line: what comes next must not become a part of it.
    const open = tool.ask({ of: 'group.log', bytes: Buffer.from('0123456789abcdef {"what":"kon').toString('base64'), steps: [{ what: 'koniec', at: 9, n: ['5'] }] })[0]!
    expect(Object.keys(open.words as object)).toEqual(['5'])
  })

  it('a line the program would not write says nothing, even with a right mark', () => {
    const line = (body: string): string => `\n${createHash('sha256').update(body).digest('hex').slice(0, 16)} ${body}\n`
    const ok = '{"what":"koniec","at":5,"n":"7"}'
    const bad = ['', '5', '[]', '{', '{"what":"inne","at":5,"n":"1"}', '{"at":5,"n":"1"}', '{"what":"koniec","n":"1"}', '{"what":"koniec","at":-1,"n":"1"}', '{"what":"koniec","at":5}', '{"what":"koniec","at":5,"n":"1000"}', '{"what":"koniec","at":5,"n":"2-1"}', '{"what":"koniec","at":5,"n":1}',
      '{"what":"powrot","at":5,"n":"1","as":{"2":"a"}}', '{"what":"powrot","at":5,"n":"1","as":{"1":"a\\\\b"}}', '{"what":"powrot","at":5,"n":"1","as":{"1":5}}', '{"what":"powrot","at":5,"n":"1","as":{"x":"a"}}', '{"what":"powrot","at":5,"n":"1","as":5}', '{"what":"usuwanie","at":5,"n":"1","as":{"1":"a"}}',
      ...['{"2":[1,5]}', '{"1":[1]}', '{"1":[1,5,0]}', '{"1":[-1,5]}', '{"1":[1,0.5]}', '{"1":["1","5"]}', '{"1":5}', '{"x":[1,5]}', '5'].map((was) => `{"what":"usuwanie","at":5,"n":"1","was":${was}}`), '{"what":"powrot","at":5,"n":"1","was":{"1":[1,5]}}']
    const a = tool.ask(...bad.map((b) => ({ of: 'group.log', bytes: Buffer.from(line(b) + line(ok)).toString('base64'), steps: [] })))
    expect(bad.filter((_, i) => JSON.stringify(a[i]!.words) !== JSON.stringify({ 7: { what: 'koniec', at: 5 } }))).toEqual([])
    expect(tool.ask({ of: 'group.log', bytes: Buffer.from(line(ok).replace('"7"', '"8"')).toString('base64'), steps: [] })[0]!.words).toEqual({})
  })

  it('written anew it is short and says the same', () => {
    const steps: Step[] = Array.from({ length: 300 }, (_, i) => ({ what: ['powrot', 'koniec', 'usuwanie'][i % 3]!, at: i, n: [i % 50, 50 + (i % 7)], ...(i % 3 === 0 ? { names: { [String(i % 50)]: `nazwa ${i}` } } : {}) }))
    const a = log(steps), anew = tool.ask({ of: 'group.log', steps: steps.map((s) => ({ ...s, n: s.n.map(String) })), anew: true })[0] as unknown as typeof a
    // When a thing was over for the journal is of no use to anybody any more.
    const said = (w: Record<string, Word>): unknown => Object.entries(w).map(([n, one]) => (one.what === 'koniec' ? [n, one.what] : [n, one]))
    expect(said(anew.words)).toEqual(said(a.words))
    expect(Object.keys(a.words).length).toBe(57)
    expect(anew.end).toBeLessThan(a.end / 4)
    expect(anew.length % 4096).toBe(0)
  })

  const written = (steps: Step[], lies: number[] = []): ReturnType<typeof log> => tool.ask({ of: 'group.log', steps: steps.map((s) => ({ at: 5, ...s, n: s.n.map(String) })), anew: true, lies: lies.map(String) })[0] as never

  it('written anew it has room for the next lines, and all that is over takes one line however often it came', () => {
    for (const steps of [1, 20, 60, 300]) {
      const a = written(Array.from({ length: steps }, (_, i) => ({ what: 'powrot', at: i, n: [i] })))
      expect(a.length - a.end, String(steps)).toBeGreaterThanOrEqual(1024)
    }
    const over = written(Array.from({ length: 500 }, (_, i) => ({ what: 'koniec', at: i, n: [i * 2] })))
    expect(text(over.bytes).split('\n').filter(Boolean).length).toBe(1)
    expect(over.words[998]).toEqual({ what: 'koniec', at: 499 })
  })

  it('on a disk without room for a second file the new content takes the place of the old one, if it fits there', () => {
    const steps: Step[] = Array.from({ length: 100 }, (_, i) => [{ what: 'powrot', at: i, n: [i] }, { what: 'koniec', at: i, n: [i] }]).flat()
    const within = (most: number): ReturnType<typeof log> => tool.ask({ of: 'group.log', steps: steps.map((s) => ({ ...s, n: s.n.map(String) })), anew: true, within: most })[0] as never
    const a = within(4096)
    expect(a.length).toBe(4096)
    expect(Object.values(a.words).map((w) => w.what)).toEqual(Array.from({ length: 100 }, () => 'koniec'))
    // Nothing of the old lines is left behind it, and there is room for the next ones.
    expect(text(a.bytes).slice(a.end).trim()).toBe('')
    expect(a.length - a.end).toBeGreaterThan(3900)
    expect(within(40).words).toBeNull()
  })

  it('more new names than one line can hold are told in several, also when it is written anew', () => {
    const part = (from: number): Step => ({ what: 'powrot', at: 7, n: Array.from({ length: 250 }, (_, i) => from + i), names: Object.fromEntries(Array.from({ length: 240 }, (_, i) => [String(from + i), `nazwa ${from + i}`])) })
    const steps = [0, 250, 500, 750].map(part)
    for (const a of [log(steps), written(steps)]) {
      expect(Object.keys(a.words).length).toBe(1000)
      expect(Object.entries(a.words).filter(([n, w]) => w.name !== (Number(n) % 250 < 240 ? `nazwa ${n}` : undefined))).toEqual([])
    }
  })

  it('a thing that changed since it came says how much of it there was when it was removed, also when it is written anew', () => {
    // One question may not have more than 256 of them in one place.
    const part = (from: number): Step => ({ what: 'usuwanie', at: 7, n: Array.from({ length: 500 }, (_, i) => from + i), was: Object.fromEntries(Array.from({ length: 240 }, (_, i) => [String(from + i * 2), [i % 2, 2 ** 40 + i]])) })
    const both = [part(0), part(500)], all: Record<string, [number, number]> = { ...both[0]!.was, ...both[1]!.was }
    for (const a of [log(both), written(both)]) {
      expect(Object.keys(a.words).length).toBe(1000)
      expect(Object.entries(a.words).filter(([n, w]) => JSON.stringify(w.was) !== JSON.stringify(all[n]))).toEqual([])
    }
    expect(log([both[0]!, { what: 'koniec', at: 8, n: [0] }]).words[0]).toEqual({ what: 'koniec', at: 8 })
  })

  it('what was about to happen to a thing that lies there all the same is not said any more', () => {
    const a = written([{ what: 'powrot', n: [0, 1, 2] }, { what: 'usuwanie', n: [3, 4] }, { what: 'koniec', n: [5] }], [1, 3])
    expect(Object.keys(a.words)).toEqual(['0', '2', '4', '5'])
  })
})

describe.skipIf(!able)('state of a thing in a group', () => {
  const state = (item: boolean, last: string | null, known: boolean): unknown => tool.ask({ of: 'group.state', item, last, known })[0]!.state

  it('follows from what lies there, then from the last line, then from who knows that it came', () => {
    for (const last of ['powrot', 'usuwanie', 'koniec', null]) for (const known of [false, true]) expect(state(true, last, known), `${last} ${known}`).toBe('Held')
    for (const known of [false, true]) {
      expect(state(false, 'powrot', known)).toBe('Restored')
      expect(state(false, 'usuwanie', known)).toBe('Purged')
      expect(state(false, 'koniec', known)).toBe('Closed')
    }
    expect(state(false, null, false)).toBe('NotMoved')
    // It came, and no line says where it went: nobody of ours took it, and it must not look as if it had stayed in its place.
    expect(state(false, null, true)).toBe('Lost')
  })
})

describe.skipIf(!able)('lines of the seal of a group', () => {
  const meta = 'a'.repeat(64), log = '0000000000000001', stamp = (n: number): string => n.toString(16).padStart(16, '0')
  /** What is read from these contents, each signed by itself; a line with a wrong signature does not get here. */
  const seal = (...lines: unknown[]): Answer => tool.ask({ of: 'group.seal', id: group, lines: lines.map((l) => JSON.stringify(l)), ask: ['0', '1', '2', '999'] })[0]!

  it('a thing has the mark the last line gave it, and none until then', () => {
    expect(seal()).toEqual({ meta: null, log: null, stamps: [null, null, null, null], doubt: [false, false, false, false] })
    expect(seal({ id: group, meta, log })).toMatchObject({ meta, log, stamps: [null, null, null, null] })
    expect(seal({ id: group, meta, log }, { id: group, from: 0, stamps: stamp(7) + '-'.repeat(16) + stamp(9) })).toMatchObject({ stamps: [stamp(7), null, stamp(9), null] })
    expect(seal({ id: group, meta, log }, { id: group, from: 0, stamps: stamp(7) }, { id: group, from: 1, stamps: stamp(8) }, { id: group, from: 999, stamps: stamp(1) }, { id: group, n: 1, doubt: true })).toMatchObject({ stamps: [stamp(7), stamp(8), null, stamp(1)], doubt: [false, true, false, false] })
  })

  it('a line of another group, a second beginning or one that is not as it should be says nothing', () => {
    const begin = { id: group, meta, log }
    for (const bad of [{ id: `f${group.slice(1)}`, from: 0, stamps: stamp(1) }, { id: group, from: 0, stamps: stamp(1).slice(1) }, { id: group, from: -1, stamps: stamp(1) }, { id: group, from: 999, stamps: stamp(1) + stamp(2) }, { id: group, from: 0, stamps: 'X'.repeat(16) }, { id: group, from: 0, stamps: '-'.repeat(8) + '0'.repeat(8) }, { id: group, from: 0, stamps: '' }, { id: group, from: '0', stamps: stamp(1) }, { id: group, meta: 'b'.repeat(64), log: 'x' }, { id: group, n: 1000, doubt: true }, { id: group, n: 0, doubt: 'tak' }, {}])
      expect(seal(begin, bad), JSON.stringify(bad)).toEqual({ meta, log, stamps: [null, null, null, null], doubt: [false, false, false, false] })
    // Without its beginning nobody knows which description the marks belong to.
    expect(seal({ id: group, from: 0, stamps: stamp(1) }, begin)).toMatchObject({ meta, stamps: [null, null, null, null] })
  })
})

describe.skipIf(!able)('the things of a group in the ticket of a removal', () => {
  const kept = (n: number): string => n.toString(16).padStart(16, '0')
  const good = { id: group, letter: 'C', serial: '1234abcd', meta: 'a'.repeat(64), n: '0-1,7', kept: kept(1) + kept(2) + kept(3), files: [1, 0, 1], bytes: [4096, 0, 2 ** 40] }
  const ask = (ticket: unknown, as = 0): Answer => tool.ask({ of: 'group.ticket', ticket, as })[0]!

  it('says of each what it was, and comes back as it was written', () => {
    expect(ask(good)).toEqual({
      ticket: good,
      things: [{ n: 0, files: 1, bytes: 4096, kept: kept(1), same: true }, { n: 1, files: 0, bytes: 0, kept: kept(2), same: false }, { n: 7, files: 1, bytes: 2 ** 40, kept: kept(3), same: false }]
    })
  })

  it('one that changed in any of the three is another thing', () => {
    const two = (b: object): unknown => (ask({ ...good, n: '0-1', kept: kept(1) + kept(1), files: [1, 1], bytes: [5, 5], ...b }).things as { same: boolean }[])[1]!.same
    expect(two({})).toBe(true)
    for (const b of [{ kept: kept(1) + kept(2) }, { files: [1, 0] }, { bytes: [5, 6] }]) expect(two(b), JSON.stringify(b)).toBe(false)
  })

  it('is refused when the service would not have written it so', () => {
    const bad = [
      { id: thing(3) }, { id: group.slice(1) }, { id: group.toUpperCase().replace(/^./, 'X') }, { id: null }, { letter: null }, { serial: 5 }, { meta: null }, { n: '1,0,7' }, { n: '' }, { n: '0-2000' }, { n: '0-1' },
      { kept: kept(1) }, { kept: 'x'.repeat(48) }, { kept: null }, { files: [1, 1] }, { files: [1, 1, -1] }, { files: [1, 1, 0.5] }, { files: [1, 1, '1'] }, { files: 3 }, { bytes: [1, 2, 3, 4] }, { bytes: [1, 2, null] }, { bytes: undefined }
    ]
    for (const b of bad) expect(ask({ ...good, ...b }).error, JSON.stringify(b)).toBeTruthy()
  })
})
