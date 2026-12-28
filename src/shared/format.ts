/**
 * How numbers, sizes and dates are written on every screen. Sizes as Windows counts them: 1 KB = 1024 B. The number and
 * its unit, and the groups of digits, are held together by a no-break space.
 */
export const UNKNOWN = 'nie wiadomo'

const NBSP = '\u00a0'
const MINUS = '−'
const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

type Maybe = number | null | undefined
const known = (n: Maybe): n is number => typeof n === 'number' && Number.isFinite(n)

const grouped = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)

/** A non-negative number with `places` decimals (the comma) and grouped digits. */
function written(n: number, places: number): string {
  const [whole, part] = n.toFixed(places).split('.') as [string, string | undefined]
  return part ? `${grouped(whole)},${part}` : grouped(whole)
}

const sign = (n: number): string => (n < 0 ? MINUS : '')

export function formatNumber(n: Maybe): string {
  return known(n) ? sign(Math.round(n)) + written(Math.abs(Math.round(n)), 0) : UNKNOWN
}

/** „812 MB”, „4,2 GB”: one decimal below 100, none from 100 up; bytes are always whole. */
export function formatSize(bytes: Maybe): string {
  if (!known(bytes)) return UNKNOWN
  let value = Math.abs(bytes)
  let unit = 0
  // A value that would be written as 1024 goes to the next unit.
  while (unit < UNITS.length - 1 && Math.round(value) >= 1024) {
    value /= 1024
    unit++
  }
  const places = unit > 0 && Math.round(value * 10) < 1000 ? 1 : 0
  const text = written(value, places)
  return `${text === '0' ? '' : sign(bytes)}${text}${NBSP}${UNITS[unit]}`
}

/** A difference between two sizes: the sign both ways. */
export function formatSizeChange(bytes: Maybe): string {
  if (!known(bytes)) return UNKNOWN
  return (bytes >= 1 ? '+' : '') + formatSize(bytes)
}

export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n)
  if (a === 1) return one
  const tens = a % 100
  return a % 10 >= 2 && a % 10 <= 4 && !(tens >= 12 && tens <= 14) ? few : many
}

/** „12 345 folderów”. */
export function counted(n: number, one: string, few: string, many: string): string {
  return `${formatNumber(n)}${NBSP}${plural(Math.round(n), one, few, many)}`
}

/** The exact number of bytes, for the tooltip of a size. */
export function formatExactBytes(bytes: Maybe): string {
  return known(bytes) ? counted(Math.round(bytes), 'bajt', 'bajty', 'bajtów') : UNKNOWN
}

/** One decimal below 10%, none above; a part that is not the whole never reads as 100%. */
export function formatPercent(part: Maybe, whole: Maybe): string {
  if (!known(part) || !known(whole) || whole === 0) return UNKNOWN
  const p = (part / whole) * 100
  const a = Math.abs(p)
  if (a === 0) return '0%'
  if (a < 0.1) return `poniżej${NBSP}0,1%`
  if (a < 10) return `${sign(p)}${written(a, 1)}%`
  if (a < 100 && Math.round(a) >= 100) return `${sign(p)}${written(Math.floor(a * 10) / 10, 1)}%`
  return `${sign(p)}${written(a, 0)}%`
}

const two = (n: number): string => String(n).padStart(2, '0')

/** `ms` UTC, shown in the computer's time; 0 = not known. */
export function formatDate(ms: Maybe): string {
  if (!known(ms) || ms <= 0) return UNKNOWN
  const d = new Date(ms)
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`
}

/** Characters that turn the direction of the text (or cannot be seen): with them „gpj.exe” reads as „exe.jpg”. */
const HIDDEN = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\u061C\uFEFF\u0000-\u001F\u007F]/g
/** A name as it really is: what would hide or turn a part of it is written out. For the eyes only, never for a command. */
export const shownName = (name: string): string => name.replace(HIDDEN, (c) => `[U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}]`)

/** A path for a tooltip: Windows allows 32 767 characters, more than any screen shows. The whole one is in the details. */
export function shortPath(whole: string, most = 400): string {
  const path = shownName(whole)
  if (path.length <= most) return path
  const half = Math.floor((most - 3) / 2)
  // Never the half of a character written with two units.
  const head = path.slice(0, half).replace(/[\uD800-\uDBFF]$/, '')
  const tail = path.slice(-half).replace(/^[\uDC00-\uDFFF]/, '')
  return `${head} … ${tail}`
}

export function formatDateTime(ms: Maybe): string {
  if (!known(ms) || ms <= 0) return UNKNOWN
  const d = new Date(ms)
  return `${formatDate(ms)},${NBSP}${two(d.getHours())}:${two(d.getMinutes())}`
}

export function formatDuration(ms: Maybe): string {
  if (!known(ms) || ms < 0) return UNKNOWN
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}${NBSP}s`
  const hours = Math.floor(s / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  const seconds = s % 60
  if (hours) return minutes ? `${hours}${NBSP}godz. ${minutes}${NBSP}min` : `${hours}${NBSP}godz.`
  return seconds ? `${minutes}${NBSP}min ${seconds}${NBSP}s` : `${minutes}${NBSP}min`
}
