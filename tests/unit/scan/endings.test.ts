import { expect, it } from 'vitest'
import { endingAt, Endings } from '@scan/endings'
import { openScan } from '@scan/scan'
import { largestOf } from '@scan/top'
import { buildScan, type TestDir } from '../../helpers/rsscan'

/** What the ending of a name is, said the plain way. */
const plain = (name: string): string => {
  const dot = name.lastIndexOf('.')
  return dot > 0 && name.length - dot - 1 <= 10 ? name.slice(dot + 1).toLowerCase() : ''
}

/** The same numbers on every run. */
const dice = (seed: number) => (below: number): number => {
  seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff
  return (seed >> 8) % below
}

it('each ending has one number, also of other alphabets and of more kinds than there was room for', () => {
  const roll = dice(7)
  const some = ['a.TXT', 'b.txt', 'bez', '.ukryty', 'dwie.kropki.Gz', 'kropka.', 'x.\u212A', 'x.k', 'x.K', 'x.\u0130', 'x.i', 'x.\u0131', 'x.ŻÓŁĆ', 'x.żółć', 'x.\ud83d', 'x.\ude00\ud83d', 'x.dziesiec10', 'x.jedenascie1', 'x.[a]', 'x.{A}', 'x.@b', 'x.`b', '..', '...a']
  const letters = 'abcdefghijKLMNOPQRSTUVWXYZ0123456789_-[]@`'
  const more = Array.from({ length: 6000 }, (_, i) => `${i}.${Array.from({ length: 1 + roll(10) }, () => letters[roll(letters.length)]).join('')}`)
  const names = [...new Set([...some, ...more])]
  const s = openScan(buildScan({ tree: Object.fromEntries(names.map((n) => [n, 1])) as TestDir }))
  const e = new Endings()
  const numbers = new Map<string, number>()
  for (let round = 0; round < 2; round++) {
    names.forEach((name, k) => {
      const i = k + 1
      const id = e.of(s.names, endingAt(s, i), s.nameAt[i]! + s.nameLen[i]!)
      expect(e.text[id], name).toBe(plain(name))
      expect(numbers.get(plain(name)) ?? id, name).toBe(id)
      numbers.set(plain(name), id)
    })
  }
  expect(numbers.size).toBeGreaterThan(4096)
  expect(e.text).toHaveLength(numbers.size)
})

it('the largest of some nodes are the largest of all with the others left out, equal ones by their order', () => {
  const roll = dice(3)
  for (let round = 0; round < 300; round++) {
    const value = Float64Array.from({ length: 1 + roll(60) }, () => roll(round % 2 ? 4 : 1000))
    const among = [...value.keys()].filter(() => roll(3) > 0)
    const limit = roll(12)
    const wanted = [...among].filter((i) => i % 5 !== 0).sort((a, b) => value[b]! - value[a]! || a - b).slice(0, limit)
    expect(largestOf(value, (i) => i % 5 !== 0, limit, among)).toEqual(wanted)
    expect(largestOf(value, (i) => i % 5 !== 0 && among.includes(i), limit)).toEqual(wanted)
  }
})
