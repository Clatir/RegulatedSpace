/** Looking for files and folders of a scan by name, kind, size and date. Works on the letters of the result itself, so millions of names take a moment. */
import type { SearchQuery } from '@shared/api'
import { F } from '@shared/scanFormat'
import { KINDS, type Kinds } from './kinds'
import { isDir, pathOf, type Scan } from './scan'
import type { Tree } from './tree'

const BACKSLASH = 92
const STAR = 42
const ANY = 63

/** Each letter as it is compared: small and without its accent, so that „zolw” finds „Żółw”; 0 = an accent written apart, as in names from a Mac. */
let plain: Uint16Array | null = null
function plainLetters(): Uint16Array {
  if (plain) return plain
  plain = new Uint16Array(65536)
  for (let c = 0; c < 65536; c++) {
    plain[c] = c
    // Halves of a pair are no letters by themselves.
    if (c >= 0xd800 && c < 0xe000) continue
    const bare = String.fromCharCode(c).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if (bare.length < 2) plain[c] = bare ? bare.charCodeAt(0) : 0
  }
  for (const l of 'łŁ') plain[l.charCodeAt(0)] = 108
  return plain
}

const unitsOf = (text: string): Uint16Array => {
  const p = plainLetters()
  // By number: a text gives a sign of two halves as one.
  return Uint16Array.from({ length: text.length }, (_, k) => p[text.charCodeAt(k)]!).filter((c) => c !== 0)
}
/** Two texts are the same for „Szukaj” when this is. */
export const plainText = (text: string): string => String.fromCharCode(...unitsOf(text))

interface Word {
  units: Uint16Array
  /** With * or ?: it has to be the whole name, or the end of the path from a folder on. */
  whole: boolean
  path: boolean
}

function wordsOf(text: string): Word[] {
  return Array.from(text.matchAll(/"([^"]*)"?|(\S+)/g), (m) => m[1] ?? m[2] ?? '')
    .map((w) => {
      const units = unitsOf(w)
      return { units, whole: units.includes(STAR) || units.includes(ANY), path: units.includes(BACKSLASH) }
    })
    .filter((w) => w.units.length > 0)
}

/** `at` … `end` of `text` against a pattern with * and ?. */
function fits(text: Uint16Array, at: number, end: number, word: Uint16Array, p: Uint16Array): boolean {
  // The end first: with „*.png” it says no to nearly every name at once.
  const last = word[word.length - 1]!
  if (last !== STAR && last !== ANY) {
    while (end > at && p[text[end - 1]!] === 0) end--
    if (end === at || p[text[end - 1]!] !== last) return false
  }
  let k = 0
  let star = -1
  let back = 0
  while (at < end) {
    const w = word[k]
    const c = p[text[at]!]
    if (k < word.length && w === STAR) {
      star = k++
      back = at
    } else if (c === 0) at++
    else if (k < word.length && (w === ANY || w === c)) {
      k++
      at++
    } else if (star >= 0) {
      k = star + 1
      at = ++back
    } else return false
  }
  while (word[k] === STAR) k++
  return k === word.length
}

function holds(text: Uint16Array, at: number, end: number, word: Uint16Array, p: Uint16Array): boolean {
  const first = word[0]!
  for (const last = end - word.length; at <= last; at++) {
    if (p[text[at]!] !== first) continue
    let k = 1
    for (let j = at + 1; j < end && k < word.length; j++) {
      const c = p[text[j]!]
      if (c === word[k]) k++
      else if (c !== 0) break
    }
    if (k === word.length) return true
  }
  return false
}

export interface Found {
  /** 1 = found. */
  hit: Uint8Array
  count: number
  /** Of these, further names of files that have more than one. */
  links: number
  /** On the disk: what lies in a found folder counts with it, a file with more names once. */
  bytes: number
}

export function findIn(s: Scan, t: Tree, kinds: Kinds, q: Omit<SearchQuery, 'offset' | 'limit'>): Found {
  const words = wordsOf(q.text)
  const hit = new Uint8Array(s.n)
  const asked = words.length > 0 || q.kind !== undefined || q.minBytes !== undefined || q.before !== undefined || q.after !== undefined
  if (!asked) return { hit, count: 0, links: 0, bytes: 0 }
  const p = plainLetters()
  const inName = words.filter((w) => !w.path)
  const inPath = words.filter((w) => w.path).map((w) => ({ ...w, units: w.whole ? Uint16Array.from([STAR, ...w.units]) : w.units }))
  const kind = q.kind === undefined ? -1 : KINDS.indexOf(q.kind)
  const before = q.before === undefined ? Infinity : q.before / 1000
  const after = q.after === undefined ? -Infinity : q.after / 1000
  const dated = q.before !== undefined || q.after !== undefined

  // Things of one folder follow each other, so its path is put together once for all of them.
  let path = new Uint16Array(1024)
  let folder = -1
  let folderLength = 0
  const wholePath = (i: number, at: number, end: number): number => {
    if (s.parent[i] !== folder) {
      folder = s.parent[i]!
      const text = folder > 0 ? `${pathOf(s, folder)}\\` : pathOf(s, 0)
      if (text.length > path.length) path = new Uint16Array(text.length * 2)
      for (let k = 0; k < text.length; k++) path[k] = text.charCodeAt(k)
      folderLength = text.length
    }
    const length = folderLength + end - at
    if (length > path.length) {
      const longer = new Uint16Array(length * 2)
      longer.set(path)
      path = longer
    }
    path.set(s.names.subarray(at, end), folderLength)
    return length
  }

  /** All but the words with a folder in them. */
  const matches = (i: number): boolean => {
    const dir = isDir(s, i)
    if ((q.what === 'files' && dir) || (q.what === 'folders' && !dir)) return false
    // A folder counts with all it holds, so all of it has to be of the kind: the sum is then the one of „Rodzaje”.
    if (kind >= 0 && (dir ? kinds.pure[i] : kinds.kind[i]) !== kind) return false
    if (q.minBytes !== undefined && t.alloc[i]! < q.minBytes) return false
    // Without a date nothing is known about its age.
    if (dated && (s.mtime[i]! <= 0 || s.mtime[i]! >= before || s.mtime[i]! <= after)) return false
    const at = s.nameAt[i]!
    const end = at + s.nameLen[i]!
    for (const w of inName) if (!(w.whole ? fits(s.names, at, end, w.units, p) : holds(s.names, at, end, w.units, p))) return false
    return true
  }
  const liesIn = (i: number): boolean => {
    const at = s.nameAt[i]!
    const length = wholePath(i, at, at + s.nameLen[i]!)
    for (const w of inPath) if (!(w.whole ? fits(path, 0, length, w.units, p) : holds(path, 0, length, w.units, p))) return false
    return true
  }

  // Names lie in the order of the nodes: read so, and not folder by folder, they come several times faster.
  for (let i = 1; i < s.n; i++) if (matches(i)) hit[i] = 1
  const covered = new Uint8Array(s.n)
  let count = 0
  let links = 0
  let bytes = 0
  for (let k = 1; k < s.n; k++) {
    const i = t.order[k]!
    const up = s.parent[i]!
    covered[i] = covered[up]! | hit[up]!
    if (!hit[i]) continue
    if (inPath.length && !liesIn(i)) {
      hit[i] = 0
      continue
    }
    count++
    if (s.flags[i]! & F.LINK) links++
    else if (!covered[i]) bytes += t.alloc[i]!
  }
  return { hit, count, links, bytes }
}
