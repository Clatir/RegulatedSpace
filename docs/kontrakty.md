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
(znacznik chmury `0x9000?01A`) · 512 RECALL (treści nie ma na dysku: OFFLINE 0x1000 albo RECALL_ON_DATA_ACCESS 0x400000;
RECALL_ON_OPEN 0x40000 tylko przy `source = "walk"`, bo w rekordzie MFT ten sam bit znaczy „ma atrybut rozszerzony”) · 1024 LINK (dodatkowa nazwa) · 2048 MULTI (główny węzeł pliku z wieloma nazwami) · 4096 STREAMS (ma nazwany strumień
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
Dwa pola dopisuje ten, kto odpowiada zamiast wykonawcy: `lost: true` = nikt nie odpowiedział, praca może trwać; `sent: false` = polecenie na pewno nie
dotarło do wykonawcy (usługa nie wstała albo nie była gotowa na czas, folder pomocnika niegodny zaufania, agent nie ruszył), więc nic się nie zmieniło.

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
- Historia: `<dane programu>\scans\<id>.rss.zst` (zstd z sumą kontrolną; do 1.1.5 `.rss.gz`, czytane dalej) i `<id>.json` (podsumowanie). Do 8 skanów każdego dysku: 4 ostatnie i starsze, wśród nich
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
- **Grupa** (1.3.0, D60, T750): co najmniej 10 zwykłych plików z jedną nazwą z jednego `q.put` na jednym dysku trafia razem do
  `<28 losowych>0000\`, najwyżej 1000: folder `item` z rzeczami pod numerami `0000`…, `meta.json` z `version: 2` (wspólny opis, zapisany raz, nigdy
  nie zmieniany), jego druga kopia `meta.kopia.json` i `stan.jsonl` (tylko dopisywany, 4096 bajtów zajętych z góry). `id` rzeczy = te 28 znaków i numer rzeczy
  plus 1 (cztery cyfry szesnastkowe). Wszystko inne (pojedyncza rzecz, mniej niż 10 plików, folder, plik z kilkoma nazwami) ma wpis z `version: 1`. Oba
  formaty leżą obok siebie i żaden nie jest przerabiany. Wersja do 1.2.0 grupy nie rusza: mówi, że jej opis jest nieczytelny, i nie daje się odinstalować.
  Opis, którego nie da się odczytać albo który nie zgadza się z pieczęcią, zastępuje druga kopia pod tym samym warunkiem (T763).
- **Stan rzeczy w grupie** wynika z dysku: jest w `item` = w kwarantannie. Nie ma jej: ostatni wiersz `stan.jsonl` mówi, czy wróciła (`powrot`, z nazwą
  docelową), czy została usunięta (`usuwanie`, a w `was` pliki i bajty tej, która jest inna niż w opisie, T765), a `koniec`, że dziennik już to wie. Bez wiersza, znacznika i wpisu w dzienniku = nigdy nie przyszła; bez
  wiersza, ale ze znacznikiem albo wpisem = „nie wiadomo”. Wiersz: `\n`, 16 znaków SHA-256 treści, spacja, treść, `\n`; urwany nic nie znaczy.
- **Kolejność w grupie**: opis i kopia na dysku → zmiany nazw (jeden wątek) → porównanie → pieczęć na dysku → dziennik na dysku. Wiersz `powrot` i
  `usuwanie` jest na dysku przed pierwszą zmianą, której dotyczy. Po zaniku prądu w połowie może być cała grupa, ale każda rzecz jest cała, w jednym
  z dwóch miejsc i opisana. Rzeczy, których klient sam nie mógłby wstawić z powrotem, idą w grupie po osiem (T754).
- **Prawa klienta**: `q.put {items}` przenosi tylko to, co klient sam mógłby zabrać: `DELETE` na rzeczy albo `FILE_DELETE_CHILD` na
  folderze nad nią, sprawdzone jego żetonem na otwartych uchwytach, przed zajęciem i po nim. Inaczej kod `uprawnienia` i nic się nie rusza.
  W grupie prawa pliku rozpoznaje numer z tablicy plików; prawa o nieznanym numerze są sprawdzane żetonem klienta, zanim plik zostanie zajęty. Po
  zajęciu są sprawdzane na uchwycie każdej rzeczy.
- **Zgoda na rzecz administratora**: `q.allow` → `admin.run` → `q.put {ticketId}`. `rs-admin.exe` niczego nie przenosi, zapisuje tylko
  `tickets\<id>.allowed`: treść biletu podpisana kluczem pomocnika (rodzaj „zgoda”, T523). Przenosi usługa, tymi samymi regułami, dla tego samego konta.
- **Prawo do miejsca, w które rzecz wraca**: opis wpisu mówi tylko, skąd rzecz pochodzi, i niczego nie dowodzi, bo mógł być przez chwilę
  otwarty dla innych. `q.restore {ids}` przywraca więc tylko tam, gdzie klient sam mógłby rzecz wstawić (jego żeton: dodanie pliku albo
  folderu; brakujący folder powstaje jako folder tego konta, z prawami dziedziczonymi). Inaczej kod `uprawnienia` i droga: `q.allowBack` →
  `admin.run` → `q.restore {ticketId}`. Zgoda jest związana z pełną ścieżką docelową, a rzecz musi zgadzać się z pieczęcią. Na czas porównania i zmiany nazwy plik nie może być otwarty przez nikogo innego.
- **Pieczęć**: `ProgramData\RegulatedSpace\seals\<id>.json`, podpisana (rodzaj „pieczęć”): `id`, `meta` (skrót `meta.json`), `log` (numer
  dziennika zmian dysku), `stamp` (rzecz po przeniesieniu). Ma ją każda rzecz z dysku z dziennikiem. Przed przeniesieniem powstaje wstępna,
  bez `log` i `stamp`; gdy taka zostanie, przeniesienie zostało przerwane albo ktoś dosięgnął rzeczy. Usługa nie rusza, gdy do `seals`
  może pisać ktoś poza administratorem. Grupa ma jedną pieczęć `<28 losowych>0000.json` z osobno podpisanymi wierszami: wstępny (`id`, `meta`, `log`),
  potem `from` i `stamps` ze znacznikiem każdej rzeczy. Rzecz bez znacznika ma pieczęć wstępną. Znacznik sprawdza się dla każdej rzeczy osobno.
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
- **Skrócenie dziennika** (16 MB) zapisuje chwilę, sprzed której brakujących wierszy „przeniesiono” porządek już nie uzupełnia: inaczej przy bardzo dużej
  kwarantannie dziennik byłby skracany i uzupełniany w kółko (T764).
- **Dziennik bez zapisu** (pełny dysk): lista, przywracanie i usuwanie działają, wpisy dochodzą później.
- **Przeniesienie**: ścieżka → uchwyt przez `PathGuard` → zgodność z oczekiwanym stanem → `meta.json` na dysku (flush) → zmiana nazwy
  względem uchwytu folderu docelowego. Tylko w obrębie dysku, bez kopiowania. Stan wynika z tego, co jest na dysku: `item` istnieje =
  w kwarantannie; `meta.json` bez `item` = przeniesienie nie doszło do skutku i sam wpis jest sprzątany. W grupie folder rzeczy jest sprawdzany raz na
  polecenie i trzymany otwarty do końca, a rzecz otwierana względem niego.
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
| `q.list` | `offset`, `since?` | `items: QuarantineItem[]` ze wszystkich dysków (tyle, ile mieści odpowiedź), `total`, `version`, `gaps`. `partial: true`: to, co zostało po przerwanym usuwaniu; `shared: true`: pliki z innymi nazwami. Takie rzeczy są liczone na nowo przy każdej liście |
| `q.restore` | `ids` (≤ 2000) | `results: {id, path?, code?, error?}[]`, `path` = gdzie naprawdę leży. Kod `uprawnienia`: potrzebna zgoda |
| `q.allowBack` | `ids` (≤ 2000) | `ticketId`, `ids` (całe foldery, o ile odpowiedź je zmieści; reszta w następnej zgodzie), `summary`, `files`, `bytes`. Pierwsza przeszkoda odmawia całości; niezgodna pieczęć: `odmowa` |
| `q.restore` | `ticketId` | `results` w kolejności `ids` z `q.allowBack`. Zgoda jest jednorazowa, ważna 10 minut i zużyta przed pracą. Niezgodna pieczęć także po zgodzie: `odmowa`; nazwa zajęta po zgodzie: `zmienione` |
| `q.ticket` | `ids` (≤ 20 000 w części, 200 000 w bilecie), `more?`, `draft?` | `ticketId`, `files`, `bytes`, `paths` (do pokazania przed zgodą) i `morePaths` (ile się nie zmieściło), `summary` (opis zapisany w bilecie; okno podaje go w `admin.run` bez zmian), `left: {id, path?, code?, error?}[]`: czego bilet nie obejmie i dlaczego. Każda taka rzecz ma `id`; powody i `paths` dzielą się miejscem w jednej linii protokołu, więc przy tysiącach rzeczy części z nich może nie być. Gdy nie zostało nic, odmową jest pierwszy z tych powodów. Z `more: true` to tylko część: zamiast biletu wraca `draft`, który podaje następna; `files` i `bytes` są narastające. Obcy albo stary `draft`: `zmienione` |
| `q.purging` | `ticketId` | Jak daleko jest `rs-admin` z tym biletem: `state` = `zgoda` (jeszcze nie pracuje albo już nie), `kolejka` (czeka na blokadę), `sprawdzanie`, `usuwanie`, a przy nich `things`, `ofThings`, `files`, `ofFiles`. Po końcu `state: "koniec"`, `gone`, `files`, `bytes`, `left: {id, path, error}[]`, `moreLeft?`. Bez blokady; tylko dla konta, które prosiło o bilet |
| `q.purgeStop` | `ticketId` | `stopping: boolean`. To, czego `rs-admin` jeszcze nie ruszył, zostaje |
| `journal.list` | `offset`, `limit` (≤ 2000) | `entries: JournalEntry[]`, `total`. Wpis `usuniecie` ma `movedAt`: kiedy rzecz trafiła do kwarantanny. `files` i `bytes` mówią, co naprawdę zniknęło albo wróciło; `stayed`, `away` i `czyszczenie`: niżej |

**Dziennik mówi, co się stało, a nie co było zamówione** (1.1.5):
- Trwałe usunięcie przerwane w połowie: `ok: false`, `files` i `bytes` = ile zniknęło, `stayed: {files, bytes}` = ile zostało w kwarantannie. Gdy zginął sam
  `rs-admin`, taki wpis dopisuje porządek po przerwanej operacji, raz. Nie da się policzyć: liczby 0 i `stayed: null`, czyli „nie wiadomo”. `stayed: null` przy
  `ok: true` = wróciła reszta, której nie dało się policzyć. `names` (przy policzonych 0 i 0) = tyle nazw plików zniknęło; czy pliki
  mają jeszcze inne, nie wiadomo, więc miejsce to „nie wiadomo”.
- `unsized: true` = `files` i `bytes` to nie policzone zero, tylko brak liczby: okno pisze „nie wiadomo” (rzecz z dysku sieciowego, której rozmiaru nikt nie znał).
- `item` = numer rzeczy przy `przeniesienie`, `przywrocenie` i `usuniecie` (bez rzeczy innego konta), żeby okno nie dopasowywało wpisów po ścieżce.
- Następne usunięcie reszty i przywrócenie reszty mają liczby tej reszty, więc suma wpisów zgadza się z tym, co było na dysku.
- `away: true` przy `przeniesienie`: rzecz nie wróciła i nie zniknęła według dziennika, a na podłączonych dyskach jej nie ma. „Da się cofnąć?” = „nie wiadomo”.
  `q.restore`, `q.allowBack` i `q.ticket` mówią wtedy, że leży na dysku, który nie jest podłączony; „nie ma w kwarantannie” tylko o rzeczy, której koniec jest znany.
- `czyszczenie` (Kosz, `windows-old`, `component-cleanup`): dopisuje `rs-admin` po pracy Windowsa, także nieudanej (`ok: false`). Tylko gdy narzędzie Windowsa
  naprawdę ruszyło. Brak liczby (także przy `trwa`) to `bytes: 0` i `unsized: true`, a policzone 0 to samo 0. `path: null`, `summary` = co i na których
  dyskach, `bytes` = ta sama liczba co `clean.result.freed`, brak = `bytes: 0` i „nie wiadomo”. `files: 0`, `undo: null`. Praca, która trwa dalej (`trwa`), ma `ok: true`, `bytes: 0` i w `summary` „Windows jeszcze pracował”.

**Partia bez odpowiedzi** (połączenie urwane, usługa padła): okno czyta `q.list`, a przy przywracaniu też `journal.list`, i mówi, co się naprawdę stało z każdą rzeczą tej
partii: leży w kwarantannie = przeniesiona, z `id`; nie ma jej tam = została. Listy nie da się odczytać: kod `nie-wiadomo` i zdanie. Ten sam kod daje agent
(`net.put`, `net.restore`), gdy serwer zamilkł w trakcie zmiany nazwy. Takiej rzeczy okno nie liczy ani jako przeniesionej, ani jako pozostawionej. Nic nie jest wysyłane drugi raz (T538).
Czekanie na pomocnika: jeden limit 2 minut na całą operację, „Przerwij” kończy je od razu. Przed listą idzie polecenie z nieistniejącym numerem (`q.allowBack`, w sieci `net.weigh`),
które czeka na koniec cudzej pracy. Rzecz znana tylko z listy ma `id` (dla „Cofnij”), ale nie idzie do trwałego usunięcia ani do `waiting`: zostaje w kwarantannie i jest nazwana osobno.
Odpowiedź z `sent: false` (agent albo okno: polecenie na pewno nie dotarło do tego, kto miał je wykonać) to zwykły błąd: nic się nie zmieniło, więc niczego się nie szuka.
Nieudane `erase` mają w `nowhere` rzeczy, o których nie ma dowodu, gdzie są, a w `unasked` te z nich, o których usunięcie nikt nie poprosił (nie mogły więc zniknąć).
„Cofnij” obejmuje wszystko, co w ten sposób znalazło się w kwarantannie.

**Dysk całkiem pełny**: gdy na opis rzeczy albo folder kwarantanny nie ma miejsca, kod `pelny` i zdanie, co zrobić (opróżnić Kosz tego dysku albo usunąć mały plik), nigdy goły kod Windowsa. Dotyczy dysków tego komputera; dysk sieciowy ma własne zdanie i kod `blad`.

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

**Kilka rzeczy naraz**: rzeczy z własnym wpisem `q.put`, `q.restore`, `q.ticket` i `rs-admin purge` od 8 rzeczy obsługują po osiem naraz, a grupę jeden
wątek (T753). Plik otwarty w innym programie od razu wypada z grupy i czeka po niej, osobno (T755). `results` zostaje w kolejności listy. Same i po kolei idą: plik z kilkoma nazwami, folder z ponad 1000 plików, rzecz leżąca w innej z tej listy, ta sama ścieżka drugi
raz, ścieżka dłuższa niż 500 znaków i powrót do folderu, którego nie ma. Kolejność zapisów jednej rzeczy się nie zmienia, z jednym
wyjątkiem: `rs-admin purge` usuwa wpisy (`meta.json` i znaki) dopiero, gdy wiersze dziennika o wszystkich rzeczach z biletu są na dysku.
Na zapis `purge.json` czeka tylko przy folderze (T617). `rs-admin purge` bierze folder z ponad 2000 plików sam, a jego pliki po osiem
naraz (T620). Na plik otwarty w innym programie `q.put` czeka do sekundy, a po pięciu takich w jednym poleceniu już tylko chwilę (T625).

**Strony `q.list`**: odpowiedź ma tyle pozycji, ile mieści się w jednej linii protokołu; `total` = ile jest ich razem. Kolejność jest stała: od
ostatnio przeniesionej, przy tej samej chwili po `id`. Kwarantannę czyta tylko pierwsza strona; następne są z tego samego odczytu, dopóki
nikt niczego nie zmienił i nie minęła minuta. Okno pyta dalej z `offset` = liczba już odebranych, aż ma `total`. `version` to skrót
całej listy, ten sam na każdej stronie: inny niż na pierwszej znaczy, że coś w międzyczasie przybyło, ubyło albo zmniejszyło się, więc
okno zaczyna od zera. Usługa trzyma listę w pamięci i przed każdym użyciem pyta dziennik zmian dysku, które wpisy ktokolwiek od tego czasu ruszył; tylko te
czyta od nowa (T758). Wszystko czyta po starcie, przy pierwszej stronie bez `since`, gdy dziennik zmian jest inny albo sięga za krótko, gdy dysk zniknął i wrócił
oraz po błędzie dysku. Na dysku bez dziennika zmian czyta grupy i wpisy za każdym razem. Operacja na rzeczy zawsze sprawdza ją na dysku.
Z `since` = `version` poprzedniej listy odpowiedź jest samą różnicą: `{version, since, changed: QuarantineItem[], gone: string[], total, gaps}`. Gdy usługa tej
wersji nie pamięta albo różnica się nie mieści: zwykła pierwsza strona, bez `since`. Zły `since` albo `since` z `offset` > 0: `argument`. Okno porównuje liczbę pozycji z
`total`; niezgodność = pełny odczyt. Dziennik zmian nie wie o tym, co zrobiono dyskowi z zewnątrz (naprawa, inny system), więc gdy ktoś otwiera ekran, a od pełnego
odczytu minęło 10 minut, okno pyta bez `since` (T766). Odświeżenie po własnej operacji tego nie robi, a w jej trakcie pełny odczyt czeka na pierwsze czytanie po niej. `gaps` = zdania o tym, czego nie dało się odczytać (wpis bez czytelnego opisu, zmienione uprawnienia, zablokowany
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
jedna operacja, druga dostaje `zajete`. Przenosi i przywraca partiami: zaczyna od 40 pozycji i zwiększa do 1000, dopóki partia trwa poniżej 2 s (na dysku sieciowym zawsze 40); `stop` działa między partiami, a w trakcie trwałego usuwania przez `q.purgeStop`; reszta dostaje kod `przerwane`. Przed zgodą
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
znika, więc usunięte jest zawsze to, na co była zgoda, albo mniej (T619). Bilet znika przed pierwszym usunięciem. Grupa ma w bilecie skrót opisu i znacznik każdej
rzeczy; inny skrót opisu = zostaje cała grupa. Wiersz `usuwanie` jest na dysku, zanim zniknie pierwsza rzecz. Obok niego leżą `tickets\<id>.progress`
(co 300 ms, tylko dopóki pracuje), `.stop` (życzenie końca) i `.result` (rzecz po rzeczy: `ok` albo `stayed`). Kody wyjścia: 50 nic się nie zgadza
(`zmienione`), 51 część została (`czesciowo`), 52 zajęte (`zajete`), 54 przerwane (`przerwane`).

Kody dodatkowe: `pelny` · `nie-wiadomo` (okno, sieć; usługa w `q.restore`, `q.allowBack`, `q.ticket`, gdy dziennik o rzeczy milczy albo nie daje się odczytać; `brak` tylko, gdy zna jej koniec) · `ostrzezenie` · `zmienione` · `uzywane` (otwarty w programie; `detail` = który, gdy wiadomo) · `uprawnienia` · `czesciowo`.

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
  wydawcy z innym zainstalowanym programem (także z `hidden`) odpada. W folderze wydawcy, którego nazwę nosi wiele programów (Google, Mozilla, Adobe; nigdy Microsoft),
  liczy się tylko folder nazwany jak program (D59). Folder przeglądarki ma `personal: 'przegladarka'`: okno mówi o hasłach, historii i zakładkach. Nic nie jest zaznaczone z góry. Przy `blind` nie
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

Osobny plik: `docs/kontrakty-siec.md` (dyski sieciowe, ustawienia z „Cofnij”, pomiar startu, klatki gry, kolejka odinstalowania).
