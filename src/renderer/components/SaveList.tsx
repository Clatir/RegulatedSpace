/** „Zapisz listę…”: what the table shows, as a CSV file in a place the person chooses. */
import { useState } from 'react'
import { csvDate, toCsv } from '@shared/csv'
import { errorText } from '../lib/errors'
import { toast, toastError } from '../store/toasts'

export type CsvRows = readonly (readonly (string | number)[])[]

/** The pages of a long list, one after another. */
export async function allPages<R>(page: (offset: number, limit: number) => Promise<{ rows: R[]; total: number }>): Promise<R[]> {
  const out: R[] = []
  for (;;) {
    const { rows, total } = await page(out.length, 500)
    out.push(...rows)
    if (!rows.length || out.length >= total) return out
  }
}

export function SaveList({ name, header, rows }: { name: string; header: readonly string[]; rows: () => Promise<CsvRows> | CsvRows }) {
  const [busy, setBusy] = useState(false)
  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await window.rs.app.saveCsv(`${name} ${csvDate(Date.now()).slice(0, 10)}`, toCsv(header, await rows()))
      if (!r.ok) toastError(r.error)
      else if (r.value) toast('Lista zapisana. Są w niej nazwy i ścieżki z Twojego komputera, więc uważaj, komu ją wysyłasz.')
    } catch (e) {
      toastError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" className="btn" disabled={busy} onClick={() => void save()} data-testid="save-list">
      Zapisz listę…
    </button>
  )
}
