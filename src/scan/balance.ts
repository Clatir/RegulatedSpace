/** Does the sum agree with Windows, and what is the rest called (docs/kontrakty.md 1). */
import type { ScanBalance, SpecialRow } from '@shared/api'
import { counted } from '@shared/format'
import type { AccountId, ScanHeader } from '@shared/scanFormat'
import type { Scan } from './scan'
import type { Tree } from './tree'

/** What may stay unexplained: 0,1 % of the used space (D10). */
export const COMPLETE_SHARE = 0.001

export const ACCOUNTS: Record<AccountId, { name: string; note: string }> = {
  mft: { name: 'Spis plików (MFT)', note: 'Windows ma w nim każdy plik na dysku. Rośnie z liczbą plików i sam się nie zmniejsza.' },
  logfile: { name: 'Dziennik systemu plików ($LogFile)', note: 'Chroni dysk przed uszkodzeniem po nagłym wyłączeniu.' },
  bitmap: { name: 'Mapa zajętości ($Bitmap)', note: 'Zapis, które części dysku są zajęte.' },
  badclusters: { name: 'Uszkodzone miejsca ($BadClus)', note: 'Części dysku, których Windows już nie używa, bo zawiodły.' },
  indexes: { name: 'Indeksy folderów', note: 'Spisy zawartości folderów. Nie należą do żadnego pliku.' },
  usn: { name: 'Dziennik zmian ($UsnJrnl)', note: 'Lista ostatnich zmian na dysku dla wyszukiwarki i kopii zapasowych. Windows sam usuwa stare wpisy.' },
  txf: { name: 'Transakcje systemu plików ($RmMetadata)', note: 'Wewnętrzne dane systemu plików NTFS.' },
  deleted: { name: 'Usunięte, ale nadal otwarte', note: 'Pliki usunięte, których używa jeszcze jakiś program. Miejsce wróci po jego zamknięciu albo po ponownym uruchomieniu.' },
  metadata: { name: 'Pozostałe dane systemu plików', note: 'Uprawnienia, kopie i inne wewnętrzne dane systemu plików NTFS.' },
  reserved: { name: 'Zarezerwowane przez Windows', note: 'Miejsce, które Windows trzyma wolne na aktualizacje i pliki tymczasowe, ale liczy jako zajęte.' }
}

/** ReFS lets copies share their clusters, and the lists of folders do not tell which. */
const SHARED = 'Na dysku ReFS pliki mogą mieć wspólne miejsce, a ten skan liczy je przy każdym z nich.'
const sharing = (h: ScanHeader): boolean => h.volume.fs.toUpperCase() === 'REFS'

export function balanceOf(h: ScanHeader, filesAlloc: number): ScanBalance {
  const usedByWindows = h.windows.usedAfter
  const accounts = h.accounts.reduce((sum, a) => sum + a.bytes, 0)
  const unexplained = usedByWindows - filesAlloc - accounts
  const network = h.volume.kind === 'network'
  const reasons: string[] = []
  // A network folder shows only what this account may see (spec 5): the threshold does not apply to it.
  if (!network && Math.abs(unexplained) > usedByWindows * COMPLETE_SHARE) {
    reasons.push(unexplained > 0 ? 'Windows podaje więcej zajętego miejsca, niż ma w sumie to, co znalazł skan.' : `Skan znalazł więcej, niż podaje Windows. ${sharing(h) ? SHARED : 'Pliki mogły się zmienić w trakcie.'}`)
  }
  const by = new Map<string, number>()
  for (const s of h.skipped) by.set(s.reason, (by.get(s.reason) ?? 0) + 1)
  const say = (reason: string, one: string, few: string, many: string, tail: string) => {
    const n = by.get(reason)
    if (n) reasons.push(`${counted(n, one, few, many)} ${tail}`)
  }
  say('denied', 'folder', 'foldery', 'folderów', 'bez prawa odczytu.')
  say('damaged', 'nieczytelne miejsce', 'nieczytelne miejsca', 'nieczytelnych miejsc', 'na dysku.')
  say('busy', 'miejsce zajęte', 'miejsca zajęte', 'miejsc zajętych', 'przez inny program.')
  say('changed', 'element zniknął', 'elementy zniknęły', 'elementów zniknęło', 'w trakcie skanu.')
  if (by.has('offline')) reasons.push('Dysk sieciowy przestał odpowiadać.')
  if (by.has('too-many')) reasons.push('Pominiętych miejsc jest więcej, niż mieści lista.')
  return { usedByWindows, files: filesAlloc, accounts, unexplained, changedDuring: h.windows.usedAfter - h.windows.usedBefore, complete: reasons.length === 0, reasons }
}

/** The rows of the disk that are not files, largest first, „Niewyjaśnione” always last and always there. */
export function specialRows(s: Scan, t: Tree): SpecialRow[] {
  const b = balanceOf(s.header, t.alloc[0]!)
  const rows: SpecialRow[] = s.header.accounts
    .filter((a) => a.bytes > 0)
    .map((a) => ({ id: a.id, name: ACCOUNTS[a.id].name, note: ACCOUNTS[a.id].note, bytes: a.bytes }))
    .sort((a, b) => b.bytes - a.bytes)
  if (s.header.volume.kind !== 'network') {
    rows.push({
      id: 'unexplained',
      name: 'Niewyjaśnione',
      note: s.header.source === 'walk' && b.unexplained >= 0 ? 'Ten dysk nie ma systemu plików NTFS, więc skan widzi tylko pliki. Reszta to spisy folderów i dane systemu plików.' : b.unexplained < 0 ? `Skan znalazł tyle więcej, niż podaje Windows. ${sharing(s.header) ? SHARED : 'Pliki zmieniały się w trakcie.'}` : 'Różnica między liczbą Windowsa a sumą skanu. Zwykle to pliki zmienione w trakcie.',
      bytes: b.unexplained
    })
  }
  return rows
}
