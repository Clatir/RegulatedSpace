/** `window.rs`: what the window can ask of the main process. Changed by the leading session only (docs/kontrakty.md 4). */
import type { AccountId, ScanSkip, ScanVolume } from './scanFormat'
import type { HelperInstallStatus, ScanPhase, SilentVolume, VolumeInfo } from './protocol'
import type { BinApi } from './bin'
import type { DoublesApi } from './doubles'
import type { CleanApi } from './clean'
import type { FilesApi } from './files'
import type { KeepReason, ProgramsApi } from './programs'
import type { SlowApi } from './slow'

export type { HelperInstallStatus, SilentVolume, VolumeInfo }

/** An action's outcome: `error` is a sentence in Polish that the window can show as it is. */
export type Outcome<T = undefined> = { ok: true; value: T } | { ok: false; error: string; code?: string }

export interface AppInfo {
  version: string
  /** „RegulatedSpace”, „RegulatedSpace Dev”, „RegulatedSpace Test”. */
  name: string
  installed: boolean
  platform: string
  /** The program has been closed on this account before: it is not the first start. */
  usedBefore: boolean
}

/** The agent: the user's own small program beside the window. */
export type AgentState = 'starting' | 'running' | 'missing' | 'unavailable'

/** What is still there without the helper. */
export interface HelperRemoved {
  /** What the program changed in Windows and what stays changed; the way back waits for the next helper. null = some may, but their record cannot be read. */
  activeChanges: number | null
  /** Folders of the helper it had set aside, because somebody had changed their rights. */
  left: string[]
}

export interface HelperStatus {
  agent: AgentState
  helper: HelperInstallStatus | null
  note: string | null
}

export interface Settings {
  updates: { enabled: boolean }
  /** Full paths of „nie ruszać”, each with everything below it. */
  keep: string[]
  /** The recording's shortcut, as Electron writes it; works only while recording. */
  recording: { shortcut: string }
  /** Frames of games in a recording, through PresentMon. */
  frames: { enabled: boolean }
  /** The size of the interface, 1 = as designed (Ctrl+Plus, Ctrl+Minus, Ctrl+0). */
  zoom: number
  /** After how many months without a trace a program is „nieużywany”, and the ones left alone with the reason. */
  programs: { months: number; keep: Record<string, KeepReason> }
  /**
   * What is wrong with the file, never written to it: `unreadable` = it cannot be read now, so what it holds is unknown;
   * `damaged` = parts of it were lost at this start.
   */
  problem?: 'unreadable' | 'damaged'
}

export type UpdateStatus =
  | { state: 'off' | 'idle' | 'checking' | 'current'; checkedAt: number | null }
  | { state: 'available' | 'downloading' | 'ready'; version: string; notes: string; percent: number | null }
  | { state: 'failed'; error: string }

export type KindId = 'gry' | 'filmy' | 'zdjecia' | 'muzyka' | 'programy' | 'system' | 'dokumenty' | 'kod' | 'archiwa' | 'maszyny' | 'kosz' | 'kwarantanna' | 'inne'

/** One row of a folder, a list or a map. `id` is the node of this scan. */
export interface NodeRow {
  id: number
  name: string
  path: string
  dir: boolean
  /** Size on disk of the whole subtree – the number shown everywhere. */
  alloc: number
  /** Length of the files as Windows writes it under „Rozmiar”. */
  size: number
  files: number
  /** ms UTC, 0 = nie wiadomo */
  mtime: number
  atime: number
  flags: number
  kind: KindId
  /** How many other names the file has. */
  otherNames: number
  /** Of a folder's `alloc`: files that have a name outside it too, so removing it does not give this back. Absent = none. */
  outside?: number
  /** A plain sentence for a known place (pagefile.sys, WinSxS, System Volume Information …). */
  note: string | null
  /** Marked „nie ruszać”, itself or above it. */
  keep: boolean
  /** Moved to the quarantine after this scan, itself or with a folder above it. */
  inBin: boolean
  /** Removed for good after this scan: it is not there any more, though the numbers of the scan still have it. */
  gone: boolean
}

export interface Page<T> {
  rows: T[]
  total: number
}

/** A row of the disk that is not a file: an account of the balance or what stays unexplained. */
export interface SpecialRow {
  id: AccountId | 'unexplained'
  name: string
  note: string
  bytes: number
}

/** How full a disk was at one moment, as Windows said. */
export interface UsagePoint {
  at: number
  used: number
  total: number
}

export interface HeldPlace {
  /** Its place in the scan; null = not a file (the reserved space). */
  node: number | null
  name: string
  bytes: number
  what: string
  /** Who may make it smaller and where, or why to leave it. */
  how: string
}

export interface ScanBalance {
  usedByWindows: number
  files: number
  accounts: number
  unexplained: number
  /** Windows' number after the scan minus before it. */
  changedDuring: number
  complete: boolean
  /** Why the scan is „niepełny”: full sentences. */
  reasons: string[]
}

export interface DamagedScan {
  id: string
  bytes: number
  /** Another program holds it: the scan itself may well be whole. */
  held: boolean
}

export interface ScanSummary {
  id: string
  volume: ScanVolume
  startedAt: number
  finishedAt: number
  files: number
  folders: number
  balance: ScanBalance
  /** Why it could not be written to the disk: it is then gone when the program ends. */
  unsaved?: string
}

export interface ScanOverview extends ScanSummary {
  special: SpecialRow[]
  skipped: ScanSkip[]
  lastAccessOn: boolean | null
  /** „Trzyma Windows”: what Windows keeps for itself, largest first. Only shown, never changed. */
  held: HeldPlace[]
  /** Known places that hold much and that the user can do something about (Kosz, Windows.old …), largest first. */
  places: NodeRow[]
}

export interface ScanProgress {
  volume: string
  /** `saving` = the helper is done and its result is taken over; `cancelling` = called off, and the helper is not done with it yet. */
  phase: ScanPhase | 'starting' | 'saving' | 'cancelling'
  done: number
  total: number
  /** The new scan: on the list and open to every question, while it is still being written to the disk. */
  ready?: string
}

/** A rectangle of the map, in the pixels asked for; `id` −1 = everything too small to draw. */
export interface MapTile {
  id: number
  name: string
  path: string
  dir: boolean
  kind: KindId
  alloc: number
  depth: number
  x: number
  y: number
  w: number
  h: number
}

export interface KindRow {
  kind: KindId
  name: string
  alloc: number
  files: number
  /** The largest places of this kind. */
  top: NodeRow[]
  /** The endings of names that take the most, without the dot; '' = files without one. */
  exts: { ext: string; alloc: number; files: number }[]
}

/** Several disks at once: how much of each kind lies on each, and the largest files of them all. */
export interface AcrossDisks {
  /** In the order asked for. `alloc` of a kind goes by the same order, 0 = none there. */
  scans: ScanSummary[]
  kinds: { kind: KindId; name: string; alloc: number[] }[]
  largest: { scanId: string; row: NodeRow }[]
}

/** What to look for in a scan; everything given has to be true. Dates in ms UTC. */
export interface SearchQuery {
  /** Words of the name; „*” and „?” stand for the whole name, a word with „\\” is looked for in the path. */
  text: string
  what?: 'files' | 'folders'
  kind?: KindId
  minBytes?: number
  before?: number
  after?: number
  offset: number
  limit: number
}

/** The largest of what was found; `total` rows can be shown, `found` is all there is. */
export interface SearchPage extends Page<NodeRow> {
  found: number
  /** Of these, further names of files that have more than one: the same file again. */
  links: number
  /** On the disk, each thing once. */
  bytes: number
}

/** A folder crowded with small files: one place with the numbers of its row. */
export interface CrowdPlace {
  row: NodeRow
  /** Files that lie on this disk; the rest of `row.files` is only in the cloud. */
  here: number
  /** What rounding each file up to whole clusters takes. */
  lost: number
  /** ms UTC of the newest change inside; 0 = nie wiadomo. */
  newest: number
  /** Most of the files have names a program made up. */
  random: boolean
}

export interface CloudPlace {
  id: number
  path: string
  onDisk: number
  onlyInCloud: number
  filesOnDisk: number
  filesInCloud: number
}

export interface GrowthRow {
  path: string
  /** The node in the newer scan, null when it is gone. */
  id: number | null
  dir: boolean
  /** Null in a scan that could not read this folder. */
  before: number | null
  after: number | null
  /** Of what the two scans saw; with `nie wiadomo` it is no answer about the disk, only a part of the sum. */
  change: number
  state: 'nowe' | 'większe' | 'mniejsze' | 'usunięte' | 'nie wiadomo'
  /** The small changes of this folder that have no row of their own; the rows of a comparison add up to its `files`. */
  rest: boolean
  /** The content of a file with several names moved in the count and not on the disk: it counts at this name now (`tutaj`), or at another one. */
  counted?: 'tutaj' | 'gdzie indziej'
}

export interface Growth {
  newer: ScanSummary
  older: ScanSummary
  /** Windows' number after the newer scan minus after the older one = `files` + the sum of `special`. */
  change: number
  files: number
  /** The accounts and the unexplained remainder; `bytes` is the change. */
  special: SpecialRow[]
  rows: GrowthRow[]
}

export type SortKey = 'alloc' | 'size' | 'name' | 'files' | 'mtime'

/** Large files nobody has touched for long (D38). */
export interface OldFiles {
  rows: NodeRow[]
  total: number
  /** Of all of them, not only of the page. */
  alloc: number
  /** What the days were counted from. */
  date: 'otwarcie' | 'zmiana'
  /** False = the list of programs could not be read, so files of programs may be among them. */
  programsKnown: boolean
}

export interface RsApi {
  app: {
    info(): Promise<AppInfo>
    openLogs(): Promise<void>
    /** Asks where to save the text (Windows' own window) and writes it there; the path, or null when the user gave up. */
    saveCsv(name: string, text: string): Promise<Outcome<string | null>>
  }
  settings: {
    get(): Promise<Settings>
    set(patch: Partial<Omit<Settings, 'problem'>>): Promise<Settings>
    /** One path put on „nie ruszać” (at its former place, null = at the end) or taken off it. */
    keep(path: string, on: boolean, at: number | null): Promise<Settings>
    onChange(cb: (s: Settings) => void): () => void
  }
  helper: {
    status(): Promise<HelperStatus>
    install(): Promise<Outcome>
    remove(): Promise<Outcome<HelperRemoved>>
    onStatus(cb: (s: HelperStatus) => void): () => void
  }
  updates: {
    status(): Promise<UpdateStatus>
    check(): Promise<UpdateStatus>
    download(): Promise<UpdateStatus>
    /** Closes the program and starts the installer. */
    install(): Promise<Outcome>
    onStatus(cb: (s: UpdateStatus) => void): () => void
  }
  scan: {
    volumes(): Promise<Outcome<VolumeInfo[]>>
    /** The disks that did not answer when the list was last read. */
    silent(): Promise<SilentVolume[]>
    /** Resolves when the scan is over; the summary of the new scan, or why there is none. */
    start(volumePath: string): Promise<Outcome<ScanSummary>>
    /** One disk, or all of them. */
    cancel(volume?: string): Promise<void>
    /** The scans under way, one for each disk, in the order they were asked for. */
    progress(): Promise<ScanProgress[]>
    onProgress(cb: (p: ScanProgress[]) => void): () => void
    /** The history, newest first. */
    list(): Promise<ScanSummary[]>
    /** Saved scans that the last `list` could not read. */
    damaged(): Promise<DamagedScan[]>
    /** Removes those that are still damaged now; one held by another program stays. */
    removeDamaged(): Promise<void>
    remove(scanId: string): Promise<void>
    overview(scanId: string): Promise<ScanOverview>
    children(scanId: string, node: number, o: { sort: SortKey; desc: boolean; offset: number; limit: number }): Promise<Page<NodeRow>>
    /** The node and every folder above it, the root first. */
    trail(scanId: string, node: number): Promise<NodeRow[]>
    /** The rows of these places as they are now, in the order asked. */
    rows(scanId: string, nodes: number[]): Promise<NodeRow[]>
    map(scanId: string, node: number, w: number, h: number): Promise<MapTile[]>
    largest(scanId: string, o: { kind?: KindId; offset: number; limit: number }): Promise<Page<NodeRow>>
    crowds(scanId: string): Promise<CrowdPlace[]>
    search(scanId: string, q: SearchQuery): Promise<SearchPage>
    kinds(scanId: string): Promise<KindRow[]>
    /** One point a day for a disk (`diskKey`), oldest first. */
    usage(key: string): Promise<UsagePoint[]>
    across(scanIds: string[]): Promise<AcrossDisks>
    cloud(scanId: string): Promise<CloudPlace[]>
    /** The other names of a file with more than one name. */
    names(scanId: string, node: number): Promise<string[]>
    growth(scanId: string, olderId: string): Promise<Growth>
    /** At least so large and so long untouched, the largest first. */
    old(scanId: string, o: { minBytes: number; days: number; offset: number; limit: number }): Promise<OldFiles>
    reveal(scanId: string, node: number): Promise<Outcome>
    keep(scanId: string, node: number, on: boolean): Promise<Outcome>
  }
  slow: SlowApi
  bin: BinApi
  doubles: DoublesApi
  clean: CleanApi
  files: FilesApi
  programs: ProgramsApi
}
