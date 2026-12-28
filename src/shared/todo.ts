/** „Do zrobienia” (D7): the largest gain first, space and speed apart. Every page adds its own items. */
import type { ScanOverview, ScanSummary, Settings, SilentVolume, VolumeInfo } from './api'
import { formatSize, plural } from './format'

export interface TodoItem {
  id: string
  group: 'miejsce' | 'szybkosc'
  title: string
  detail: string
  /** What the place takes now – not a promise of what comes back. null = no number. */
  bytes: number | null
  seconds: number | null
  /** The page that deals with it and what to show there. */
  page: string
  open?: { scanId?: string; node?: number; volume?: string; tab?: string; entry?: string }
}

const DAY = 24 * 60 * 60_000
export const OLD_SCAN_DAYS = 14
/** Windows itself starts to complain and to slow down about here. */
export const LOW_FREE_SHARE = 0.1

const diskName = (v: { letter: string | null; path: string }): string => (v.letter ? `dysk ${v.letter}:` : v.path)
const diskOf = (v: { letter: string | null; path: string }): string => (v.letter ? `dysku ${v.letter}:` : v.path)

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
  for (const v of o.volumes) {
    if (v.kind !== 'internal') continue
    const last = o.scans.filter((s) => s.volume.serial === v.serial).sort((a, b) => b.finishedAt - a.finishedAt)[0]
    const low = v.totalBytes > 0 && v.freeBytes < v.totalBytes * LOW_FREE_SHARE
    const free = low ? ` Zostało na nim ${formatSize(v.freeBytes)} wolnego miejsca.` : ''
    const base = { group: 'miejsce' as const, seconds: null, page: 'disk' }
    if (!last) {
      out.push({ ...base, id: `skan-${v.serial}`, title: `Zeskanuj ${diskName(v)}`, detail: `Zajęte jest ${formatSize(v.usedBytes)}. Skan pokaże, co to jest.${free}`, bytes: v.usedBytes, open: { volume: v.path } })
      continue
    }
    const days = Math.floor((o.now - last.finishedAt) / DAY)
    if (days >= OLD_SCAN_DAYS) out.push({ ...base, id: `stary-${v.serial}`, title: `Zeskanuj ${diskName(v)} ponownie`, detail: `Ostatni skan ma ${days} ${plural(days, 'dzień', 'dni', 'dni')}.${free}`, bytes: null, open: { volume: v.path } })
    else if (low) out.push({ ...base, id: `malo-${v.serial}`, title: `Mało miejsca na ${diskOf(v)}`, detail: `Zostało ${formatSize(v.freeBytes)} z ${formatSize(v.totalBytes)}. Sprawdź, co zajmuje najwięcej.`, bytes: null, open: { scanId: last.id } })
    const lost = o.unopened?.find((x) => x.id === last.id)
    if (lost) out.push({ ...base, id: `nieotwarty-${v.serial}`, title: `Nie udało się otworzyć skanu ${diskOf(v)}`, detail: lost.error, bytes: null, open: { scanId: last.id } })
    if (!last.balance.complete) out.push({ ...base, id: `niepelny-${v.serial}`, title: `Skan ${diskOf(v)} jest niepełny`, detail: last.balance.reasons.join(' '), bytes: null, open: { scanId: last.id } })
    for (const p of o.overviews.find((x) => x.id === last.id)?.places ?? []) {
      if (p.keep) continue
      out.push({ ...base, id: `miejsce-${p.path}`, title: `${p.name === '$Recycle.Bin' ? 'Kosz' : p.name} na ${diskOf(v)}`, detail: p.note ?? p.path, bytes: p.alloc, open: { scanId: last.id, node: p.id } })
    }
  }
  return sortTodos(out)
}

/** What has no number comes first when it stands in the way of the numbers, the rest from the largest. */
export const sortTodos = (items: TodoItem[]): TodoItem[] =>
  [...items].sort((a, b) => Number(b.bytes === null && b.seconds === null) - Number(a.bytes === null && a.seconds === null) || (b.bytes ?? b.seconds ?? 0) - (a.bytes ?? a.seconds ?? 0))
