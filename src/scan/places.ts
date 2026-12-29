/** Plain sentences for places the user will meet in every scan and cannot be expected to know. */
import { quarantineFolder } from '@shared/quarantine'
import { childrenOf, findPath, type Tree } from './tree'
import { nameOf, type Scan } from './scan'

const NOTES: Record<string, string> = {
  'pagefile.sys': 'Pamięć zapasowa Windowsa na dysku. Windows sam ustala jej rozmiar.',
  'swapfile.sys': 'Pamięć zapasowa dla aplikacji ze Sklepu Windows.',
  'hiberfil.sys': 'Stan komputera na czas hibernacji i szybkiego uruchamiania.',
  'System Volume Information': 'Punkty przywracania i dane systemu. Zwykły program nie może tu zajrzeć.',
  '$Recycle.Bin': 'Kosz wszystkich kont na tym dysku.',
  'Windows.old': 'Poprzednia wersja Windowsa. Pozwala cofnąć aktualizację.',
  'Windows\\WinSxS': 'Składniki Windowsa. Większość tych plików ma drugą nazwę w folderze Windows, więc liczą się raz.',
  'Windows\\Installer': 'Pliki potrzebne do naprawy i usuwania programów. Nie usuwaj ich ręcznie.',
  'Windows\\SoftwareDistribution': 'Pobrane aktualizacje Windowsa.',
  'Windows\\Temp': 'Pliki tymczasowe systemu.',
  'Windows\\MEMORY.DMP': 'Zrzut pamięci z ostatniej awarii Windowsa.',
  'Windows\\LiveKernelReports': 'Zrzuty pamięci po błędach sterowników.',
  'ProgramData\\Package Cache': 'Instalatory zachowane do naprawy i usuwania programów.',
  Recovery: 'Narzędzia naprawy Windowsa.'
}

/** Places the user can do something about, whatever else the program can do. The order does not matter. */
/** Nothing that the cleaning counts as safe: it has a line of its own there, and would be promised twice. */
export const WORTH = ['$Recycle.Bin', 'Windows.old', 'Windows\\MEMORY.DMP', 'Windows\\LiveKernelReports']
/** Below this a place is not worth a line on the list. */
export const WORTH_FROM = 500 * 1024 * 1024

export const worthPlaces = (s: Scan, t: Tree): number[] =>
  WORTH.map((path) => findPath(s, t, s.header.volume.path + path))
    .filter((i) => i > 0 && t.alloc[i]! >= WORTH_FROM)
    .sort((a, b) => t.alloc[b]! - t.alloc[a]!)

const ORPHANS = 'Pliki, których folder już nie istnieje. Zwykle pozostałość po błędzie dysku.'

/** Under the names the service gives, nobody would know their own film: `item`, `meta.json`. */
export function quarantineNote(s: Scan, i: number): string {
  let top = i
  while (s.parent[top]! > 0) top = s.parent[top]!
  if (quarantineFolder(nameOf(s, top)) === 'obcy') return 'Ten folder miał nazwę kwarantanny, ale nie wiadomo, kto go założył. Program go nie używa.'
  return top === i ? 'Kwarantanna tego programu: usunięte rzeczy, które czekają na Twoją decyzję. Zobaczysz je na ekranie „Kwarantanna”.' : 'Część kwarantanny. Co to jest i skąd, zobaczysz na ekranie „Kwarantanna”.'
}

export function buildNotes(s: Scan, t: Tree): Map<number, string> {
  const out = new Map<number, string>()
  for (const [path, note] of Object.entries(NOTES)) {
    const i = findPath(s, t, s.header.volume.path + path)
    if (i > 0) out.set(i, note)
  }
  for (const c of childrenOf(t, 0)) if (nameOf(s, c) === '(bez folderu)') out.set(c, ORPHANS)
  return out
}
