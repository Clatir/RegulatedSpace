/** Which category of the cleaning deals with a whole place that a scan points at. */
import type { ScanVolume } from '../scanFormat'

/** On every disk the cleaning counts. */
const ANYWHERE: Record<string, string> = { '$recycle.bin': 'recycle-bin' }
/** Only on the disk Windows starts from: on another one they belong to another Windows. */
const OF_WINDOWS: Record<string, string> = { 'windows.old': 'windows-old', 'windows\\memory.dmp': 'memory-dumps', 'windows\\livekernelreports': 'memory-dumps' }

export function cleanedIn(path: string, volume: Pick<ScanVolume, 'path' | 'kind' | 'fs' | 'system'>): string | null {
  if (volume.kind === 'network' || volume.fs.toUpperCase() !== 'NTFS') return null
  const inside = path.slice(volume.path.length).toLowerCase()
  return ANYWHERE[inside] ?? (volume.system ? OF_WINDOWS[inside] : undefined) ?? null
}
