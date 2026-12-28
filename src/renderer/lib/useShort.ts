/** A window too low for everything at full size: what only chooses what to look at then takes one line. */
import { useSyncExternalStore } from 'react'

const short = () => window.matchMedia('(max-height: 760px)')
const subscribe = (changed: () => void) => {
  const query = short()
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

export const useShort = (): boolean => useSyncExternalStore(subscribe, () => short().matches)
