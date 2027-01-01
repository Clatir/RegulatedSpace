/** „Do zrobienia” (D7): the largest gain first, space and speed apart. Every page adds its own items. */
import type { CleanRow } from './clean'
import type { ScanOverview, ScanSummary, Settings, SilentVolume, VolumeInfo } from './api'
import { cleanedIn } from './catalog/places'
import { counted, formatDate, formatSize, plural } from './format'
import type { ProgramRow, ProgramsList } from './programs'
import { QUARANTINE_DAYS, type QuarantineItem } from './quarantine'
import { diskKey } from './scanFormat'
import { netLetters, repeated } from './shares'

export interface TodoItem {
  id: string
  group: 'miejsce' | 'szybkosc'
  title: string
  detail: string
  /** What the place takes – not a promise of what comes back. null = no number. */
  bytes: number | null
  /** When the scans that `bytes` comes from ended; none = it is not from a scan. */
  scannedAt?: number[]
  seconds: number | null
  /** The page that deals with it and what to show there. */
  page: string
  /** Above every other item, whatever its number. */
  top?: boolean
  /** Asks for a scan; the lowest first, whatever the disk holds. */
  scan?: number
  /** `category`: of the cleaning. */
  open?: { scanId?: string; node?: number; volume?: string; tab?: string; entry?: string; category?: string }
}

/** Asked of Windows or of the quarantine a moment ago; every other number of bytes is as old as the scan. */
export const takesNow = (item: TodoItem): boolean => item.id.startsWith('skan-') || item.id === 'kwarantanna'

/** „skanu z 28.12.2026”, after „ze” or „według”; numbers of several disks may come from scans of different days, and then both ends are said. */
export function scansOf(scannedAt: readonly number[], date: (ms: number) => string = formatDate): string {
  if (!scannedAt.length) return 'skanu'
  const [from, to] = [date(Math.min(...scannedAt)), date(Math.max(...scannedAt))]
  return from === to ? `skanu z ${from}` : `skanów od ${from} do ${to}`
}
/** (D8) */
export const scanWords = ({ scannedAt = [] }: Pick<TodoItem, 'scannedAt'>): string => `według ${scansOf(scannedAt)}`

/** The disk of Windows opens the other pages too, and a scan over the network takes hours. */
const scanOrder = (v: VolumeInfo): number => (v.kind === 'network' ? 2 : v.system ? 0 : 1)

const DAY = 24 * 60 * 60_000
export const OLD_SCAN_DAYS = 14
/** Windows itself starts to complain and to slow down about here. */
export const LOW_FREE_SHARE = 0.1

const diskName = (v: { letter: string | null; path: string }): string => (v.letter ? `dysk ${v.letter}:` : v.path)
const diskOf = (v: { letter: string | null; path: string }): string => (v.letter ? `dysku ${v.letter}:` : v.path)

/** The network letters whose files another disk shows as well: what is on them would be listed, and summed up, twice. */
export const seenElsewhere = (volumes: readonly VolumeInfo[], scans: readonly ScanSummary[]): Map<string, string | null> => {
  const newest = new Map<string, number>()
  for (const s of scans) newest.set(diskKey(s.volume), Math.max(s.finishedAt, newest.get(diskKey(s.volume)) ?? 0))
  return repeated(netLetters({ ok: true, volumes })!, (letter) => {
    const v = volumes.find((x) => x.letter === letter)
    return (v && newest.get(diskKey(v))) ?? null
  })
}

export interface ScanTodoInput {
  volumes: VolumeInfo[]
  scans: ScanSummary[]
  overviews: ScanOverview[]
  /** Disks that are here but do not let themselves be scanned. */
  silent?: ReadonlyArray<SilentVolume>
  /** Scans whose result did not open. */
  unopened?: ReadonlyArray<{ id: string; error: string }>
  /** The settings could not be read whole: „nie ruszać” may be lost. */
  settings?: Settings['problem']
  now: number
}

export function scanTodos(o: ScanTodoInput): TodoItem[] {
  const out: TodoItem[] = (o.silent ?? []).map((v) => ({ id: `milczy-${v.path}`, group: 'miejsce', title: `Nie da się teraz zeskanować ${v.path}`, detail: v.detail, bytes: null, seconds: null, page: 'disk' }))
  if (o.settings)
    out.push({
      id: 'ustawienia',
      group: 'miejsce',
      title: 'Sprawdź listę „nie ruszać”',
      detail: o.settings === 'damaged' ? 'Plik ustawień był uszkodzony, więc na liście może czegoś brakować.' : 'Nie udało się odczytać pliku ustawień, więc nie wiadomo, co jest na liście.',
      bytes: null,
      seconds: null,
      page: 'settings'
    })
  const twice = seenElsewhere(o.volumes, o.scans)
  for (const v of o.volumes) {
    if (v.letter && twice.has(v.letter)) continue
    // A copy of a disk has the same serial number, and it is another disk.
    const key = diskKey(v)
    const last = o.scans.filter((s) => diskKey(s.volume) === key).sort((a, b) => b.finishedAt - a.finishedAt)[0]
    const low = v.totalBytes > 0 && v.freeBytes < v.totalBytes * LOW_FREE_SHARE
    const free = low ? ` Zostało na nim ${formatSize(v.freeBytes)} wolnego miejsca.` : ''
    const base = { group: 'miejsce' as const, seconds: null, page: 'disk' }
    const asks = { scan: scanOrder(v), open: { volume: v.path } }
    const net = v.kind === 'network' ? ' Skan przez sieć trwa dłużej, więc zaczniesz go na ekranie „Dysk”.' : ''
    const opens = v.system ? ' Odblokuje też „Czyszczenie” i „Stare pliki”.' : ''
    if (!last) {
      out.push({ ...base, id: `skan-${key}`, title: `Zeskanuj ${diskName(v)}`, detail: `Zajęte jest ${formatSize(v.usedBytes)}. Skan pokaże, co to jest.${opens}${net}${free}`, bytes: v.usedBytes, ...asks })
      continue
    }
    const days = Math.floor((o.now - last.finishedAt) / DAY)
    if (days >= OLD_SCAN_DAYS) out.push({ ...base, id: `stary-${key}`, title: `Zeskanuj ${diskName(v)} ponownie`, detail: `Ostatni skan ma ${days} ${plural(days, 'dzień', 'dni', 'dni')}.${net}${free}`, bytes: null, ...asks })
    else if (low) out.push({ ...base, id: `malo-${key}`, title: `Mało miejsca na ${diskOf(v)}`, detail: `Zostało ${formatSize(v.freeBytes)} z ${formatSize(v.totalBytes)}. Sprawdź, co zajmuje najwięcej.`, bytes: null, open: { scanId: last.id } })
    const lost = o.unopened?.find((x) => x.id === last.id)
    if (lost) out.push({ ...base, id: `nieotwarty-${key}`, title: `Nie udało się otworzyć skanu ${diskOf(v)}`, detail: lost.error, bytes: null, open: { scanId: last.id } })
    if (!last.balance.complete) out.push({ ...base, id: `niepelny-${key}`, title: `Skan ${diskOf(v)} jest niepełny`, detail: last.balance.reasons.join(' '), bytes: null, open: { scanId: last.id } })
    for (const p of o.overviews.find((x) => x.id === last.id)?.places ?? []) {
      if (p.keep || p.inBin || p.gone) continue
      const category = cleanedIn(p.path, last.volume)
      const detail = [p.note ?? p.path, category === 'recycle-bin' && '„Czyszczenie” opróżnia tylko Twój Kosz, więc może tam być mniej.'].filter(Boolean).join(' ')
      out.push({ ...base, id: `miejsce-${p.path}`, title: `${p.name === '$Recycle.Bin' ? 'Kosz' : p.name} na ${diskOf(v)}`, detail, bytes: p.alloc, scannedAt: [last.finishedAt], ...(category && { page: 'clean' }), open: { scanId: last.id, node: p.id, ...(category && { category }) } })
    }
  }
  return sortTodos(out)
}

/** What the quarantine holds past its time: it waits for the user and nothing else (D5). */
export function binTodos(items: readonly QuarantineItem[]): TodoItem[] {
  const ready = items.filter((i) => i.expired)
  if (!ready.length) return []
  const sum = (items: readonly QuarantineItem[], key: 'bytes' | 'files'): number => items.reduce((a, i) => a + i[key], 0)
  const positions = (items: readonly QuarantineItem[]): string => counted(items.length, 'pozycja', 'pozycje', 'pozycji')
  // Only what surely comes back is a gain; a file with a name elsewhere may give nothing back.
  const sure = ready.filter((i) => !i.shared)
  const unsure = ready.filter((i) => i.shared)
  const bytes = sure.length ? sum(sure, 'bytes') : null
  const rest = unsure.length ? ` ${sure.length ? `Poza tą sumą: ${positions(unsure)}, ` : 'Rozmiar: '}${formatSize(sum(unsure, 'bytes'))}. ${sure.length ? 'Tam są' : 'Są tu'} pliki, które mają też inne nazwy, więc nie wiadomo, ile miejsca wróci.` : ''
  const detail = `${positions(ready)}, ${counted(sum(ready, 'files'), 'plik', 'pliki', 'plików')}. Leżą w kwarantannie ponad ${QUARANTINE_DAYS} dni i czekają na Twoją decyzję.${rest}`
  return [{ id: 'kwarantanna', group: 'miejsce', title: `Kwarantanna: gotowe do usunięcia${bytes === null ? '' : ` ${formatSize(bytes)}`}`, detail, bytes, seconds: null, page: 'quarantine', top: true }]
}

/** Below this the list would only grow longer. */
export const WORTH_CLEANING = 500 * 1024 * 1024

/**
 * Only what its maker calls safe: the rest needs a look at the page, so it is not called something to do. `scanned`: when
 * the newest scan of each disk („C:”) ended.
 */
export function cleanTodos(rows: readonly CleanRow[], scanned: ReadonlyMap<string, number>): TodoItem[] {
  const safe = rows.filter((r) => r.category.group === 'bezpieczne' && !r.category.sensitive && r.bytes)
  const bytes = safe.reduce((a, r) => a + (r.bytes ?? 0), 0)
  if (bytes < WORTH_CLEANING) return []
  const names = [...safe].sort((a, b) => b.bytes! - a.bytes!).slice(0, 2).map((r) => r.category.name)
  const scannedAt = [...new Set(safe.flatMap((r) => r.disks))].flatMap((disk) => scanned.get(disk) ?? [])
  return [{ id: 'czyszczenie', group: 'miejsce', title: 'Bezpieczne pliki do wyczyszczenia', detail: `${counted(safe.length, 'kategoria', 'kategorie', 'kategorii')}, najwięcej: ${names.join(', ')}.`, bytes, scannedAt, seconds: null, page: 'clean' }]
}

export interface OldTodoInput {
  volume: { serial: string; letter: string | null; path: string }
  scanId: string
  /** When that scan ended. */
  scannedAt: number
  total: number
  bytes: number
  date: 'otwarcie' | 'zmiana'
}

/** Large files left alone for long: the page lists them, here is only how many and how much. */
export function oldTodos(disks: readonly OldTodoInput[]): TodoItem[] {
  return disks
    .filter((d) => d.total > 0)
    .map((d) => ({
      id: `stare-${d.volume.serial} ${d.volume.path.toLowerCase()}`,
      group: 'miejsce' as const,
      title: `Stare pliki na ${diskOf(d.volume)}`,
      detail: `${counted(d.total, 'duży plik', 'duże pliki', 'dużych plików')} ${d.date === 'otwarcie' ? 'bez otwarcia' : 'bez zmiany'} od ponad roku.`,
      bytes: d.bytes,
      scannedAt: [d.scannedAt],
      seconds: null,
      page: 'old',
      open: { scanId: d.scanId }
    }))
}

const folderKey = (folder: string): string => folder.toLowerCase().replace(/\\+$/, '')

export interface ProgramsTotal {
  count: number
  /** null = no size is known at all. */
  bytes: number | null
  /** How many of them have no size. */
  unknown: number
}

/** What the folders of these programs take: one counts once, also when two programs share it or one lies inside another. */
export function programsTotal(rows: readonly ProgramRow[]): ProgramsTotal {
  const known = rows.flatMap((r) => (r.bytes === null || r.folder === null ? [] : [{ at: folderKey(r.folder), bytes: r.bytes }]))
  const counted: string[] = []
  let bytes = 0
  for (const k of known.sort((a, b) => a.at.length - b.at.length)) {
    if (counted.some((c) => k.at === c || k.at.startsWith(`${c}\\`))) continue
    counted.push(k.at)
    bytes += k.bytes
  }
  return { count: rows.length, bytes: known.length ? bytes : null, unknown: rows.length - known.length }
}

/** The programs called unused, for this list and for the page „Programy”. */
export function unusedTotal(rows: readonly ProgramRow[]): ProgramsTotal {
  return programsTotal(rows.filter((r) => r.state === 'nieuzywany'))
}

export function programTodos(list: ProgramsList): TodoItem[] {
  const { count, bytes, unknown } = unusedTotal(list.rows)
  if (!count) return []
  const since = `Bez śladu używania od ${counted(list.months, 'miesiąca', 'miesięcy', 'miesięcy')}.`
  const missing = unknown ? ` Rozmiaru ${unknown} z nich nie wiadomo.` : ''
  const scannedAt = list.rows.flatMap((r) => (r.state === 'nieuzywany' && r.bytes !== null && r.scan ? [r.scan.at] : []))
  return [{ id: 'programy', group: 'miejsce', title: `Nieużywane programy: ${count}`, detail: since + missing, bytes, scannedAt, seconds: null, page: 'programs' }]
}

/** An unscanned or partly read disk has no number and hides numbers; unused programs of unknown size hide none. */
const inTheWay = (t: TodoItem): boolean => t.page === 'disk' && t.bytes === null && t.seconds === null

/**
 * What stands on top comes first, then what has no number when it stands in the way of the numbers, then the disks to be
 * scanned, the rest from the largest.
 */
export const sortTodos = (items: TodoItem[]): TodoItem[] =>
  [...items].sort((a, b) => Number(b.top ?? false) - Number(a.top ?? false) || Number(inTheWay(b)) - Number(inTheWay(a)) || (a.scan ?? 9) - (b.scan ?? 9) || (b.bytes ?? b.seconds ?? 0) - (a.bytes ?? a.seconds ?? 0))

/** What is on view keeps its place and what comes later goes to the end: a row that jumps away from under the cursor takes the click of another. */
export function steady(shown: readonly string[], items: readonly TodoItem[]): TodoItem[] {
  const at = new Map(shown.map((id, i) => [id, i]))
  const place = (item: TodoItem): number => at.get(item.id) ?? shown.length
  return [...items].sort((a, b) => place(a) - place(b))
}
