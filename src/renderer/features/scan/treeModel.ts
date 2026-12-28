/**
 * The folder tree as one flat list: folders opened inside each other, their children asked for a page at a time. Only the
 * engine knows the order, so a folder's rows are addressed by their position in it.
 */
import type { NodeRow, Page } from '@shared/api'
import { errorText } from '../../lib/errors'

/** The most the window may ask for at once (docs/kontrakty.md 4). */
export const TREE_PAGE = 500

export type FetchChildren = (folder: number, offset: number, limit: number) => Promise<Page<NodeRow>>

export interface TreeRow {
  /** Undefined while on its way. */
  row: NodeRow | undefined
  /** The folder that holds it, null at the top level. */
  parent: NodeRow | null
  depth: number
  open: boolean
}

interface Branch {
  node: number
  depth: number
  parent: Branch | null
  /** Position in the parent. */
  at: number
  /** The folder's own row, null for the top level. */
  row: NodeRow | null
  total: number | null
  rows: Map<number, NodeRow>
  /** Pages read since the last refresh. */
  fresh: Set<number>
  asked: Map<number, Promise<void>>
  /** Opened subfolders by position. */
  open: Map<number, Branch>
}

const branch = (node: number, depth: number, parent: Branch | null, at: number): Branch => ({ node, depth, parent, at, row: null, total: null, rows: new Map(), fresh: new Set(), asked: new Map(), open: new Map() })

export class TreeModel {
  error: string | null = null
  version = 0
  private readonly root: Branch
  /** Every folder that was opened, also one closed since: it opens again as it was. */
  private readonly branches = new Map<number, Branch>()
  private readonly where = new Map<number, { in: Branch; at: number }>()
  private readonly listeners = new Set<() => void>()
  private generation = 0

  constructor(
    private readonly source: FetchChildren,
    rootNode = 0
  ) {
    this.root = branch(rootNode, 0, null, 0)
    this.branches.set(rootNode, this.root)
  }

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb)
    return () => void this.listeners.delete(cb)
  }

  /** How many rows the list has; a folder not read yet shows one. */
  get length(): number {
    return this.visible(this.root)
  }

  private visible(b: Branch): number {
    let n = b.total ?? 1
    for (const child of b.open.values()) n += this.visible(child)
    return n
  }

  private locate(index: number): { in: Branch; at: number } {
    let b = this.root
    let i = index
    for (;;) {
      let below = 0
      let inner: Branch | null = null
      for (const k of [...b.open.keys()].sort((x, y) => x - y)) {
        const head = k + below
        if (i <= head) break
        const child = b.open.get(k)!
        const size = this.visible(child)
        if (i <= head + size) {
          inner = child
          i -= head + 1
          break
        }
        below += size
      }
      if (!inner) return { in: b, at: i - below }
      b = inner
    }
  }

  private position(b: Branch, at: number): number {
    let p = at
    for (const [k, child] of b.open) if (k < at) p += this.visible(child)
    return b.parent ? this.position(b.parent, b.at) + 1 + p : p
  }

  private shown(b: Branch): boolean {
    for (let x = b; x.parent; x = x.parent) if (x.parent.open.get(x.at) !== x) return false
    return true
  }

  rowAt(index: number): TreeRow | undefined {
    if (index < 0 || index >= this.length) return undefined
    const { in: b, at } = this.locate(index)
    return { row: b.rows.get(at), parent: b.row, depth: b.depth, open: b.open.has(at) }
  }

  /** The position of a node on the list, −1 = not on it. */
  indexOf(node: number): number {
    const w = this.where.get(node)
    return w && this.shown(w.in) ? this.position(w.in, w.at) : -1
  }

  /** The row of the folder that holds the row, −1 = the top level. */
  parentIndex(index: number): number {
    const { in: b } = this.locate(index)
    return b.parent ? this.position(b.parent, b.at) : -1
  }

  /** Asks for what rows `first` … `last − 1` need and do not have. */
  ensure(first: number, last: number): void {
    if (this.error) return
    const to = Math.min(last, this.length)
    for (let i = Math.max(0, first); i < to; i++) {
      const { in: b, at } = this.locate(i)
      void this.load(b, Math.floor(at / TREE_PAGE))
    }
  }

  private load(b: Branch, page: number): Promise<void> {
    if (b.fresh.has(page)) return Promise.resolve()
    let asked = b.asked.get(page)
    if (!asked) {
      const generation = this.generation
      asked = this.source(b.node, page * TREE_PAGE, TREE_PAGE).then(
        (got) => {
          if (generation !== this.generation) return
          b.total = got.total
          got.rows.forEach((row, k) => {
            const at = page * TREE_PAGE + k
            b.rows.set(at, row)
            this.where.set(row.id, { in: b, at })
            // An open folder keeps its row for the shares of what it holds.
            const child = b.open.get(at)
            if (child) child.row = row
          })
          b.fresh.add(page)
          b.asked.delete(page)
          this.changed()
        },
        (e: unknown) => {
          if (generation !== this.generation) return
          this.error = errorText(e)
          b.asked.delete(page)
          this.changed()
        }
      )
      b.asked.set(page, asked)
    }
    return asked
  }

  private openChild(b: Branch, at: number): Branch | null {
    const row = b.rows.get(at)
    if (!row?.dir) return null
    let child = b.open.get(at)
    if (child) return child
    child = this.branches.get(row.id) ?? branch(row.id, b.depth + 1, b, at)
    child.parent = b
    child.at = at
    child.row = row
    this.branches.set(row.id, child)
    b.open.set(at, child)
    this.changed()
    void this.load(child, 0)
    return child
  }

  open(index: number): void {
    const { in: b, at } = this.locate(index)
    this.openChild(b, at)
  }

  close(index: number): void {
    const { in: b, at } = this.locate(index)
    if (b.open.delete(at)) this.changed()
  }

  private async find(b: Branch, node: number): Promise<number> {
    const known = () => {
      const w = this.where.get(node)
      return w?.in === b ? w.at : -1
    }
    for (let page = 0; known() < 0 && !this.error && (page === 0 || page * TREE_PAGE < (b.total ?? 0)); page++) await this.load(b, page)
    return known()
  }

  /** Opens the folders above the last node of `trail` (the root first) and returns its position, −1 = not there. */
  async reveal(trail: ReadonlyArray<NodeRow>): Promise<number> {
    let b = this.root
    for (let j = 1; j < trail.length; j++) {
      const at = await this.find(b, trail[j]!.id)
      if (at < 0) return -1
      if (j === trail.length - 1) return this.position(b, at)
      const child = this.openChild(b, at)
      if (!child) return -1
      b = child
    }
    return -1
  }

  /** The folders open now, the upper ones first. */
  openFolders(): number[] {
    const out: number[] = []
    let level = [this.root]
    while (level.length) {
      const next = level.flatMap((b) => [...b.open.entries()].sort((x, y) => x[0] - y[0]).map(([, child]) => child))
      out.push(...next.map((b) => b.node))
      level = next
    }
    return out
  }

  /** What the rows say may have changed (a mark, the helper's answer): they are read again, staying on view meanwhile. */
  refresh(): void {
    this.generation++
    this.error = null
    for (const b of this.branches.values()) {
      b.fresh.clear()
      b.asked.clear()
    }
    this.changed()
  }

  private changed(): void {
    this.version++
    for (const cb of [...this.listeners]) cb()
  }
}
