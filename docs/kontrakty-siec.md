# Kontrakty, rozdział 10

Ciąg dalszy `docs/kontrakty.md` (te same zasady; zmienia tylko sesja główna). „docs/kontrakty.md 10” w kodzie znaczy ten plik.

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
odpowiedział, a „Programy” oddają wtedy kod `agent`. Przy `sent: false` kod to `nie-otwarty`: deinstalator nie ruszył i z programem nic się nie stało. `QueueRow` ma `source`, `inLibrary` i `code: 'agent'`. `Settings.zoom`: 0,8–2 (`ZOOMS`), Ctrl+Plus, Ctrl+Minus, Ctrl+0 i wybór w Ustawieniach.
