/** The map of rectangles (D13): squarified treemap, area = size on disk. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Placed extends Rect {
  /** −1 = everything of this folder that is too small to draw, together. */
  id: number
  alloc: number
  depth: number
}

export const MAP = { minArea: 90, header: 18, pad: 2, headerFrom: { w: 56, h: 40 }, openFrom: { w: 20, h: 20 }, maxTiles: 6000 }

/** Splits `r` between values given from the largest; every rectangle's area is proportional to its value. */
export function squarify(values: number[], r: Rect): Rect[] {
  const out: Rect[] = []
  const total = values.reduce((a, b) => a + b, 0)
  if (!(total > 0) || r.w <= 0 || r.h <= 0) return values.map(() => ({ x: r.x, y: r.y, w: 0, h: 0 }))
  const scale = (r.w * r.h) / total
  let { x, y, w, h } = r
  for (let at = 0; at < values.length; ) {
    const side = Math.min(w, h)
    let sum = 0
    let end = at
    let worst = Infinity
    while (end < values.length) {
      const next = sum + values[end]! * scale
      const thick = next / side
      let bad = 1
      for (const v of [values[at]!, values[end]!]) {
        const len = (v * scale) / thick
        bad = Math.max(bad, len > thick ? len / thick : thick / len)
      }
      if (end > at && bad > worst) break
      worst = bad
      sum = next
      end++
    }
    const last = end === values.length
    const thick = last ? (w >= h ? w : h) : sum / side
    let along = 0
    for (let k = at; k < end; k++) {
      const len = sum > 0 ? ((values[k]! * scale) / sum) * side : 0
      out.push(w >= h ? { x, y: y + along, w: thick, h: len } : { x: x + along, y, w: len, h: thick })
      along += len
    }
    if (w >= h) {
      x += thick
      w = Math.max(0, w - thick)
    } else {
      y += thick
      h = Math.max(0, h - thick)
    }
    at = end
  }
  return out
}

export interface MapSource {
  alloc: Float64Array
  /** The size of the node alone (a folder's own streams). */
  own(i: number): number
  children(i: number): ArrayLike<number>
  dir(i: number): boolean
}

export function layoutMap(s: MapSource, node: number, r: Rect): Placed[] {
  const out: Placed[] = []
  // Breadth first: when the limit of tiles is reached, what is missing is the depth of small folders, not a part of the disk.
  const queue: { node: number; r: Rect; depth: number }[] = [{ node, r, depth: 0 }]
  for (let q = 0; q < queue.length && out.length < MAP.maxTiles; q++) {
    const { node: at, r: box, depth } = queue[q]!
    const total = s.alloc[at]!
    if (!(total > 0)) continue
    const perByte = (box.w * box.h) / total
    let rest = s.own(at)
    const kids: number[] = []
    const all = s.children(at)
    for (let k = 0; k < all.length; k++) {
      const c = all[k]!
      const v = s.alloc[c]!
      if (v * perByte >= MAP.minArea) kids.push(c)
      else rest += v
    }
    kids.sort((a, b) => s.alloc[b]! - s.alloc[a]! || a - b)
    const values = kids.map((c) => s.alloc[c]!)
    if (rest > 0) values.push(rest)
    const rects = squarify(values, box)
    kids.forEach((c, k) => {
      const p = rects[k]!
      out.push({ id: c, alloc: s.alloc[c]!, depth, ...p })
      if (!s.dir(c)) return
      const head = p.w >= MAP.headerFrom.w && p.h >= MAP.headerFrom.h ? MAP.header : MAP.pad
      const inner = { x: p.x + MAP.pad, y: p.y + head, w: p.w - 2 * MAP.pad, h: p.h - head - MAP.pad }
      if (inner.w >= MAP.openFrom.w && inner.h >= MAP.openFrom.h) queue.push({ node: c, r: inner, depth: depth + 1 })
    })
    if (rest > 0) out.push({ id: -1, alloc: rest, depth, ...rects[kids.length]! })
  }
  return out
}
