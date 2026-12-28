/** Whose a place of the disk is, for the pages that show places: the same answer in the menu, the details and the lists. */
import { createOwners, type Owner } from '@shared/owner'
import type { ProgramRow, ProgramsList } from '@shared/programs'
import { usePrograms, type ProgramsState } from './store'
import { uninstallBlock } from './words'

let made: { data: ProgramsList; of: (path: string) => Owner<ProgramRow> | null } | null = null

/** null = nobody known, or the list of programs is not read (yet). */
export function ownerIn(data: ProgramsList | null, path: string): Owner<ProgramRow> | null {
  if (!data) return null
  if (made?.data !== data) made = { data, of: createOwners(data.rows, data.profile) }
  return made.of(path)
}

export const ownerOf = (path: string): Owner<ProgramRow> | null => ownerIn(usePrograms.getState().data, path)
export const useOwner = (path: string): Owner<ProgramRow> | null => ownerIn(usePrograms((s) => s.data), path)

/** A program that „Odinstaluj” at a place is about; `why` = it cannot be uninstalled now. */
export interface UninstallChoice {
  program: ProgramRow
  why: string | null
}

/** The program a place belongs to, or each one its folder holds. */
export const uninstallsAt = (path: string, { data, uninstalling }: Pick<ProgramsState, 'data' | 'uninstalling'> = usePrograms.getState()): UninstallChoice[] =>
  (ownerIn(data, path)?.programs ?? []).map((program) => ({ program, why: uninstallBlock(program, uninstalling) }))

/** What taking this place means for its program. */
export function ownerWarning(owner: Owner<ProgramRow>): string {
  const names = owner.programs.map((p) => `„${p.name}”`).join(', ')
  if (owner.how === 'dane') return `Dane programu ${names}: może stracić ustawienia albo zapisy, a resztę odtworzy sam.`
  if (owner.programs.length > 1) return `Leżą tu programy: ${names}. Lepiej je odinstalować.`
  return owner.how === 'czesc' ? `Część programu ${names}: bez niej może przestać działać. Cały program usuwa „Odinstaluj”.` : `Leży tu program ${names}. Lepiej go odinstalować.`
}
