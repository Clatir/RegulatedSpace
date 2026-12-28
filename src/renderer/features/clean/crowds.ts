/** Which folders of „Małe pliki” the cleaning would empty, for that view and for the bar under it. */
import { useMemo } from 'react'
import { categoryOf } from '@shared/catalog'
import type { CleanCategory } from '@shared/catalog/types'
import { useDisk } from '../scan/store'
import { useAsked } from '../scan/useAsked'

export function useCrowdCategories(scanId: string | null): ReadonlyMap<number, CleanCategory> {
  const rev = useDisk((s) => s.rev)
  // A failure only takes the hint away: the folders and their numbers stand without it.
  const { data } = useAsked(scanId === null ? null : `crowd-categories ${scanId}`, rev, () => window.rs.clean.crowds(scanId!))
  return useMemo(() => new Map((data ?? []).flatMap((c) => [categoryOf(c.category)].filter((x) => !!x).map((x) => [c.node, x] as const))), [data])
}
