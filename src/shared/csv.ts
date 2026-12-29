/** A list as a CSV file for a Polish spreadsheet: semicolons, UTF-8 with a mark at the start, whole bytes as numbers. */

/** A name may begin like a formula; a spreadsheet must show it, not count it. */
const FORMULA = /^[=+\-@\t\r]/

function cell(v: string | number): string {
  if (typeof v === 'number') return String(v)
  const text = FORMULA.test(v) ? `'${v}` : v
  return /[";\r\n']/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export const toCsv = (header: readonly string[], rows: readonly (readonly (string | number)[])[]): string => `\ufeff${[header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`

const two = (n: number): string => String(n).padStart(2, '0')
/** Local time, in the order every spreadsheet reads; '' = nie wiadomo. */
export function csvDate(ms: number): string {
  if (!(ms > 0)) return ''
  const d = new Date(ms)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}
