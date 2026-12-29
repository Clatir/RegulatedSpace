/**
 * The rows of a long list, fetched a page at a time as they come into view. Only the last used pages are kept, so a list
 * of millions of rows takes no more memory than one of thousands.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Page } from '@shared/api'
import { errorText } from './errors'

export type FetchPage<R> = (offset: number, limit: number) => Promise<Page<R>>

/** Asks for the rows `first` … `last − 1` and resolves when all are here, or when the list says that they will not come. */
export async function wholeRange(list: { ensure(first: number, last: number): void; subscribe(cb: () => void): () => void; readonly error: string | null }, first: number, last: number, has: (index: number) => boolean): Promise<void> {
  let next = first
  const missing = (): boolean => {
    while (next < last && has(next)) next++
    return next < last
  }
  while (!list.error && missing()) {
    const changed = new Promise<void>((done) => {
      const off = list.subscribe(() => {
        off()
        done()
      })
    })
    list.ensure(first, last)
    await changed
  }
}

export class PageCache<R> {
  /** Null until the first page is here. */
  total: number | null = null
  error: string | null = null
  version = 0
  private readonly pages = new Map<number, R[]>()
  private readonly asked = new Set<number>()
  /** Pages on view until their newer answer comes. */
  private stale = new Set<number>()
  private readonly listeners = new Set<() => void>()
  private generation = 0

  constructor(
    private readonly source: FetchPage<R>,
    readonly pageSize = 200,
    private readonly keep = 50
  ) {}

  rowAt(index: number): R | undefined {
    return this.pages.get(Math.floor(index / this.pageSize))?.[index % this.pageSize]
  }

  /** Asks for the pages of rows `first` … `last − 1` that are neither here nor on their way. */
  ensure(first: number, last: number): void {
    if (this.error) return
    const to = Math.floor(Math.max(first, last - 1) / this.pageSize)
    for (let page = Math.floor(first / this.pageSize); page <= to; page++) {
      const rows = this.pages.get(page)
      if (rows && !this.stale.has(page)) {
        // Used now: moved to the end of the line of those to be dropped.
        this.pages.delete(page)
        this.pages.set(page, rows)
      } else if (!this.asked.has(page)) void this.load(page)
    }
  }

  /** The list may have changed: everything is asked again, the old rows staying on view meanwhile. */
  refresh(): void {
    this.generation++
    this.asked.clear()
    this.stale = new Set(this.pages.keys())
    this.error = null
    this.changed()
  }

  /** Forgets everything: the next `ensure` asks anew. */
  reset(): void {
    this.generation++
    this.pages.clear()
    this.stale.clear()
    this.asked.clear()
    this.total = null
    this.error = null
    this.changed()
  }

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private async load(page: number): Promise<void> {
    const generation = this.generation
    this.asked.add(page)
    try {
      const got = await this.source(page * this.pageSize, this.pageSize)
      if (generation !== this.generation) return
      this.total = got.total
      this.stale.delete(page)
      this.pages.delete(page)
      this.pages.set(page, got.rows)
      for (const old of this.pages.keys()) {
        if (this.pages.size <= this.keep) break
        this.pages.delete(old)
      }
    } catch (e) {
      if (generation !== this.generation) return
      this.error = errorText(e)
    }
    this.asked.delete(page)
    this.changed()
  }

  private changed(): void {
    this.version++
    for (const cb of this.listeners) cb()
  }
}

export interface PagedRows<R> {
  total: number | null
  error: string | null
  rowAt: (index: number) => R | undefined
  ensure: (first: number, last: number) => void
  /** Resolves when all of them are here, or the list has an error. */
  whole: (first: number, last: number) => Promise<void>
  reload: () => void
}

/**
 * `key` names what is listed (the scan, the folder, the order): a new key starts an empty list. A new `rev` asks for the
 * same list again without leaving the place where it was scrolled.
 */
export function usePagedRows<R>(source: FetchPage<R>, key: string, rev = 0): PagedRows<R> {
  const cache = useMemo(() => new PageCache<R>(source), [key])
  const seen = useRef(rev)
  useEffect(() => {
    if (seen.current === rev) return
    seen.current = rev
    cache.refresh()
  }, [cache, rev])
  const version = useSyncExternalStore(cache.subscribe, () => cache.version)
  const [round, setRound] = useState(0)
  useEffect(() => cache.ensure(0, 1), [cache, round])
  return useMemo(
    () => ({
      total: cache.total,
      error: cache.error,
      rowAt: (i: number) => cache.rowAt(i),
      ensure: (first: number, last: number) => cache.ensure(first, last),
      whole: (first: number, last: number) => wholeRange(cache, first, last, (i) => i >= (cache.total ?? Infinity) || cache.rowAt(i) !== undefined),
      reload: () => {
        cache.reset()
        setRound((n) => n + 1)
      }
    }),
    [cache, version]
  )
}
