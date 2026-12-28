/**
 * How a page was last set up – the view, the order, the filters – kept over a restart in the window's own storage. Only
 * that: no path, no search and no result goes there.
 */
import type { StoreApi } from 'zustand'

/** A check of each kept field, asked both ways: what may not be kept is not written, and what is not known is dropped. */
type Checks<S> = { [K in keyof S]?: (value: unknown) => boolean }

const storage = (): Storage | null => {
  try {
    return typeof window === 'undefined' ? null : (window.localStorage ?? null)
  } catch {
    return null
  }
}

export function remember<S extends object>(store: Pick<StoreApi<S>, 'getState' | 'setState' | 'subscribe'>, name: string, checks: Checks<S>): void {
  const keys = Object.keys(checks) as (keyof S & string)[]
  const place = `rs.${name}`
  const pick = (s: S): string => JSON.stringify(Object.fromEntries(keys.filter((k) => checks[k]!(s[k])).map((k) => [k, s[k]])))
  try {
    const kept = JSON.parse(storage()?.getItem(place) ?? '{}') as Record<string, unknown>
    store.setState(Object.fromEntries(keys.filter((k) => k in kept && checks[k]!(kept[k])).map((k) => [k, kept[k]])) as Partial<S>)
  } catch {
    // Unreadable: the page starts as for the first time.
  }
  let last = pick(store.getState())
  store.subscribe((s) => {
    const now = pick(s)
    if (now === last) return
    last = now
    try {
      storage()?.setItem(place, now)
    } catch {
      // A full disk: only the set-up of a page is lost.
    }
  })
}

export const oneOf =
  (...values: readonly unknown[]) =>
  (v: unknown): boolean =>
    values.includes(v)

export const isOrder =
  (...keys: readonly string[]) =>
  (v: unknown): boolean => {
    const o = v as { key?: unknown; desc?: unknown } | null
    return typeof o === 'object' && o !== null && keys.includes(o.key as string) && typeof o.desc === 'boolean'
  }
