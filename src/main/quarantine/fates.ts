/**
 * Where each thing of a removal for good is (docs/kontrakty.md 6). Only a proof says it: every number and every name in the
 * answer comes from `fateOf`, and what nothing proves is „nie wiadomo”.
 */
import type { LeftBehind } from '@shared/bin'

/** Removed for good, in the quarantine, at its own place, or nobody knows. */
export type Fate = 'gone' | 'lies' | 'home' | 'unknown'

export interface Proof {
  /** Said by the one who removed it, or written in the journal. That a list does not show it proves nothing: its disk may be away. */
  gone: Set<string>
  /** On a list read afterwards, or said to have been left there; each with the reason. */
  lies: Map<string, LeftBehind>
  /** Came back, and was said to. */
  home: Set<string>
}
export const noProof = (): Proof => ({ gone: new Set(), lies: new Map(), home: new Set() })

/** What lies there now has not gone, whatever was said of it before. */
export const fateOf = (id: string, p: Proof): Fate => (p.home.has(id) ? 'home' : p.lies.has(id) ? 'lies' : p.gone.has(id) ? 'gone' : 'unknown')

export const unknownMate = (name: string): string => `nie wiadomo, gdzie jest plik „${name}” z tej samej bazy danych`
/**
 * Of a part of a database that lies in the quarantine without the rest. `known`: the other part is at its place; otherwise nobody knows.
 * `as`: the name it came back under, for a new one had its own by then, and the two do not belong together.
 */
export const torn = (name: string, known: boolean, as?: string): string =>
  as
    ? `Leży w kwarantannie. Plik „${name}” z tej samej bazy danych wrócił jako „${as}”, bo jego nazwę zajął w tym czasie nowy plik. Nie przywracaj tej części obok niego.`
    : known
    ? `Leży w kwarantannie, choć plik „${name}” z tej samej bazy danych jest na swoim miejscu. Przywróć go stamtąd, zanim otworzysz program.`
    : `Leży w kwarantannie, ale ${unknownMate(name)}. Sprawdź to na ekranie „Kwarantanna”, zanim otworzysz program.`
