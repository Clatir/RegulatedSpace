/** Searching and ordering of the lists that are read whole. Pure. */
export interface Order {
  key: string
  desc: boolean
}

/** What a column is sorted by; `desc` = the first click shows the largest first. Null = not known, always last. */
export interface By<R> {
  by: (row: R) => string | number | null
  desc?: boolean
}

const polish = new Intl.Collator('pl', { numeric: true })
/** „lodz” finds „Łódź”. */
const plain = (s: string): string => s.toLocaleLowerCase('pl').replaceAll('ł', 'l').normalize('NFD').replace(/\p{M}/gu, '')

/** Every word has to be somewhere in the row. */
export function matches(text: string, search: string): boolean {
  const words = plain(search).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const where = plain(text)
  return words.every((w) => where.includes(w))
}

export function ordered<R>(rows: readonly R[], order: Order, columns: Readonly<Record<string, By<R>>>): R[] {
  const by = columns[order.key]?.by
  if (!by) return [...rows]
  const turn = order.desc ? -1 : 1
  // Equal rows keep one order, whatever order they were read in.
  const name = columns.name?.by
  const byName = (x: R, y: R): number => (name ? polish.compare(String(name(x)), String(name(y))) : 0)
  return [...rows].sort((x, y) => {
    const [a, b] = [by(x), by(y)]
    if (a === null || b === null) return a === b ? byName(x, y) : a === null ? 1 : -1
    return turn * (typeof a === 'number' && typeof b === 'number' ? a - b : polish.compare(String(a), String(b))) || byName(x, y)
  })
}

/** A click on a header: the other way round, or this column from its natural end. */
export const nextOrder = <R>(now: Order, key: string, columns: Readonly<Record<string, By<R>>>): Order => (now.key === key ? { key, desc: !now.desc } : { key, desc: columns[key]?.desc ?? false })
