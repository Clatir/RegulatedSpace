/** Where each category lies, told in its row without opening the details (D9). */
import { create } from 'zustand'
import type { CleanList } from '@shared/clean'
import { errorText } from '../../lib/errors'
import { useClean } from './store'
import { whereWords, type Where } from './words'

/** `key`: the numbers it was asked for; `where` null = the list of places came back empty. */
type Told = { key: string; where: Where | null; error?: undefined } | { key: string; error: string }

export const useWhere = create<Record<string, Told>>(() => ({}))

let round = 0
/** One category after another, because each question makes the helper list the disks. What is known already stays. */
export async function askWhere(data: CleanList): Promise<void> {
  const mine = ++round
  const { days } = useClean.getState()
  for (const { category: c, bytes, places } of data.rows) {
    if (!places) continue
    const key = `${data.scannedAt} ${bytes} ${places} ${c.pick ? days : ''}`
    const known = useWhere.getState()[c.id]
    if (known?.key === key && known.error === undefined) continue
    let told: Told
    try {
      const r = await window.rs.clean.places(c.id, days)
      told = r.ok ? { key, where: whereWords(r.value) } : { key, error: r.error }
    } catch (e) {
      told = { key, error: errorText(e) }
    }
    if (mine !== round) return
    useWhere.setState({ [c.id]: told })
  }
}
