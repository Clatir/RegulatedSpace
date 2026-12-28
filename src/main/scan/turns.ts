/** Which disks may be scanned side by side. The service has the last word on its own (docs/kontrakty.md 3). */
import type { VolumeInfo } from '@shared/api'

/** Each scan holds the whole list of files of its disk in memory. */
export const AT_ONCE = 3

type Disk = Pick<VolumeInfo, 'kind' | 'system' | 'method' | 'drives'>

/** Two partitions of one drive take turns: at once they would only slow each other down. An unknown drive may be the same one. */
const sameDrive = (a: Disk, b: Disk): boolean =>
  a.kind === 'internal' && b.kind === 'internal' && (!a.drives.length || !b.drives.length || a.drives.some((d) => b.drives.includes(d)))

/**
 * May `next` start while `going` runs? What is walked folder by folder is written to the disk of Windows, which should stay as it
 * is while its own files are counted; the other way round a network disk may take hours, so nobody waits for it.
 */
export const together = (going: Disk, next: Disk): boolean => !sameDrive(going, next) && !(going.system && next.method === 'walk')
