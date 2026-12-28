# Kontrakty

Wspólne formaty i protokoły. Zmienia je tylko sesja główna. Typy TypeScript: `src/shared/scanFormat.ts`, `src/shared/protocol.ts`,
`src/shared/api.ts`; gdy opis i typ się różnią, wygrywa ten dokument, a rozjazd zgłoś.

## 1. Bilans dysku (T7, T8)

```
zajęte według Windowsa = rozmiar − wolne (GetDiskFreeSpaceEx, kolumna „total free”)
zajęte według Windowsa = Σ alloc wszystkich węzłów + Σ kont + niewyjaśnione
```
- Skan jest **pełny**, gdy |niewyjaśnione| ≤ 0,1% zajętego (odczyt po skanie) i `skipped` jest puste albo dotyczy tylko dysku sieciowego.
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
| `mft` | Tablica plików | rekordy 0 i 1, wszystkie ich atrybuty |
| `logfile` | Dziennik NTFS | rekord 2 |
| `bitmap` | Mapa zajętości | rekord 6 |
| `badclusters` | Uszkodzone klastry | rekord 8, tylko prawdziwe fragmenty |
| `indexes` | Indeksy folderów | `$I30` wszystkich folderów, także korzenia i `$Extend` |
| `usn` | Dziennik zmian | `$Extend\$UsnJrnl` |
| `txf` | Transakcje NTFS | reszta poddrzewa `$Extend\$RmMetadata` |
| `deleted` | Usunięte, ale nadal otwarte | poddrzewo `$Extend\$Deleted` |
| `metadata` | Pozostałe metadane | rekordy 3, 4, 7, 9, 10 i 11–23, reszta `$Extend`, `$DATA` i inne atrybuty korzenia |
| `reserved` | Zarezerwowane przez Windows | wolne według mapy zajętości − wolne według Windowsa |

Konto z 0 B też jest na liście. Rekordy 0–15 i `$Extend` z poddrzewem nie są węzłami drzewa.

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
rekordzie albo zły fixup) · `busy` · `changed` (zniknął w trakcie) · `offline` (dysk sieciowy przestał odpowiadać) · `too-many`
(lista ucięta po 5000, `detail` = ile dalej).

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
- **Usługa**: start na żądanie; prawo startu i odczytu stanu ma konto, które zainstalowało (SID w `config.json`). Kończy się 60 s po
  rozłączeniu ostatniego klienta, gdy nic nie trwa. Ścieżka programu w cudzysłowie.
- **Potok** `\\.\pipe\RegulatedSpace.Helper`: pierwsza instancja z `FILE_FLAG_FIRST_PIPE_INSTANCE`, bez połączeń zdalnych, DACL: SYSTEM,
  Administratorzy, SID z `config.json`. Agent przed pierwszą linią sprawdza, że serwerem potoku jest proces usługi (PID z menedżera usług).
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
| `volumes` | – | `volumes: VolumeInfo[]` (wewnętrzne i sieciowe; bez USB, bez CD, bez woluminów bez litery) |
| `helper.status` | – | `state: 'missing' \| 'outdated' \| 'ready' \| 'error'`, `installed`, `bundled` (numery wersji), `detail` |
| `helper.install`, `helper.remove` | – | okno zgody (`runas` na `rs-setup.exe`), czeka na koniec; odrzucone → `zgoda` |
| `walk.start` | `path`, `out` | `scanId`; zdarzenia jak przy skanie; plik wyniku zapisuje sam agent pod `out` |
| `walk.cancel` | `scanId` | |
| `svc` | `call: {cmd, …}` | uruchamia usługę, gdy stoi, przekazuje polecenie i jej odpowiedź bez zmian; zdarzenia usługi też bez zmian |
| `admin.run` | `ticketId`, `summary` | uruchamia `rs-admin.exe` z oknem zgody, czeka, zwraca jego wynik |

**Usługa** (lista zamknięta; wszystko inne → `nieznane`):
| Polecenie | Argumenty | Odpowiedź i zdarzenia | Od |
| --- | --- | --- | --- |
| `hello` | – | `version`, `pid`, `test` | 0.1.0 |
| `scan.start` | `letter` (`"C"`) | `scanId`; `scan.progress {scanId, phase: 'mft' \| 'names' \| 'write', done, total}`, `scan.done {scanId, file}`, `scan.failed {scanId, code, error}`, `scan.cancelled {scanId}` | 0.1.0 |
| `scan.cancel`, `scan.release` | `scanId` | `release` usuwa plik wyniku z `scans` (tylko plik o nazwie nadanej przez usługę) | 0.1.0 |

Polecenia 0.2.0 i 0.3.0 dopisuje sesja główna w rozdziałach 5 i 6 przed ich falą.

`scan.start` przyjmuje tylko literę stałego, wewnętrznego dysku NTFS. Naraz trwa jeden skan. Usługa czyta wolumin tylko do odczytu.

## 4. Silnik wyniku i okno

- `src/scan` (bez Electrona i bez Node poza typami): `openScan(buffer)`, sumy, bilans, strona drzewa, mapa, największe pliki, rodzaje,
  chmura, porównanie dwóch skanów. Każda liczba na ekranie pochodzi stąd (RS-3).
- `src/main/scan`: wątek (`worker_threads`), w którym leżą wczytane skany, historia na dysku i rozmowa z agentem.
- Historia: `<dane programu>\scans\<id>.rss.gz` i `<id>.json` (podsumowanie). Zostaje 8 ostatnich skanów każdego dysku, w tym zawsze
  najnowszy sprzed co najmniej 7 dni.
- Okno dostaje tylko widoczne wiersze (`limit` ≤ 500).
- Każda funkcja procesu głównego ma własny moduł `register<Nazwa>(deps)`; `src/main/index.ts` tylko je łączy.
- „Nie ruszać” (`keep`) zapisuje się po pełnej ścieżce w ustawieniach i obejmuje całe poddrzewo. Takiej pozycji program nigdzie nie
  proponuje do usunięcia ani przeniesienia.

## 5. Co zamula (dopisane przed falą 3)

## 6. Kwarantanna i trwałe usuwanie (dopisane przed falą 3)
