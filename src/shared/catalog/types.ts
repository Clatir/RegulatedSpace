/** What may be cleaned: data, not code (docs/kontrakty.md 8). */
export type CleanGroup = 'bezpieczne' | 'do-przejrzenia'

export interface CleanCategory {
  id: string
  name: string
  group: CleanGroup
  /** Where the user looks for it: „Windows”, „Przeglądarki”, „Gry” … */
  family: string
  /** Patterns of places: `%TOKEN%\\folder\\*\\cache\\*` (docs/kontrakty.md 8). */
  places: string[]
  /** Process names without `.exe`; while one of them runs the category is skipped. */
  owner: string[]
  /** Only what has not changed for so many days. */
  minAgeDays: number
  /** What the user will notice. */
  effect: string
  /** How it comes back. */
  back: string
  /** Where it is said that this may go. Without one a category is never „bezpieczne”. */
  source: { title: string; url: string } | null
  how: 'kwarantanna' | 'component-cleanup' | 'windows-old' | 'recycle-bin'
  /** False = „bez cofnięcia”. */
  undo: boolean
  /** Needs a choice of its own, off by default (cookies, history, signed-in accounts – D36). */
  sensitive: boolean
}

export const TOKENS = ['LOCALAPPDATA', 'APPDATA', 'USERPROFILE', 'PROGRAMDATA', 'WINDIR', 'DRIVE', 'BIN'] as const
export type Token = (typeof TOKENS)[number]
/**
 * Full paths without the ending backslash; DRIVE is each scanned disk (`C:`), BIN the user's own recycle bin on it, which
 * needs the number of the account (`sid`; null = nie wiadomo, and then there is no such place).
 */
export type Places = Record<Exclude<Token, 'DRIVE' | 'BIN'>, string> & { sid?: string | null }
