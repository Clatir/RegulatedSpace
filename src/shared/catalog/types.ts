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
  /** Process names without `.exe`; while one of them runs its places are skipped. */
  owner: string[]
  /** For a category of several programs: whose the places under each beginning are (`ownersOf`). Without it every owner holds every place. */
  ownerOf?: Record<string, string>
  /** Never taken whole: the user ticks single things of it, and the age is a choice too (`PICK_DAYS`). */
  pick: boolean
  /** Only what has not changed for so many days; for `pick` the user's own number takes its place. */
  minAgeDays: number
  /** What the user will notice. */
  effect: string
  /** How it comes back. */
  back: string
  /** Where the maker says that this may go. Without one a category is never „bezpieczne”. */
  sources: readonly { title: string; url: string }[]
  how: 'kwarantanna' | 'component-cleanup' | 'windows-old' | 'recycle-bin'
  /** False = „bez cofnięcia”. */
  undo: boolean
  /** Needs a choice of its own, off by default (cookies, history, signed-in accounts – D36). */
  sensitive: boolean
}

export const TOKENS = ['LOCALAPPDATA', 'APPDATA', 'USERPROFILE', 'PROGRAMDATA', 'WINDIR', 'SYSTEMDRIVE', 'DRIVE', 'BIN'] as const
export type Token = (typeof TOKENS)[number]
/**
 * Full paths without the ending backslash. SYSTEMDRIVE is the disk of WINDIR, DRIVE each scanned disk (`C:`), BIN the user's
 * own recycle bin on it, which needs the number of the account (`sid`; null = nie wiadomo, and then there is no such place).
 */
export type Places = Record<Exclude<Token, 'SYSTEMDRIVE' | 'DRIVE' | 'BIN'>, string> & { sid?: string | null }
