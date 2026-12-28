/**
 * The cleaning catalog (D32–D37, docs/kontrakty.md 8). „bezpieczne” only where the maker of the program or of Windows says
 * himself that this may go; what is known from forums only is „do przejrzenia”. Left out on purpose:
 *  - Windows\Installer, ProgramData\Package Cache: repairing and uninstalling programs needs them,
 *  - Prefetch: it speeds programs up and gives the dates of use (spec 9), WinSxS by hand,
 *  - the thumbnails of Explorer: Explorer always holds them open,
 *  - caches of developer tools: seen in the scan only (D32),
 *  - saved passwords, and Firefox's history: it lies in one file with the bookmarks.
 */
import type { CleanCategory, CleanGroup } from './types'

const src = (title: string, url: string): { title: string; url: string } => ({ title, url })
const SOURCES = {
  freeUp: src('Microsoft: Zwalnianie miejsca na dysku w systemie Windows', 'https://support.microsoft.com/en-us/windows/free-up-drive-space-in-windows-85529ccb-c365-490d-b548-831022bc9b32'),
  delivery: src('Microsoft: Optymalizacja dostarczania w systemie Windows', 'https://support.microsoft.com/en-us/windows/delivery-optimization-in-windows-dbcaf188-0cf9-427a-b791-a7c5d740a48c'),
  winsxs: src('Microsoft: Clean Up the WinSxS Folder', 'https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/clean-up-the-winsxs-folder'),
  update: src('Microsoft: Additional resources for Windows Update', 'https://learn.microsoft.com/en-us/troubleshoot/windows-client/installing-updates-features-roles/additional-resources-for-windows-update'),
  chrome: src('Google: Usuwanie pamięci podręcznej i plików cookie', 'https://support.google.com/accounts/answer/32050?co=GENIE.Platform%3DDesktop'),
  edge: src('Microsoft: User data and privacy in Microsoft Edge', 'https://learn.microsoft.com/en-us/legal/microsoft-edge/privacy'),
  firefox: src('Mozilla: How to clear the Firefox cache', 'https://support.mozilla.org/en-US/kb/how-clear-firefox-cache'),
  firefoxCookies: src('Mozilla: Clear cookies and site data in Firefox', 'https://support.mozilla.org/en-US/kb/clear-cookies-and-site-data-firefox'),
  teams: src('Microsoft: Clear the Teams client cache', 'https://learn.microsoft.com/en-us/troubleshoot/microsoftteams/teams-administration/clear-teams-cache'),
  epic: src('Epic Games: How do I clear the Launcher cache on PC?', 'https://www.epicgames.com/help/c-202300000001639/c-202300000001735/how-do-i-clear-the-launcher-cache-on-pc-a202300000013316'),
  adobe: src('Adobe: Delete media cache files manually in Premiere', 'https://helpx.adobe.com/premiere/desktop/troubleshooting/media-issues/delete-media-cache-files-manually.html'),
  spotify: src('Spotify: Storage information', 'https://support.spotify.com/us/article/storage-information/')
}

type Rest = Partial<CleanCategory> & Pick<CleanCategory, 'places' | 'effect' | 'back'>
const make =
  (group: CleanGroup) =>
  (id: string, family: string, name: string, rest: Rest): CleanCategory => ({ id, family, name, group, owner: [], minAgeDays: 0, source: null, how: 'kwarantanna', undo: true, sensitive: false, ...rest })
const safe = make('bezpieczne')
const look = make('do-przejrzenia')

const CHROME = '%LOCALAPPDATA%\\Google\\Chrome\\User Data'
const EDGE = '%LOCALAPPDATA%\\Microsoft\\Edge\\User Data'
const BRAVE = '%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser\\User Data'
const OPERA = '%LOCALAPPDATA%\\Opera Software'
const TEAMS = '%LOCALAPPDATA%\\Packages\\MSTeams_8wekyb3d8bbwe\\LocalCache\\Microsoft\\MSTeams'
const PAGES = 'Strony otworzą się za pierwszym razem trochę wolniej. Logowania, hasła i historia zostają.'
const PAGES_BACK = 'Przeglądarka pobiera pliki stron od nowa, gdy je otwierasz.'
const SHADERS = 'Gry mogą przez pierwsze uruchomienia przycinać, dopóki karta graficzna nie przygotuje tych plików od nowa.'
const SHADERS_BACK = 'Gra albo sterownik tworzy je od nowa.'
const COOKIES = 'Strony Cię wylogują i zapomną ustawienia, na przykład język albo zawartość koszyka.'
const COOKIES_BACK = 'Tylko z kwarantanny. Potem trzeba zalogować się na strony od nowa.'

export const CATALOG: readonly CleanCategory[] = [
  // ---- Windows
  safe('temp', 'Windows', 'Pliki tymczasowe', {
    places: ['%LOCALAPPDATA%\\Temp\\*', '%WINDIR%\\Temp\\*'],
    minAgeDays: 7,
    effect: 'Zwykle nic nie zauważysz. Zostają pliki młodsze niż 7 dni, bo program może ich jeszcze używać.',
    back: 'Programy tworzą nowe, gdy ich potrzebują.',
    source: SOURCES.freeUp
  }),
  safe('delivery-optimization', 'Windows', 'Pobrane aktualizacje dla innych komputerów', {
    places: ['%WINDIR%\\ServiceProfiles\\NetworkService\\AppData\\Local\\Microsoft\\Windows\\DeliveryOptimization\\Cache\\*', '%WINDIR%\\SoftwareDistribution\\DeliveryOptimization\\Cache\\*'],
    minAgeDays: 1,
    effect: 'Żaden. Windows trzyma te pliki, żeby podzielić się nimi z innymi komputerami.',
    back: 'Windows pobiera je przy następnych aktualizacjach.',
    source: SOURCES.delivery
  }),
  safe('component-store', 'Windows', 'Zastąpione wersje składników Windowsa', {
    places: ['%WINDIR%\\WinSxS'],
    how: 'component-cleanup',
    undo: false,
    effect: 'Sprząta Windows swoim narzędziem i trwa to kilka minut. Aktualizacje nadal można odinstalować.',
    back: 'Nie wraca. Nowe wersje przybywają z aktualizacjami.',
    source: SOURCES.winsxs
  }),
  look('windows-update', 'Windows', 'Pobrane pliki aktualizacji', {
    places: ['%WINDIR%\\SoftwareDistribution\\Download\\*'],
    owner: ['TiWorker'],
    minAgeDays: 7,
    effect: 'Aktualizacja, która czeka na instalację, pobierze się jeszcze raz.',
    back: 'Windows pobiera pliki od nowa.',
    source: SOURCES.update
  }),
  look('windows-old', 'Windows', 'Poprzedni Windows', {
    places: ['%DRIVE%\\Windows.old'],
    how: 'windows-old',
    undo: false,
    effect: 'Nie będzie można wrócić do poprzedniej wersji Windowsa ani odzyskać plików, które zostały w tym folderze.',
    back: 'Nie wraca.',
    source: SOURCES.freeUp
  }),
  look('memory-dumps', 'Windows', 'Zrzuty pamięci po awariach', {
    places: ['%WINDIR%\\MEMORY.DMP', '%WINDIR%\\Minidump\\*', '%WINDIR%\\LiveKernelReports\\*'],
    effect: 'Nie będzie można sprawdzić, co spowodowało wcześniejsze niebieskie ekrany.',
    back: 'Nowy plik powstaje przy następnej awarii.'
  }),
  look('error-reports', 'Windows', 'Raporty o błędach programów', {
    places: [
      '%PROGRAMDATA%\\Microsoft\\Windows\\WER\\ReportArchive\\*',
      '%PROGRAMDATA%\\Microsoft\\Windows\\WER\\ReportQueue\\*',
      '%LOCALAPPDATA%\\Microsoft\\Windows\\WER\\ReportArchive\\*',
      '%LOCALAPPDATA%\\Microsoft\\Windows\\WER\\ReportQueue\\*',
      '%LOCALAPPDATA%\\CrashDumps\\*'
    ],
    effect: 'Znikają zapisy o tym, dlaczego programy się zamykały.',
    back: 'Nowy raport powstaje przy następnym błędzie.'
  }),
  look('windows-logs', 'Windows', 'Dzienniki instalacji składników', {
    places: ['%WINDIR%\\Logs\\CBS\\*', '%WINDIR%\\Logs\\DISM\\*'],
    minAgeDays: 7,
    effect: 'Trudniej będzie sprawdzić, dlaczego nie udała się dawna aktualizacja.',
    back: 'Windows zapisuje nowe dzienniki.'
  }),
  look('recycle-bin', 'Windows', 'Twój Kosz', {
    places: ['%BIN%\\$R*'],
    how: 'recycle-bin',
    undo: false,
    effect: 'Plików z Kosza nie będzie można przywrócić.',
    back: 'Nie wraca.',
    source: SOURCES.freeUp
  }),
  look('downloads', 'Twoje pliki', 'Stare pliki z Pobranych', {
    places: ['%USERPROFILE%\\Downloads\\*'],
    minAgeDays: 90,
    effect: 'Znikają pliki pobrane przez Ciebie. Przejrzyj listę, zanim ją zatwierdzisz.',
    back: 'Tylko z kwarantanny albo przez ponowne pobranie.'
  }),

  // ---- browsers
  safe('chrome-cache', 'Przeglądarki', 'Pamięć podręczna Chrome', { places: [`${CHROME}\\*\\Cache\\*`], owner: ['chrome'], effect: PAGES, back: PAGES_BACK, source: SOURCES.chrome }),
  safe('edge-cache', 'Przeglądarki', 'Pamięć podręczna Edge', { places: [`${EDGE}\\*\\Cache\\*`], owner: ['msedge'], effect: PAGES, back: PAGES_BACK, source: SOURCES.edge }),
  safe('firefox-cache', 'Przeglądarki', 'Pamięć podręczna Firefoksa', { places: ['%LOCALAPPDATA%\\Mozilla\\Firefox\\Profiles\\*\\cache2\\*'], owner: ['firefox'], effect: PAGES, back: PAGES_BACK, source: SOURCES.firefox }),
  look('browser-other-cache', 'Przeglądarki', 'Pamięć podręczna Opery i Brave', {
    places: [`${OPERA}\\*\\Cache\\*`, `${OPERA}\\*\\Default\\Cache\\*`, `${BRAVE}\\*\\Cache\\*`],
    owner: ['opera', 'brave'],
    effect: PAGES,
    back: PAGES_BACK
  }),
  look('browser-code-cache', 'Przeglądarki', 'Przygotowane skrypty stron', {
    places: [`${CHROME}\\*\\Code Cache\\*`, `${EDGE}\\*\\Code Cache\\*`, `${BRAVE}\\*\\Code Cache\\*`, `${OPERA}\\*\\Code Cache\\*`, `${OPERA}\\*\\Default\\Code Cache\\*`],
    owner: ['chrome', 'msedge', 'brave', 'opera'],
    effect: 'Strony z dużą liczbą skryptów otworzą się za pierwszym razem wolniej.',
    back: 'Przeglądarka przygotowuje je od nowa.'
  }),
  look('chrome-cookies', 'Przeglądarki', 'Ciasteczka i zalogowane konta w Chrome', { places: [`${CHROME}\\*\\Network\\Cookies`, `${CHROME}\\*\\Network\\Cookies-journal`], owner: ['chrome'], sensitive: true, effect: COOKIES, back: COOKIES_BACK, source: SOURCES.chrome }),
  look('edge-cookies', 'Przeglądarki', 'Ciasteczka i zalogowane konta w Edge', { places: [`${EDGE}\\*\\Network\\Cookies`, `${EDGE}\\*\\Network\\Cookies-journal`], owner: ['msedge'], sensitive: true, effect: COOKIES, back: COOKIES_BACK, source: SOURCES.edge }),
  look('firefox-cookies', 'Przeglądarki', 'Ciasteczka i zalogowane konta w Firefoksie', {
    places: ['%APPDATA%\\Mozilla\\Firefox\\Profiles\\*\\cookies.sqlite', '%APPDATA%\\Mozilla\\Firefox\\Profiles\\*\\cookies.sqlite-wal', '%APPDATA%\\Mozilla\\Firefox\\Profiles\\*\\cookies.sqlite-shm'],
    owner: ['firefox'],
    sensitive: true,
    effect: COOKIES,
    back: COOKIES_BACK,
    source: SOURCES.firefoxCookies
  }),
  look('browser-history', 'Przeglądarki', 'Historia odwiedzin w Chrome i Edge', {
    places: [CHROME, EDGE].flatMap((b) => ['History', 'History-journal', 'Visited Links'].map((f) => `${b}\\*\\${f}`)),
    owner: ['chrome', 'msedge'],
    sensitive: true,
    effect: 'Przeglądarka nie podpowie wcześniej odwiedzonych stron. Zakładki i hasła zostają.',
    back: 'Tylko z kwarantanny.'
  }),

  // ---- programs
  safe('teams-cache', 'Programy', 'Pamięć podręczna Teams', {
    places: [`${TEAMS}\\EBWebView\\*\\Cache\\*`, `${TEAMS}\\EBWebView\\*\\Code Cache\\*`, `${TEAMS}\\Logs\\*`],
    owner: ['ms-teams'],
    effect: 'Teams uruchomi się za pierwszym razem wolniej. Znikają też jego dzienniki, a konto zostaje zalogowane.',
    back: 'Teams pobiera te pliki od nowa.',
    source: SOURCES.teams
  }),
  safe('adobe-media-cache', 'Programy', 'Pliki podglądu programów wideo Adobe', {
    places: ['Media Cache Files', 'Media Cache', 'Peak Files'].map((f) => `%APPDATA%\\Adobe\\Common\\${f}\\*`),
    owner: ['Adobe Premiere Pro', 'AfterFX', 'Adobe Media Encoder', 'Adobe Audition'],
    effect: 'Duży projekt będzie się za pierwszym razem otwierać dłużej. Filmy i projekty zostają.',
    back: 'Premiere tworzy je od nowa przy otwarciu projektu.',
    source: SOURCES.adobe
  }),
  look('discord-cache', 'Programy', 'Pamięć podręczna Discorda', {
    places: ['Cache', 'Code Cache', 'GPUCache'].map((f) => `%APPDATA%\\discord\\${f}\\*`),
    owner: ['Discord'],
    effect: 'Obrazy i filmy z rozmów wczytają się od nowa. Konto zostaje zalogowane.',
    back: 'Discord pobiera je, gdy otwierasz rozmowę.'
  }),
  look('spotify-cache', 'Programy', 'Pamięć podręczna Spotify', {
    places: ['%LOCALAPPDATA%\\Spotify\\Storage\\*', '%LOCALAPPDATA%\\Spotify\\Data\\*', '%LOCALAPPDATA%\\Packages\\SpotifyAB.SpotifyMusic_zpdnekdrzrea0\\LocalCache\\Spotify\\Data\\*'],
    owner: ['Spotify'],
    effect: 'Muzyka pobrana do słuchania bez internetu też może zniknąć. Playlisty zostają.',
    back: 'Spotify pobiera utwory, gdy ich słuchasz.',
    source: SOURCES.spotify
  }),

  // ---- games and the graphics card
  safe('epic-cache', 'Gry', 'Pamięć podręczna Epic Games Launchera', {
    places: ['%LOCALAPPDATA%\\EpicGamesLauncher\\Saved\\webcache*'],
    owner: ['EpicGamesLauncher'],
    effect: 'Sklep Epic otworzy się za pierwszym razem wolniej. Gry zostają.',
    back: 'Launcher pobiera strony sklepu od nowa.',
    source: SOURCES.epic
  }),
  look('steam-cache', 'Gry', 'Pamięć podręczna stron Steama', {
    places: ['%LOCALAPPDATA%\\Steam\\htmlcache\\Cache\\*', '%LOCALAPPDATA%\\Steam\\htmlcache\\*\\Cache\\*'],
    owner: ['steam', 'steamwebhelper'],
    effect: 'Sklep Steam otworzy się za pierwszym razem wolniej. Gry i zapisy zostają.',
    back: 'Steam pobiera strony sklepu od nowa.'
  }),
  look('shaders-windows', 'Gry', 'Shadery przygotowane przez Windowsa', { places: ['%LOCALAPPDATA%\\D3DSCache\\*'], effect: SHADERS, back: SHADERS_BACK }),
  look('shaders-nvidia', 'Gry', 'Shadery karty NVIDIA', {
    places: ['%LOCALAPPDATA%\\NVIDIA\\DXCache\\*', '%LOCALAPPDATA%\\NVIDIA\\GLCache\\*', '%USERPROFILE%\\AppData\\LocalLow\\NVIDIA\\PerDriverVersion\\DXCache\\*'],
    effect: SHADERS,
    back: SHADERS_BACK
  }),
  look('shaders-amd', 'Gry', 'Shadery karty AMD', { places: ['DxCache', 'DxcCache', 'VkCache', 'GLCache'].map((f) => `%LOCALAPPDATA%\\AMD\\${f}\\*`), effect: SHADERS, back: SHADERS_BACK }),
  look('shaders-steam', 'Gry', 'Shadery gier ze Steama', {
    places: ['%DRIVE%\\Program Files (x86)\\Steam\\steamapps\\shadercache\\*', '%DRIVE%\\SteamLibrary\\steamapps\\shadercache\\*'],
    owner: ['steam'],
    effect: SHADERS,
    back: 'Steam pobiera je od nowa.'
  }),
  look('driver-installers', 'Gry', 'Instalatory sterowników karty graficznej', {
    places: ['%DRIVE%\\NVIDIA\\DisplayDriver\\*', '%PROGRAMDATA%\\NVIDIA Corporation\\Downloader\\*', '%DRIVE%\\AMD\\*'],
    minAgeDays: 7,
    effect: 'Zainstalowany sterownik działa dalej. Do ponownej instalacji trzeba go pobrać.',
    back: 'Tylko z kwarantanny albo ze strony producenta karty.'
  })
]

export const categoryOf = (id: string): CleanCategory | undefined => CATALOG.find((c) => c.id === id)
