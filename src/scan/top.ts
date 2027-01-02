/** The `limit` nodes with the largest value, largest first; equal values by node, so that pages never overlap. `among` = only these, each once, in the order of the nodes. */
export function largestOf(value: Float64Array, take: (i: number) => boolean, limit: number, among?: readonly number[]): number[] {
  const heap: number[] = []
  // `less` = goes out first: the smaller value, and of equal ones the later node.
  const less = (a: number, b: number): boolean => value[a]! < value[b]! || (value[a] === value[b] && a > b)
  const down = (at: number): void => {
    for (;;) {
      let m = at
      for (const c of [2 * at + 1, 2 * at + 2]) if (c < heap.length && less(heap[c]!, heap[m]!)) m = c
      if (m === at) return
      ;[heap[at], heap[m]] = [heap[m]!, heap[at]!]
      at = m
    }
  }
  if (limit <= 0) return []
  let least = -Infinity
  for (let k = 0, end = among ? among.length : value.length; k < end; k++) {
    const i = among ? among[k]! : k
    // An equal value of a later node goes out first, so only a larger one can come in.
    if (!(value[i]! > least)) continue
    if (!take(i)) continue
    if (heap.length < limit) {
      heap.push(i)
      for (let at = heap.length - 1; at > 0; ) {
        const up = (at - 1) >> 1
        if (!less(heap[at]!, heap[up]!)) break
        ;[heap[at], heap[up]] = [heap[up]!, heap[at]!]
        at = up
      }
    } else {
      heap[0] = i
      down(0)
    }
    if (heap.length === limit) least = value[heap[0]!]!
  }
  return heap.sort((a, b) => (less(a, b) ? 1 : -1))
}
