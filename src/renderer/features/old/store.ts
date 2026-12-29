import { create } from 'zustand'
import { oneOf, remember } from '../../lib/remember'

const MB = 1024 ** 2
const GB = 1024 * MB
export const SIZES = [
  { value: 100 * MB, label: 'ponad 100 MB' },
  { value: 500 * MB, label: 'ponad 500 MB' },
  { value: GB, label: 'ponad 1 GB' },
  { value: 5 * GB, label: 'ponad 5 GB' }
]
export const AGES = [
  { value: 182, label: 'pół roku' },
  { value: 365, label: 'rok' },
  { value: 730, label: '2 lata' },
  { value: 1095, label: '3 lata' }
]
/** Also what „Do zrobienia” counts. */
export const USUAL = { minBytes: 500 * MB, days: 365 }

export const useOld = create<{ minBytes: number; days: number }>(() => ({ ...USUAL }))
remember(useOld, 'old', { minBytes: oneOf(...SIZES.map((s) => s.value)), days: oneOf(...AGES.map((a) => a.value)) })
