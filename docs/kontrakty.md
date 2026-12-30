# Kontrakty

Wspólne formaty i protokoły. Zmienia je tylko sesja główna. Typy TypeScript: `src/shared/scanFormat.ts`, `src/shared/protocol.ts`,
`src/shared/api.ts`; gdy opis i typ się różnią, wygrywa ten dokument, a rozjazd zgłoś.

## 1. Bilans dysku (T7, T8)

```
zajęte według Windowsa = rozmiar − wolne (GetDiskFreeSpaceEx, kolumna „total free”)
zajęte według Windowsa = Σ alloc wszystkich węzłów + Σ kont + niewyjaśnione
```
- Skan jest **pełny**, gdy |niewyjaśnione| ≤ 0,1% zajętego (odczyt po skanie) i `skipped` nie ma nic poza `link`. Dysku sieciowego próg nie dotyczy.
  Inaczej: „skan niepełny” i lista powodów.
- `alloc` pliku = suma klastrów **wszystkich** jego atrybutów nierezydentnych (każdy strumień `$DATA`, `$EA`, `$REPARSE_POINT`,
  `$ATTRIBUTE_LIST` i inne), liczona z list fragmentów: tylko fragmenty z prawdziwym LCN. Fragment rzadki to 0. Dane rezydentne to 0.
- `alloc` folderu = to samo bez indeksu. `$INDEX_ALLOCATION` (0xA0) i `$BITMAP` (0xB0) o nazwie `$I30` idą na konto `indexes`.
- `size` = długość głównego, nienazwanego strumienia `$DATA` (dla folderu 0). Dla WOF to długość oryginalna.
- Atrybuty z rekordów rozszerzających należą do rekordu bazowego. Dziury i rekordy wolne się nie liczą.
- **Nazwy**: każda nazwa `$FILE_NAME` w przestrzeni POSIX, Win32 albo Win32+DOS to osobny węzeł; sama nazwa DOS (8.3) nie. Główna
  nazwa (T8): najpierw spoza `\Windows\WinSxS\`, potem najkrótsza pełna ścieżka, potem najmniejsza porządkowo (UTF-16, bez zmiany
  wielkości liter). Węzeł główny ma `alloc`, pozostałe `alloc = 0`, flagę LINK i `primary` = indeks głównego. Pełna ścieżka do
  porównania nie ma litery dysku i zaczyna się od `\`.
- Rekord bez istniejącego rodzica (albo z inną sekwencją rodzica) trafia do węzła-folderu `(bez folderu)` pod korzeniem, z flagą ORPHAN.
- Do folderów-dowiązań (symlink, junction, punkt montowania) się nie wchodzi. W MFT ich „zawartość” i tak należy do celu.

**Konta** (`accounts`, nie są w drzewie):
| id | Co | Skąd |
| --- | --- | --- |
| `mft` | Spis plików (MFT) | rekordy 0 i 1, wszystkie ich atrybuty |
| `logfile` | Dziennik NTFS | rekord 2 |
| `bitmap` | Mapa zajętości | rekord 6 |
| `badclusters` | Uszkodzone klastry | rekord 8, tylko prawdziwe fragmenty |
| `indexes` | Indeksy folderów | `$I30` wszystkich folderów, także korzenia i `$Extend` |
| `usn` | Dziennik zmian | `$Extend\$UsnJrnl` |
| `txf` | Transakcje NTFS | reszta poddrzewa `$Extend\$RmMetadata` |
| `deleted` | Usunięte, ale nadal otwarte | poddrzewo `$Extend\$Deleted` |
| `metadata` | Pozostałe metadane | rekordy 3, 4, 7, 9, 10 i 11–23, reszta `$Extend`, `$DATA` i inne atrybuty korzenia |
| `reserved` | Zarezerwowane przez Windows | liczba od Windowsa (`FSCTL_GET_NTFS_VOLUME_DATA`), nie różnica: zmiany w trakcie skanu zostają w „niewyjaśnione” |

Konto z 0 B też jest na liście. Rekordy 0–15 i `$Extend` z poddrzewem nie są węzłami drzewa.

**Drugi odczyt:** gdy suma jest dalej niż 0,05% od liczby Windowsa, skan czyta tablicę drugi, ostatni raz i poprawia ją wpisami z pamięci
Windowsa dla plików zmienionych niedawno (T505). `bitmapUsed` jest wtedy bieżącą mapą od Windowsa, a nie z dysku. Bez dziennika zmian
drugi odczyt jest z samego dysku i czeka, aż mapa dysku dogoni liczbę Windowsa (T506, T528). O dysk z uszkodzonym wpisem Windows nie jest
pytany (T527).

## 2. Plik wyniku skanu `RSSCAN01`

Little-endian. Każdy blok po nagłówku dopełniony zerami do wielokrotności 8 bajtów.
```
0   8  "RSSCAN01"
8   4  u32 headerBytes
12  4  u32 n            liczba węzłów
16  4  u32 nameUnits    długość tekstu nazw w jednostkach UTF-16
20  4  u32 0
24     nagłówek JSON, UTF-8 (typ ScanHeader), dopełnienie
kolumny, kolejno, każda z dopełnieniem:
  alloc f64[n]   size f64[n]
  parent i32[n]  primary i32[n]
  record u32[n]  nameAt u32[n]  flags u32[n]
  mtime u32[n]   atime u32[n]   ctime u32[n]     sekundy UTC od 1970, 0 = nie wiadomo (ctime = utworzono)
  seq u16[n]     nameLen u8[n]
nazwy u16[nameUnits]
```
- Węzeł 0 to korzeń: nazwa pusta, `parent = -1`. Kolejność pozostałych dowolna. `primary = -1`, gdy plik ma jedną nazwę; główny węzeł
  pliku z wieloma nazwami wskazuje na siebie.
- Nazwa w jednostkach UTF-16 dokładnie taka jak na dysku (także niesparowane surogaty).
- `record` i `seq`: numer i sekwencja rekordu MFT; przy `source = "walk"` dolne 32 bity numeru pliku i 0.

**Flagi**: 1 DIR · 2 REPARSE · 4 SPARSE · 8 COMPRESSED (NTFS) · 16 WOF · 32 ENCRYPTED · 64 SYSTEM · 128 HIDDEN · 256 CLOUD
(znacznik chmury `0x9000?01A`) · 512 RECALL (treści nie ma na dysku: OFFLINE 0x1000, RECALL_ON_OPEN 0x40000 albo RECALL_ON_DATA_ACCESS
0x400000) · 1024 LINK (dodatkowa nazwa) · 2048 MULTI (główny węzeł pliku z wieloma nazwami) · 4096 STREAMS (ma nazwany strumień
`$DATA` poza `WofCompressedData`) · 8192 RESIDENT (główny strumień w MFT) · 16384 ORPHAN · 32768 DENIED (folder pominięty) · 65536
PINNED (0x80000) · 131072 UNPINNED (0x100000) · 262144 SURROGATE (symlink, junction, punkt montowania) · 524288 READONLY.

**Pominięte** (`skipped`): `reason` = `denied` (brak dostępu) · `damaged` (rekord nieczytelny: sygnatura inna niż `FILE` przy zajętym
rekordzie, zły fixup, części pliku niezgodne z jego spisem albo spis na dysku starszy niż wpis pliku; `detail` mówi zdaniem, co) · `busy` · `changed` (zniknął w trakcie) ·
`offline` (dysk sieciowy przestał odpowiadać) · `too-many` (lista ucięta po 5000, `detail` = ile dalej) · `link` (skrót serwera do innego miejsca albo druga nazwa folderu obok; `detail` mówi zdaniem, co; skan zostaje pełny).

## 3. Programy pomocnika (T1–T5)

| Program | Konto | Zadanie |
| --- | --- | --- |
| `rs-agent.exe` | zwykłe, proces potomny okna | linie JSON na stdin/stdout; dyski, skan przez foldery, okno zgody, przekazywanie poleceń do usługi |
| `rs-service.exe` | LocalSystem, usługa `RegulatedSpaceHelper` | skan MFT, kwarantanna, zmiany w systemie, bilety |
| `rs-admin.exe` | administrator, manifest `requireAdministrator` | jedna operacja z biletu |
| `rs-setup.exe` | administrator, manifest `requireAdministrator` | `install`, `remove`; w zasobach ma `rs-service.exe` i `rs-admin.exe` |

- **Miejsca**: `%ProgramFiles%\RegulatedSpace` (programy; zapis tylko administrator) i `%ProgramData%\RegulatedSpace` (`scans`,
  `tickets`, `journal`, `log`, `config.json`). Setup ustawia właściciela i chroniony DACL (SYSTEM i Administratorzy: pełny; `scans`:
  konto użytkownika tylko do odczytu). Zastany folder innego właściciela albo dowiązanie: nie używa go, zmienia mu nazwę i tworzy nowy.
  Najpierw zatrzymuje usługę (T513). Odmawia (`odmowa`), gdy jest nowszy pomocnik (kod 26) albo program ze zgodą dostał zmienną
  wstrzykującą kod (27).
- **Usługa**: start na żądanie; prawo startu i odczytu stanu ma konto, które zainstalowało (SID w `config.json`). Kończy się 60 s po
  rozłączeniu ostatniego klienta, gdy nic nie trwa. Ścieżka programu w cudzysłowie.
- **Potok** `\\.\pipe\RegulatedSpace.Helper`: pierwsza instancja z `FILE_FLAG_FIRST_PIPE_INSTANCE`, bez połączeń zdalnych, DACL: SYSTEM,
  Administratorzy, SID z `config.json`. Agent przed pierwszą linią sprawdza, że serwerem potoku jest proces usługi (PID z menedżera usług).
  8 połączeń; przy tłoku wypada najdłużej milczące z tych, które na nic nie czekają, a milczące 30 min jest zamykane (T510).
- **Wersja testowa** (`/define:RS_TEST`, folder `build/helper-test`): usługa nazywa się `RegulatedSpaceHelperTest`, potok
  `RegulatedSpace.Helper.Test`, foldery z dopiskiem ` Test`; `rs-setup.exe install --test-root <folder>` zapisuje miejsce testu, a każda
  ścieżka i wolumin poza nim dostaje odmowę `odmowa-test`. Wersja zwykła nie zna `--test-root`.
- Uruchamianie programów tylko przez `helper/src/Common/Programs.cs` (zamknięta lista).

**Linia protokołu** (UTF-8, `\n`, najwyżej 1 MB; dłuższa zamyka połączenie):
```
żądanie   {"id": 7, "cmd": "scan.start", …}
odpowiedź {"re": 7, "ok": true, …}  albo  {"re": 7, "ok": false, "code": "…", "error": "zdanie po polsku"}
zdarzenie {"type": "scan.progress", …}
```
Kody: `nieznane` (polecenie spoza listy) · `argument` · `odmowa` (ścieżka chroniona albo spoza zakresu) · `odmowa-test` · `zajete` ·
`brak` (nie ma takiej rzeczy) · `zgoda` (okno zgody odrzucone) · `blad`.

**Agent** (pierwsza linia: `{"cmd":"init", …}`; `{"type":"alive"}` co 2 s; `quit`):
| Polecenie | Argumenty | Odpowiedź |
| --- | --- | --- |
| `volumes` | – | `volumes: VolumeInfo[]`, z `drives`: numery dysków fizycznych, pusto = nie wiadomo (wewnętrzne i sieciowe; bez USB, bez CD, bez woluminów bez litery) |
| `helper.status` | – | `state: 'missing' \| 'outdated' \| 'ready' \| 'newer' \| 'error'` (`newer`: `rs-setup` tego programu by odmówił, bo pomocnik jest nowszy, a to konto nie może z niego korzystać: należy do innego konta albo nie działa; `detail` mówi, co zrobić), `installed`, `bundled` (numery wersji), `detail` |
| `helper.install`, `helper.remove` | – | okno zgody (`runas` na `rs-setup.exe`), czeka na koniec; odrzucone → `zgoda`. `remove` oddaje `activeChanges`: ile zmian w systemie zostaje w mocy (`null` = nie wiadomo, bo zapisu nie da się odczytać), i `left`: odłożone foldery, które zostały na dysku. Przy zmianach zostaje też `Data\journal`, a następna instalacja go przejmuje. Okno woła przedtem `changes.list` |
| `walk.start` | `path`, `out`, `scanId` (nadaje okno) | `scanId`; zdarzenia jak przy skanie; plik wyniku zapisuje sam agent pod `out` |
| `walk.write` | `scanId` | po `scan.progress {phase: 'waiting'}`: agent ma całą listę i zapisuje ją dopiero na to polecenie, gdy okno nie skanuje dysku z Windowsem |
| `walk.cancel` | `scanId` | działa też przed ruszeniem skanu |
| `svc` | `call: {cmd, …}` | uruchamia usługę, gdy stoi, przekazuje polecenie i jej odpowiedź bez zmian; zdarzenia usługi też bez zmian |
| `admin.run` | `ticketId`, `summary` | uruchamia `rs-admin.exe` z oknem zgody, czeka, zwraca jego wynik |

**Usługa** (lista zamknięta; wszystko inne → `nieznane`):
| Polecenie | Argumenty | Odpowiedź i zdarzenia | Od |
| --- | --- | --- | --- |
| `hello` | – | `version`, `pid`, `test` | 0.1.0 |
| `scan.start` | `letter` (`"C"`) | `scanId`; `scan.progress {scanId, phase: 'waiting' \| 'mft' \| 'names' \| 'changes' \| 'write', done, total}`, `scan.done {scanId, file}`, `scan.failed {scanId, code, error}`, `scan.cancelled {scanId}` | 0.1.0 |
| `scan.cancel`, `scan.release` | `scanId` | `release` usuwa plik wyniku z `scans` (tylko plik o nazwie nadanej przez usługę) | 0.1.0 |

Polecenia 0.2.0 i 0.3.0 dopisuje sesja główna w rozdziałach 5 i 6 przed ich falą.

`scan.start` przyjmuje tylko literę stałego, wewnętrznego dysku NTFS. Naraz trwają najwyżej 3 skany, każdy innego
dysku; ponad to `zajete`. Faza `changes` to czekanie na zmiany z czasu skanu i drugi odczyt (T665). `total: 0` = nie wiadomo, ile to potrwa, np. przy przechodzeniu folderów;
`done` w jednej fazie nie maleje. Okno znosi fazę, której nie zna. Skan dysku z Windowsem i zapis wyniku innego dysku nigdy się nie nakładają (`phase: 'waiting'`), bo wyniki leżą
na dysku z Windowsem. Agent (`walk.start`) też prowadzi najwyżej 3. Usługa czyta wolumin tylko do odczytu.

## 4. Silnik wyniku i okno

- Postęp w oknie (`ScanProgress`): fazy pomocnika oraz `starting`, `saving`, `cancelling`; `ready` = numer nowego skanu, który można już
  oglądać, choć zapis na dysk jeszcze trwa (T662). `scan.rows(scanId, nodes[])` (≤ 100 000) = wiersze wielu miejsc jednym pytaniem.
- `src/scan` (bez Electrona i bez Node poza typami): `openScan(buffer)`, sumy, bilans, strona drzewa, mapa, największe pliki, rodzaje,
  chmura, porównanie dwóch skanów. Każda liczba na ekranie pochodzi stąd (RS-3).
- `NodeRow.outside`: ile z `alloc` folderu należy do plików, które mają nazwę także poza nim (brak pola = nic). Tyle nie wróci po usunięciu
  folderu, więc pytania i wyniki to odejmują. Rodzaj `kwarantanna`: foldery `$RegulatedSpace.Quarantine*` w korzeniu dysku, poza innymi
  rodzajami, „Małymi plikami” i starymi plikami.
- `GrowthRow.counted` (`tutaj`, `gdzie indziej`): plik z kilkoma nazwami liczy się teraz przy tej albo przy innej nazwie; sumy bez zmian.
- `engine.places(paths, present)`: `present` to dyski, które są teraz w komputerze (numer seryjny i litera); skan innego dysku się nie liczy.
- `windows.usedBefore` to stan sprzed całego skanu, także gdy dysk był czytany dwa razy (T385).
- `src/main/scan`: wątek (`worker_threads`), w którym leżą wczytane skany, historia na dysku i rozmowa z agentem.
- Historia: `<dane programu>\scans\<id>.rss.gz` i `<id>.json` (podsumowanie). Do 8 skanów każdego dysku: 4 ostatnie i starsze, wśród nich
  zawsze jeden sprzed co najmniej 7 dni (T107).
- Okno dostaje tylko widoczne wiersze (`limit` ≤ 500).
- Każda funkcja procesu głównego ma własny moduł `register<Nazwa>(deps)`; `src/main/index.ts` tylko je łączy.
- „Nie ruszać” (`keep`) zapisuje się po pełnej ścieżce w ustawieniach i obejmuje całe poddrzewo. Przy `problem: 'unreadable'`
  lista jest nieznana, więc niczego nie wolno usuwać ani przenosić. Takiej pozycji program nigdzie nie
  proponuje do usunięcia ani przeniesienia.

**Szukanie i zestawienia (0.6.0)**, wszystko z wyniku skanu, bez czytania dysku:
- `scan.search(id, SearchQuery, strona)` → `SearchPage {rows, total, found, links, bytes}` (`links`: dalsze nazwy plików policzonych już raz). Bez różnicy wielkości liter; słowa łączy „i”; `"…"` to
  dokładna fraza; `*` i `?` dotyczą całej nazwy; `\` w słowie szuka w ścieżce. Suma liczy folder i to, co w nim, raz, a plik z wieloma nazwami raz.
- `KindRow.exts`: do 8 rozszerzeń, które w tym rodzaju zajmują najwięcej; równe dla „Szukaj” są jednym.
- `scan.across(ids)` → `AcrossDisks`: rodzaje na każdym dysku i 200 największych plików ze wszystkich. Udziałów w sumie dysków nie podajemy.
- `ScanOverview.held` („Trzyma Windows”): hibernacja, pamięć zapasowa, punkty przywracania, aktualizacje i miejsce zarezerwowane, z liczbą taką jak
  w „Folderach” i zdaniem, gdzie to zmienić. Tylko do obejrzenia.
- `scan.usage(diskKey)` → `UsagePoint[]`: jedna liczba na dzień, zapisana, gdy program czyta listę dysków (`zajetosc.json`, do 800 dni).

**Duplikaty (0.6.0)**, typy w `src/shared/doubles.ts`:
- Agent: `files.digest {runId, paths, whole}` (≤ 200) → `items: {path, digest, size, code?, error?}[]`: SHA-256 końców pliku albo całego. Tylko odczyt, bez
  pobierania z chmury, bez dowiązań i bez zmiany daty otwarcia; zdarzenie `digest.progress {runId, bytes}`, przerwanie `files.digest.stop {runId}`.
- Kolejno: ta sama długość w skanie → skrót końców → pomiar (`files.measure`, znacznik) → skrót całości. Grupa to pliki o tej samej treści i różnych
  numerach; dwie nazwy jednego pliku nie są duplikatem.
- Usunięcie: `doubles.take` przyjmuje tylko pliki z ostatniego wyniku, sprawdza ten, który zostaje, przed przeniesieniem i po nim (`lost`: kopie, których
  oryginał zniknął w trakcie), i odmawia, gdy w grupie nie zostałby żaden. Do kwarantanny idzie tylko to, co ma niezmieniony znacznik.
  Trzeci argument `forGood` usuwa trwale wszystko oprócz `lost`: `removed` albo `notRemoved` z powodem. Odmowa dotyczy grupy: jej pliki są
  w `results` bez `id` i z powodem, a całość odmawia tylko wtedy, gdy nic nie może iść.
- `DoublesFound.unfinished`: ilu plików przerwane albo nieudane szukanie nie porównało do końca. Skróty są w pamięci do zamknięcia programu.

**Lista do pliku**: `app.saveCsv(nazwa, tekst)` pokazuje okno Windowsa „Zapisz jako”; okno programu nie wskazuje miejsca. Średniki, UTF-8, liczby
w bajtach; tekst zaczynający się jak formuła dostaje apostrof.

## 5. Co zamula

Typy: `src/shared/slow.ts`. Odczyt niczego nie zmienia. Każde „nie da się odczytać” to `null` albo wpis w `gaps` (zdanie po polsku),
nigdy zgadnięta wartość.

**Odczyt przez agenta** (zwykłe konto; `helper/src/Inventory`):
| Polecenie | Odpowiedź |
| --- | --- |
| `startup.list` | `entries: StartupEntry[]`: klucze `Run` (HKCU, HKLM, HKLM 32-bit), foldery Autostart (własny i wspólny), aplikacje ze Sklepu. Stan z `StartupApproved` (pierwszy bajt parzysty = włączony, brak wpisu = włączony) i `State` aplikacji ze Sklepu, czyli tak jak Menedżer zadań |
| `tasks.list` | `entries: TaskEntry[]` z harmonogramu (COM), z ukrytymi; `microsoft` = ścieżka zaczyna się od `\Microsoft\` |
| `services.list` | `entries: ServiceEntry[]`: tylko usługi `WIN32`, bez sterowników. `only: 'delayed' \| 'manual' \| null` = usługa Windowsa z zatwierdzonej listy i jedyna zmiana, którą wolno jej zrobić |
| `addons.list` | `entries: AddonEntry[]`: dodatki Eksploratora (menu, kolumny, podglądy spoza Windowsa). Dodatki przeglądarek czyta okno z plików profili: `src/main/slow/addons.ts` |
| `processes.sample` | `{ms}` (500–5000) → `rows: ProcessRow[]`, `cpuPercent`, `memoryUsed`, `memoryTotal`: różnica dwóch odczytów |
| `sensors.read` | `rows: SensorRow[]`: karta przez `nvml.dll` z `System32`, dyski przez `StorageDeviceTemperatureProperty`, procesor z pamięci współdzielonej Argus Monitor Data API; inaczej wiersz z `celsius: null` |
| `system.facts` | hipernadzorca, izolacja rdzenia, plan zasilania, pamięć, szybkie uruchamianie, działające maszyny VirtualBox |
| `rec.start`, `rec.stop`, `rec.mark` | nagrywanie: pierścień ostatnich 120 s co 250 ms; `mark {out}` zapisuje go do pliku (JSON, typ `Recording`; `origins?: {[pid]: {born, program?}}` mówi, który to był proces, starsze nagrania go nie mają) i nagrywa dalej; błąd w trakcie: zdarzenie `rec.failed {error}` |

**Odczyt przez usługę**: `boot.history` (dziennik `Diagnostics-Performance`, zdarzenie 100, z rodzajem startu ze zdarzenia 27
`Kernel-Boot`), `startup.impact` (pliki `wdi\LogFiles\StartupInfo` konta użytkownika), `disks.health` (SMART i NVMe).

**Zmiany przez usługę.** Klient podaje tylko identyfikator wpisu z listy i stan; ścieżkę, polecenie i poprzednią wartość usługa czyta sama:
| Polecenie | Argumenty | Uwagi |
| --- | --- | --- |
| `startup.set` | `target`, `state: 'off' \| 'delay'`, `minutes` (1–10), `ack` | `off` zapisuje `StartupApproved` jak Menedżer zadań. `delay`: to samo i zadanie w `\RegulatedSpace\` z tym samym poleceniem, na koncie użytkownika, bez podniesienia. Folder należy do Administratorów, Użytkownicy tylko czytają (T511). Wpis wspólny: zadanie dla każdego konta (grupa Users); odmowa, gdy polecenie zależy od zmiennych konta albo skrót należy do Instalatora Windows; zajęty skrót: `zajete` |
| `task.set` | `target`, `enabled: false`, `ack` | nigdy `\Microsoft\` |
| `service.set` | `target`, `start: 'delayed' \| 'manual'`, `ack` | usługi programów i te z listy usług Windowsa; działa po ponownym uruchomieniu komputera (szybkie uruchamianie nim nie jest): `Change.atRestart` |
| `change.undo` | `changeId` | przywraca zapisaną wartość bajt w bajt (definicję zadania zapisuje sam Windows, więc bajty zgadzają się dla takiej, którą już raz zapisał); gdy obecna różni się od tej, którą zostawił program, albo nie da się jej odczytać, odpowiada `zmienione` i niczego nie rusza. Część, która ma już stan sprzed zmiany, jest pomijana. Cofnięcie przerwane przed uruchomieniem usługi można wysłać drugi raz: uruchamia tylko usługę. Gdy usługa wymaga zgody i ma ruszyć, zawsze jest bilet. Usługi wyłączonej nie uruchomi: `zmienione`. Gdy działa jeszcze proces, który przyjął polecenie zatrzymania, czeka do 30 s na jego koniec i uruchamia usługę znowu |
| `changes.list` | – | `entries: Change[]`, `gaps: string[]` (zdanie, gdy jakiegoś wpisu dziennika nie da się odczytać). `Change.trouble`: zdanie, gdy stanu nie da się teraz odczytać (`state` jest wtedy ostatnim znanym) albo opóźnienie już nie działa (wpis lub plik zmieniony, zadanie usunięte, przełącznik zmieniony gdzie indziej; wtedy „Cofnij” działa); kłopot jednej zmiany nie blokuje innych. Pliku programu na dysku sieciowym nie sprawdza i nic o nim nie mówi. `gaps` mówi też o dzienniku jeszcze nieprzejętym. Przy cofniętej usłudze `trouble` mówi, że jeszcze nie działa; znika, gdy usługa ruszy albo zniknie, ktoś zmieni jej start (nie dotyczy `stop`) albo Windows wystartuje od nowa |

`target` = `id` wpisu z listy. Argument nigdy nie nazywa się `id` ani `cmd`: to nazwy protokołu i agent je nadpisuje (typ `CommandArgs`).

Odpowiedź każdej zmiany ma `change: Change`. Zmiana z oknem zgody (także jej cofnięcie) jest tylko przygotowana: odpowiedź ma `ticketId`,
`summary` i `changeId`, okno woła `admin.run` z tym opisem i dopiero wtedy czyta `changes.list`. `boot.history`, `startup.impact` i `disks.health` oddają `rows` (`BootRow[]`, `StartupImpactRow[]`,
`{id: 'dysk:<numer>', celsius, health, detail}[]`). Okno łączy listy agenta ze zmianami usługi po `target` = `id` wpisu.

- Każda zmiana najpierw trafia do `journal\changes` (wartość przed i po, w całości; wpis podpisany, T286), potem na system. Przerwana w połowie: przy starcie
  usługi wpis bez potwierdzenia porównuje się z systemem i dostaje prawdziwy stan.
- Klucze i foldery użytkownika usługa zmienia **podszywając się pod klienta potoku** (`ImpersonateNamedPipeClient`), więc dowiązanie w jego
  rejestrze nie da mu praw systemu.
- Usługa włącza tylko to, co sama wyłączyła. Wpis wyłączony gdzie indziej ma napis, gdzie go włączyć.
- **Lista chroniona** (`helper/src/Common/Guarded.cs`, dane): `vanguard`, `zabezpieczenia`, `onedrive`, `tailscale`, `ssh`, `argus`,
  `regulatedday`, każda pozycja z rozpoznaniem (nazwa usługi, wydawca, ścieżka) i zdaniem, co przestanie działać. Autostart i zadanie z tej
  listy wymaga `ack: true` (bez niego odpowiedź `ostrzezenie` z tym zdaniem); usługa z tej listy tylko przez bilet i okno zgody;
  `zabezpieczenia` nigdy.
  Krótkie nazwy (`TAILSC~1`) są rozwijane w ścieżce programu i w poleceniu, które uruchamia go przez inny program; nigdy na ścieżce
  sieciowej ani, w poleceniu, przez dowiązanie poza dyski wewnętrzne.
  Gdy plik wpisu wspólnego albo zadania leży w sieci lub za takim dowiązaniem, usługa go nie czyta: odpowiedź `ostrzezenie`, że nie
  wiadomo, co to jest, a z `ack: true` zmiana przechodzi (T539).
- **Usługa Windowsa** = plik albo `ServiceDll` w folderze Windowsa. Zmiana tylko z listy najwyżej 10 pozycji (`WindowsServices.cs`, pole
  `approved`, D56), przez bilet i okno zgody, i tylko ta z pola `only`: inny start, `stopNow` i `service.stop` dostają `odmowa` (T608).
  Dopóki `approved` jest fałszem, odpowiedź to też `odmowa`, a przycisk jest wyłączony.
- **Pomiar** (D17) robi okno: `processes.sample` w spoczynku i `boot.history`. „Przed” zapisuje się w chwili zmiany, „po” przy następnym
  otwarciu po ponownym starcie. Bez obu nie ma zdania o poprawie.
- **Rozbiór nagrania** to czysta funkcja `src/shared/recording.ts`: z próbek wskazuje chwilę, przyczynę (procesor, pamięć, dysk, karta,
  przerwania sterowników) i proces. Skrót działa tylko w trakcie nagrywania, na start `Ctrl+Shift+F9`, zmieniany w ustawieniach.

### Diagnoza (0.5.0)
Tylko odczyt: żadne z tych poleceń niczego nie zmienia (T400–T419).

**Agent**
- `diagnosis.read` → `displays`, `memory`, `systemDisk`, `powerMode`, `savingPlan`, `onBattery`, `bios`, `batteries`, `zones`, `cards`, `gaps` (typ `DiagnosisFacts`).
  `savingPlan: boolean | null` = starszy plan „Oszczędzanie energii”, osobny od `powerMode`; `cards[].slowed` = karta zwolniła co najmniej o połowę bez
  powodu, to informacja, nie usterka
- `troubles.list` → `rows: TroubleRow[]`, `since` (ms UTC), `gaps`, `partial: {id, since}[]`: źródła, w których zadziałał limit (`wylaczenie`, `sprzet`,
  `sprzet-naprawiony`, `pamiec`, `karta`, `awaria`, `zawieszenie`, `reset`, `powtorka`). Limit to 500 wpisów i 3 s na pytanie, 20 s razem; `since` to
  najstarszy przeczytany wpis, a przy dwóch pytaniach o jednym `id` późniejsza data. Źródło ucięte bez żadnego wiersza jest w `gaps`, nie w `partial`
- `startup.other` → `entries` (`id`, `source`, `name`, `command`, `program`, `publisher`, `gone`), `gaps`

**Usługa** (bez argumentów)
- `boot.delays` → `rows: DelayRow[]`, `gaps` (także wyłączony albo ucięty dziennik); do 300 wpisów i 3 s. Program innego konta ma nazwę „Program innego
  konta Windowsa”, a gdy nie wiadomo czyjego: „Program z folderu konta, którego nie da się ustalić”; w obu `path: null`

**Nowe pola**
- `startup.list`: `gone`
- `processes.sample`: `services: string[] | null`
- `disks.health`: `key: string | null`, `numbers: {used, spare, errors, written, moved, waiting, lost}`, `serial: true | false | null` (`false` = dysk nie ma
  numeru, `null` = nie odpowiedział). Okno: `DiskTrend.noHistory: 'pomocnik' | 'bez-numeru' | 'cisza' | 'wspolny-numer' | 'plik' | null`

**Okno** (`window.rs.slow`, typy w `src/shared/diagnosis.ts`)
- `delays`, `diagnosis`, `troubles`, `disks`, `openSettings('ekran' | 'zasilanie' | 'autostart')`
- `startup` oddaje też `newSince`, a wpis może mieć `isNew`

**Pliki w folderze danych:** `startup-seen.json`, `disk-health.json`.

### Wyłączanie i pozbywanie się (0.4.0, D48)
Każda rzecz na liście „Co zamula” ma działanie albo zdanie, dlaczego go nie ma. Zawsze te same słowa: „Wyłącz” (z „Cofnij”), „Zakończ”
(teraz, bez zmiany na później), „Odinstaluj program” (gdy `ownerOf(program)` zna właściciela).

**Usługi** (usługa pomocnika):
| Polecenie | Argumenty | Uwagi |
| --- | --- | --- |
| `service.set` | dochodzi `start: 'disabled'` i `stopNow: boolean` | `disabled` tylko dla usług programów. `stopNow`: po zapisie zatrzymuje, do 30 s. Nie dało się zatrzymać = zmiana zostaje, a odpowiedź ma `trouble` ze zdaniem i nazwami usług, które od niej zależą (tych nie zatrzymuje). `change.undo` przywraca start, a usługę, która wtedy działała, uruchamia |
| `service.stop` | `target`, `ack` | tylko teraz, bez zmiany startu. Wpis w `journal\changes` (`what: 'stop'`), a `change.undo` uruchamia usługę. Odpowiedź: `running: boolean`, `trouble`, `change: Change \| null` (`null`: nie działała albo nie przyjęła polecenia). Za zgodą: `ticketId`, `summary`, `changeId`; wpis widać na liście dopiero po zgodzie. Gdy nie ma czego cofać, wpis ma `changed-elsewhere` ze zdaniem w `trouble`, a `change.undo` odpowiada `zmienione`. Wpis zostaje też wtedy, gdy usługa przyjęła polecenie, ale nadal działa. Po zgodzie okno czyta wpis `changeId` z `changes.list`; brak wpisu = usługa już nie działała |

Po zgodzie Windowsa wynik jest w `changes.list`: `Change.trouble` mówi, że usługa nadal działa, że cofnięta jeszcze nie ruszyła albo
dlaczego nie ma czego cofać. Zmiana (także `rs-admin run`), która nie doczekała się swojej kolejki w 15 s, odpowiada `zajete`.
W oknie `Change.what` ma `'stop'`, a `stopService` zwraca także `changeId: string | null`; po zgodzie wynik bierze z wpisu na liście zmian.
Cofnięty wpis usługi z `trouble` ma w „Zmianach” przycisk „Uruchom”: to `change.undo` jeszcze raz, które tylko uruchamia usługę.

Kto może i kiedy pyta Windows: tak jak przy `service.set` dziś (`changeable`): `tak` od razu, `zgoda` jeden bilet na całość (start razem
z zatrzymaniem), `zabezpieczenia` i usługi Windowsa spoza zatwierdzonej listy nigdy.

Usługa Windowsa (`windows: true`) to także usługa z `Program Files\Windows *` i zbudowana razem z Windowsem („WinBuild” w wersji pliku).

**Plik, którego nie dało się odczytać** (T465): `protected.id` = `nie-wiadomo`, `publisher` = `null`, bo mogą to być zabezpieczenia. Okno nie
proponuje wtedy żadnej zmiany ani „Wyłącz to, co go uruchamia”. Zostaje „Odinstaluj program”, zawsze z pytaniem (T533). Każde polecenie
zmiany i zakończenia odpowiada `zajete`, także z `ack`. Gdy plik stanie się nieczytelny dopiero po wydaniu biletu, `rs-admin.exe` odpowiada
`odmowa`. `addons.list` też daje `protected`: `zabezpieczenia`, `nie-wiadomo` albo `null`. Nieczytelny plik procesu z pakietu (Sklep, Game
Pass) to zwykły program, chyba że nazwa pakietu wskazuje zabezpieczenia (T531).

**Procesy** (agent; pid zawsze z `born`, więc nowy proces pod starym numerem nie ginie):
| Polecenie | Argumenty | Uwagi |
| --- | --- | --- |
| `processes.sample` | – | wiersz dostaje `born`, `windows` (liczba okien), `publisher`, `protected`, `endable: 'tak' \| 'zgoda' \| 'nie'`, `why`. Czytane raz na proces, nie co próbkę. Pid musi być dokładnym numerem procesu, inaczej kod `brak` (T461). `unread: boolean`: agent nie odczytał pliku, więc nie wiadomo, czy to zabezpieczenia. Przy `endable: 'zgoda'` `protected` jest wtedy `null`, bo rozstrzyga usługa; okno traktuje taki wiersz jak `nie-wiadomo` we wszystkim poza zakończeniem za zgodą |
| `process.close` | `pid`, `born`, `ack` | zwykła prośba do okien programu, czeka do 5 s → `closed: boolean`. Bez okien: kod `brak`. Okno programu z prawami administratora: kod `uprawnienia`. Plik nieodczytany (`unread`): kod `zajete`, także z `ack` |
| `process.kill` | `pid`, `born` | kończy ten jeden proces prawami konta. Dla `zgoda` kod `uprawnienia` i droga przez `process.ticket`. Nigdy `protected` (D22) ani `endable: 'nie'` |
| `process.ticket` (usługa) | `pid`, `born` | dla `zgoda`: proces z prawami administratora albo innego konta → `ticketId`, `summary`. `rs-admin.exe` sprawdza jeszcze raz pid, `born`, ścieżkę i odmowy |

`zgoda` bez `protected`: agent nie odczytał pliku i nie ma prawa zakończyć procesu; osądza go `process.ticket` i może odmówić (T530).

`nie`: procesy krytyczne i chronione przez Windows, części Windowsa (powłoka, sesja, sterowniki; w sesji 0 także „WinBuild” spoza
`C:\Windows`), program z sieci, którego to konto nie może zakończyć (`process.ticket` odmawia tym samym zdaniem), nasze własne i procesy usług (`why` mówi, jaka to
usługa, a `service` ma jej `id` z `services.list`, więc okno prowadzi do niej). Program z listy chronionej też ma `nie`, ale poza
`zabezpieczenia` można go poprosić o zamknięcie (`process.close` z `ack`).

**Dodatki**: `addon.set {target, enabled: false}` (usługa pomocnika, podszywając się pod klienta) wyłącza dodatek Eksploratora na tym koncie i jest zwykłą
zmianą z „Cofnij” (`Change.what: 'addon'`); działa od ponownego uruchomienia Eksploratora albo logowania. Dodatki przeglądarek zmienia
tylko przeglądarka: `addon.open {where, profile}` (agent; `profile` = nazwa folderu profilu) otwiera jej stronę dodatków; adres pochodzi z zamkniętej listy.
Odpowiedź: `page` (czy przeglądarka sama otwiera tę stronę; Chrome pomija taki adres z wiersza poleceń) i `address` do wklejenia.
Dodatek, którego biblioteki nie da się ustalić, ma `changeable: 'nie'`. Dodatki nie mają ostrzeżeń D22, a dodatku zabezpieczeń program nie wyłącza.

**Co uruchamia program** (okno, czysta funkcja `src/shared/starters.ts`): wpisy autostartu, zadania i usługi, których `program` to ten sam plik
(pewne) albo plik z folderu tego samego zainstalowanego programu (pokazane, niezaznaczone). „Wyłącz to, co go uruchamia” to zwykłe
zmiany po kolei, każda z „Cofnij”.

## 6. Kwarantanna i trwałe usuwanie

Typy: `src/shared/quarantine.ts`.

- **Miejsce**: `X:\$RegulatedSpace.Quarantine\<guid>\` na dysku pliku: `item` (przeniesiony plik albo folder) i `meta.json`. Folder jest
  ukryty, właściciel i dostęp: SYSTEM i Administratorzy, DACL chroniony. Zastany cudzy folder albo dowiązanie dostaje inną nazwę, nie jest używany.
  Folder znika z ostatnią rzeczą, więc jego obecność znaczy „coś tu leży”: widzi ją każde konto (pyta o nią deinstalator), a zawartość
  tylko administrator.
- **Prawa klienta**: `q.put {items}` przenosi tylko to, co klient sam mógłby zabrać: `DELETE` na rzeczy albo `FILE_DELETE_CHILD` na
  folderze nad nią, sprawdzone jego żetonem na otwartych uchwytach, przed zajęciem i po nim. Inaczej kod `uprawnienia` i nic się nie rusza.
- **Zgoda na rzecz administratora**: `q.allow` → `admin.run` → `q.put {ticketId}`. `rs-admin.exe` niczego nie przenosi, zapisuje tylko
  `tickets\<id>.allowed`: treść biletu podpisana kluczem pomocnika (rodzaj „zgoda”, T523). Przenosi usługa, tymi samymi regułami, dla tego samego konta.
- **Prawo do miejsca, w które rzecz wraca**: opis wpisu mówi tylko, skąd rzecz pochodzi, i niczego nie dowodzi, bo mógł być przez chwilę
  otwarty dla innych. `q.restore {ids}` przywraca więc tylko tam, gdzie klient sam mógłby rzecz wstawić (jego żeton: dodanie pliku albo
  folderu; brakujący folder powstaje jako folder tego konta, z prawami dziedziczonymi). Inaczej kod `uprawnienia` i droga: `q.allowBack` →
  `admin.run` → `q.restore {ticketId}`. Zgoda jest związana z pełną ścieżką docelową, a rzecz musi zgadzać się z pieczęcią. Na czas porównania i zmiany nazwy plik nie może być otwarty przez nikogo innego.
- **Pieczęć**: `ProgramData\RegulatedSpace\seals\<id>.json`, podpisana (rodzaj „pieczęć”): `id`, `meta` (skrót `meta.json`), `log` (numer
  dziennika zmian dysku), `stamp` (rzecz po przeniesieniu). Ma ją każda rzecz z dysku z dziennikiem. Przed przeniesieniem powstaje wstępna,
  bez `log` i `stamp`; gdy taka zostanie, przeniesienie zostało przerwane albo ktoś dosięgnął rzeczy. Usługa nie rusza, gdy do `seals`
  może pisać ktoś poza administratorem.
- **Powrót za zgodą** wymaga zgodnej pieczęci. Osobne zdania odmowy: brak pieczęci, uszkodzona albo obca, wstępna, dziennik dysku wyłączony
  albo założony na nowo („nie wiadomo”), plik z innymi nazwami („nie wiadomo”), ktoś miał dostęp. Rzecz zostaje w kwarantannie: można ją
  trwale usunąć albo skopiować jako administrator. Po zmianie nazwy jest porównywana jeszcze raz i przy różnicy zabierana z powrotem.
  `doubt: true` w pieczęci: rzeczy nie dało się wtedy policzyć mimo prób przez sekundę. Pieczęć powstaje z tego, co usługa ma w pamięci,
  albo z poprzedniej sprawdzonej, nigdy z ponownego odczytu `meta.json`. Bilet ma skrót opisu (`meta`), a `q.restore` go porównuje.
- **Dysk bez dziennika zmian**: rzecz z miejsca administratora zostaje na miejscu (`odmowa` już przy `q.allow`). Własna rzecz konta idzie
  bez pieczęci, a `meta.json` ma `noLog: true`.
- **Nieudany zapis pieczęci albo policzenie po przeniesieniu**: rzecz wraca na miejsce, kod `blad` z powodem. Rzecz administratora, której
  ktoś dosięgnął w kwarantannie, zostaje w niej: `zmienione` z `id`. Gdy Windows nie daje zabrać z powrotem rzeczy zmienionej już po
  cofnięciu: `zmienione` bez `id`, z miejscem, w którym leży.
- **Kilka nazw jednego pliku**: nazwa leżąca w kwarantannie liczy się pod swoją dawną ścieżką, więc liczby są wszędzie te same.
- **Zmienione prawa folderu kwarantanny**: właściciel SYSTEM → program je naprawia i zapisuje to w logu. Zmieniony właściciel → folderu
  z wpisami program nie używa i nie przemianowuje, a `q.put` odmawia.
- **Prawdziwe miejsce**: ścieżki programów, usług, zaplanowanych zadań i bibliotek gier są porównywane tam, dokąd naprawdę prowadzą
  (dowiązanie na drodze), bez pytania dysku sieciowego.
- **Kopia dysku i inne konto**: `q.restore` i `q.ticket` odmawiają, `gaps` mówi, że tam leżą (o innym koncie tylko liczbę).
- **Dziennik bez zapisu** (pełny dysk): lista, przywracanie i usuwanie działają, wpisy dochodzą później.
- **Przeniesienie**: ścieżka → uchwyt przez `PathGuard` → zgodność z oczekiwanym stanem → `meta.json` na dysku (flush) → zmiana nazwy
  względem uchwytu folderu docelowego. Tylko w obrębie dysku, bez kopiowania. Stan wynika z tego, co jest na dysku: `item` istnieje =
  w kwarantannie; `meta.json` bez `item` = przeniesienie nie doszło do skutku i sam wpis jest sprzątany.
- **Przywrócenie**: ten sam folder nadrzędny otwarty bez podążania za dowiązaniami; brakujące foldery powstają na nowo; zajęta nazwa →
  `nazwa (przywrócone).ext`, nigdy nadpisanie. Potem znika `<guid>`.
- **Trwałe usunięcie** dotyczy **wyłącznie** zawartości folderów kwarantanny. „Usuń trwale” z pominięciem kwarantanny to: przeniesienie
  do niej, bilet, zgoda, usunięcie; odrzucona zgoda przywraca pliki. Usuwanie idzie po uchwytach, dowiązanie usuwa jako dowiązanie.
- Termin 14 dni zmienia tylko opis (`expired`). Nic nie usuwa samo.
- **Ten sam plik, nie ta sama nazwa**: `record` i `seq` to numer i sekwencja rekordu ze skanu. Usługa porównuje je z uchwytem
  (`nFileIndex`), a potem liczbę plików i rozmiar na dysku w środku. Cokolwiek innego: `zmienione` i nic się nie dzieje. Nazwa z dysku
  może zawierać `\` albo połówkę pary znaków, więc sklejona ścieżka nie jest dowodem.
- **Dowiązania w środku** przenoszą się razem z folderem i nigdy nie są otwierane. Plik z innymi nazwami poza przenoszonym folderem:
  `bytes` liczy się raz, a wynik ma `shared: true`, bo miejsce nie wróci.

**Straż ścieżek** (ponad odmowy z T2 i rozdz. 3): odmowa `odmowa` ze zdaniem dla:
1. korzenia dysku, `Windows` (poza kategoriami z rozdz. 7), plików i folderów rozruchowych, `System Volume Information`, `$Recycle.Bin`,
   `Program Files`, `Program Files (x86)`, `ProgramData`, `Users` i profilu użytkownika **jako całości**, a także każdego folderu nad nimi,
2. plików RegulatedSpace i kwarantanny, folderów programów z listy chronionej, `WindowsApps`, `ProgramData\Microsoft`,
3. profilu innego użytkownika,
4. pliku z chmury i folderu synchronizowanego (przeniesienie skasowałoby go w chmurze albo pobrało),
5. folderu zainstalowanego programu, folderu z plikiem usługi albo sterownika i folderu z działającym programem,
6. repozytorium (także „bare”) oraz folderów „nie ruszać” (te podaje okno, więc sprawdza je okno i usługa: `keep` w poleceniu). Folder z
   kodem bez repozytorium nie ma odmowy, tylko zdanie w pytaniu: odmowa zatrzymałaby też samo `node_modules`,
7. kluczy i haseł konta (`Protect`, `Crypto`, `Credentials`, `Vault`), `inetpub`, `Common Files`, `Windows NT`, `dotnet` i folderów w `Users\Public`,
8. gier Steam, Epic i GOG z ich bibliotek; w folderze programu wolno tylko to, co program odtwarza sam, na 1. i 2. poziomie.

**Polecenia usługi** (0.3.0; naraz trwa jedna operacja zmieniająca, druga dostaje `zajete`):
| Polecenie | Argumenty | Odpowiedź |
| --- | --- | --- |
| `q.put` | `items: {path, record, seq, bytes, files, stamp?}[]` (≤ 2000), `reason`, `keep: string[]` | `results: {path, id?, code?, error?}[]`; każda pozycja osobno, błąd jednej nie zatrzymuje reszty. `id` razem z `error`: leży w kwarantannie, ale zmieniła się po drodze, więc okno nie usuwa jej trwale |
| `q.allow` | jak `q.put` | `ticketId`, `paths` (całe foldery, które mieszczą się w opisie, niekoniecznie pierwsze z listy), `summary`, `files`, `bytes`, `warning?` (zdanie o plikach z innymi nazwami; okno pokazuje je przy pytaniu). Dla pozycji, które `q.put` oddał z kodem `uprawnienia`: konto samo nie mogłoby ich ruszyć. Pierwsza przeszkoda odmawia całości zdaniem „ścieżka: powód”. Powtórzona ścieżka albo rzecz leżąca w innej z listy: `argument` |
| `q.put` | `ticketId` | `results` w kolejności z `q.allow`, po zgodzie zapisanej przez `rs-admin.exe`. Zgoda jest jednorazowa, ważna 10 minut i zużyta przed pracą |
| `q.list` | `offset` | `items: QuarantineItem[]` ze wszystkich dysków (tyle, ile mieści odpowiedź), `total`, `version`, `gaps`. `partial: true`: to, co zostało po przerwanym usuwaniu; `shared: true`: pliki z innymi nazwami. Takie rzeczy są liczone na nowo przy każdej liście |
| `q.restore` | `ids` (≤ 2000) | `results: {id, path?, code?, error?}[]`, `path` = gdzie naprawdę leży. Kod `uprawnienia`: potrzebna zgoda |
| `q.allowBack` | `ids` (≤ 2000) | `ticketId`, `ids` (całe foldery, o ile odpowiedź je zmieści; reszta w następnej zgodzie), `summary`, `files`, `bytes`. Pierwsza przeszkoda odmawia całości; niezgodna pieczęć: `odmowa` |
| `q.restore` | `ticketId` | `results` w kolejności `ids` z `q.allowBack`. Zgoda jest jednorazowa, ważna 10 minut i zużyta przed pracą. Niezgodna pieczęć także po zgodzie: `odmowa`; nazwa zajęta po zgodzie: `zmienione` |
| `q.ticket` | `ids` (≤ 20 000 w części, 200 000 w bilecie), `more?`, `draft?` | `ticketId`, `files`, `bytes`, `paths` (do pokazania przed zgodą) i `morePaths` (ile się nie zmieściło), `summary` (opis zapisany w bilecie; okno podaje go w `admin.run` bez zmian), `left: {id, path?, code?, error?}[]`: czego bilet nie obejmie i dlaczego. Każda taka rzecz ma `id`; powody i `paths` dzielą się miejscem w jednej linii protokołu, więc przy tysiącach rzeczy części z nich może nie być. Gdy nie zostało nic, odmową jest pierwszy z tych powodów. Z `more: true` to tylko część: zamiast biletu wraca `draft`, który podaje następna; `files` i `bytes` są narastające. Obcy albo stary `draft`: `zmienione` |
| `q.purging` | `ticketId` | Jak daleko jest `rs-admin` z tym biletem: `state` = `zgoda` (jeszcze nie pracuje albo już nie), `kolejka` (czeka na blokadę), `sprawdzanie`, `usuwanie`, a przy nich `things`, `ofThings`, `files`, `ofFiles`. Po końcu `state: "koniec"`, `gone`, `files`, `bytes`, `left: {id, path, error}[]`, `moreLeft?`. Bez blokady; tylko dla konta, które prosiło o bilet |
| `q.purgeStop` | `ticketId` | `stopping: boolean`. To, czego `rs-admin` jeszcze nie ruszył, zostaje |
| `journal.list` | `offset`, `limit` (≤ 2000) | `entries: JournalEntry[]`, `total`. Wpis `usuniecie` ma `movedAt`: kiedy rzecz trafiła do kwarantanny |

**Dwa połączenia agenta z usługą**: usługa odpowiada na jednym po kolei, więc `q.put`, `q.allow`, `q.list`, `q.restore`, `q.allowBack`, `q.ticket`,
`files.measure` i `journal.list` idą osobnym, a reszta (skan, „Co zamula”, `q.purging`, `q.purgeStop`) nie czeka na nie. `usage.system` idzie
na własnym wątku. Skan ma całą swoją kolejkę na jednym połączeniu, żeby `scan.cancel` nie wyprzedził `scan.start`.

**Znacznik `stamp`** (nieobowiązkowy): skrót z tablicy plików dla każdej rzeczy w środku: nazwa, numer, daty (bez daty otwarcia), atrybuty,
rozmiar na dysku i miejsce ostatniej zmiany w dzienniku dysku. `q.put` ze znacznikiem z `files.measure` przenosi tylko to, w czym od
tamtej chwili nic się nie zmieniło; inaczej `zmienione` i nic się nie rusza. Sprawdza go po zajęciu rzeczy, a folder drugi raz po zmianie
nazwy: zmieniony w ostatniej chwili wraca na miejsce, a gdy nie może, odpowiedź `zmienione` ma też `id` wpisu, w którym leży. Przy rzeczy
za zgodą usługa porównuje stan sprzed i po przeniesieniu także bez `stamp`.
Daty pojedynczego pliku i folderów podaje Windows, a plików wewnątrz folderu tablica plików. Zapis w pliku wewnątrz folderu, który program
wciąż trzyma otwarty, może więc zmienić znacznik dopiero po jego zamknięciu.
„Przenieś na inny dysk” pobiera znacznik **przed** kopiowaniem. Nie wykryje zapisu przez plik zmapowany w pamięci, którego
program nie ma już otwartego, dopóki Windows nie odłoży go na dysk.

**Porządek po przerwanej operacji**: usługa przegląda wszystkie wpisy (uprawnienia, brakujące wpisy dziennika, resztki) po starcie, przy
pierwszej stronie `q.list`, przed `q.allowBack` i `q.ticket`, gdy blokadę `quarantine.lock` trzymał ostatnio inny program (w pliku jest znak
tego, kto ją miał) i gdy jej własna praca się nie skończyła albo przerwał ją błąd dysku. Poza tym najwyżej raz na minutę: `q.put`, `q.restore` i `journal.list` nie
robią tego w każdej części. `q.restore` sprawdza wtedy uprawnienia tylko tych wpisów, o które proszono.

**Kilka rzeczy naraz**: `q.put`, `q.restore`, `q.ticket` i `rs-admin purge` od 8 rzeczy pracują nad ośmioma naraz; `results` zostaje w kolejności
listy. Same i po kolei idą: plik z kilkoma nazwami, folder z ponad 1000 plików, rzecz leżąca w innej z tej listy, ta sama ścieżka drugi
raz, ścieżka dłuższa niż 500 znaków i powrót do folderu, którego nie ma. Kolejność zapisów jednej rzeczy się nie zmienia, z jednym
wyjątkiem: `rs-admin purge` usuwa wpisy (`meta.json` i znaki) dopiero, gdy wiersze dziennika o wszystkich rzeczach z biletu są na dysku.
Na zapis `purge.json` czeka tylko przy folderze (T617). `rs-admin purge` bierze folder z ponad 2000 plików sam, a jego pliki po osiem
naraz (T620). Na plik otwarty w innym programie `q.put` czeka do sekundy, a po pięciu takich w jednym poleceniu już tylko chwilę (T625).

**Strony `q.list`**: odpowiedź ma tyle pozycji, ile mieści się w jednej linii protokołu; `total` = ile jest ich razem. Kolejność jest stała: od
ostatnio przeniesionej, przy tej samej chwili po `id`. Kwarantannę czyta tylko pierwsza strona; następne są z tego samego odczytu, dopóki
nikt niczego nie zmienił i nie minęła minuta. Okno pyta dalej z `offset` = liczba już odebranych, aż ma `total`. `version` to skrót
całej listy, ten sam na każdej stronie: inny niż na pierwszej znaczy, że coś w międzyczasie przybyło, ubyło albo zmniejszyło się, więc
okno zaczyna od zera. `gaps` = zdania o tym, czego nie dało się odczytać (wpis bez czytelnego opisu, zmienione uprawnienia, zablokowany
dysk, kopia kwarantanny na drugim dysku, rzeczy innego konta, folder `.obcy-*`): na którym dysku i że rzecz nadal tam leży. Takiej pozycji
nie ma w `items` ani w `total`.

**Odinstalowanie pomocnika** (`rs-setup.exe remove`) kończy się kodem 19 i niczego nie zmienia, gdy na którymkolwiek dysku coś leży w
kwarantannie albo nie da się tego sprawdzić. Sprawdza drugi raz po zatrzymaniu usługi: gdy coś doszło, uruchamia ją z powrotem. Deinstalator
okna przy niepustej kwarantannie pyta „Tak/Nie”, domyślnie „Nie”; w trybie cichym (`/S`) nie pyta.

**`files.measureStop {measureId}`** (usługa) przerywa liczenie. `files.measure` przyjmuje też `measureId` (32 znaki szesnastkowe), `seconds` (1–3600)
i `beside` (≤ 200 ścieżek) → `beside: {path, names, code?, error?}[]`: pliki `-wal`, `-shm` i `-journal` z folderu tej ścieżki. Bez `beside`
w odpowiedzi = starszy pomocnik. Przerwana pozycja ma kod `przerwane`, a po czasie `blad`. Liczenie nie wstrzymuje innych poleceń.

**Agent**: `files.measure {paths}` (≤ 200) → `items: {path, dir, record, seq, bytes, files, stamp, code?, error?}[]`: ten sam licznik, którym usługa
sprawdza `q.put`, dla folderów spoza skanu (to, co zostało po odinstalowaniu). Tylko odczyt, bez otwierania treści i bez dowiązań.
Samo liczenie zna tylko zakazane miejsca. Z `leaving: true` odmawia wszystkiego, czego dla tego miejsca, folderów nad nim i jego zawartości
odmówiłby `q.put`, więc czyta też programy, gry, usługi, procesy i zadania: to trwa, dlatego jedno polecenie na wiele ścieżek, nie odwrotnie.

**Okno** (`window.rs.bin`, `src/shared/bin.ts`): `put`, `putMeasured`, `list` (`{items, gaps}`), `restore`, `purge`, `erase`, `eraseMeasured`, `journal`, `stop`, `onProgress`, `onChange`. Naraz trwa
jedna operacja, druga dostaje `zajete`. Przenosi i przywraca partiami: zaczyna od 40 pozycji i zwiększa do 200, dopóki partia trwa poniżej 2 s (na dysku sieciowym zawsze 40); `stop` działa między partiami, a w trakcie trwałego usuwania przez `q.purgeStop`; reszta dostaje kod `przerwane`. Przed zgodą
„Przerwij” w `erase` odkłada wszystko na miejsce i okna zgody nie ma. `purge` i `erase` dostają liczby z przycisku: inna liczba niż w bilecie =
`zmienione`, nic nie znika, a `now` i `left` mówią, co jest na dysku teraz i co zostanie, więc następne kliknięcie ma już dobre liczby.
Po jawnym „Nie” `erase` przywraca wszystko. Gdy nikt nie odpowiedział (`bez-odpowiedzi`: Windows sam zamyka swoje okno po dwóch minutach), kwarantanna
była zajęta albo coś zawiodło przed usunięciem pierwszej rzeczy, nic samo nie wraca: rzeczy leżą w kwarantannie i są w `waiting`, a okno pyta jeszcze raz albo
odkłada je na miejsce po kliknięciu (T619). Usunięcie części to `ok: true`: `left` (`purge`) albo `refused` z `id` (`erase`) mają powód
każdej rzeczy, kod `zostalo` albo `przerwane`. Gdy agent zniknie w trakcie, okno pyta `q.purging`, a dopiero potem czyta `q.list`; niczego wtedy nie przywraca
(`czesciowo`). Nieudane `erase` i `eraseMeasured` mają w `stayed` ścieżki, które przez to nie opuściły swojego miejsca. Wiersz skanu ma `inBin` (przeniesione po tym
skanie) i `gone` (usunięte trwale po tym skanie, według dziennika); żaden nie wchodzi drugi raz do list ani do kwarantanny.
„Usuń trwale” poza ekranem „Dysk” (T548) idzie tą samą drogą. Kilka kroków to jedna operacja `together(steps)`: `put`, `restore`, `eraseMoved` (jedna
zgoda, po „Nie” wszystko wraca); nic nie wchodzi pomiędzy, a „Przerwij” działa na całość. `noErase(n)` odmawia, zanim cokolwiek się ruszy: przy
uszkodzonych ustawieniach i powyżej 200 000 rzeczy (tyle mieści bilet).

`rs-admin.exe purge --ticket <id> --files <n> --bytes <n>`: podniesiony żeton, bilet od SYSTEM i niestarszy niż 10 minut, liczby zgodne
z biletem (inaczej nic nie usuwa). Każdą rzecz liczy jeszcze raz przed usunięciem pierwszej: ta, która jest inna niż w bilecie, zostaje z powodem, a reszta
znika, więc usunięte jest zawsze to, na co była zgoda, albo mniej (T619). Bilet znika przed pierwszym usunięciem. Obok niego leżą `tickets\<id>.progress`
(co 300 ms, tylko dopóki pracuje), `.stop` (życzenie końca) i `.result` (rzecz po rzeczy: `ok` albo `stayed`). Kody wyjścia: 50 nic się nie zgadza
(`zmienione`), 51 część została (`czesciowo`), 52 zajęte (`zajete`), 54 przerwane (`przerwane`).

Kody dodatkowe: `ostrzezenie` · `zmienione` · `uzywane` (otwarty w programie; `detail` = który, gdy wiadomo) · `uprawnienia` · `czesciowo`.

## 7. Programy (0.3.0)

Typy: `src/shared/programs.ts`.

| Polecenie | Kto | Odpowiedź |
| --- | --- | --- |
| `programs.list` | agent | `entries: ProgramEntry[]`: klucze `Uninstall` (HKLM 64 i 32, HKCU), aplikacje ze Sklepu (repozytorium pakietów w HKCU), gry z manifestów Steam, Epic, GOG, Ubisoft, EA, Riot i Xbox. Bez rozmiaru: liczy go skan. `hidden: {name, publisher, folder}[]` = zainstalowane bez wiersza na liście Windowsa (`SystemComponent`); `blind` = nie dało się odczytać czegoś, czyje dane leżą we wspólnych folderach; `quiet` = deinstalator może usunąć program bez własnego pytania (aplikacja ze Sklepu, przełącznik cichej pracy, `/uninstall`, `/passive`), więc pyta okno; `protected` = ostrzeżenie D22 przed deinstalatorem, `null` = zwykły program |
| `usage.user` | agent | `traces: UsageTrace[]`: `UserAssist` konta, daty ostatniej gry z launcherów |
| `usage.system` | usługa | `traces: UsageTrace[]`, `coverage`: Prefetch i BAM (T121); `coverage` = od kiedy każdy ślad naprawdę obejmuje. Przerwę w zapisie Prefetch znajduje okno (T609) |
| `programs.uninstall` | agent | `{program}` (`id` wpisu): uruchamia deinstalator z wpisu, który agent sam odczytał; czeka na koniec całego drzewa procesów, a gdy wpis już zniknął, tylko na procesy deinstalatora i Windowsa (T643); `gone: boolean` = wpis zniknął; `waited: false` = nie wiadomo, czy skończył. Naraz jeden. Zaraz po uruchomieniu zdarzenie `{"type": "uninstall.started", "program": id}` |
| `programs.uninstall.stop` | agent | `{program}`: kończy samo czekanie na deinstalator tego programu, niczego nie zamyka; `programs.uninstall` odpowiada wtedy `waited: false` |
| `programs.there` | agent | `{program}` → `there: boolean`: jeden wpis, według tych samych reguł co lista, bez przeglądania folderów |

- **Decyzja „nieużywany”** to czysta funkcja `src/shared/usage.ts`: wymaga daty z co najmniej jednego śladu, instalacji starszej niż próg i
  śladów, które obejmują cały próg. Inaczej „nie wiadomo”, bez propozycji.
- Własna historia uruchomień leży w danych programu (`usage.json`: program → daty ze źródłem); każde otwarcie dopisuje nowe daty.
- Do którego programu należy folder, mówi `src/shared/owner.ts` (menu, szczegóły, „Małe pliki”, okno „Usuń” mają tę samą odpowiedź); bez
  pewności `null`, czyli „nie wiadomo”.
- `removed.json`: foldery, które zniknęły razem z programem; skan sprzed odinstalowania pokazuje przy nich „usunięte”.
- „Zostaw” z powodem (`raz w roku`, `na studia`, inny) zapisuje się w ustawieniach po identyfikatorze programu.
- **Pozostałe foldery** szuka czysta funkcja nad świeżą listą folderów i listą programów: folder instalacji oraz foldery o dokładnie tej
  samej nazwie (po uproszczeniu) w `AppData` i `ProgramData`. Folder instalacji tylko wtedy, gdy nazywa się jak program. Folder
  wydawcy z innym zainstalowanym programem (także z `hidden`) i wydawcy, którego nazwę nosi wiele programów, odpada. Przy `blind` nie
  ma żadnych propozycji i okno o tym mówi. Program, który po deinstalatorze został na liście (np. gra usuwana w oknie Steama), i foldery,
  których nie udało się zmierzyć: `programs.leftovers(id)` po powrocie do okna. `UninstallResult.unmeasured: {path, why, error?}[]` =
  znalezione, ale bez pomiaru, więc bez przenoszenia; `recheck` = jest jeszcze coś do sprawdzenia, `stopped` = przerwane, więc ważniejszy jest wcześniejszy wynik.
- **Okno** (`window.rs.programs`): `list()` ma jeden wspólny odczyt w toku (T640), `recount()` przelicza ostatni bez czytania od nowa (T641),
  `stopWaiting(id)` kończy czekanie na deinstalator albo na foldery tego programu, `onStep({id, at: 'przygotowanie' | 'deinstalator' | 'foldery'})`.
  `ProgramsList.withoutHelper` = lista bez śladów, które czyta tylko pomocnik.

## 8. Czyszczenie (0.4.0)

Typy i dane: `src/shared/catalog/` (dane), silnik: `src/scan/catalog.ts` (czysty).

- **Kategoria** (`CleanCategory`): `id`, `name`, `group` (`bezpieczne` · `do-przejrzenia`), `places` (wzorce), `owner` (nazwy procesów,
  których otwarcie ją blokuje), `ownerOf` (początek wzorca → program: otwarty Edge nie wstrzymuje plików Chrome), `minAgeDays`, `effect`,
  `back` (jak wraca), `sources[]` (tytuł i adres), `how` (`kwarantanna` · `component-cleanup` · `windows-old` · `recycle-bin`), `undo`
  (fałsz = napis „bez cofnięcia”), `pick` (tylko pojedynczo, nigdy w całości: Pobrane). `bezpieczne` bez źródła nie przechodzi testu katalogu.
- **Wzorzec**: `%TOKEN%\\folder\\*\\cache`; tokeny `%LOCALAPPDATA%`, `%APPDATA%`, `%USERPROFILE%`, `%PROGRAMDATA%`, `%WINDIR%`, `%SYSTEMDRIVE%`
  (dysk z Windowsem), `%DRIVE%` (każdy przeskanowany dysk), `%BIN%` (Kosz tego konta na każdym dysku; cudzych Koszy program nie liczy i nie
  opróżnia); `*` = jeden człon; na końcu = każda rzecz w folderze osobno, sam folder zostaje.
- Liczą się tylko najnowsze skany dysków, które są teraz na liście `volumes` z tym samym numerem seryjnym; o pozostałych mówi `gaps`. Brak
  skanu albo nieodczytany folder to `bytes: null` i `why`; gdy brakuje części dysków, wymienia je `partial`. Rozmiar to suma `alloc` ze
  skanu, więc zgadza się z ekranem Dysk. Kategorie, które sprząta Windows, zostają przy liczbach ze skanu.
- Pomijane zawsze: `keep`, chmura, repozytoria i foldery z kodem (jedna funkcja `codeMark` dla Rodzajów i czyszczenia), dowiązania. W Pobranych
  (`pick`) kod to także plik projektu bez repozytorium: `package.json`, `pyproject.toml`, `Cargo.toml`, `*.sln`, `*.csproj` (`PROJECT_FILE`).
- **Wiek** rzeczy to najnowsza data zmiany albo utworzenia jej samej i wszystkiego w środku, także folderów; tak samo w skanie i w `newest` z
  `files.measure`. Data folderu nadrzędnego z `*` się nie liczy. Data otwarcia (`pick`) tylko z plików. Plik bez daty nie jest stary.
- Miejsca w folderze Windowsa obie straże przyjmują tylko z listy `helper/src/Common/WindowsPlaces.cs`, zgodnej z katalogiem (test).
- Pozostałe wartości `how` to bilety z oknem zgody: `component-cleanup` (DISM `/StartComponentCleanup`, nigdy `/ResetBase`), `windows-old`
  (narzędzie Windowsa), `recycle-bin`.
- **Okno** (`window.rs.clean`, `src/shared/clean.ts`): `list(days)`, `places(id, days)`, `measure(asks, days)`, `run(seen, forGood)`, `close(app, force)`,
  `onStep`. `days` dotyczy tylko kategorii z `pick`. `measure` liczy miejsca na dysku tuż przed pytaniem (`files.measure`), a `run`
  przyjmuje tylko te liczby, inaczej `zmienione` i nic się nie rusza; przenosi przez `bin.putMeasured` ze znacznikiem `stamp`. Kod `brak` =
  rzeczy już nie ma, więc nie ma jej też w `dropped`. `onStep`: `{id, what: 'sprawdzanie' | 'przeniesienie' | 'pozwolenie' | 'zgoda' | 'windows', since, done?, total?}`; `measure([])` przerywa sprawdzanie. Po „Przerwij”
  dalsze kategorie są pominięte i nie proszą o zgodę; pracy Windowsa przerwać się nie da. Wynik (`CleanDone`): `moved`, `removed` (`forGood`), `ids` (dla „Cofnij”), `refused`,
  `skipped`, `why` (`zgoda`, `przerwane`, `pominiete`), `freed`, `unsure` (usuwanie urwane: część mogła zniknąć, reszta jest w kwarantannie; tak samo w `Erasure` i `DoublesTaken`). `CleanReady.noErase` = powód, dla którego nie da się usunąć trwale. Otwarty właściciel albo „nie wiadomo, czy otwarty” = kategoria pominięta i poza sumą.
- **Baza danych** to jeden zestaw: plik główny i to, co z `-wal`, `-shm`, `-journal` leży obok niego na dysku teraz, także gdy skan tego nie
  znał. Zestaw jest mierzony razem. Jedna część odpada (wiek, błąd, „nie ruszać”) = odpada całość. Usługa odmówi części po przeniesieniu
  reszty = reszta wraca od razu, przed pytaniem o zgodę, bez własnego pytania (`bin.restore(ids, false)`), a wynik mówi to przy każdym pliku
  (kod `zestaw`). W `items` część spoza zaznaczenia ma `along`: nazwę zaznaczonego pliku, z którym idzie.
- **Zgoda na przeniesienie**: `bin.putMeasured(items, reason, false)` zostawia rzeczy administratora z kodem `uprawnienia`, a po ostatniej
  kategorii wszystkie idą w jednym `putMeasured`, więc Windows pyta raz na 2000 rzeczy (krok `pozwolenie`). Odmowa dotyczy wszystkich.
- `clean.crowds(scanId)`: foldery z „Małych plików”, których co najmniej połowę opróżni jedna z kategorii. Bez `pick`, bez `component-cleanup`
  i bez usuwanych w całości, gdy coś je wstrzymuje. Skan dysku, którego Czyszczenie teraz nie liczy, daje pustą listę.
- Co Windows usunął na stałe (poprzedni Windows, Kosz), jest dopisane do `removed.json` z numerem dysku (`diskKey`), więc wcześniejszy skan tego
  dysku pokazuje to jako „usunięte”. Wpis bez numeru działa po samej ścieżce.
- **Bilet**: usługa `clean.ticket {what: 'component-cleanup' | 'windows-old' | 'recycle-bin', bins?, letter?, seenAt?, waitSeconds?}` →
  `ticketId`, `summary`; `windows-old` wymaga `letter` i `seenAt`, obie prace Windowsa `waitSeconds` (5–3600). Potem `admin.run` jak w rozdz. 6 i
  `clean.result {ticketId}` → `freed` (przyrost wolnego miejsca) albo nic, czyli „nie wiadomo”; czyta się raz. Kod `trwa`: narzędzie Windowsa
  nadal pracuje, wyniku jeszcze nie ma i nikt go nie kończy siłą. Kody wyjścia: 60–69, 100 + numer litery = `Windows.old` także na innym dysku.
- **Kosz**: `bins: {letter, seenAt}[]`, `seenAt` = początek skanu, z którego są liczby. Rzecz wyrzucona później = odmowa i nic nie znika
  (`bin.check {bins}` agenta przed zgodą, `rs-admin` po niej). Zgoda innego konta = odmowa, bo opróżniłby się jego Kosz. Kod i pliki z chmury
  w Koszu go nie wstrzymują, bo są już wyrzucone; `special` mówi, ile ich jest.
- `windows-old` i `recycle-bin` Windows usuwa w całości, więc jedna rzecz „nie ruszać” albo nieodczytana wstrzymuje całość. Uszkodzone albo
  nieczytelne ustawienia (`problem`) też, w `measure` i jeszcze raz tuż przed biletem.
- **Otwarte programy**: agent `app.list {names}` (bez `.exe`) → `apps: {pid, born, name, title, windows, guarded}[]`, `account` (SID), tylko z
  sesji użytkownika i tylko nazwy z zamkniętej listy właścicieli w pomocniku, zgodnej z katalogiem (test). `app.close {pid, born}` wysyła
  zwykłą prośbę (`WM_CLOSE`) do okien programu, `app.kill {pid, born}` kończy; agent sam sprawdza nazwę, sesję i listę chronionych.
  `clean.close` odpowiada `zamknięty`, `otwarty` albo `nie wiadomo`.
- Skan `WinSxS` nie mówi, ile się zwolni (te same pliki mają nazwy w `System32`), więc rozmiar tej kategorii to „nie wiadomo”.

## 9. Stare pliki, przenoszenie i chmura (1.0.0)

Typy: `src/shared/files.ts`.

- **Stare pliki**: `scan.old(scanId, {minBytes, days, offset, limit})` → `rows`, `total`, `alloc` (wszystkich, nie strony), `date`: `otwarcie`
  tylko przy `lastAccessOn`, inaczej `zmiana`, i tak to nazywa ekran. Liczy się najpóźniejsza z dat otwarcia (tylko przy `lastAccessOn`),
  zmiany i utworzenia; bez daty pliku nie ma na liście. Bez Windowsa, programów, gier, kodu i Kosza: decyduje miejsce, nigdy rozszerzenie,
  i foldery z `programs.list`. Dysk maszyny wirtualnej jest na liście wszędzie poza Windowsem i Koszem. `programsKnown: false` = tej listy nie znamy w całości i ekran o tym mówi. Bez plików z atrybutem systemowym.
- **`move.start {path, to}`** (agent, prawa użytkownika; `to` = pełna nowa ścieżka, folder musi istnieć, nazwa musi być wolna) → `moveId`, potem
  zdarzenia `move.progress {phase: check·copy·compare, done, total}` (`total` liczy każdy bajt dwa razy), a na końcu jedno z: `move.done
  {path, to, record, seq, bytes, files, shared, fresh?}`, `move.failed {code, error}`, `move.cancelled`. `move.cancel {moveId}` przerywa. Kopia ma daty,
  uprawnienia i strumienie. Naraz jedno. Nazwę dostaje dopiero po porównaniu; gdy coś ją trzyma, agent czeka do minuty, a potem zostawia ją
  i mówi, gdzie leży. Po błędzie i po przerwaniu znika tylko to, co agent sam utworzył, czego nikt nie zmienił i czego
  oryginał jest na swoim miejscu; inaczej kopia zostaje, a `error` podaje brakujący oryginał i ścieżkę kopii (T500). Start agenta niczego nie usuwa (`move.json` pamięta resztki). Pusta data i plik maszyny wirtualnej (`vhd`, `vhdx`,
  `avhdx`, `vmem`, `vmrs`, `vsv`, `vdi`, `vmdk`, `qcow2`), także w środku folderu = odmowa przed kopiowaniem.
- **`move.check {path, to}`** → `notes: string[]` (kto jeszcze otworzy pliki na nowym dysku, czy miejsce wygląda na synchronizowane) albo ta sama
  odmowa co `move.start`; niczego nie zapisuje. Odmawia też źródła w „Mój dysk”/„My Drive”, przy znakach `.tmp.driveupload`,
  `.tmp.drivedownload` i `.sync` oraz w repozytorium bez folderu roboczego (T501). **`move.left`** → `items: {id, path, from}[]`: resztki kopii
  (`from` = miejsce oryginału, brak w starszych wpisach); w trakcie przenoszenia `zajete`, a wpis
  z odłączonego dysku zostaje, ale nie jest pokazany.
- **Oryginał** zabiera okno: `files.measure` **przed** kopiowaniem, a po `move.done` `q.put` z tamtym `stamp`. Inny `record` albo `seq`
  niż w skanie = `zmienione` przed kopiowaniem. Plik zmieniony w trakcie (ten sam, z jedną nazwą, w folderze) agent kopiuje i porównuje od nowa, najwyżej 3 razy; inna zmiana = `zmienione`.
  `fresh` = pomiar oryginału po ostatniej zmianie, i te liczby dostaje `q.put`; bez `fresh` zmieniony oryginał zostaje, a okno mówi, że są dwie kopie. `Relocated.original`: `bin`, `place`,
  `changed`, `unknown` i `why` (`brak` z `q.put` = `unknown`, a wynik bez `id` i bez `error` = pytanie do `q.list`); liczby wyniku pochodzą z `files.measure`. Zajęta kwarantanna = czekanie, kopia jest gotowa.
- **`cloud.free {path}`** (agent): „tylko w chmurze” dla pliku zsynchronizowanego (`CfGetPlaceholderState` = `IN_SYNC`), przez `UNPINNED` →
  `freed`, `already`, `skipped`, `unpinned` (straciły „Zawsze zachowuj na tym urządzeniu”), `bytes`, `reasons: {reason, count, example}[]`. Repozytorium,
  folder z kodem i ich środek = `odmowa`, a w większym folderze `skipped` z powodem (T504). Miejsce zwalnia program chmury we własnym czasie, więc okno
  nie mówi, kiedy ono wróci.
- **Okno** (`window.rs.files`): `pickFolder`, `check(scanId, node, folder)`, `move(scanId, node, folder)`, `stop`, `left()`, `putLeft(id)` (resztka do
  kwarantanny), `free(scanId, node)`, `onProgress`. Folder programu, jego środek i folder nad nim = odmowa. Folder docelowy to tylko
  taki, który wskazano w oknie Windowsa. „Nie ruszać” na rzeczy, nad nią albo w niej = odmowa przed kopiowaniem.

## 10. Dyski sieciowe i zmiany ustawień (1.1.0)

### Dyski sieciowe (D50)
Typy: `src/shared/net.ts`, `PutItem.mtime`, `QuarantineItem.share`. Usługa działa na koncie SYSTEM i nie ma dostępu do cudzego komputera, więc wszystko na
dysku sieciowym robi **agent prawami użytkownika**. Okno kieruje rzecz po rodzaju dysku: lokalna do usługi, sieciowa do agenta. Człowiek widzi
jedną kwarantannę, jeden dziennik i te same słowa.

- **Miejsce**: `X:\$RegulatedSpace.Quarantine.siec\<guid>\item` i `meta.json` na samym udziale, folder ukryty, znika z ostatnią rzeczą. Na udziale z dysku tego komputera obowiązują te same odmowy co lokalnie (dysk USB, exFAT, ReFS). Tylko zmiana nazwy w obrębie
  udziału, nigdy kopiowanie. `meta.json`: `format`, `owner` (SID konta), `rel` (ścieżka od korzenia dysku), `share`, `movedAt`, `reason`, `files`, `bytes`, `stamp`, `dir`.
  Zapisany i odłożony na dysk przed zmianą nazwy; `item` istnieje = w kwarantannie, sam `meta.json` = przeniesienie nie doszło i wpis się sprząta (tylko własny).
- **Czyje**: na liście jest tylko to, co przeniosło to konto (`owner`). Cudze i nieczytelne to zdanie w `gaps` z folderem, w którym leżą; niczego w nich nie ruszamy.
  Zastany folder o tej nazwie, który jest dowiązaniem, nie jest używany. Dwie litery do tego samego udziału to jedna kwarantanna, liczona raz. Nazwa jest inna niż w rozdz. 6, bo udział może być dyskiem
  tego komputera, a wtedy usługa i agent miałyby jeden folder.
- **Czyj to serwer**: `volumes` podaje `share` i `own` (serwerem jest ten komputer; nie wiadomo = `null`) i `ownFolder` (folder tego udziału na tym komputerze, `null` = nie wiadomo), dzięki któremu „nie ruszać” działa w obie strony. Udział tego komputera nie wchodzi do sum „wszystkie dyski”, „Do zrobienia” ani czyszczenia: te same
  pliki są już na zwykłym dysku. Ten sam plik widziany dwiema drogami poznaje `mark` z `files.digest` (czas zmiany, utworzenia i zapisu co do 100 ns oraz rozmiar): równy = nie duplikat, brak = „nie wiadomo”.
- **Ten sam plik**: numery rekordów w sieci nic nie znaczą (`record` i `seq` = 0). Zgadzać się muszą ścieżka, liczba plików, rozmiar i, dla pojedynczego pliku, `mtime` (do
  pełnej sekundy); ze `stamp` z `files.measure` także każda nazwa, rozmiar, data i atrybut w środku. Inaczej `zmienione` i nic się nie rusza.
- **Odmowy** jak w rozdz. 6 (`odmowa`): korzeń, kwarantanna, `System Volume Information`, `$Recycle.Bin`, kosze i migawki serwera (`#recycle`, `#snapshot`, `@eaDir`,
  `.snapshot`), repozytorium, „nie ruszać”, znaki programów synchronizujących, a gdy udział jest dyskiem z Windowsem: także jego foldery z rozdz. 6. Dowiązań się nie otwiera.
  Brak prawa na serwerze: `odmowa` ze zdaniem, że serwer na to nie pozwala (zgoda Windowsa na tym komputerze nic tu nie da).
- **Trwałe usuwanie**: serwer Windows poznajemy po odpowiedzi na pytanie o statystyki systemu plików (NTFS, exFAT, FAT32 i ReFS odpowiadają, Samba nie). Na innym serwerze folder dostaje najpierw na chwilę nazwę z końcówką `~<8 znaków>`; „Przywróć” ją zdejmuje.
  Co się nie da tak nazwać, zostaje, a wynik to mówi. Rzecz z drugą nazwą tego samego folderu obok to odmowa. Wpis, który leży gdzie indziej, niż mówi serwer, nie jest ani przywracany, ani sprzątany.
- **Cisza**: każde pytanie do udziału ma termin; dysk, który nie odpowiada, to zdanie w `gaps`, a nie zawieszone okno. Zerwane połączenie w połowie: wynik mówi, co się stało, albo „nie wiadomo”.

| Polecenie | Kto | Odpowiedź |
| --- | --- | --- |
| `net.put {items, reason, keep}` | agent | `results: PutResult[]`, `id` = `siec-<guid>` |
| `net.list {offset}` | agent | `items`, `total`, `version`, `gaps` jak `q.list` i `gapsOf: {share, text, others?}[]` (`others` = cudze rzeczy: nie przeszkadzają domknąć usuwania); pyta wszystkie podłączone dyski sieciowe naraz |
| `net.restore {ids, expect?}` | agent | `results: RestoreResult[]`; `expect` = ścieżki z pytania w tej samej kolejności (`null` = bez sprawdzania), inny cel w `meta.json` = `zmienione` i nic się nie rusza; brakujące foldery powstają na nowo, zajęta nazwa → `nazwa (przywrócone).ext` i `renamed` |
| `net.weigh {ids}` | agent | `NetWeighed`: ile zniknie teraz, `proof` i `note` (serwer ma własny Kosz, więc miejsce może się nie zwolnić); okno mówi to przed zgodą |
| `net.ticket {count, files, bytes, paths, morePaths?, proof}` | usługa | `ticketId`, `summary`; `admin.run` pokazuje okno zgody (D24), `rs-admin.exe` niczego nie usuwa, tylko zapisuje podpisaną zgodę |
| `net.purge {ticketId, ids}` | agent | `NetPurged`. Waży jeszcze raz; agent sam pyta usługę `net.consent {ticketId, proof}` (zgoda jednorazowa, ważna 10 minut) i dopiero wtedy usuwa, wyłącznie wewnątrz `<guid>`. Też z `note` (usunięte z zastrzeżeniem = `ok` i `note`); kod `uwaga` = jeszcze nic nie usunięto |
| `files.measure` | agent | przyjmuje też ścieżki sieciowe: `record` i `seq` = 0, `note`, gdy nie wiadomo, czy są tu skróty serwera; reszta bez zmian |

- **Dziennik** rzeczy sieciowych prowadzi okno (`net-journal.json` w folderze danych) i łączy z `journal.list` po czasie. „Cofnij” i „Usuń trwale” działają tak samo. Zamiar jest zapisany przed `net.put` (`net-moves.json`). Rzecz bez wpisu
  i zamiaru ma `QuarantineItem.foreign`: przeniósł ją inny komputer albo ktoś inny i „Przywróć” pyta osobno, z pełną ścieżką. `JournalEntry.mayStay` = pliki mogą leżeć w Koszu serwera.
- **Przenoszenie**: `move.check` i `move.start` przyjmują dysk sieciowy jako źródło i jako cel (cel także `\\serwer\folder`). Porównanie bajt po bajcie zostaje. Czego serwer nie przyjmie
  (uprawnienia, strumienie, daty), mówi `move.check` przed kopiowaniem, a treść ze strumienia, która by zginęła, to odmowa. Folder z serwera ma też uprzedzenie o dacie ostatniego otwarcia. Gdy serwer milknie, odpowiedź przychodzi po limicie, a przy nadawaniu nazwy mówi „nie wiadomo” i podaje obie nazwy. Oryginał z dysku sieciowego idzie do `net.put` z tamtym `stamp`.
- **Reszta okna**: duplikaty, stare pliki, małe pliki, „co przybyło”, wykres zajętości, czyszczenie (miejsca `%DRIVE%`), „Do zrobienia” i „Odinstaluj” z dysku działają dla dysku sieciowego tak samo.
  Nie dotyczą go i ekran mówi dlaczego: Kosz (Windows go tam nie ma), zdrowie dysku, „Trzyma Windows”, „Tylko w chmurze” i próg 0,1%.
- **Odinstalowanie programu**: okno zapisuje `net-bins.json` (`share`, `letter`, `count`, `things`: do 8 `id`), a deinstalator i „Usuń pomocnika” mówią, że na tych dyskach coś leży.

### Ustawienia Windowsa z „Cofnij” (D54)
Typy: `src/shared/system.ts`. `Change.what`: `power`, `hibernation`, `wake`, `display`.
| Polecenie | Kto | Uwagi |
| --- | --- | --- |
| `system.settings` | agent | `SystemSettings` bez `gaps` zgadywania: czego nie da się odczytać, to `null` i zdanie. Tylko odczyt. Urządzenia budzące Windows bywa, że podaje dopiero po kilku sekundach: wtedy reszta przychodzi od razu, a `wakeReading` (numer pytania) mówi, że odczyt trwa; okno pyta z tym numerem dalej (`slow.system(wakeReading?)`), a „nie wiadomo” jest dopiero po błędzie albo minucie ciszy |
| `system.set {what: 'plan', plan}` · `{what: 'mode', mode, source}` · `{what: 'hibernation', on}` · `{what: 'wake', device, on: false}` | usługa | `change`. Wartość sprzed zmiany usługa czyta sama i zapisuje w dzienniku przed zmianą; urządzenie i plan muszą być na liście, którą usługa właśnie odczytała. Bez okna zgody (D24 dotyczy usuwania i usług). `change.undo` jak zawsze: zmienione gdzie indziej = `zmienione` |
| `display.try {display, hz}` | agent | `RefreshTrial`: najpierw sprawdzenie bez zmiany, potem zmiana bez zapisu; po 15 s bez `display.keep` agent sam przywraca poprzednie, także po zamknięciu okna |
| `display.keep` · `display.drop` | agent | zapisuje na stałe → `before`, `after` · przywraca od razu; odmowa `blad` = obraz jeszcze nie wrócił i agent ponawia, `zmienione` = zmienił go ktoś inny, `brak` = monitora nie widać. W trakcie ponawiania `display.try` → `zajete` |
| `display.set {display, hz, from}` | agent | „Cofnij”: tylko gdy teraz jest `from`, inaczej `zmienione`; też z próbą 15 s |

`mode` ma też `source` (prąd albo bateria) i `other` (wartość drugiego źródła), `WakeDevice` ma `model`, `system.settings` przyjmuje `only: 'displays'`, a „Cofnij” monitora oddaje `trial`. `source` w zmianie trybu (`prad`, `bateria`; `null` = prąd) inne niż teraz = `zmienione`. `displays[].device`
i `hibernation.file` (`pelny`, `maly`, `null`) mówią, którego monitora i jakiego pliku dotyczy zdanie. Druga zmiana tej samej rzeczy przejmuje stan sprzed pierwszej, więc obowiązuje najwyżej jedna. Plan, tryb i monitor działają od razu i nie mają pomiaru „przed”.

Hibernacja wyłączona usuwa `hiberfil.sys` i szybkie uruchamianie; pytanie mówi to przed zmianą i podaje rozmiar pliku. „Cofnij” przywraca też poprzedni rodzaj pliku. Gdy przerwie się w połowie, start usługi kończy je
tylko wtedy, gdy stan jest dokładnie taki, jaki zostawił ostatni krok (`left` w części wpisu); inaczej wpis czeka na człowieka. Zmiany monitora należą do sesji
użytkownika, więc ich dziennik (`display-changes.json`, `id` = `ekran-<guid>`) prowadzi okno i łączy z `changes.list`. `Listed.displayGaps` = braki, które dotyczą tylko tego dziennika. `reading: true` przy zmianie = stan urządzenia jeszcze się czyta; wtedy `Listed.wakeReading` to numer pytania usługi (inny niż w `system.settings`), z którym okno pyta dalej (`changes.list {wakeReading?}`). Jedno konto ma naraz najwyżej 4 zmiany w toku (`service.set`, `service.stop`, `system.set`, `change.undo`), piąta dostaje `zajete`.

### Pomiar następnego startu (D51)
Typy: `src/shared/bootRun.ts`. Usługa: `bootrun.arm`, `bootrun.disarm`, `bootrun.state` → `armed`, `armedAt`, `running`, `left` (zadanie, którego Windows nie oddał), `trouble`; agent kończy przez `bootrun.done {run, outcome}`. `arm` tworzy w `\RegulatedSpace\` jedno zadanie przy najbliższym
logowaniu **tego konta**, bez podniesienia, które uruchamia `rs-agent.exe` z folderu pomocnika w trybie pomiaru. Pomiar trwa do spokoju (procesor i dyski poniżej 10% przez 30 s), najdłużej 5 minut, i zapisuje
wynik w folderze danych użytkownika. Potem zadanie znika: usuwa je usługa po sygnale agenta, a gdy sygnału nie było, przy swoim najbliższym starcie; ma też datę końca. Jedno uzbrojenie = najwyżej jeden pomiar.
W wyniku `at`, `startedAt` i `firstMs` mogą być `null`; kolejność wyznacza `savedAt`.
Kody instalatora 28, 29 i 45: pomocnik odinstalowany, ale zadanie zostało (44: pliki zostały, a zmian nie da się policzyć); deinstalator programu czyta to z `HKLM\SOFTWARE\RegulatedSpace`, wartość `TaskLeft`. Bez okna i bez dźwięku; ≤ 2% procesora. Nic nie zostaje w tle.

### Klatki gry (D55)
`PresentMon-<wersja>-x64.exe` (GameTechDev, MIT) leży obok usługi, w folderze, do którego pisze tylko administrator; budowanie pobiera go i sprawdza SHA-256, instalator pomocnika i usługa sprawdzają ją jeszcze raz przed
każdym uruchomieniem. Usługa: `frames.start` → `frames.take {from}` → `rows` (`[takty licznika QPC, pid, ms od poprzedniej, ms na ekranie, miejsce rysowania]`, −2 = nie wiadomo, czy trafiła na ekran), `next`, `more`, `lost: [[od, do]]` w taktach (zgubione dane), `ended`, a przy nim `why` · `frames.stop`. Agent: `rec.start {frames}`, zdarzenie
`rec.frames {on, why}`; `SavedRecording.stutters` = liczba zacięć, `null` = nie wiadomo (końca klatek nie widać). Uruchamia go tylko w trakcie nagrywania, na koncie `LocalService`, bez okna, w jednym zadaniu
systemowym, które kończy się razem z usługą; po 10 własnych spojrzeniach bez `frames.take` (sen się nie liczy) kończy go sama i zamyka sesję śledzenia. Agent zostawia tylko klatki programu na wierzchu i dopisuje je do nagrania (`Recording.frames`: też `front` = kto był na wierzchu, `until` = do kiedy klatki przyszły, `unmeasured` i `lost` w ms).
Brak albo podmiana PresentMona: `helper.status` = `ready` z `detail`, okno daje „Zainstaluj ponownie”. Bez niego
nagranie działa jak dotąd, a `why` mówi, dlaczego klatek nie ma. Nic nie jest wstrzykiwane do gry ani rysowane nad nią.

### Kolejka odinstalowania i wielkość interfejsu (D52, D53)
`programs.uninstallMany(ids)`: deinstalatory po kolei, każdy zwykłą drogą `programs.uninstall`; błąd albo rezygnacja przy jednym nie zatrzymuje reszty. `stopQueue` zostawia to, co już działa, człowiekowi i pomija resztę.
Kolejkę prowadzi proces główny, więc przeżywa zmianę ekranu, a zamknięcie programu ostrzega. Działa jeden deinstalator naraz, także razem ze zwykłym „Odinstaluj”. Gdy nie doczekał się końca albo zginął
agent, reszta jest pominięta z powodem. Gry z bibliotek idą na końcu i po jednej: kolejka czeka, aż gra zniknie z listy, albo na `skipInQueue` („Dalej”). RegulatedSpace nie wchodzi do kolejki. Wynik zostaje do
następnej kolejki (`queue()` oddaje też ostatni). `programs.uninstall` agenta przyjmuje `waitMs` (najwyżej godzina, bez czasu snu) i oddaje `waited`; `HelperReply.lost` = odpowiedź wytworzyło okno, bo agent nie
odpowiedział, a „Programy” oddają wtedy kod `agent`. `QueueRow` ma `source`, `inLibrary` i `code: 'agent'`. `Settings.zoom`: 0,8–2 (`ZOOMS`), Ctrl+Plus, Ctrl+Minus, Ctrl+0 i wybór w Ustawieniach.
