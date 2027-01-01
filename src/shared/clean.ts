/** `window.rs.clean`: what may be cleaned, how much of it there is and what stands in the way (docs/kontrakty.md 8). */
import type { Outcome } from './api'
import type { BinTotals, ErasedTotals, Waiting } from './bin'
import type { CleanCategory } from './catalog/types'
import type { PutResult } from './quarantine'

export interface RunningApp {
  pid: number
  /** When the process was born, as the helper wrote it: its number may belong to another program by the time of the click. */
  born: string
  name: string
  /** The title of its window; null = there is no window, or it has no title. */
  title: string | null
  /** A request to close reaches every one of them; with none it has nowhere to go. */
  windows: number
  /** On the list of protected programs: never closed from here. */
  guarded: boolean
}

/** Why a place of a category is left alone. */
export type LeftWhy = 'nie ruszać' | 'chmura' | 'kod' | 'przenoszenie' | 'kwarantanna' | 'nieodczytane' | 'dowiązanie'

export interface CleanLeft {
  path: string
  why: LeftWhy
}

export interface CleanTotals extends BinTotals {
  /** Things that go one by one. */
  places: number
}

export interface CleanRow {
  category: CleanCategory
  /** What the newest scans found; null = nie wiadomo, and `why` says why. */
  bytes: number | null
  files: number
  /** Places the category would move, each one by itself. */
  places: number
  /** The part of these numbers whose program is open now or could not be checked: it is left out. */
  held: CleanTotals
  /** The disks the numbers come from („C:”). */
  disks: string[]
  /** What the numbers leave out: disks without a scan. */
  partial: string | null
  /** Left out as changed too lately. */
  tooNew: number
  /** For `pick`: what the age was counted from. */
  date: 'otwarcie' | 'zmiana'
  /** In the bin: things with code or files of the cloud in them, which go with the rest. */
  special: number
  /** Places left alone for another reason: the first ones, and how many there are. */
  left: CleanLeft[]
  leftCount: number
  why: string | null
  /** The owners open right now; null = could not be checked. While any is open its places are skipped. */
  running: RunningApp[] | null
}

export interface CleanList {
  rows: CleanRow[]
  /** When the scans ended that something on the list is from, one for each disk; empty = no disk that is here now has one. */
  scannedAt: number[]
  gaps: string[]
}

export interface CleanPlace {
  scanId: string
  node: number
  path: string
  dir: boolean
  bytes: number
  files: number
  /** ms; when it was last opened or changed (`CleanRow.date`), null = nie wiadomo. */
  used: number | null
}

/** What is to be measured anew before the question; `only` = the ticked things of a `pick` category, by path. */
export interface CleanAsk {
  id: string
  only?: string[]
}

/** The most things that can be ticked one by one. */
export const MOST_PICKED = 1000

export interface CleanWhere {
  path: string
  /** Things in this folder that go; 1 = the path is the thing itself. */
  places: number
  bytes: number
}

/** A folder of a thousand temporary files is one line, and the other places are still seen beside it. */
export function whereOf(items: readonly { path: string; bytes: number }[]): CleanWhere[] {
  const by = new Map<string, CleanWhere & { first: string }>()
  for (const { path, bytes } of items) {
    const folder = path.slice(0, path.lastIndexOf('\\'))
    const w = by.get(folder.toLowerCase())
    if (w) by.set(folder.toLowerCase(), { ...w, places: w.places + 1, bytes: w.bytes + bytes })
    else by.set(folder.toLowerCase(), { path: folder, places: 1, bytes, first: path })
  }
  return [...by.values()].map(({ first, ...w }) => (w.places === 1 ? { ...w, path: first } : w)).sort((a, b) => b.bytes - a.bytes)
}

/** One category as it is on the disk now: what the question shows and what the button says. */
export interface CleanReady {
  id: string
  /** null = only Windows knows. */
  bytes: number | null
  files: number
  places: number
  /** How many of `places` lie on a network disk: Windows asks about them apart. Missing = none. */
  net?: number
  /** What there is to know of those places before they go (`NetMeasured`). */
  note?: string
  disks: string[]
  /** Where it lies, the largest first: the thing itself, or the folder when several things in it go. */
  where: CleanWhere[]
  /** The things themselves, for a `pick` category. `along`: not ticked, but one database with this one. */
  items: { path: string; bytes: number; files: number; along?: string }[]
  /** Left out by the measurement, each with its reason: the first ones, and how many there are. */
  dropped: { path: string; why: string }[]
  droppedCount: number
  /** Programs that hold a part of it back now. */
  waiting: string | null
  special: number
  /** Nothing of it will go, and this full sentence says why. */
  skipped: string | null
  /** Why none of the measured categories can go past the quarantine now, with the way out. Missing = they can. */
  noErase?: string
}

/** What the button said about a category when it was pressed. */
export interface CleanSeen extends BinTotals {
  id: string
}

export interface CleanDone {
  id: string
  /** Moved to the quarantine; for the tools of Windows zero. */
  moved: BinTotals
  /** Removed for good without a stay in the quarantine; what the tools of Windows remove is in `freed`. */
  removed: ErasedTotals
  /** What „Cofnij” puts back. */
  ids: string[]
  /** Moved for a removal for good that did not begin, as nobody answered Windows: in the quarantine, with nobody having said „Nie”. */
  waiting?: Waiting[]
  refused: PutResult[]
  /** Why the category was left alone or stopped half-way: a full sentence. */
  skipped: string | null
  /**
   * What kind of a reason `skipped` is: the person's own „Nie” (`zgoda`) or „Przerwij” (`przerwane`), or something that stood in the way
   * before anything began (`pominiete`). Missing = it did not succeed.
   */
  why?: 'zgoda' | 'przerwane' | 'pominiete'
  /** The removal for good broke off: a part may be gone, and what is left of it lies in the quarantine. `removed` does not count it. */
  unsure?: true
  /** Windows took it over and is still at it: a full sentence, and no failure. */
  going: string | null
  /** Free space won by a tool of Windows, measured before and after; null = nie wiadomo or nothing of the kind. */
  freed: number | null
  /** Some files have other names elsewhere, so their space will not come back. */
  shared: boolean
}

/**
 * What a cleaning does now and since when. `sprawdzanie`: the things of all the chosen categories measured before the
 * question, `done` of `total`, and nothing moves yet; `pozwolenie`: what belongs to the administrator, of all the categories at once,
 * `total` things in as many questions as they need (`ALLOWED`);
 * `zgoda`: the removal for good of what has been moved, also of all at once.
 */
export interface CleanStep {
  id: string
  what: 'sprawdzanie' | 'przeniesienie' | 'pozwolenie' | 'zgoda' | 'windows'
  since: number
  done?: number
  total?: number
}

export type Closed = 'zamknięty' | 'otwarty' | 'nie wiadomo'

/** A folder of „Małe pliki” and the category that would empty most of it. */
export interface CrowdCategory {
  node: number
  category: string
}

export interface CleanApi {
  /** `days`: the age of what a `pick` category shows. */
  list(days: number): Promise<Outcome<CleanList>>
  places(id: string, days: number): Promise<Outcome<CleanPlace[]>>
  /** Measures the places on the disk; the answer is what `run` is then held to. An empty list forgets it. */
  measure(asks: CleanAsk[], days: number): Promise<Outcome<CleanReady[]>>
  /** Nothing moves when any number is not the last measured one. `forGood`: nothing stays in the quarantine, after Windows' consent. */
  run(seen: CleanSeen[], forGood: boolean): Promise<Outcome<CleanDone[]>>
  /** Which folders of „Małe pliki” of a scan a category would empty. */
  crowds(scanId: string): Promise<CrowdCategory[]>
  onStep(cb: (s: CleanStep | null) => void): () => void
  /** Asks an owner of a category to close and waits a moment; `force` ends it and what it had not saved is lost. */
  close(app: Pick<RunningApp, 'pid' | 'born' | 'name'>, force: boolean): Promise<Outcome<Closed>>
}
