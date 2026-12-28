import type { Wynik } from './index'

const KOLUMNY = ['alloc', 'size', 'parent', 'primary', 'record', 'nameAt', 'flags', 'mtime', 'atime', 'ctime', 'seq', 'nameLen'] as const
const BAJTY: Record<(typeof KOLUMNY)[number], number> = { alloc: 8, size: 8, parent: 4, primary: 4, record: 4, nameAt: 4, flags: 4, mtime: 4, atime: 4, ctime: 4, seq: 2, nameLen: 1 }
export type Wezel = Record<(typeof KOLUMNY)[number], number> & { nazwa: string }

const dopelnij = (b: Buffer) => Buffer.concat([b, Buffer.alloc((8 - (b.length % 8)) % 8)])

/** The nodes an engine would write for this result: only what porownaj.py looks at, times are zero. */
export function wezly(w: Wynik): Wezel[] {
  const out: Wezel[] = []
  const dodaj = (nazwa: string, parent: number, reszta: Partial<Wezel>) =>
    out.push({ alloc: 0, size: 0, primary: -1, record: 0, nameAt: 0, flags: 0, mtime: 0, atime: 0, ctime: 0, seq: 1, nameLen: nazwa.length, nazwa, parent, ...reszta }) - 1
  const miejsce = new Map([['', dodaj('', -1, { flags: 1, record: 5 })]])
  const zgubione = '\\(bez folderu)'
  if (w.foldery.some((f) => f.sciezka === zgubione && f.rekord === null)) miejsce.set(zgubione, dodaj(zgubione.slice(1), 0, { flags: 1 }))
  const glowny = new Map<number, number>()
  const nazwy = new Map<number, number>()
  for (const p of w.pliki) nazwy.set(p.rekord, (nazwy.get(p.rekord) ?? 0) + 1)
  // Shorter paths first: a folder stands before what it holds.
  for (const p of [...w.pliki].sort((a, b) => a.sciezka.length - b.sciezka.length)) {
    let i = p.sciezka.lastIndexOf('\\')
    while (!miejsce.has(p.sciezka.slice(0, i))) i = p.sciezka.lastIndexOf('\\', i - 1) // a name may hold a backslash
    const wiele = nazwy.get(p.rekord)! > 1
    const at = dodaj(p.sciezka.slice(i + 1), miejsce.get(p.sciezka.slice(0, i))!, {
      alloc: p.bajty, size: p.rozmiar, record: p.rekord, flags: (p.folder ? 1 : 0) | (wiele ? (p.glowna ? 2048 : 1024) : 0)
    })
    if (p.folder) miejsce.set(p.sciezka, at)
    if (wiele && p.glowna) glowny.set(p.rekord, at)
  }
  for (const n of out) if (n.flags & (1024 | 2048)) n.primary = glowny.get(n.record)!
  return out
}

/** Bytes of an RSSCAN01 file (docs/kontrakty.md, chapter 2). */
export function zapiszRss(lista: Wezel[], w: Wynik, konta = Object.entries(w.konta).map(([id, k]) => ({ id, bytes: k.bajty ?? 0, count: k.liczba }))): Buffer {
  let gdzie = 0
  for (const n of lista) { n.nameAt = gdzie; gdzie += n.nazwa.length }
  const naglowek = Buffer.from(JSON.stringify({ format: 1, source: 'mft', bitmapUsed: w.mapa.bajty, accounts: konta, skipped: [] }))
  const poczatek = Buffer.alloc(24)
  poczatek.write('RSSCAN01', 'latin1')
  poczatek.writeUInt32LE(naglowek.length, 8)
  poczatek.writeUInt32LE(lista.length, 12)
  poczatek.writeUInt32LE(gdzie, 16)
  const bloki = KOLUMNY.map((k) => {
    const b = Buffer.alloc(BAJTY[k] * lista.length)
    lista.forEach((n, i) => {
      if (k === 'alloc' || k === 'size') b.writeDoubleLE(n[k], i * 8)
      else if (k === 'parent' || k === 'primary') b.writeInt32LE(n[k], i * 4)
      else b.writeUIntLE(n[k], i * BAJTY[k], BAJTY[k])
    })
    return dopelnij(b)
  })
  return Buffer.concat([poczatek, dopelnij(naglowek), ...bloki, dopelnij(Buffer.from(lista.map((n) => n.nazwa).join(''), 'utf16le'))])
}
