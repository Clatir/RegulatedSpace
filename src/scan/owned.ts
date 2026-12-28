/**
 * What goes with its owner and never one by one: files of Windows, of a program, of a game, of code (D37), of a move that is not
 * over. The place says so, never the extension: an old installer in the downloads is a file of the user.
 */
import type { KindId } from '@shared/api'
import { KINDS } from './kinds'
import { findPath } from './tree'
import type { ScanView } from './view'

/** Where the installed programs and games are, also outside the places every Windows has. */
export interface ProgramFolders {
  folders: readonly string[]
  /** False = some of them could not be read. */
  whole: boolean
}

const OWNED = new Set<KindId>(['system', 'programy', 'gry', 'kod', 'kosz', 'kwarantanna'])

/** Asked of a file by its number in the scan. */
export function ownedPlaces(v: ScanView, programs: ProgramFolders): (i: number) => boolean {
  const owned = KINDS.map((k) => OWNED.has(k))
  const folders = new Set(programs.folders.map((p) => findPath(v.s, v.t, p)).filter((i) => i > 0))
  return (i) => owned[v.kinds.place[i]!] === true || v.under(folders, i) || v.isMoving(i)
}
