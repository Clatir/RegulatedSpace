/** The endings of names. Most of a disk shares a few thousand of them, so each is made into a text once and then known by its number. */
import type { Scan } from './scan'

const DOT = 46
/** A longer one is no type of file. */
const LONGEST = 10

/** Where the ending of a name begins; the end of the name when it has none. */
export function endingAt(s: Scan, i: number): number {
  const at = s.nameAt[i]!
  const end = at + s.nameLen[i]!
  for (let k = end - 1; k > at && k >= end - 1 - LONGEST; k--) if (s.names[k] === DOT) return k + 1
  return end
}

export class Endings {
  /** By number, in small letters; 0 = none. */
  readonly text: string[] = ['']
  private readonly known = new Map<string, number>([['', 0]])
  /** The letters of each, as they lie in `names`. */
  private letters = new Uint16Array(1024 * LONGEST)
  /** By the letters alone, without a text; 0 = free. */
  private slots = new Uint32Array(2048)
  private taken = 0

  /** The number of the ending `names[from … end)`, of `LONGEST` letters at the most. */
  of(names: Uint16Array, from: number, end: number): number {
    const length = end - from
    if (length <= 0) return 0
    let hash = length
    for (let k = from; k < end; k++) {
      const c = names[k]!
      // The rest of the alphabets has rules of its own: „K” of the Kelvin is a „k” too.
      if (c > 127) return this.numberOf(String.fromCharCode(...names.subarray(from, end)).toLowerCase())
      hash = Math.imul(hash ^ (c >= 65 && c <= 90 ? c | 32 : c), 0x01000193)
    }
    const mask = this.slots.length - 1
    for (let at = (hash ^ (hash >>> 15)) & mask; ; at = (at + 1) & mask) {
      const id = this.slots[at]!
      if (id === 0) return this.keep(names, from, end, at)
      if (this.text[id]!.length === length && this.same(id, names, from, length)) return id
    }
  }

  private same(id: number, names: Uint16Array, from: number, length: number): boolean {
    for (let k = 0, at = id * LONGEST; k < length; k++) {
      const c = names[from + k]!
      if (this.letters[at + k] !== (c >= 65 && c <= 90 ? c | 32 : c)) return false
    }
    return true
  }

  private numberOf(text: string): number {
    const had = this.known.get(text)
    if (had !== undefined) return had
    const id = this.text.push(text) - 1
    this.known.set(text, id)
    if ((id + 1) * LONGEST > this.letters.length) {
      const more = new Uint16Array(this.letters.length * 2)
      more.set(this.letters)
      this.letters = more
    }
    for (let k = 0; k < Math.min(text.length, LONGEST); k++) this.letters[id * LONGEST + k] = text.charCodeAt(k)
    return id
  }

  private keep(names: Uint16Array, from: number, end: number, at: number): number {
    const id = this.numberOf(String.fromCharCode(...names.subarray(from, end)).toLowerCase())
    this.slots[at] = id
    if (++this.taken * 2 > this.slots.length) this.grow()
    return id
  }

  private grow(): void {
    const old = this.slots
    this.slots = new Uint32Array(old.length * 2)
    const mask = this.slots.length - 1
    for (const id of old) {
      if (id === 0) continue
      const text = this.text[id]!
      let hash = text.length
      for (let k = 0; k < text.length; k++) hash = Math.imul(hash ^ text.charCodeAt(k), 0x01000193)
      let at = (hash ^ (hash >>> 15)) & mask
      while (this.slots[at] !== 0) at = (at + 1) & mask
      this.slots[at] = id
    }
  }
}
