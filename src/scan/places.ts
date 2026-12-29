/** Plain sentences for places the user will meet in every scan and cannot be expected to know. */
import type { HeldPlace } from '@shared/api'
import { serverFolder, serverWords } from '@shared/net'
import { quarantineFolder } from '@shared/quarantine'
import type { AccountId } from '@shared/scanFormat'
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

/** What Windows keeps for itself, by its place on the disk or its account. */
const HELD: { path?: string; account?: AccountId; name: string; what: string; how: string }[] = [
  { path: 'hiberfil.sys', name: 'Hibernacja i szybkie uruchamianie', what: 'Windows zapisuje tu stan komputera, żeby szybciej wstać.', how: 'Plik znika po wyłączeniu hibernacji: „powercfg /h off” w Terminalu uruchomionym jako administrator. Komputer startuje potem wolniej i nie da się go zahibernować.' },
  { path: 'pagefile.sys', name: 'Pamięć zapasowa', what: 'Przedłużenie pamięci RAM na dysku.', how: 'Zostaw. Windows sam dobiera rozmiar, a bez tego pliku programy przestają działać, gdy zabraknie pamięci.' },
  { path: 'swapfile.sys', name: 'Pamięć zapasowa aplikacji ze Sklepu', what: 'To samo dla aplikacji ze Sklepu Windows.', how: 'Zostaw. Windows sam dobiera rozmiar.' },
  { path: 'System Volume Information', name: 'Punkty przywracania i dane systemu', what: 'Kopie plików systemu do cofania zmian, a także spis wyszukiwarki i inne dane dysku.', how: 'Ile wolno zająć punktom, ustawisz w Windowsie: Start → „Utwórz punkt przywracania” → Konfiguruj.' },
  { path: 'Windows.old', name: 'Poprzednia wersja Windowsa', what: 'Pozwala cofnąć dużą aktualizację.', how: 'Windows sam ją usuwa po pewnym czasie. Wcześniej usuniesz ją na ekranie „Czyszczenie”.' },
  { path: 'Windows\\WinSxS', name: 'Składniki Windowsa (WinSxS)', what: 'Pliki, z których Windows składa i naprawia sam siebie. Plik z drugą nazwą w folderze Windows liczy się tylko raz.', how: 'Nie usuwaj ręcznie. Strona „Czyszczenie” prosi Windows, żeby sam usunął stare wersje.' },
  { path: 'Windows\\Installer', name: 'Instalatory zainstalowanych programów', what: 'Potrzebne do naprawy, aktualizacji i usuwania programów.', how: 'Nie usuwaj ręcznie. Część zniknie razem z odinstalowanym programem.' },
  { path: 'Windows\\SoftwareDistribution', name: 'Pobrane aktualizacje', what: 'Pliki aktualizacji Windowsa, także już zainstalowanych.', how: 'Windows sam je sprząta. Wcześniej usuniesz je na ekranie „Czyszczenie”.' },
  { account: 'reserved', name: 'Zarezerwowane na aktualizacje', what: 'Miejsce, które Windows trzyma wolne na aktualizacje, ale liczy jako zajęte.', how: 'Zostaw. Windows używa go, gdy brakuje miejsca na aktualizację.' }
]

/** This Windows keeps nothing on a network disk and has no bin there. */
const onServer = (s: Scan): boolean => s.header.volume.kind === 'network'

export const heldPlaces = (s: Scan, t: Tree): HeldPlace[] =>
  (onServer(s) ? [] : HELD).map(({ path, account, name, what, how }) => {
    const i = path ? findPath(s, t, s.header.volume.path + path) : -1
    const bytes = account ? s.header.accounts.reduce((sum, a) => sum + (a.id === account ? a.bytes : 0), 0) : i > 0 ? t.alloc[i]! : 0
    return { node: i > 0 ? i : null, name, bytes, what, how }
  })
    .filter((h) => h.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes)

/** Places the user can do something about, whatever else the program can do. The order does not matter. */
/** Nothing that the cleaning counts as safe: it has a line of its own there, and would be promised twice. */
export const WORTH = ['$Recycle.Bin', 'Windows.old', 'Windows\\MEMORY.DMP', 'Windows\\LiveKernelReports']
/** Below this a place is not worth a line on the list. */
export const WORTH_FROM = 500 * 1024 * 1024

export const worthPlaces = (s: Scan, t: Tree): number[] =>
  (onServer(s) ? [] : WORTH).map((path) => findPath(s, t, s.header.volume.path + path))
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
  if (onServer(s)) for (const c of childrenOf(t, 0)) if (serverFolder(nameOf(s, c))) out.set(c, serverWords(nameOf(s, c))!)
  for (const [path, note] of onServer(s) ? [] : Object.entries(NOTES)) {
    const i = findPath(s, t, s.header.volume.path + path)
    if (i > 0) out.set(i, note)
  }
  for (const c of childrenOf(t, 0)) if (nameOf(s, c) === '(bez folderu)') out.set(c, ORPHANS)
  return out
}
