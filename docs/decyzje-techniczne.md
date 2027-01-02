# Decyzje techniczne (T)

Rozstrzygnięcia wykonawcze. Szukaj po numerze. Nowy zakres dla każdego wykonawcy przydziela sesja główna w `docs/postep.md`.

| Nr | Decyzja i powód |
| --- | --- |
| T1 | **Pomocnik to usługa Windowsa** (`RegulatedSpaceHelper`, konto LocalSystem, start na żądanie), nie zaplanowane zadanie. Zadanie z najwyższymi uprawnieniami działa na koncie użytkownika i dziedziczy jego zmienne środowiskowe (`COR_PROFILER`, `windir` w `HKCU\Environment`), więc zwykły program mógłby wstrzyknąć do niego kod. Usługa ich nie dziedziczy. Zamyka się sama 60 s po rozłączeniu ostatniego okna, więc nic nie działa w tle (D4). |
| T2 | **Gdy polecenie wyśle obcy program** działający na koncie użytkownika: może zeskanować dysk, przenieść plik do kwarantanny i go przywrócić, wyłączyć lub opóźnić autostart i zmienić usługę programu spoza listy chronionej. Może też zatrzymać usługę programu spoza listy chronionej. Wszystko to jest w dzienniku i da się cofnąć w programie; zatrzymanie tylko do chwili, gdy usługa ruszy sama albo Windows wystartuje od nowa, bo potem nie ma czego cofać. Nie może: usunąć na stałe, zmienić usługi Windowsa, dostać się do folderu Windowsa, plików rozruchowych, korzenia dysku ani plików pomocnika, podać komendy do uruchomienia, zapisać czegoś w miejscu, z którego plik nie pochodzi. Program z innego konta ani z sieci w ogóle się nie połączy. |
| T3 | **Cztery programy C#**: `rs-agent.exe` (zwykłe konto, proces potomny okna, linie JSON), `rs-service.exe` (usługa), `rs-admin.exe` (jedna operacja z oknem zgody), `rs-setup.exe` (instalacja, aktualizacja i odinstalowanie usługi; ma w środku dwa poprzednie). Okno programu nigdy nie rozmawia z usługą bezpośrednio. |
| T4 | **Bilet operacji**: trwałe usunięcie i zmianę usługi Windowsa usługa zapisuje jako bilet w folderze tylko dla administratora, a `rs-admin.exe` dostaje jego numer i opis (liczba plików, rozmiar). Opis w wierszu poleceń musi zgadzać się z biletem, więc szczegóły okna zgody mówią prawdę. Bilet jest jednorazowy i ważny 10 minut. |
| T5 | **Wersja pomocnika jest osobna** (`helper/version.json`: numer i suma źródeł). Zmiana źródeł bez podbicia numeru nie przechodzi `check-code`. Dzięki temu zwykła aktualizacja programu nie pyta o zgodę Windowsa. |
| T6 | **Wynik skanu** to jeden plik binarny z kolumnami (`docs/kontrakty.md`), zapisany przez usługę w `%ProgramData%\RegulatedSpace\scans`, tylko do odczytu dla użytkownika. Usługa nigdy nie pisze do folderu użytkownika. Program kopiuje plik do swojej historii, skompresowany. Sumy, drzewo, mapę, rodzaje i historię liczy czysty TypeScript w osobnym wątku, dzięki czemu testy działają na Linuksie. Wynik ma nazwy i rozmiary plików wszystkich kont, bez treści: inaczej suma nie zgadzałaby się z Windowsem. Czyta go konto, które zainstalowało pomocnika, więc także każdy program tego konta. |
| T7 | **Jedno równanie bilansu**: zajęte według Windowsa (rozmiar − wolne z `GetDiskFreeSpaceEx`, więc z miejscem zarezerwowanym) = pliki + wiersze specjalne + niewyjaśnione. Próg 0,1% dotyczy ostatniego składnika. |
| T8 | **Plik z wieloma nazwami liczy się przy jednej, głównej nazwie**: najpierw nazwa spoza `\Windows\WinSxS`, potem najkrótsza pełna ścieżka, potem kolejność znaków. Pozostałe nazwy mają 0 B i odsyłacz do głównej. WinSxS pokazuje więc tylko to, co naprawdę dokłada. |
| T9 | **Aktualizacja programu ścieżką FI**: pobrany instalator sprawdzony sumą SHA-256 startuje po zamknięciu okna. Bez strażnika i pomocnika instalacji z RD, bo program nie działa w tle (D4). |
| T10 | **`ci-wyniki`**: zrzuty, logi i małe syntetyczne obrazy z Windowsa trafiają na tę gałąź zwykłymi commitami, każde zadanie do swojego folderu. |
| T11 | **Testy na Windowsie w częściach**: każdy długi obszar ma kilka maszyn. Commit na gałęzi roboczej z wierszem „Testy-Windows: <słowa z nazwy testu>” uruchamia tylko te testy, a bieg nazywa się „SKRÓCONY”. PR i `main` zawsze uruchamiają wszystko. |
| T100 | Trzy tożsamości jak w RD (zwykła, `Dev`, `Test`), rozpoznawane po znaczniku instalatora `rs-installed`; `RS_USER_DATA` daje folder danych testu. |
| T101 | Wywołania z okna przechodzą jedną bramą (`src/main/ipc/handle.ts`): tylko główna ramka własnego okna, argumenty sprawdzone, najwyżej 500 wierszy naraz. |
| T102 | Z uszkodzonych ustawień zostają czytelne części, kopia idzie do `settings.uszkodzone.json`. Pliku, którego nie da się odczytać, program nie nadpisuje. |
| T103 | `RS_AGENT_PATH` (atrapa pomocnika) działa tylko w programie niezainstalowanym. |
| T104 | Rozmiary zaokrąglone, z jednym miejscem po przecinku poniżej 100; dokładna liczba bajtów w dymku. Eksplorator ucina do trzech cyfr, więc ostatnia cyfra może się różnić, bajty nigdy. |
| T105 | Pasek przewijania listy dłuższej niż 10 mln px jest skalowany. |
| T106 | Najmniejsze okno 960×640. |
| T107 | Historia skanów: 4 ostatnie zostają zawsze, starsze (do 8) są rozrzedzane tam, gdzie leżą najgęściej, więc „co urosło w tym tygodniu” zawsze znajdzie skan sprzed około tygodnia. |
| T108 | Porównanie skanów idzie po ścieżkach. Wiersze zmian sumują się do zmiany plików, a z kontami do zmiany liczby Windowsa; drobne zmiany folderu mają wspólny wiersz „reszta”. |
| T109 | Rodzaj pliku: najpierw miejsce (Windows, gry, programy, kod), potem rozszerzenie. Każdy bajt należy do dokładnie jednego rodzaju. Dysk maszyny wirtualnej jest „maszyną” wszędzie poza Windowsem i Koszem; bajty samego folderu mają rodzaj jego zawartości, gdy jest jeden. |
| T110 | **Skan przez foldery** (dyski sieciowe i wewnętrzne inne niż NTFS) działa w agencie, bo proces z podniesionymi prawami nie widzi liter sieciowych. Pyta tylko o listy folderów, więc nie otwiera plików. Numerowi pliku wierzy tylko na NTFS i tylko przy zgodnym rozmiarze. Trzy odpowiedzi „dysk zniknął” z rzędu kończą skan jednym wpisem o pominiętych folderach. |
| T111 | **Źródło kategorii „bezpieczne”** to strona producenta programu albo Microsoftu. Wpis na forum, także forum producenta, nie wystarcza: raporty o błędach, zrzuty pamięci, dzienniki CBS, Discord, Steam, Opera i Brave są „do przejrzenia”. |
| T112 | Kategorie ciasteczek i historii nie obejmują zapisanych haseł ani historii Firefoksa (leży w jednym pliku z zakładkami). |
| T113 | Pobrane pliki aktualizacji Windowsa są „do przejrzenia”, choć Microsoft opisuje ich usuwanie, bo opis dotyczy naprawy przy zatrzymanej usłudze. |
| T114 | Dodatki przeglądarek czyta proces główny okna, nie agent: to zwykłe pliki JSON na koncie użytkownika, a test działa na każdym systemie. |
| T115 | Konto „zarezerwowane” bierze liczbę od Windowsa, a nie różnicę odczytów: różnica wchłaniała zmiany w trakcie skanu i „niewyjaśnione” zawsze wychodziło 0. |
| T116 | Temperatura procesora ma „brak danych”: układu danych Argus Monitora nie potwierdza żadne publiczne źródło producenta, a własnego sterownika nie ma. |
| T117 | Usługi, które Windows kopiuje dla każdego zalogowania (`cbdhsvc_d3a22`), są na liście raz, pod nazwą oryginału. |
| T118 | „Przed” mierzy się tuż po kliknięciu, bo zmiana działa od następnego startu; „po” najwcześniej 10 minut po starcie Windowsa, w spokojnej chwili. |
| T119 | Skrót nagrywania nie może mieć samego Ctrl+Alt z literą (to AltGr) ani jednego klawisza; potwierdza go dźwięk, bo nic nie rysujemy nad grą. |
| T120 | Przeniesienie do kwarantanny sprawdza numer i sekwencję rekordu ze skanu, nie samą ścieżkę. |
| T121 | Ślady używania programów: Prefetch, BAM, UserAssist i launchery gier. SRUM pominięty: baza ESE wymaga dużego parsera, a dodaje mało. |
| T122 | Deinstalator uruchamia agent z wpisu, który sam odczytał, na zwykłym koncie. Kod uruchamiania programów jest tylko w agencie. |
| T123 | Pozostałości po programie wskazuje tylko pełna zgodność nazwy folderu; nazwa wspólna dla wielu programów nie wystarcza. |
| T124 | Nieczytelne ustawienia wyłączają sieć do kliknięcia, a lista „nie ruszać” jest wtedy nieznana albo niepełna i program to mówi. |
| T125 | Pobrana wersja, której nie ma już na stronie wydań, znika z komputera i nie da się jej zainstalować. |
| T126 | Odpowiedź silnika o miejscu z innego skanu niż pokazywany jest odrzucana; po błędzie odczytu zostaje to, co było wiadomo. |
| T127 | Na czas podmiany plików i usuwania start usługi jest wyłączony: program, który ją w kółko uruchamia, nie zablokuje aktualizacji. |
| T128 | Nieudana instalacja pomocnika przywraca pliki, właściciela i prawa. Gdy się nie da, pomocnika nie ma wcale (kod 23), zamiast zepsutego. |
| T129 | Dyski wewnętrzne są pytane równolegle z limitem 20 s; milczący trafia na listę „nie odpowiada” i nie ukrywa pozostałych. |
| T130 | Agent rozmawia z potokiem dopiero, gdy PID serwera jest procesem usługi, a właścicielem potoku jest SYSTEM. |
| T131 | Klient nie ma prawa tworzyć instancji potoku; dostęp mają SYSTEM, administratorzy i konto właściciela, bez sieci. |
| T132 | Najwyżej 8 połączeń; nowe wypiera najdłużej milczące, ale nie to, które czeka na skan. |
| T133 | Ścieżki pomocnika pochodzą z rejestru systemu i API, nigdy ze zmiennych środowiskowych. |
| T134 | Usługa ma tylko prawa, których wymagają jej polecenia; każde następne dochodzi razem z poleceniem. |
| T135 | Setup zmienia nazwę zastanego cudzego folderu na `<nazwa>.obcy-…` i nie kasuje jego zawartości. |
| T136 | Nowa wersja pomocnika musi wystartować i podać swój numer, inaczej wracają poprzednie pliki. |
| T137 | Straż ścieżek oddaje uchwyt; dalsze operacje używają uchwytu, nigdy tekstu ścieżki. |
| T138 | Plik z drugą nazwą w chronionym miejscu jest chroniony, tak samo foldery nadrzędne (`ProgramData`, `Program Files`). |
| T139 | Bilet: właściciel SYSTEM, ta sama wersja, usuwany przed sprawdzeniem, ważny 10 minut, opis identyczny z oknem zgody. |
| T140 | Agent nie prosi o zgodę, gdy konto ma zmienne `COR_*`, `COMPLUS_*` lub podobne: wstrzykują obcy kod do programów .NET. Windows składa zmienne programu dopiero po zgodzie, więc wpisana w trakcie też do niego trafia. Druga kontrola (T512) to ostrzeżenie, nie zamknięcie drogi: obcy kod ładuje się przed pierwszą linią. Dotyczy to każdego programu .NET uruchamianego ze zgodą. |
| T141 | Pomocnik należy do konta z sesji Windowsa; instalacja z innego konta go przejmuje. |
| T142 | Usługa trzyma najwyżej 4 wyniki skanów i czyści je przy starcie i końcu. |
| T143 | Dysk to numer seryjny i ścieżka. Sklonowany dysk ma ten sam numer, a nie może mieć cudzych wyników. Po zmianie litery historia zaczyna się od nowa. |
| T144 | Wynik, którego nie da się zapisać (pełny dysk), jest pokazany z pamięci z powodem; po oddaniu pliku pomocnika program próbuje zapisać go jeszcze raz. |
| T145 | Folder nieodczytany w jednym z porównywanych skanów ma stan „nie wiadomo”, a nie „usunięte” albo „nowe”. |
| T146 | Magistrala SD albo MMC oznacza dysk zewnętrzny tylko przy wyjmowanym nośniku: wlutowana pamięć eMMC jest dyskiem komputera. |
| T147 | „Co trwa” mówi każda część sama (`busy()` w `features.ts`). Zamknięcie okna pyta, aktualizacja odmawia; przy zamykaniu Windowsa nic nie pyta. |
| T148 | Zapisany skan, którego opisu nie da się odczytać, jest pokazany z rozmiarem i znika po pytaniu. Plik zajęty przez inny program to nie uszkodzenie: tu jest tylko „Spróbuj ponownie”. |
| T149 | Błędy systemu tłumaczy jedno miejsce (`shared/systemErrors.ts`); surowe zdanie zostaje w logu. |
| T150 | Odmowa `ok:false` trafia do logu z kodem, a ścieżki są w nim zastąpione słowem [ścieżka]. |
| T151 | Komunikat z błędem albo z „Cofnij” nie jest wypychany przez inne; ten sam tekst nie powtarza się. |
| T152 | Sumy, porównanie skanów, przerzedzanie historii i zapis rozmiarów mają testy własności (`tests/unit/wlasnosci`). W fast-check 5 `fc.assert` wymaga `await`. |
| T153 | Mały plik programu (`jsonFile.ts`), który trzyma inny program, nie jest brany za pusty; uszkodzony zostaje obok jako `.uszkodzone`. |
| T154 | Sen komputera zaczyna pierścień nagrania od nowa: Windows liczy czas bez snu (`QueryUnbiasedInterruptTime`). |
| T155 | Widok, kolejność i filtry pamięta magazyn okna (`localStorage`), nigdy ścieżek, wyszukiwania ani wyników. |
| T156 | „Co nowego” czyta `CHANGELOG.md` wbudowany w program, nie sieć. |
| T157 | Nowy numer rewizji odświeża listę stronami, a stare wiersze zostają na widoku, aż dojdą nowe. |
| T158 | Czas ostatniego startu do pomiaru „po” bierze się z dziennika Windowsa (zdarzenie 100), bo przy szybkim uruchamianiu licznik czasu pracy nie rusza od zera. |
| T159 | Zmiany idą po kolei: „Cofnij” z dymka czeka na swoją kolej i nigdy nie przepada. |
| T160 | Pierwszy wiersz listy zostaje wybrany raz; pasek z przyciskami nie przechodzi sam na inny wpis. |
| T161 | Miejsca katalogu z folderu Windowsa przechodzą obie straże z jednej listy `WindowsPlaces`. |
| T162 | Poprzedni Windows tylko z dysku systemowego, a drugi `Windows.old` wstrzymuje wszystko, bo `cleanmgr` idzie przez każdy dysk. |
| T163 | Czyszczenie ma własną flagę „przerwano”: kwarantanna zapomina o niej między kategoriami. |
| T164 | Jedna definicja kodu (`codeMark`) dla Rodzajów i czyszczenia. |
| T165 | Nad rzeczą `.git`, `.hg` i `.svn` działają do korzenia dysku, a `node_modules`, `.venv` i `__pycache__` nie wychodzą poza AppData, Windows, Program Files i ProgramData: przypadkowe `node_modules` nie robi projektu z całego AppData. |
| T166 | Przed pytaniem pomiar na dysku. Wiek to najnowsza data rzeczy i wszystkiego w środku, także folderów, tak samo w skanie i w usłudze. |
| T167 | Plik bez daty nie jest stary. |
| T168 | Pobrane tylko pojedynczo, najwyżej 1000 naraz. |
| T169 | Właściciel jest przypisany do wzorca, nie do kategorii. |
| T170 | Proces to numer i chwila startu, bo numer wraca do obiegu. |
| T171 | Baza przeglądarki idzie jako zestaw. Kolejność i wyjątki zastąpiła T440. |
| T172 | `cleanmgr` kończy pracę w kilka sekund i nie zamyka okna, dopóki nic do niego nie przyjdzie (bieg 52379207407). `rs-admin` budzi je pustym komunikatem i nigdy go nie zabija. |
| T173 | Na narzędzie Windowsa program czeka 30 minut, potem mówi, że praca trwa. |
| T174 | Jedno Oczyszczanie dysku naraz; następna próba czeka na poprzednie do 10 s. |
| T175 | Liczą się tylko skany dysków obecnych teraz, rozpoznanych po numerze seryjnym. |
| T176 | Kilka skanów naraz (D45): osobne dyski fizyczne równolegle, partycje jednego dysku po kolei, najwyżej 3, bo każdy trzyma spis plików w pamięci. Dysk sieciowy czeka na dysk z Windowsem, nigdy odwrotnie. O kolejności decyduje `src/main/scan/turns.ts`, ostatnie słowo ma usługa. |
| T177 | Folder należy do programu tylko z jednoznacznego powodu: leży w jego folderze, nazywa się tak jak on (także u jego producenta) albo jest folderem aplikacji ze Sklepu. Dwa pasujące programy = „nie wiadomo”, także folder nazwany jak program, który jest też producentem innego. Program zainstalowany dla jednego konta nie ma nic w profilu drugiego. |
| T178 | „Odinstaluj” na ekranie „Dysk” uruchamia deinstalator od razu (D46). Okno pyta samo tylko wtedy, gdy deinstalator mógłby nie zapytać, i przy sterownikach, zabezpieczeniach oraz częściach Windowsa. |
| T179 | „Małe pliki”: folder z co najmniej 1000 plików o średniej poniżej 1 MB. Skupiska nie zawierają się w sobie, liczby są z wiersza folderu, a pliki tylko w chmurze nie liczą się do progu ani do średniej. |
| T180 | Instalator jest dla jednego użytkownika, po polsku, bez uprawnień administratora. |
| T181 | Budowanie na Windowsie przerywa się, gdy brakuje `rs-agent.exe` albo `rs-setup.exe`. |
| T182 | Program sprawdza listę wydań najwyżej raz na 12 h, a pobiera i instaluje dopiero po kliknięciu. |
| T183 | `SHA256SUMS.txt` jest obowiązkowy, a suma jest sprawdzana drugi raz tuż przed instalacją. |
| T184 | Zastępczy serwer wydań działa tylko w teście albo w CI i tylko pod `127.0.0.1`. |
| T185 | Postęp aktualizacji pokazuje okno samego instalatora. |
| T186 | Po nieudanej instalacji następny start mówi o tym raz (`attempt.json`). |
| T187 | Instalator usuwa swoją zapasową kopię (ok. 100 MB), której program nie używa. |
| T188 | Odinstalowanie uruchamia `rs-setup.exe remove` z folderu programu za zgodą Windowsa, a odmowa tylko informuje. |
| T189 | Po odinstalowaniu ustawienia i historia w `%APPDATA%\RegulatedSpace` zostają, a pobrane aktualizacje znikają. |
| T190 | Instalator prosi program o zamknięcie i czeka 15 s, dopiero potem go kończy, także gdy w programie wybrano „Zostań”. Aktualizacja z programu nie zaczyna się, gdy coś trwa. |
| T191 | Kroki PowerShella w instalatorze używają tylko modułów Windowsa. |
| T192 | Bez zapisanego znacznika instalacja kończy się błędem i nie zostawia programu do uruchomienia. |
| T193 | Zadania z npm i testami mają token tylko do odczytu; zapis wyników, anulowanie i wydanie to osobne zadania. |
| T194 | Zadanie bez plików testowych mówi „pominięte” w adnotacji i podsumowaniu. |
| T195 | Lista programów pomocnika jest jedna, dla budowania i dla kontroli kodu. |
| T210 | Rekord nieczytelny, sierota i fragment bez pliku są czytane drugi raz razem z rekordem rodzica, bo na żywym dysku jeden z nich bywa nieaktualny. |
| T211 | Po przejściu tablicy silnik czyta jej początek ponownie i dobiera rekordy, które przybyły. |
| T212 | Pętla folderów jest przecinana przy najniższym numerze rekordu; ten folder trafia do „(bez folderu)”. |
| T213 | Plik bez nazwy i fragment bez pliku głównego mają własny wiersz w „(bez folderu)”, żeby ich klastry nie znikały z sumy. |
| T214 | Flagę ORPHAN mają folder „(bez folderu)” i jego bezpośrednia zawartość. |
| T215 | SURROGATE wynika z bitu Windowsa „zastępuje inną nazwę”, więc obejmuje też dowiązania z WSL. |
| T216 | Gdy Windows nie podaje rezerwy, ujemna różnica daje 0, a nie ujemne konto. |
| T217 | Rekord uszkodzony częściowo zostaje w drzewie z tym, co dało się policzyć, i jest na liście pominiętych. |
| T218 | Uszkodzony rekord 0 jest czytany z kopii tablicy (`$MFTMirr`), a skan ma wtedy wpis o uszkodzeniu. |
| T219 | Po 10 000 nieudanych odczytów skan kończy się błędem „Dysk nie oddaje danych”. |
| T220 | Błąd dysku to `NtfsException` ze zdaniem po polsku; wyjątek w środku oznacza błąd programu albo brak pamięci i trafia do logu. |
| T221 | Nagłówek wyniku jest dopełniony spacjami do wielokrotności 8, a znaki spoza ASCII są zapisane jako `\u`. |
| T240 | Drugi skaner idzie po indeksach folderów, a mapy tablicy plików używa tylko do rekordów systemowych i zgubionych; zgodność oznacza ten sam zbiór klastrów. |
| T241 | Plik z nazwą w `$Extend\$Deleted` i drugą w zwykłym folderze należy do drzewa, a nazwa w `$Extend` nie jest węzłem. |
| T242 | Rekord wolny według `$MFT:$BITMAP` nie jest uszkodzony, nawet bez sygnatury. |
| T243 | Obrazy testowe powstają w folderze tymczasowym pod nazwą z sumą źródeł generatora i nie trafiają do repozytorium. |
| T245 | Pełną zgodność dysku systemowego w CI sprawdzono na migawce VSS, bo żywy zmienia się w trakcie skanu. |
| T260 | Drzewo folderów to jedna wirtualizowana lista, a dzieci dociągane są stronami po 500. |
| T261 | Rodzaje mają 8 sprawdzonych kolorów i 3 szarości, a muzyka dzieli kolor z filmami. |
| T262 | Ścieżkę kopiuje zdarzenie `copy`, bo okno nie dostaje żadnych uprawnień. |
| T263 | Strona z paskiem przycisków na dole podnosi dymki przez `--toast-lift`. |
| T264 | „Szybkość” w „Do zrobienia”: chory dysk, ostatni start od 60 s i do 3 programów z autostartu (od 1 s procesora albo 100 MB dysku). |
| T265 | Program chroniony dostaje ostrzeżenie przed zmianą; odpowiedź `ostrzezenie` z pomocnika otwiera to samo okno. Zabezpieczenia nie mają przycisku. |
| T266 | „Na żywo” mierzy po 2 s i tylko przy widocznej zakładce i oknie. |
| T267 | Wykres nagrania ma osobną skalę dla każdej miary i widok liczb co sekundę. |
| T268 | W oknie do 760 px wysokości karty dysków zwijają się do jednego wiersza, gdy widać wynik skanu. |
| T269 | Klawisze stron podpinają się przed pierwszym rysowaniem okna. |
| T280 | Rejestr i foldery użytkownika usługa czyta i zmienia tylko podszyta pod klienta; żeton niższy niż Impersonation to `odmowa`. |
| T281 | Agent łączy się z potokiem ze śledzeniem tożsamości, więc podstawiony serwer nie dostaje ani bajtu. |
| T282 | Jedna zmiana w mocy na wpis; kolejna wymaga najpierw „Cofnij”. |
| T283 | Opóźniony skrót to program, argumenty i folder ze skrótu, bo harmonogram gubi jego argumenty. Skrót bez programu albo „jako administrator” dostaje odmowę ze zdaniem. |
| T284 | Zadanie, którego konto nie widzi, dla usługi nie istnieje. |
| T285 | Usunięcie pomocnika zostawia dziennik, gdy jest w nim zmiana w mocy albo nieczytelny wpis. |
| T286 | Wpis dziennika zmian jest podpisany kluczem z rejestru, który otwiera tylko Windows i administrator. Sam folder nie jest dowodem: „Kontynuuj” w Eksploratorze daje kontu pełne prawa do niego. Folder o zmienionych prawach jest odkładany, a z jego dziennika wracają tylko podpisane wpisy. |
| T287 | Wspólny wpis autostartu straż ocenia z ustawień komputera i z ustawień konta, i bierze surowszy wynik: Windows czyta go przy logowaniu ze zmiennymi konta. |
| T288 | Opóźnienie wspólnego wpisu jest zadaniem dla każdego konta, które się zaloguje, bez podniesienia. |
| T289 | Stan, którego nie da się teraz odczytać, nie jest zapisywany: lista pokazuje ostatni znany i zdanie, a pozostałe zmiany działają. |
| T290 | Zadanie, które zostało samo po opóźnieniu, bo program włączono gdzie indziej, znika przy „Cofnij” i przy następnej zmianie. |
| T291 | Dysk, który nie odpowiada, dostaje wiersz z powodem po 10 s. Długie pytania idą poza kolejką klienta, więc nie wstrzymują innych poleceń. |
| T292 | Połowa opóźnienia (samo zadanie albo sam przełącznik) to zmiana w mocy z wyjaśnieniem; „Cofnij” zdejmuje to, co zostało. |
| T293 | Nazwa odłożonego dziennika trafia do rejestru przed zmianą nazwy folderu, a każda instalacja i usunięcie kończy zaległe przejęcie. Oryginału program nie kasuje. |
| T294 | Liczba zmian w mocy może być nieznana i wtedy program mówi to wprost (kod 25), zamiast podać zero. |
| T310 | Rozmiar tego, co leży w kwarantannie, pomocnik liczy z tablicy plików: ta sama liczba co w skanie, a plik z wieloma nazwami raz. |
| T311 | Trwale znika tylko to, co stoi na liście zawartości zapisanej przy wejściu do kwarantanny. Plik dołożony potem zostaje. |
| T312 | Stan pozycji wynika z tego, co leży na dysku, a zapis obok jest opisem. Po przerwaniu następny start usługi porównuje jedno z drugim. |
| T313 | Folder kwarantanny jest „nasz”, tylko gdy jego właścicielem jest SYSTEM i zwykłe konto nie może w nim pisać. |
| T314 | Usługa i `rs-admin.exe` mają jedną wspólną blokadę: przenoszenie, przywracanie i usuwanie nie nakładają się. |
| T315 | Plik jest otwierany na wyłączność, a folder bez prawa zmiany nazwy dla innych, od sprawdzenia do końca przeniesienia. |
| T316 | Nazwy są porównywane znak po znaku z tym, co podało okno; żadnego dopasowania ani skrótu 8.3. |
| T317 | Miejsca zakazane to jedna lista (`QuarantineRules`), sprawdzana na końcowej ścieżce, po rozwinięciu dowiązań. |
| T318 | Przywracanie sprawdza prawo użytkownika do folderu docelowego i nigdy nie nadpisuje pliku, który tam jest. |
| T319 | Folder kwarantanny ze zmienionymi prawami jest naprawiany, a podstawiony przez kogoś innego odkładany pod nazwą `.obcy-…` i pokazany. |
| T320 | Lista kwarantanny ma numer wersji, więc okno wie, że strony pochodzą z różnych chwil. |
| T321 | Czego nie dało się odczytać na jakimś dysku, stoi w `gaps`, nigdy jako pusta kwarantanna. |
| T322 | Usunięcie pomocnika odmawia także wtedy, gdy nie da się sprawdzić, czy coś leży w kwarantannie. |
| T323 | Punkty przerwania do testów są tylko w testowej wersji pomocnika. |
| T324 | Znacznik (`stamp`) z pomiaru wraca przy przenoszeniu. Gdy plik albo folder zmienił się między pytaniem a przeniesieniem, zostaje na miejscu. |
| T325 | Daty folderów do znacznika są czytane z otwartego folderu, bo spis w folderze nadrzędnym bywa nieaktualny. |
| T326 | Po usunięciu pomocnika z dziennika znikają nazwy i ścieżki, a zostają daty i liczby. |
| T327 | Pusty folder kwarantanny znika z dysku, więc sama jego nazwa odpowiada deinstalatorowi, czy coś tam leży. |
| T328 | Prawo do przeniesienia sprawdzamy żetonem klienta i tylko na przenoszonej rzeczy, nie na każdym pliku w środku. |
| T329 | Zgodę Windowsa zapisuje `rs-admin.exe`, a przenosi zawsze usługa: jeden program i jeden zestaw reguł. |
| T330 | Zgoda przepada przed pracą, także gdy praca się nie uda. |
| T331 | Przywrócenie w miejsce, w którym konto samo nie może pisać, zawsze za zgodą Windowsa (`q.allowBack`). Opis wpisu mówi tylko, skąd rzecz pochodzi, i nie daje prawa do tego miejsca. |
| T332 | Folderu z rzeczami z kwarantanny program nigdy nie przemianowuje. |
| T333 | O rzeczach innego konta Windowsa lista podaje tylko liczbę. |
| T334 | Przy dwóch kopiach tej samej kwarantanny (sklonowany dysk) program nie wybiera za użytkownika. |
| T335 | Brak zapisu w dzienniku nie blokuje odzyskania plików. |
| T336 | Pieczęć rzeczy w kwarantannie jest podpisana kluczem pomocnika i ma numer dziennika zmian dysku. Folder w ProgramData niczego nie dowodzi, gdy ktoś dostanie do niego prawa, a bez dziennika nie widać podmiany treści o tej samej długości z cofniętą datą. |
| T337 | Rzecz administratora jest porównywana zaraz po przeniesieniu i jeszcze raz po powrocie. Gdy ktoś mógł jej dosięgnąć w kwarantannie, zostaje tam i nie wraca w miejsce administratora. |
| T338 | Gdy zmienia się jedna nazwa pliku, jego druga nazwa leżąca w kwarantannie dostaje nową pieczęć od razu, a nie po całej paczce. Zanik prądu nie zostawia wtedy wielu rzeczy bez pieczęci. |
| T339 | Zgoda Windowsa wymienia każdy folder, a nie każdą rzecz. Czego opis nie mieści, to dostaje następną zgodę. |
| T360 | Okno przenosi i przywraca po 40 pozycji, żeby pokazać „x z N”; „Przerwij” działa między partiami, a rozpoczęta partia kończy się w całości. |
| T361 | „Przerwij” przy „Usuń trwale” oddaje wszystko na stare miejsce, a okno zgody się nie pojawia. |
| T362 | Pozycja, która zmieniła się w ostatniej chwili, leży w kwarantannie i nigdy nie jest usuwana trwale tym samym kliknięciem. |
| T363 | Lista kwarantanny to strony jednej wersji; gdy zmienia się w trakcie, okno czyta ją od nowa, najwyżej 5 razy. |
| T364 | Niewidoczne znaki i zmiana kierunku pisma w nazwie są pokazane jako `[U+202E]`, żeby nazwa nie udawała innej. |
| T365 | Drugie kliknięcie dwukliku i przytrzymany klawisz nie potwierdzają okna. |
| T366 | Pomocnika nie da się usunąć, dopóki coś leży w kwarantannie albo nie da się tego sprawdzić na którymś dysku. |
| T367 | Co zostało usunięte trwale, okno wie z dziennika pomocnika: skan sprzed usunięcia pokazuje „usunięte” także po ponownym uruchomieniu. |
| T368 | Po usuwaniu, które się zaczęło i nie skończyło, okno pyta kwarantannę, co zostało, i niczego nie przywraca: połowa folderu to nie folder. |
| T369 | „Cofnij” czeka na swoją kolej i nigdy nie przepada; dwa dymki z „Cofnij” nie łączą się w jeden. |
| T370 | Folder po programie jest propozycją tylko wtedy, gdy nikt inny z zainstalowanych nie mógłby go używać. Dziura w liście programów = brak propozycji. |
| T371 | Jeden nieudany odczyt śladów Windowsa nie kasuje początku własnej historii uruchomień. |
| T372 | Rzeczy, których konto samo nie mogłoby ruszyć, idą do kwarantanny po jednej zgodzie Windowsa dla wszystkich naraz. |
| T373 | „Stare pliki” wykluczają programy, gry i kod według miejsca i folderów z listy programów, nigdy według rozszerzenia: stary instalator w Pobranych to plik użytkownika. |
| T374 | Liczby silnika ma sprawdzać druga wersja napisana z dokumentów, bez czytania silnika (`tests/unit/wyrocznia/`). Znaleziony przez nią błąd zostaje w niej jako test. |
| T375 | Po nieudanym przeniesieniu znika tylko to, co program sam utworzył i czego nikt nie zmienił. Resztka jest pokazana i idzie do kwarantanny dopiero po kliknięciu. |
| T376 | Na gotową kopię, którą coś trzyma, program czeka do minuty, a potem zostawia ją i mówi, gdzie leży. |
| T377 | Przenosi się tylko rzecz, którą widział skan (numer i `seq`), i nic z folderów programów i gier. Decyduje miejsce, nie rozszerzenie. |
| T378 | Plików maszyn wirtualnych program nie przenosi, także w środku folderu. „Stare pliki” nadal je pokazują, z powodem. |
| T379 | Przed startem okno mówi, kto jeszcze otworzy pliki na nowym dysku i czy miejsce wygląda na synchronizowane. „Mój dysk”, „My Drive” oraz miejsca z `.tmp.driveupload`, `.tmp.drivedownload` albo `.sync` są jako źródło odmową, bo kwarantanna nie wzięłaby stamtąd oryginału. Sama nazwa podobna do chmury (np. „Dysk Google”) to ostrzeżenie, a w miejscu docelowym takie znaki to tylko ostrzeżenie. |
| T380 | Części pliku muszą zgadzać się z jego spisem. Trwała niezgodność to `damaged` ze ścieżką, a znalezione klastry nadal się liczą. |
| T381 | Przy niezgodności albo nieczytelnym wpisie skan czeka raz 5 s i czyta ponownie razem z wpisami dodanymi w tym czasie, bo Windows zapisuje zmiany tablicy z opóźnieniem (założenie, nie pomiar). |
| T382 | Nieznana rezerwa Windowsa to 0 i powód, nigdy różnica. |
| T383 | Folder o numerze i datach swojego rodzica jest dowiązaniem, nie pominiętym miejscem. |
| T384 | Usługa sprawdza miejsce przed zapisem wyniku i zostawia na dysku 16 MB ponad niego. |
| T385 | Gdy suma jest dalej od liczby Windowsa niż 0,05% (połowa progu), a dysk dał się przeczytać w całości, skan czyta go drugi, ostatni raz (jak: T505). Próg 0,1% zostaje. Powód: na maszynie testowej w trakcie skanu zniknęło 195 MB z 134 GB. Skan zaraz po usunięciu 240 MB zgadza się co do bajta (bieg 52391115210). |
| T400 | **Dzienniki Windowsa**: jeden czytnik (`EventLogs`, `LogEvent`), od najnowszych, najwyżej 3 s na pytanie i 20 s na polecenie, z określoną liczbą wpisów. Koniec czekania ma zapas 100 ms. Tekst zdarzenia to dane: do 1024 znaków, bez DTD, nieczytelny wpis nie zasłania innych. |
| T401 | Diagnostics-Performance czyta tylko usługa (`boot.delays`, do 300 wpisów). System i Application czyta agent (`troubles.list`, 30 dni, do 500 wpisów na pytanie), bo może je czytać każde konto. |
| T402 | Opóźnienie łączy się ze startem po `StartTime` (do 3 minut różnicy). Część Windowsa ma nazwę po polsku, sterownik podaje też urządzenie, na które czekał. |
| T403 | `extraMs` to o ile dłużej niż zwykle według Windowsa. Program nie obiecuje, że bez winnego start skróci się o tyle samo. |
| T404 | „Nowe w autostarcie” to różnica od poprzedniego otwarcia (`startup-seen.json`), zapis tylko przy otwarciu. RunOnce nie bywa „nowe”, a wpis nieprzeczytany jednego dnia nie jest nowy następnego. |
| T405 | RunOnce, `Policies\Explorer\Run` i Winlogon są tylko do odczytu. Z Winlogon widać tylko to, co odbiega od `explorer.exe` i `userinit.exe`. |
| T406 | „Pliku już nie ma” dopiero, gdy Windows mówi to o pliku na stałym dysku lokalnym. Sieć, odłączony dysk i brak dostępu to nie dowód. |
| T407 | Awarie grupują się po programie i pliku, w którym był błąd, bez wskazywania winy. WHEA: ostrzeżenie = naprawione samo, wyżej = nie; zdarzenie 29 jest poważne mimo poziomu ostrzeżenia. |
| T408 | Zdarzenie 2004 czyta się z zagnieżdżonej postaci (`Process_1/Name`, `CommitCharge`), do 3 programów. Płaskie nazwy są tylko w opisie szablonu. |
| T409 | 129 i 153 liczą się tylko, gdy pierwsza wartość to `\Device\…`, a 153 tylko od źródła `disk`, bo tych numerów używają też inne składniki. |
| T410 | Dysk poznaje się po skrócie producenta, modelu i numeru seryjnego (16 znaków SHA-256). Sam numer nie wychodzi z usługi. Bez numeru, bez odpowiedzi albo gdy dwa dyski mają ten sam skrót, nie ma porównania, a okno mówi dlaczego. |
| T411 | Liczniki dysku: jeden zapis na 20 godzin, do 120, w kolejności odczytów, najstarszy zostaje (`disk-health.json`). Błędy porównuje się z ostatnim odczytem sprzed ponad 30 dni, a gdy go nie ma, z najstarszym. Licznik, który zmalał, zaczyna porównanie od nowa. Bez przewidywania awarii. |
| T412 | Pamięć i BIOS z tabeli SMBIOS, bez WMI. Gdy płyta podaje dwie szybkości w różnych miarach (jedna dwa razy mniejsza), jest „nie wiadomo”. |
| T413 | Monitor porównuje się z trybami tej samej rozdzielczości i głębi kolorów, które podaje Windows. Różnica poniżej 10% to ta sama częstotliwość; dynamiczna jest w normie. |
| T414 | Tryb zasilania z powiadomienia Windowsa o trybie efektywnym, a obok osobno starszy plan „Oszczędzanie energii” (`savingPlan`). Gdy działają oba, rada obejmuje oba. Oszczędzanie na baterii to fakt, nie usterka. |
| T415 | Dławienie to stan z chwili odczytu: angielskie liczniki PDH „Thermal Zone Information” i powody z NVML. Limit mocy to informacja, tylko ciepło jest „do sprawdzenia”. |
| T416 | Bateria przez IOCTL sterownika. UPS i bateria myszy nie są baterią komputera; 0 cykli to „nie wiadomo”. |
| T417 | Ustawienia Windowsa otwierają się tylko z zamkniętej listy: `display-advanced`, `powersleep`, `startupapps`. Okno podaje nazwę strony, nie adres. |
| T418 | Do „Do zrobienia” idą: pogarszający się dysk, zdarzenia dysku, niebieski ekran, poważny błąd sprzętu, brak pamięci, za niska częstotliwość monitora i oszczędzanie energii na prądzie. |
| T419 | svchost.exe pokazuje nazwy działających w nim usług. `services: null` = nie wiadomo, pusta lista = to nie svchost. |
| T420 | Szukanie idzie po wczytanym wyniku skanu, bez indeksu na dysku: 2 mln plików w ok. 1 s, a wynik zgadza się z liczbami skanu. |
| T421 | Zapytanie szukania nie jest pamiętane po zamknięciu programu. |
| T422 | Duplikat to ta sama treść (SHA-256 całego pliku), nigdy sama nazwa i rozmiar. Wstępny skrót końców tylko skraca czytanie. |
| T423 | Pliki programów, systemu, z folderów chmury, biblioteki (`dll`, `sys`, `ocx`) i mniejsze niż próg nie są porównywane; ile ich było, mówi „Czego nie porównano”. |
| T424 | Kopia na innym dysku nigdy nie zaznacza się sama: to może być kopia zapasowa. |
| T425 | Czytanie do skrótu nie zmienia daty otwarcia pliku, bo na niej opierają się inne widoki. |
| T426 | Duplikatów nie zamieniamy na dowiązania: zmiana jednej kopii zmieniałaby drugą. |
| T427 | „Wszystkie dyski” zestawia najnowszy skan każdego dysku i podaje jego datę; skany mogą być z różnych dni. |
| T428 | Zajętość w czasie zapisuje się tylko przy otwartym programie (D4) i bez przewidywania, kiedy dysk się zapełni. |
| T429 | „Gry” to pozycje z bibliotek gier. Gra zainstalowana osobno jest na liście jak zwykły program, bo Windows nie mówi, że to gra. |
| T430 | Lista CSV idzie tylko tam, gdzie wskaże ją użytkownik, a program przypomina, że są w niej nazwy i ścieżki. |
| T431 | „Zaznacz resztę” pomija dokumenty, zdjęcia (spec. rozdz. 12 pkt 4) i pliki w folderze, w którym leży program ze swoją biblioteką, także niżej. Pojedynczo można je zaznaczyć. |
| T432 | Plik, który zostaje, jest sprawdzany przed przeniesieniem kopii i po nim. Gdy w trakcie zniknął, okno wymienia kopie do przywrócenia; samo niczego nie przywraca. |
| T433 | Plik z drugą nazwą gdzie indziej liczy się w duplikatach jako 0 B do odzyskania. |
| T434 | Folder pasuje do rodzaju w „Szukaj”, gdy cała jego zawartość jest tego rodzaju, więc suma jest taka jak w „Rodzajach”. |
| T440 | Zestaw bazy to pliki, które leżą na dysku teraz, a nie te ze skanu: `-wal` rodzi się po skanie. Idzie cały albo wcale, a przeniesiona część wraca, gdy druga została. Program nie sprawdza, czy plik jest bazą: pyta o trzy nazwy obok każdego pliku. |
| T441 | Rzeczy administratora ze wszystkich kategorii idą na końcu, po jednej zgodzie. Po „Nie” kwarantanna nie pyta o resztę także wtedy, gdy nie zmieściła się w jednym pytaniu (2000 rzeczy albo 1 MB). |
| T442 | Trwałe usunięcie przez Windowsa wymaga całej listy „nie ruszać”. Składniki Windowsa nie, bo nie ma w nich rzeczy użytkownika. |
| T443 | Numer dysku do `removed.json` podaje lista dysków z chwili usunięcia, nie skan. |
| T450 | Każde z 10 źródeł „Awarii” ma własne zapytanie, limit 500 wpisów i 3 s, razem 20 s. Zastępuje wspólny limit z T400 i T401: zalew drobnych błędów nie ukryje niebieskiego ekranu. Gdy limit zadziałał, okno mówi „co najmniej” i że wcześniejsze zapisy mogły zostać pominięte. Źródło ucięte bez żadnego wiersza jest nieprzeczytane. |
| T451 | „Przybywa błędów” liczy się z 30 dni, a po spadku licznika od nowa. Zużycie i zapisane TB pokazuje cała historia, bez oceny. |
| T452 | Programy z profili innych kont wychodzą z usługi bez nazwy i ścieżki. Gdy profil pytającego jest nieznany, każdy profil jest cudzy. |
| T453 | Nazwa ucięta przez Windowsa jest opisana jako ucięta i nie ma ścieżki. |
| T454 | Zdarzenie 129 liczy się tylko od `RaidPort`, `ScsiPort`, `Scsi`, `Ide` i `Harddisk`. |
| T455 | Temperatura jest „w normie” tylko wtedy, gdy sterownik pracującej karty mówi, że nic jej nie ogranicza. |
| T456 | Plan „Oszczędzanie energii” liczy się jak tryb oszczędny, niezależnie od trybu z Ustawień. |
| T457 | Pole, którego starsza usługa nie zna, to „nie wiadomo” ze zdaniem o nowszym pomocniku. Jeden nieudany odczyt nie zabiera innych. |
| T458 | Powtórzony numer seryjny wyłącza historię tych dysków. Zapisy z przyszłości zostają w pliku, ale nie są porównywane. |
| T459 | Program w „Awariach” poznaje się po ścieżce bez numeru wersji w folderze. Wpis bez ścieżki dołącza tylko, gdy znana jest dokładnie jedna. |
| T460 | O tym, czy proces wolno zakończyć, decyduje lista w danych; sama nazwa liczy się tylko dla pliku z folderu Windowsa albo o nieznanej ścieżce. |
| T461 | Proces jest trzymany jednym uchwytem od sprawdzenia do końca, a numer otwartego procesu musi być równy podanemu, bo Windows pomija dwa najniższe bity. |
| T462 | Fakty o procesie czytamy raz na parę pid i `born`; ponownie tylko dla młodszych niż 10 s i nieodczytanych. |
| T463 | Okno zgody pokazuje prawdziwą ścieżkę i pid, a prawo do cudzych procesów (`SeDebugPrivilege`) ma tylko `rs-admin.exe`. |
| T464 | Zatrzymanie i start usługi idą poza kolejką zmian, usług zależnych nie zatrzymujemy, a powód nieudanego zatrzymania zostaje przy zmianie z pid, którego dotyczy. |
| T465 | Wydawca pliku ma trzy odpowiedzi (jest, nie ma, nie wiadomo), „nie wiadomo” wstrzymuje każdą zmianę, a usługę Windowsa poznajemy po folderze albo po „WinBuild”. |
| T466 | Dodatek Eksploratora to wszystkie numery jego biblioteki, wyłączane w `Shell Extensions\Blocked` konta; działa to na CI, ale opisu Microsoftu nie znaleźliśmy. |
| T467 | `addon.open` zna zamkniętą listę przeglądarek z App Paths; Chrome i Edge nie otwierają swojej strony z zewnątrz, więc okno dostaje `page: false` i adres. |
| T468 | „Co zamula”: pasek i menu wiersza biorą działania i powody z jednego miejsca (`offers.ts`), więc nie mówią różnych rzeczy. |
| T469 | Zakończenie siłą to zawsze osobne pytanie: po nieudanej prośbie albo gdy program nie ma okna. Czy proces zniknął, mówi świeża próbka. |
| T470 | Plik, który uruchamia cokolwiek (`rundll32`, `cmd`, `java`), to dopasowanie niepewne i niezaznaczone. svchost liczy się tylko przez własną usługę. |
| T471 | Wpis zmieniony już przez RegulatedSpace trzeba najpierw cofnąć. Zadań `\RegulatedSpace\` nie wyłącza się w „Co zamula”. |
| T472 | Winny z nagrania to pid z nazwą, a gdy go nie ma, jedyny proces o tej nazwie. Przy kilku okno prowadzi do „Na żywo”. |
| T473 | Odinstalowanie z „Co zamula” i z „Dysku” liczy ta sama funkcja (`uninstallsAt`). |
| T474 | Po „Cofnij” okno czyta z listy zmian, czy wszystko wróciło, i pokazuje kłopot. |
| T475 | Folder wie, ile jego bajtów należy do plików, które mają nazwę także poza nim (`outside`). Pytania i wyniki obiecują tylko to, co na pewno wróci. |
| T476 | Własna kwarantanna to osobny rodzaj: nie wchodzi do „Kosza”, filmów, gier, „Małych plików” ani starych plików, więc „Do zrobienia” nie liczy jej drugi raz. |
| T477 | Dysk w historii i w programach poznaje się po numerze seryjnym i literze razem. |
| T478 | Na ReFS dowiązania liczą się raz tylko wtedy, gdy każda lista podała 128-bitowy numer pliku; inaczej każda nazwa osobno, z powodem. |
| T479 | „W trakcie skanu zmieniło się o…” liczy się od początku skanu, także po drugim odczycie. |
| T480 | Nagranie zapisuje przy zachowaniu, kiedy powstał każdy wymieniony proces i z jakiego jest pliku (`origins`). Winny jest pewny tylko przy tym samym numerze i pliku. Inny proces o tej nazwie to „może być” i da się go tylko zakończyć. |
| T481 | „Co zamula” pokazuje jedno okno pytania naraz. Późniejsze czeka, aż człowiek zamknie wcześniejsze. |
| T482 | Usługa Windowsa z zatwierdzonej listy niesie w `only` jedyną sprawdzoną zmianę. Okno pokazuje tylko ją i jej skutek. |
| T483 | Ostrzeżenie D22 idzie z listą programów, więc przed deinstalatorem jest takie samo z każdego ekranu. |
| T484 | Menu wiersza zamyka kółko myszy, a nie samo przesunięcie listy. Wybór w menu trzyma się pozycji, nie jej numeru. |
| T485 | „Program innego konta Windowsa” mówi się tylko o folderze konta, które Windows zna. Inny folder pod folderem kont to „konto, którego nie da się ustalić”. Ścieżka zapisana inaczej niż `X:\` jest ukrywana, gdy ma w sobie folder kont i nie jest własna. |
| T490 | Grupa duplikatów obiecuje tylko tyle, ile da się w niej zaznaczyć. Plik oznaczony „nie ruszać” zostaje zawsze, według listy z tej chwili. |
| T491 | Pliki w koszu i w kwarantannie nie są porównywane. Mają własny wiersz w „Czego nie porównano”. |
| T492 | „Wszystkie dyski” sumują tylko dyski obecne. Przycisk jest, gdy skan ma co najmniej jeden obecny dysk, a wszystkich razem jest co najmniej dwa. |
| T493 | Plik z wieloma nazwami liczy się przy głównej nazwie. „Szukaj” mówi to przy pozostałych. |
| T495 | Wpis zmiany usługi mówi przed zmianą, który proces ma się skończyć i czy „Cofnij” ma jeszcze uruchomić usługę. Zdanie dla człowieka powstaje przy czytaniu listy, więc po przerwaniu w dowolnym miejscu jest prawdziwe. |
| T496 | Usługa pomocnika i `rs-admin` zmieniają dziennik po kolei, pod blokadą `journal\changes.lock`. Na zatrzymanie i start usługi czekają bez niej, a przed każdym krokiem czytają wpis na nowo. Wpis w połowie znaleziony pod blokadą jest przerwany. Plik usługi `rs-admin` też otwiera przed blokadą, a pod nią powtarza odczyt wpisu i porównanie startu. |
| T497 | „Cofnij”, które ma uruchomić usługę wymagającą zgody, zawsze pyta Windowsa, także gdy start przywrócił już ktoś inny. Opis zgody mówi o starcie i o uruchomieniu; `rs-admin` nie robi więcej. |
| T498 | Zatrzymanie usługi jest osobną zmianą (`what: 'stop'`). Nie blokuje zmiany startu, nie ma pomiaru i nie liczy się przy usuwaniu pomocnika. Gdy usługa ruszyła sama, zniknęła albo Windows wystartował od nowa, nie ma czego cofać. Start od nowa poznaje się po ulotnym kluczu rejestru `Session`. |
| T499 | Polecenie zatrzymania dostaje tylko usługa, która już działa, bo usługa w .NET przyjęte w trakcie startu zapomina. |
| T500 | Kopia robocza przenoszenia i wszystko w niej nie jest proponowane do usunięcia. Po błędzie program kasuje z niej tylko to, czego oryginał (nazwa i rodzaj) jest na swoim miejscu; gdy go nie ma albo nie wiadomo, kopia zostaje, a okno podaje jej ścieżkę. |
| T501 | Przed kopiowaniem obowiązują te same odmowy co przy oddaniu oryginału do kwarantanny: repozytorium (także bez folderu roboczego), „Mój dysk”/„My Drive”, foldery robocze Google Drive i `.sync`. Po godzinie kopiowania byłoby za późno. |
| T502 | `brak` albo odpowiedź bez wyniku z `q.put` nigdy nie znaczy „są dwie” ani „w kwarantannie”. Przy pustej odpowiedzi okno pyta kwarantannę; bez pewnej odpowiedzi jest „nie wiadomo”. |
| T503 | „Zostaw tylko w chmurze” zdejmuje „Zawsze zachowuj na tym urządzeniu”, mówi o tym przed kliknięciem i podaje liczbę po nim. Wg profilu R1 (RD D72, FI D17), R7 (RD D708, FI D81), R10 (RD D695, FI D84 C7) – do przejrzenia. |
| T504 | `cloud.free` nie rusza kodu (D37): repozytorium, folder z kodem i ich środek to odmowa, a w większym folderze zostają na dysku z powodem. O BitLockerze program nie mówi, bo bez administratora nie ma na to udokumentowanego źródła. |
| T505 | Drugi odczyt czyta tablicę bez czekania, a potem bierze z pamięci Windowsa (`FSCTL_GET_NTFS_FILE_RECORD`) wpisy plików, które dziennik USN podaje jako zmienione od 5 minut przed tym odczytem albo nadal otwarte, z ich folderami i częściami. Zastępuje czekanie do 30 s z T385. Pełny odczyt przez pytania odpadł: 235 s, gdy tablicy nie ma w pamięci (bieg 52405141130). Wynik: niewyjaśnione 0 B w 16 próbach, drugi odczyt ok. 5 s (bieg 52407133560). |
| T506 | Brak dziennika, dziennik założony na nowo, obcięty w trakcie albo za krótki oraz każda odmowa Windowsa znaczą „nie wiadomo”, nie „brak zmian”: skan czeka 5 s i czyta drugi raz sam dysk. Dziennika nie zakłada. Przy nieczytelnych wpisach nie pyta Windowsa wcale, żeby NTFS nie oznaczył dysku do naprawy. |
| T507 | Dziennik podaje tylko główny wpis pliku, więc skan pyta też o jego części: stare zna z dysku, nowe ze spisu. Spis leżący poza wpisem czyta z dysku; gdy jest krótszy, niż mówi Windows, i po 5 s nadal stary, plik trafia do pominiętych z powodem. |
| T508 | Ścieżkę wpisaną przez obcy program pomocnik najpierw sprowadza do pełnej postaci i otwiera tylko z litery dysku tego komputera. Inaczej usługa, działająca jako Windows, łączyłaby się z serwerem wybranym przez ten program (`//serwer/udział`, dowiązanie do sieci). |
| T509 | `rs-setup` nie zastępuje całego, nowszego pomocnika starszym: inaczej drugie konto ze starym programem cofałoby poprawki. Ta sama wersja to naprawa, a po przerwanej aktualizacji (dwa pliki w różnych wersjach) dokończyć może każda z tych dwóch (T547). Starszy program konta, które ma pomocnika, dalej z nim rozmawia. Wersje przed 1.0.0 tej odmowy nie znają, więc na każdym koncie trzeba zaktualizować program. |
| T510 | Z potoku nigdy nie wypada klient, który czeka na odpowiedź albo skan. Połączenie milczące 30 min jest zamykane, żeby usługa mogła się skończyć; bilet żyje 10 min, a okno łączy się samo. |
| T511 | Folder `\RegulatedSpace` w Harmonogramie należy do Administratorów i tylko oni w nim piszą. Właściciel folderu może usunąć z niego każde zadanie, więc zastany folder jest przejmowany i sprawdzany, a gdy się nie da, pomocnik odmawia. |
| T512 | `rs-setup` i `rs-admin` sprawdzają zmienne `COR_*` i podobne drugi raz, już po zgodzie, a deinstalator przed nią. Wartość równa zmiennej komputera się nie liczy, bo ustawia ją tylko administrator. |
| T513 | `rs-setup` zatrzymuje usługę, zanim rusza foldery: działająca trzyma je otwarte (T524), więc nie dałoby się odłożyć folderu ze zmienionymi prawami. |
| T514 | Gdy po oknie albo po „Przywróć” nie ma już przycisku, od którego się zaczęło, fokus przechodzi na tabelę strony, a bez niej na jej treść. |
| T515 | Koniec przenoszenia poza „Dyskiem” i „Starymi plikami”: zwykły dymek tylko, gdy oryginał leży w kwarantannie; inaczej czerwony, z tytułem wyniku i odesłaniem na „Dysk”. |
| T516 | „Kwarantanna” bez pomocnika pokazuje pasek pomocnika i „Nie wiadomo, …” zamiast błędu odczytu; po instalacji czyta się sama. |
| T517 | Kroki CI napisane przez innych są wskazane pełnym SHA (z logu GitHuba), bo wersję z nazwą można podmienić, a te kroki budują i publikują instalator. Pilnuje `tests/unit/windows-tests.test.ts`. |
| T518 | Instalator uruchomiony ręcznie pyta, zanim zakończy program, który został otwarty mimo prośby. „Nie” jest domyślne i niczego nie zmienia. Aktualizacja z programu i tryb cichy nie pytają. |
| T519 | Zaplanowane zadanie chroni swój program, skrypt i folder startowy tylko wtedy, gdy jest włączone. |
| T520 | O tym, czy zastany folder kwarantanny jest nasz, rozstrzyga dziennik operacji, a nie sama nazwa folderu. |
| T521 | Prawdziwe miejsce za dowiązaniem ustalamy krok po kroku, bez pytania dysku sieciowego. |
| T522 | Powtórzona albo zagnieżdżona ścieżka odmawia całej zgody, bo liczby w jej opisie byłyby nieprawdziwe. |
| T523 | Zgodę Windowsa na przeniesienie podpisuje `rs-admin.exe` osobnym rodzajem podpisu („zgoda”), a nie dowodzi jej sama nazwa pliku i właściciel: bilet usługi ma te same prawa i tego samego rodzaju właściciela. |
| T524 | Usługa i `rs-admin.exe` trzymają w każdym swoim folderze w ProgramData otwarty plik `uzywany-<losowy numer>`, zakładany dopiero po sprawdzeniu folderu, przez ten sam uchwyt. Folderu z otwartym plikiem Windows nie przemianuje, nie usunie ani nie zamieni w dowiązanie, więc sprawdzona ścieżka zostaje tą, do której się pisze. Właściciela i prawa folderów sprawdza też przed każdym poleceniem. Dlatego instalator zatrzymuje usługę, zanim odłoży zmieniony folder na bok. |
| T525 | Własny uchwyt jest zamykany przed liczeniem do pieczęci i od razu otwierany na nowo, na wyłączność. Windows dopiero przy zamknięciu wpisuje datę zmiany i znacznik archiwum, a nowy uchwyt nie wpuszcza antywirusa przed ewentualnym cofnięciem. |
| T526 | Wpis dziennika zmian zapisuje się przez uchwyt folderu, do zawsze nowego pliku, który zastępuje poprzedni przez uchwyt: dowiązanie w tym miejscu nigdzie nie prowadzi. |
| T527 | O dysk z uszkodzonym wpisem (nagłówek, atrybut, lista fragmentów, błąd odczytu) skan nie pyta Windowsa, także gdy uszkodzenie wyjdzie dopiero w drugim odczycie, bo NTFS oznacza wtedy dysk do naprawy. Zostaje odczyt samego dysku. |
| T528 | Gdy Windows nie odpowie albo dziennik zmian jest wyłączony, krótszy niż 5 minut lub dłuższy niż 1 GB, drugi odczyt czeka do 6 × 5 s, aż mapa dysku zgodzi się z liczbą Windowsa. |
| T529 | W odczycie z pytaniami plik, którego części opisują inną liczbę klastrów, niż mają jego strumienie, trafia do pominiętych z powodem: spis części pochodzi z dysku i bywa starszy niż wpis z Windowsa. |
| T530 | Pliku, którego agent nie odczyta w procesie bez prawa do zakończenia, nie osądza agent: lista mówi `zgoda`, a rozstrzyga usługa i jeszcze raz `rs-admin`. |
| T531 | Proces z pakietu, którego pliku nikt nie odczyta, jest zwykłym programem, chyba że nazwa pakietu pasuje do listy zabezpieczeń. Tak chroni swoje pliki Game Pass. |
| T532 | Program otwarty przez inny program do zapisu zostaje „nie wiadomo”, bo Windows nie podaje wtedy jego wersji; plik bez `MZ` nie ma wydawcy. |
| T533 | Przy „nie wiadomo” okno zostawia tylko deinstalator samego programu, zawsze z pytaniem. |
| T534 | Proces, którego pliku agent nie odczytał, nie dostaje prośby o zamknięcie. Można go tylko zakończyć za zgodą, po osądzie usługi i `rs-admin`. |
| T535 | Ścieżkę z polecenia prostuje sam tekst (`GetFullPathName`), nie `Path.GetFullPath`: ta rozwija nazwy z `~` także na obcym serwerze, a usługa przedstawia się tam kontem komputera. Krótkie nazwy rozwija `ProgramFile.Long`, tylko na dysku tego komputera. |
| T536 | Nazwy kluczy i wartości rejestru czyta jedno miejsce (`RegistryNames`) i ponawia, gdy któraś zniknie w trakcie: .NET liczy je przed czytaniem, więc taka kończyłaby całe polecenie. Pilnuje tego `scripts/check-code.mjs`. |
| T537 | Wpis pamięta, że proces usługi przyjął polecenie zatrzymania (`stopTaken`). „Cofnij” uznaje usługę za uruchomioną dopiero w innym procesie. Windows nie mówi, czy taka usługa jeszcze stanie, więc lista milczy, dopóki ona działa. |
| T538 | Polecenie, którego nie udało się zapisać w całości, agent wysyła nowym połączeniem: usługa właśnie się skończyła i go nie widziała. Wysłane i bez odpowiedzi mogło się wykonać, więc się nie powtarza. |
| T539 | Usługa nie idzie za dowiązaniem do sieci ani na dysk, którego nie sprawdziła: także przy wspólnym autostarcie, usługach i na dyskach bez NTFS (`RealPlace(true)`). O wpisie, za który nie zagląda, mówi „nie wiadomo” i wymaga potwierdzenia. Nie odmawia, bo wpisu z sieci nie dałoby się wyłączyć. |
| T540 | „Rodzaje” łączą rozszerzenia, które „Szukaj” uznaje za to samo (wielkość liter, znaki), i pokazują zapis zajmujący najwięcej. Nazwa złożona z samego rozszerzenia (`.pak`) liczy się do niego. |
| T541 | Znacznik pojedynczego pliku bierze daty od Windowsa, a nie z tablicy plików: zapis w otwartym pliku trafia do niej dopiero po zamknięciu. Pieczęcie i pliki wewnątrz folderów zostają przy tablicy. |
| T542 | Punkty zajętości późniejsze niż jutro zostają w pliku, ale nie są pokazywane (jak T458). |
| T543 | Polecenie, które czekało na usługę dłużej niż 115 s, nie jest już wysyłane: okno po 130 s mówi, że nie było odpowiedzi, więc nic nie może się wtedy zmienić. |
| T544 | Program, którego pliku nie udało się odczytać, jest czytany w każdej próbce od nowa, bo plik bywa zajęty tylko przez chwilę. |
| T545 | Przed przenoszeniem na inny dysk zaplanowane zadania liczą się tak samo jak przy oddawaniu do kwarantanny. Zwykły pomiar ich nie czyta: jest częsty, a zadań są setki. |
| T546 | Dziennik pomocnika nigdy nie pisze przez dowiązanie, a po zmianie praw folderów usługa przestaje go pisać do ponownej instalacji: T524 trzyma foldery, nie pliki w nich. |
| T547 | Po aktualizacji przerwanej między dwoma plikami `rs-setup` odmawia, gdy jest starszy od starszego z nich. Okno nie proponuje instalacji, która zostałaby odrzucona. |
| T548 | „Usuń trwale” jest przy każdym usuwaniu (D23): także w Duplikatach, Czyszczeniu i przy folderach po odinstalowaniu. Wszędzie to przeniesienie, a potem jedna zgoda Windowsa; bez niej pliki wracają. Przeniesienie i usunięcie to jedna operacja: nic nie wchodzi pomiędzy. Kopia, której oryginał zniknął podczas przenoszenia, zostaje w kwarantannie mimo „Usuń trwale”; tego, co dzieje się z oryginałem przy otwartym oknie zgody, program nie widzi. Baza danych, której część zmieniła się po drodze, zostaje w kwarantannie w całości. |
| T549 | „W tym tygodniu” to najnowszy skan tego dysku starszy od oglądanego o co najmniej 7 dni. Gdy go nie ma, ekran mówi, od kiedy będzie, i nie bierze bliższego. |
| T550 | Wiele rzeczy z jednego folderu to w Czyszczeniu jedna linia z folderem i liczbą, tak samo w wierszu kategorii i w oknie pytania. |
| T551 | Przy wyłączonych animacjach Windowsa przejścia są wyłączone całkiem, nie skrócone do 1 ms: skrócone zmieniały też wysokość listy klatkę później i przewinięcie było ucinane. Miejsce na liście i zaznaczenie znikają wtedy, gdy na ekran wchodzi inny skan, a nie z każdą odpowiedzią na „Skanuj”. |
| T552 | Kwarantanna na serwerze to tylko zmiana nazwy w obrębie jednego udziału. Opis rzeczy jest zapisany i odłożony na dysk przed nią, więc po przerwaniu zawsze wiadomo, czy przeniesienie doszło. |
| T553 | Zgodę na trwałe usunięcie z serwera podpisuje `rs-admin.exe`, a usuwa agent: usługa nie ma prawa do cudzego komputera. Zgoda jest na dokładnie te rzeczy, jednorazowa i ważna 10 minut. |
| T554 | Przy trwałym usuwaniu program nie wchodzi do folderu, przy którym nie jest pewien, że to nie droga do innego miejsca. Skrót serwera poznaje po numerze folderu nadrzędnego, a miejsce podłączone na serwerze innym niż Windows po tym, że nie da się go przemianować; pyta tak o każdą nazwę, pod którą folder stoi w tym miejscu. Serwer Windows sam oznacza skróty. |
| T555 | Numer folderu od serwera nie dowodzi skrótu, gdy serwer nadaje numery na nowo (NAS z dyskiem FAT albo exFAT). Przy niezgodzie skan pyta folder nadrzędny jeszcze raz i dopiero wtedy decyduje. Dwa foldery obok siebie to jeden tylko przy tym samym numerze i obu datach: druga nazwa trafia do „Pominięte” z powodem `link`. |
| T556 | Na kopii offline (pliki trybu offline) nic nie jest zmieniane: odpowiedź nie pochodzi wtedy z serwera. Przenoszenie odmawia też udziału bez serwera SMB, na przykład dysku z chmury pod literą, bo nie wiadomo, czy kopia naprawdę tam dotarła. Kwarantanna na nim działa, bo niczego nie kopiuje. |
| T557 | Atrybut „tylko do odczytu”, który przeszkadza w usunięciu, jest zdejmowany tylko na chwilę i wraca, gdy plik ma drugą nazwę poza rzeczą, gdy prowadził do niego usunięty skrót serwera albo gdy usunięcie się nie udało. |
| T558 | Własny Kosz serwera poznajemy po jego folderze. Program mówi wtedy przed zgodą i po niej, że miejsce może się nie zwolnić, i sam tego Kosza nie opróżnia. |
| T559 | Testy na Windowsie przerywają kwarantannę sieciową w każdym punkcie i dokańczają ją od nowa, na udziale maszyny testowej. Na Linuksie decyzje o skrótach i usuwaniu sprawdza serwer udawany w teście; prawdziwa Samba była sprawdzana ręcznie. |
| T560 | Przed kopiowaniem na serwer program zakłada w miejscu docelowym folder próbny i sprawdza na nim nazwy, daty, strumienie, zmianę nazwy i rozmiar pliku. Co by zginęło, mówi `move.check`; treść, która by zginęła, to odmowa. |
| T561 | Pytanie do serwera idzie osobnym wątkiem z limitem i po nim jest porzucane, bo Windows przez około minutę nie pozwala go odwołać. Uchwyt, który przyjdzie później, jest zamykany. Porzucona zmiana nazwy może jeszcze dojść, więc wynik mówi „nie wiadomo” i podaje obie nazwy. |
| T562 | Miejsce docelowe na tym samym udziale albo dysku co oryginał, także pod drugą literą, drugą nazwą serwera albo przez udział tego komputera, to odmowa: przeniesienie nie zwolniłoby miejsca, a folder mógłby trafić do samego siebie. |
| T563 | Oryginał na serwerze z nowym numerem to „zmienił się”, chyba że daty ma zaokrąglone do 10 ms, jak na FAT i exFAT: tam numer zmienia się sam. Plik podmieniony na takim dysku tuż po porównaniu na inny o tych samych datach i rozmiarze przejdzie, a nowa treść będzie w kwarantannie. |
| T564 | Folder próbny po zabitym programie znika przy następnej próbie w tym samym miejscu, tylko gdy ma dokładnie naszą nazwę, jest pusty i nikt go nie ma otwartego. |
| T565 | Puste miejsca w pliku są pomijane kawałkami po 64 KB: kopia bez tego zajmowała wielokrotnie więcej niż oryginał i mogła zapełnić dysk. |
| T566 | Data ostatniego otwarcia folderów z serwera może się zmienić na dzisiejszą. Przyczyny nie znamy, więc `move.check` o tym uprzedza. |
| T567 | Milczący serwer to w testach pośrednik między Windowsem a udziałem, który przestaje przekazywać dane. Te testy trwają długo, więc przenoszenie ma sześć zadań po najwyżej 15 minut. |
| T568 | Kwarantanna z rzeczami lokalnymi i sieciowymi naraz: najpierw pytanie o sieć, bo ta zgoda sama niczego nie usuwa. „Nie” w którymkolwiek z dwóch okien Windowsa zostawia wszystko. Gdy usuwanie lokalne trwało dłużej niż 9 minut, program waży rzeczy sieciowe od nowa i pyta jeszcze raz. |
| T569 | Dziennik rzeczy sieciowych prowadzi okno i uzgadnia go z tym, co leży na dysku; usługa nie ma dostępu do cudzego komputera. Wpisy łączy `id`, nie ścieżka, a zamiar usunięcia jest zapisany przed usuwaniem (`net-purges.json`). Własna rzecz to wpis w dzienniku tego komputera albo zamiar zapisany przed przeniesieniem (`net-moves.json`): napis `owner` na udziale może podrobić każdy, kto tam pisze, więc obca rzecz wraca dopiero po osobnym pytaniu z pełną ścieżką. Zamiar znika dopiero, gdy wpis jest w pliku; rzecz starsza niż najstarszy wpis = „nie wiadomo, kto”. |
| T570 | `net-bins.json` pamięta udział (nie literę), dopóki ten nie odpowie, że jest pusty. Deinstalator czyta plik i nie pyta sieci. Drugą nazwę tego samego serwera poznajemy po `id` rzeczy. |
| T571 | Gdy w parze duplikatów jest dysk sieciowy, o tym, czy to jeden plik, decyduje `mark` z uchwytu: czas zmiany, utworzenia i zapisu co do 100 ns oraz rozmiar. Bez niego, albo gdy czas zmiany równa się czasowi zapisu (exFAT, część serwerów), „nie wiadomo” i nic do zaznaczenia. Tak samo dwa udziały jednego serwera bez pewnego znaku. Znany folder własnego udziału (`ownFolder`) rozstrzyga po ścieżce. |
| T572 | Udział tego komputera i druga litera tego samego udziału nie wchodzą do sum; z dwóch liter liczy się nowszy skan. Gdy znany jest `ownFolder`, zdanie mówi, czy dysk z tym folderem jest policzony. Dwa udziały jednego serwera wchodzą, ze zdaniem, że mogą się pokrywać. |
| T573 | Miejsca Windowsa na udziale są chronione tylko wtedy, gdy jest na nim `Windows\System32`. Kosze i migawki serwera są zablokowane na każdej głębokości. |
| T574 | Na dysku sieciowym program nie zgaduje, do którego programu należy folder z danymi. |
| T575 | Dysk sieciowy bez skanu jest w „Do zrobienia”, a czyszczenie mówi, którego skanu brakuje. |
| T576 | Tryb zasilania zmieniamy udokumentowanymi `PowerSetUserConfiguredACPowerMode` i `…DCPowerMode`, tylko dla źródła używanego teraz i tylko przy planie „Zrównoważony”. |
| T577 | Hibernację zapamiętujemy jako rodzaj i rozmiar pliku. Gdy Windows ich nie poda, nie wolno jej wyłączyć, bo „Cofnij” nie wróciłoby do tego samego. |
| T578 | Usługa ma dodatkowo `SeCreatePagefilePrivilege`: bez niego Windows nie włączy ani nie wyłączy hibernacji. |
| T579 | Urządzenia budzące rozróżniamy po numerze przez WMI `MSPower_DeviceWakeEnable`, bo `powercfg` zna tylko nazwy, a dwie myszy mogą mieć tę samą. Pytania idą po jednym na jednym wątku i nie wstrzymują reszty ustawień ani dziennika. |
| T580 | Próba odświeżania używa `CDS_FULLSCREEN` w osobnym krótkim procesie `rs-agent.exe display-trial`: jego koniec przywraca obraz także przy zablokowanym ekranie, gdy Windows odrzuca zwykłą zmianę. Czego to nie przywróci, agent ponawia co sekundę bez limitu. |
| T581 | Jedna rzecz ma jedną obowiązującą zmianę: druga idzie wprost i przejmuje stan sprzed pierwszej, więc „Cofnij” prowadzi zawsze do stanu sprzed programu. Nieudana druga zostawia pierwszą w mocy. |
| T582 | Wpis o monitorze powstaje przed `display.keep`; wpis przerwany w połowie rozlicza to, co monitor naprawdę pokazuje. |
| T583 | Maszyna testowa nie ma drugiej częstotliwości ani urządzeń budzących: build testowy zastępuje je zmianą wielkości obrazu i podobnym przełącznikiem urządzeń. Prawdziwe sprawdza odbiór. |
| T584 | Zadanie pomiaru uruchamia agenta z folderu pomocnika w Program Files: kopię obok okna może podmienić każdy program tego konta. |
| T585 | Do wersji pomocnika liczą się tylko pliki, których używa pomiar (`installed` w `scripts/helper-programs.mjs`), a listy pilnuje test. Inaczej każda zmiana nagrywania wymagałaby ponownej instalacji. |
| T586 | Zadanie bez zamówienia jest usuwane przy starcie usługi, zamówieniu i „Anuluj”. Zadanie, którego Windows nie oddał, blokuje następne zamówienie i okno to mówi. |
| T587 | Czas pomiaru liczy stoper. Zegar przestawiony o ponad 2 s odbiera wynikowi chwilę zalogowania: „nie wiadomo” i czas od pierwszego odczytu. |
| T588 | Milczący dysk nie jest spokojny; po 5 odczytach z rzędu pomiar przestaje na niego czekać i to mówi. |
| T589 | Porównywalne są tylko wyniki bez braków i po tym samym rodzaju startu. |
| T590 | Przerwa między odczytami ponad 10 s (uśpienie) kończy pomiar z powodem. |
| T592 | Skróty wielkości rozpoznaje proces główny po znaku, nie po klawiszu; Ctrl+Alt (AltGr) jest pomijany, więc polskie znaki przechodzą. |
| T593 | Przytrzymany klawisz to jeden krok. |
| T594 | Zwykłe „Odinstaluj” i kolejka mają jedną bramkę: nigdy dwa deinstalatory naraz. |
| T595 | Wynik kolejki czeka w procesie głównym, także po zmianie ekranu. |
| T596 | Program z ostrzeżeniem (D22) nie wchodzi do zaznaczenia zakresem, tylko pojedynczym kliknięciem; pasek mówi, ile pominięto. |
| T597 | Przy szerokości do 760 px menu pokazuje same ikony, a przy wysokości do 460 px przewija się tylko treść okna. |
| T598 | Tabela zostawia nazwie 140 px i przewija się w bok, gdy reszta kolumn się nie mieści. |
| T599 | Kolejka odinstalowania staje, gdy poprzedni deinstalator może jeszcze działać (koniec godziny czekania, bez liczenia snu, albo brak agenta). Gry z bibliotek idą na końcu, po jednej. |
| T600 | PresentMon jedzie wewnątrz `rs-setup.exe`, a jego wersja i suma wchodzą do sumy pomocnika. Zła suma przy budowaniu zatrzymuje budowanie. |
| T601 | Token `LocalService` powstaje przy starcie usługi, a `SeTcbPrivilege` jest oddawane, zanim usługa przyjmie pierwsze polecenie. |
| T602 | Windows wznawia usługę po awarii tylko w trakcie mierzenia klatek, żeby zamknęła osieroconą sesję śledzenia. |
| T603 | Usługa sama sprawdza, czy komputer mówi, co trafiło na ekran; gdy nie, mierzy do oddania klatki. |
| T604 | Zacięcie to klatka co najmniej 2,5 raza dłuższa niż zwykle w tej części nagrania i co najmniej 40 ms. „Zwykle” wyznacza najszybsza jedna trzecia czasu z ±15 s. Obraz stojący w chwili skrótu to zacięcie „co najmniej X”, a agent czeka na spóźnione klatki do 3,5 s. Tempo to liczba klatek w pełnych sekundach (mediana), z czasu na ekranie, gdy Windows go podaje. |
| T605 | To, co było u granicy przez większość nagrania, nie tłumaczy pojedynczego zacięcia, i ekran to mówi. |
| T606 | Czas pierwszej klatki po powrocie gry na wierzch liczy się od powrotu. |
| T607 | Koszt nagrywania w testach mierzymy w cyklach procesora: czas z Windowsa dawał dla tego samego raz 0,04%, a raz 0,53%. |
| T608 | Dla usługi Windowsa z listy (D56) pomocnik i `rs-admin` przyjmują tylko tę jedną zmianę startu. Zatrzymanie i wyłączenie odmawiają, choćby poprosił o nie obcy program i ktoś kliknął zgodę: na to właściciel się nie zgadzał. |
| T609 | Gdy Prefetch milczy, a menu Start zna nowsze otwarcie sprzed ponad godziny, Windows nie zapisuje śladów (np. bez SysMain). Kiedy zacznie znowu, stare pliki zasłaniają przerwę, więc historia używania liczy się od tego odczytu, a program nie nazwie „nieużywanym” niczego sprzed niej. |
| T610 | Zmiana samego startu usługi działa dopiero po pełnym starcie Windowsa. Starty z szybkim uruchamianiem przed nim nie liczą się jako „po zmianie”. |
| T611 | Liczenie miejsc przed czyszczeniem czyta tylko zakazane miejsca, a o dysk pyta raz na polecenie. Kto czego używa, pomocnik sprawdza dopiero przed przeniesieniem. Przy 30 tysiącach plików tymczasowych to było ponad tysiąc odczytów listy programów, usług i procesów. |
| T612 | Usługa nie przegląda całej kwarantanny przed każdą partią i stroną listy: wystarczy raz na minutę, dopóki tylko ona na niej pracuje i nic się nie przerwało. Czas rósł z kwadratem liczby plików. Po obcej albo przerwanej operacji i przy pierwszej stronie listy przegląd jest zawsze. |
| T613 | Partia przenoszenia rośnie od 40 do 200 pozycji, gdy trwa poniżej 2 s: sprawdzenie, kto czego używa, kosztuje tyle samo dla jednej i dla dwustu. |
| T614 | Wpis dziennika o przeniesieniu trafia na dysk raz na partię, a spis zawartości razem z opisem. Po zaniku prądu brakujący wpis dziennika powstaje z opisu w kwarantannie, jak dotąd. Kolejność „opis na dysku → zmiana nazwy → pieczęć” zostaje dla każdej rzeczy osobno. |
| T615 | Foldery programów i pliki usług czyta 8 wątków naraz. Kolejność i treść list są te same. |
| T616 | Do ośmiu niezależnych rzeczy przenosi się, przywraca i usuwa trwale naraz, bo większość czasu to czekanie, aż dysk potwierdzi zapis. Plik z kilkoma nazwami, folder z ponad tysiącem plików, rzecz w innej rzeczy z listy i powrót do folderu, którego nie ma, idą same i w swojej kolejności; ścieżka dłuższa niż 500 znaków też, bo może być zmyślona. Po zaniku prądu w połowie może być najwyżej osiem rzeczy zamiast jednej, każda cała w jednym z dwóch miejsc. |
| T617 | Przy trwałym usuwaniu tylko folder czeka, aż znak „trwa usuwanie” jest na dysku: pojedynczy plik jest albo go nie ma, a kolejność obu zmian trzyma dziennik NTFS. Wpisy znikają z kwarantanny na końcu, po jednym zapisie dziennika na dysk dla całego biletu. Przerwane w połowie kończy następna operacja: dopisuje brakujące wiersze dziennika z wpisów i je usuwa. |
| T618 | Nieprzewidziany błąd dysku w trakcie jednej rzeczy (nie odmowa) kasuje minutę z T612: następne polecenie najpierw przegląda całą kwarantannę. |
| T619 | Trwałe usuwanie: rzecz, która jest inna niż w bilecie, zostaje w kwarantannie z powodem, a reszta zgody jest wykonana. Usunięte jest to, na co była zgoda, albo mniej, nigdy więcej. Wcześniej jedna zmieniona rzecz zatrzymywała wszystko, po wielu minutach liczenia i za każdym razem od nowa. |
| T620 | Liczenie przed zgodą i po niej oraz usuwanie idą po osiem rzeczy naraz, a w folderze z ponad 2000 plików po osiem plików. Folder znika, gdy zniknie ostatnia rzecz w nim. Pusty jest skończony od razu, bo żaden wątek nie ma w nim nic do wzięcia. |
| T621 | `rs-admin` nie ma jak rozmawiać z oknem, więc postęp i życzenie końca to pliki obok biletu, w folderze, do którego pisze tylko Windows i administrator. Usługa podaje je kontu, które prosiło o bilet. |
| T622 | Brak odpowiedzi w oknie zgody to nie „Nie”. Windows zamyka to okno sam po ok. 2 minutach, więc odmowa po co najmniej 100 s znaczy „nikt nie odpowiedział”: rzeczy czekają w kwarantannie, a okno pyta jeszcze raz albo odkłada je po kliknięciu. Po „Nie” i po „Przerwij” przed zgodą wszystko wraca samo, jak dotąd (T361, T548). |
| T623 | Długie polecenia kwarantanny mają własne połączenie z usługą. Wcześniej jedno przenoszenie wstrzymywało „Co zamula”, programy i skan, a ich czas oczekiwania biegł już w kolejce i kończył się „nie odpowiedział na czas”. |
| T624 | Okno czyta kwarantannę raz po zmianie i rozsyła treść razem z powiadomieniem. Milczący dysk sieciowy nie wstrzymuje listy: dochodzi, gdy odpowie. Po nieudanym odczycie zostaje ostatnia lista ze swoją godziną i zdaniem, że może być nieaktualna. |
| T625 | Plik otwarty w programie: pięć pierwszych w jednym poleceniu dostaje po sekundzie cierpliwości (antywirus zagląda na chwilę), następne dwie próby. Wcześniej każdy otwarty plik zatrzymywał wątek na sekundę. |
| T626 | Wpis dziennika o usunięciu niesie chwilę przeniesienia. Skan pokazuje przez to rzecz jako usuniętą także wtedy, gdy wpisu o przeniesieniu już w dzienniku nie ma. |
| T627 | Szukanie w kwarantannie: przyciski działają tylko na to, co widać. Zaznaczone i zasłonięte rzeczy są policzone osobno i żaden przycisk ich nie rusza. |
| T640 | Lista programów ma jeden wspólny odczyt w toku: kto pyta w jego trakcie, dostaje ten sam wynik. Po deinstalatorze zawsze zaczyna się nowy, a wcześniejszy już nie odpowiada. |
| T641 | „Zostaw…”, „Cofnij” i liczba miesięcy przeliczają ostatni odczyt, bez pytania pomocnika. |
| T642 | O to, czy jeden program jest zainstalowany, pyta się po jego własnym wpisie, bez przeglądania folderów wszystkich programów. |
| T643 | Gdy wpis zniknął, czekamy tylko na procesy z folderu programu, deinstalatora, Temp i Windowsa (bez explorer.exe). Przeglądarka otwarta na pożegnanie nie wstrzymuje już wyniku. Proces o nieznanej ścieżce liczy się jako deinstalator. |
| T644 | „Nie czekaj dalej” kończy samo czekanie. Wynik to „nie wiadomo, czy skończył”, a reszta kolejki nie rusza. Foldery po takim programie są mierzone dopiero po kliknięciu „Sprawdź foldery”, także gdy wpis znika później. |
| T645 | Folder po programie, którego nie udało się zmierzyć, jest pokazany z powodem, ale przenieść można tylko zmierzony. |
| T646 | Wolne spisy „Co zamula” mają 120 s i jeden odczyt w toku. Zmiana, zgoda i odinstalowanie unieważniają odczyt zaczęty wcześniej. |
| T647 | Po zmianie przyciski czekają tylko na jej listę i dziennik zmian; reszta czyta się w tle. |
| T648 | Nieudane odświeżenie „Programów” i „Co zamula” zostawia ostatnie dane z godziną odczytu, powodem i „Spróbuj ponownie”. |
| T649 | Program, który po deinstalatorze został na liście, jest sprawdzany po każdym powrocie do okna, dopóki RegulatedSpace działa. |
| T650 | Proces deinstalatora poznaje się po numerze i chwili powstania. Program, który dostał numer po zakończonym procesie, nie przedłuża czekania. |
| T660 | Ścieżek w skanie szuka się wszystkich naraz, jednym przejściem po każdym folderze. 30 000 rzeczy z kwarantanny oznacza się w 70 ms zamiast 56 s. |
| T661 | Otwarte skany zajmują w pamięci do 600 MB, ale zawsze zostają co najmniej dwa. |
| T662 | Wynik skanu jest do oglądania przed zapisem na dysk. Zamknięcie programu czeka na zapis najwyżej 5 s i uprzedza o nim. |
| T663 | Start skanu, który nie dostał odpowiedzi na czas, jest odwoływany po pierwszym zdarzeniu z jego numerem, żeby nie skanował dalej bez okna. |
| T664 | Skan i szukanie duplikatów wstrzymują uśpienie komputera do końca pracy, także na baterii. |
| T665 | Czekanie na zmiany z ostatnich minut i drugi odczyt to osobna faza `changes`. Pasek nie wraca do zera. |
| T666 | „Do zrobienia” układa listę raz, po wszystkich odczytach; to, co przyjdzie później, idzie na koniec. W nagłówku widać, co jeszcze czyta. |
| T667 | Pomiary szybkości w „Do zrobienia” są świeże przez 3 minuty albo do pierwszej zmiany; w tym czasie pokazują się od razu. |
| T668 | Z „Do zrobienia” od razu rusza tylko skan dysku lokalnego. Sieciowy trzeba zacząć na ekranie „Dysk”, bo może trwać godzinami. |
| T669 | Skan usunięty z historii w trakcie zapisu nie wraca i nie jest ogłaszany. Przerwanie, którego pomocnik nie usłyszał, jest ponawiane przy następnym postępie. |
| T680 | Pomiar przed czyszczeniem idzie częściami po 25–200 rzeczy, zależnie od czasu odpowiedzi. Nieudana część zabiera tylko swoje rzeczy. |
| T681 | Pliki obok bazy danych poznaje się po spisie jej folderu. Nieczytelny folder = baza zostaje. |
| T682 | Liczenie (`files.measure`) nie wstrzymuje innych poleceń, ma limit czasu i przerwanie. |
| T683 | Skróty duplikatów są w pamięci do zamknięcia programu, z kluczem ze ścieżki i znacznika pliku. |
| T684 | Przerwane szukanie duplikatów pokazuje to, co znalazło, ale nie zastępuje pełnego wyniku tych samych skanów. |
| T685 | Odmowa przy duplikatach dotyczy grupy, nie całości. |
| T686 | Kosz czyta daty ze spisu folderu, bez otwierania wpisów; limit czekania 120 s. |
| T687 | Skrót treści liczy `SHA256Cng`, czyli szybsza wersja z Windowsa. |
| T688 | O tym, że „Usuń trwale” jest niedostępne, okno mówi przed kliknięciem, z powodem i wyjściem. |
| T689 | Przy wielu rzeczach administratora okno podaje najmniejszą liczbę pytań Windowsa zamiast obiecywać jedno. |
| T690 | Okna czyszczenia i duplikatów żyją obok stron: da się je schować, a pytanie i wynik wracają same. |
| T691 | Po nieudanym odświeżeniu „Czyszczenia” zostaje poprzednia lista z datą i powodem. |
| T692 | „Zaznacz kopie z tego folderu” obejmuje zdjęcia i dokumenty, bo folder wskazał człowiek. Z każdej grupy zostaje co najmniej jeden plik. |
| T693 | Plik dopisany w trakcie przenoszenia na inny dysk jest kopiowany i porównywany od nowa sam, najwyżej 3 razy. |
| T694 | Liczby oryginału dla kwarantanny pochodzą sprzed ostatniego pełnego przeglądu, więc późniejsza zmiana go zatrzymuje. |
| T695 | Usuwanie trwałe urwane w połowie ma w wyniku `unsure`, więc żadne okno nie pisze wtedy, że nic nie zniknęło, i prowadzi do „Kwarantanny”. |
| T696 | Okno otwarte ostatnie leży nad pozostałymi (`onModal().layer`): klawisze, Esc i to, co widać, dotyczą zawsze tego samego okna. |
| T697 | Po „Nie” zaznaczone zostaje wszystko, co wróciło, a „Spróbuj jeszcze raz…” pyta o to samo. Plik pominięty przy sprawdzaniu też zostaje zaznaczony. |
| T698 | „Przerwij” przy szukaniu folderów po programie i duplikatów działa od pierwszego pytania, a przerwany wynik nie zastępuje wcześniejszego. |
| T699 | Oryginał po ponownej kopii liczony jest do godziny, jak za pierwszym razem, a „Przerwij” kończy to liczenie. |
| T700 | „Opróżnij kwarantannę” bierze też to, co zasłania szukanie, bo ma na sobie rozmiar całości. Okno mówi wtedy, ile tego jest, ile rzeczy nie ma jeszcze 14 dni i ile przeniósł ktoś inny. Gdy wszystko jest po terminie, zostaje jeden przycisk. |
| T701 | Autostart układa się raz, przy otwarciu karty, według czasu procesora, jak „Szybkość” (T264). Na pomiar z tej wizyty czeka najwyżej 3 s; późniejszy tylko wypełnia kolumnę, a bez niego lista idzie po nazwie. |
| T702 | „Stan systemu” w „Diagnozie” nazywa też to, czego Windows nie podał. O planie zasilania mówią „Hamulce”, które znają go po numerze, a nie po nazwie. |
| T710 | Rzeczy, które w tej samej chwili czekają na zapis, czekają na jeden wspólny zrzut dysku (`DiskFlush`): najpierw dane każdego pliku, potem jeden pełny zrzut. Kto czeka sam, z jednym plikiem, ma tylko pełny zrzut. Windows robi zrzuty po kolei, więc własny zrzut każdego z ośmiu wątków niczego nie skracał. Kolejność każdej rzeczy i najwyżej osiem w połowie (T616) zostają. Błąd danych pliku to jego wynik, błąd zrzutu dostaje cała runda i nikt nie ponawia: drugi raz dysk może powiedzieć „tak” o danych, które zgubił. |
| T711 | Folder wpisu i `meta.json` w kwarantannie nie mają krótkich nazw 8.3: z nimi znak usuwania zajmował osobny blok na dysku. Krótka nazwa samej rzeczy jest w opisie i wraca z nią. |
| T712 | Listę zaplanowanych zadań usługa czyta ponownie po zgłoszeniu zmiany przez Windows i najpóźniej po 30 s; przez 2 s po zmianie za każdym razem. Gdy zgłoszenia nie działają albo któregoś zadania nie dało się odczytać, za każdym razem. Programy, usługi i procesy jak dotąd przed każdą partią. W 1000 prób harmonogram podawał nową treść najpóźniej po 30 ms. |
| T713 | Opis i pieczęć dostają miejsce poza spisem plików, a na pełnym dysku zapisują się bez niego. Znak przywracania dostaje je tylko wtedy, gdy w chwili zapisu wolne jest więcej niż 64 MB i więcej niż 256 klastrów dysku, żeby nie zabrał ostatniego folderowi, do którego rzecz wraca. |
| T714 | Wątki kwarantanny, które czekają na swoją kolej przy dysku, od razu śpią (`SleepingLock`): zwykły `lock` w .NET zajmuje wtedy procesor i zabierał ponad połowę czasu procesora przy przywracaniu. Ten sam wątek nie może wziąć takiej blokady drugi raz. |
| T720 | Przerwane trwałe usunięcie zapisuje, ile zniknęło i ile zostało; od nowa liczone są tylko rzeczy po przerwanym usuwaniu. |
| T721 | Gdy liczb nie da się ustalić, wpis ma `stayed: null`, a nie zero. Wpisy sprzed 1.1.5 o usunięciu części też, bo prawdziwych liczb nikt nie zapisał. |
| T722 | Wpis o czyszczeniu nigdy nie psuje czyszczenia: przy blokadzie zajętej dłużej niż 2 s czeka w `tickets\<id>.cleaned` i dopisuje się później. |
| T723 | O tym, czy rzecz jest na odłączonym dysku, decyduje dziennik: przyszła, nie wróciła, nie zniknęła. Kod `blad`, bo `brak` okno czyta jako „już jej nie ma”. |
| T724 | „Nie ma tej rzeczy w kwarantannie” (`brak`) tylko wtedy, gdy dziennik zna jej koniec. |
| T725 | Rzecz, o której dziennik milczy albo nie daje się odczytać, ma kod `nie-wiadomo`. |
| T726 | Całkiem pełny dysk ma kod `pelny` i zdanie z radą; numer błędu idzie tylko do logu. Dysk systemowy też, z literą C:. |
| T727 | Przy przenoszeniu do kwarantanny usługa mówi zdanie bez nazwy programu, a nazwę podaje w `detail`; w `q.restore`, `q.allow` i `q.allowBack` nazwa zostaje w zdaniu. |
| T728 | `item` nie jest podawany przy rzeczy innego konta. |
| T729 | Wpis dziennika o rzeczy z innego dysku niż dziennik powstaje dopiero, gdy ten dysk potwierdzi zapis, raz na dysk w jednej operacji; gdy nie potwierdzi, dopisuje go porządek przy następnym poleceniu. |
| T730 | Folder próbny na serwerze znika sam z zamknięciem programu, a zmiana nazwy jest próbowana w jego podfolderze trzymanym bez prawa usunięcia: Samba odmawia zmian nazw w folderze, który ktoś trzyma z tym prawem. Po ciszy serwera usuwanie jest ponawiane w tle, a ścieżka tego, co zostało, idzie do logu. |
| T731 | Gdy serwer odmówi przy próbie, okno podaje jego prawdziwy powód, a numer błędu idzie do logu. |
| T732 | To, czy serwer ukrywa nazwy z kropką, program czyta z listy folderu, bo nowa Samba o świeżym pliku odpowiada z pamięci. |
| T733 | Przenoszenie sprawdza w CI prawdziwa Samba w WSL2, stara (4.15) i nowa (4.23), z obrazów przypiętych sumą, jako osobny obszar „Samba”. |
| T734 | `net.put` i `net.restore` dają `nie-wiadomo`, gdy serwer zamilkł w trakcie zmiany nazwy. |
| T735 | Bit 0x40000 w tablicy plików znaczy „ma atrybut rozszerzony”, nie „w chmurze”. Znaczek chmury z tablicy plików to 0x401000 (także w rekordzie kwarantanny), a z listy folderu i z uchwytu 0x441000. |
| T736 | Proces bez znanego rodzica należy do deinstalatora tylko, gdy wystartował po poprzednim spojrzeniu, rodzica nikt nie widział, a jego plik leży w folderze programu albo w Temp z poleceniem nazywającym ten folder. Nieczytelne polecenie z innego konta liczy się jako deinstalator: dwa naraz szkodzą bardziej niż dłuższe czekanie. |
| T737 | Kolejka kończy się zaraz po ostatnim deinstalatorze, foldery dopisują się później bez utraty zaznaczeń, a „zainstalowany od nowa” to tylko wpis, którego nie było na początku. |
| T738 | Nazwę aplikacji ze Sklepu rozwija lista w oknie; usługa i dziennik używają nazwy paczki, bo usługa nie ładuje cudzych plików. |
| T739 | Plik wykonywalny (`.exe`, biblioteki, `.node`, `.pyd`) w folderze profilu z kropką na początku albo w `scoop` jest „obok programu”: nigdy hurtem, pojedynczo wolno (RS-2, T431). |
| T740 | Po partii bez odpowiedzi okno czeka na pomocnika do 2 minut, czyta listę i dziennik i dopasowuje rzeczy po ścieżce i czasie od początku partii. „Przerwij” kończy czekanie od razu, a po nim albo po limicie program nic więcej w tej operacji nie wysyła do milczącej strony. Zapas na różnicę zegarów: 2 s w sieci, 0,1 s na dyskach komputera. |
| T741 | Przed tą listą idzie polecenie z nieistniejącym numerem, które czeka na koniec cudzej pracy i nic nie zmienia: inaczej lista pokazałaby pracę w połowie. |
| T742 | Rzecz znana tylko z listy wraca przez „Cofnij”, ale nie trafia do trwałego usunięcia w tej samej operacji. Usunięta jest tylko rzecz potwierdzona przez pomocnika albo wpisem `usuniecie` z `ok` i jej numerem; brak na liście niczego nie dowodzi. |
| T743 | Gdy nie wiadomo, gdzie jest jeden plik bazy danych, pozostałe zostają tam, gdzie są, ze zdaniem. |
| T744 | Po partii bez odpowiedzi dalsze partie tej samej operacji nie są wysyłane; zostają na miejscu z powodem. |
| T745 | Folder przeglądarki rozpoznaje stała lista wydawców i nazw. Profil jest na liście niezaznaczony, z ostrzeżeniem, a osobne pytanie jest tylko przed „Usuń trwale”. Folderów Microsoftu i Windowsa program po odinstalowaniu nie proponuje nigdy. |
| T746 | „Czyszczenie” podaje najstarszą i najnowszą datę skanów tych dysków, z których coś jest na liście. |
| T747 | Dziennik pisze „nie wiadomo” tylko tam, gdzie nikt nie policzył; policzone zero to „0 B”, a przerwane usunięcie to „usunięto część” z liczbą tego, co zniknęło i zostało. |
| T748 | O rzeczy z kodem `nie-wiadomo` żadne okno nie mówi, gdzie leży. |
| T749 | Deinstalator usuwa `move.json` tylko pusty: niepusty wskazuje niedokończone kopie. |
| T750 | Co najmniej 10 zwykłych plików z jednego polecenia leży w kwarantannie jako grupa: jeden opis, jeden plik stanu, jedna pieczęć, rzeczy pod numerami. Zmienia T614 i T616 (D60). Zmierzone prototypem na Windows 11: 10 000 plików 154 s → 10,6 s. |
| T751 | Partia okna rośnie do 1000 zamiast 200 (zmienia T613); grupa nie jest większa niż partia. |
| T752 | Numer rzeczy w grupie to numer grupy i numer rzeczy, więc protokół, dziennik i bilety nie zmieniają kształtu. |
| T753 | Zmiany nazw i usuwanie w jednej grupie robi jeden wątek, z jednym zrzutem po wszystkich. |
| T754 | Rzeczy z miejsc administratora idą w grupie po osiem, żeby zanik prądu nadal odbierał automatyczny powrót najwyżej ośmiu. |
| T755 | Plik otwarty w programie od razu wypada z grupy i czeka po niej osobno, żeby pozostałe nie były w tym czasie zajęte. |
| T756 | Stan grupy to dopisywane wiersze ze skrótem, z miejscem na dysku zajętym z góry; opis nigdy się nie zmienia. |
| T757 | Folder rzeczy i folder powrotu są sprawdzane raz na polecenie i trzymane otwarte, a prawa pliku rozpoznaje numer z tablicy plików. |
| T758 | Listę kwarantanny usługa trzyma w pamięci, a dziennik zmian dysku mówi, co przeczytać od nowa. |
| T759 | Dziennika zmian nie włączamy na dysku, który go nie ma: to ustawienie właściciela; tam lista czyta wszystko. |
| T760 | Okno dostaje z usługi samą różnicę listy i porównuje liczbę pozycji (zmienia T624). |
| T761 | Przy trwałym usuwaniu grupy wiersz „trwa usuwanie” zawsze czeka na dysk (wyjątek od T617). |
| T762 | Starych wpisów nie przerabiamy na grupy, a wersja do 1.2.0 nad grupą niczego nie rusza, więc blokady powrotu do starszej wersji nie ma. |
| T763 | Grupa ma drugą kopię opisu: jeden uszkodzony plik nie może odebrać drogi powrotu tysiącu rzeczy. Kosztuje jeden mały plik na grupę. |
| T764 | Skrócony dziennik pamięta, sprzed jakiej chwili brakujących wierszy się nie uzupełnia. |
| T765 | Wiersz „trwa usuwanie” niesie pliki i bajty tych rzeczy, które są inne niż w opisie, żeby dziennik podał prawdziwą liczbę także po przerwaniu. |
| T766 | Lista kwarantanny jest czytana z dysku w całości co najmniej co 10 minut, gdy ktoś na nią patrzy; w trakcie operacji czeka to na jej koniec. |
| T770 | Przenoszenie: kilka plików naraz, najwyżej 16; start od 4, z serwerem od 8, a przy dysku talerzowym albo nieznanym od 1; zostaje liczba, która w trakcie okazała się szybsza. |
| T771 | Porównanie kopii z oryginałem zostaje osobnym przejściem po całości i czyta kopię z dysku, a nie z pamięci. |
| T772 | Pierwszy kłopot zatrzymuje wszystkie przenoszone pliki, a przy kilku zajętych wynik podaje pierwszy według nazw. |
| T773 | Dwie nazwy jednego pliku nigdy nie są otwarte naraz; numer pliku bierze się z listy folderu. |
| T774 | Plik od 1 MB jest przy przenoszeniu czytany do 3 kawałków po 4 MB naprzód, razem najwyżej 64 MB pamięci. |
| T775 | Duży plik omija pamięć Windowsa tylko przy zapisie na dysk bez ruchomej głowicy. |
| T776 | Przenoszenie: jedno otwarcie i jedno pytanie na plik tam, gdzie się da; ostatnie sprawdzenie nie czyta ponownie uprawnień, bo ich zmianę widać po dacie. |
| T777 | Kopię do porównania otwierają dwa uchwyty, bo jeden bez pamięci Windowsa Defender otwiera dwa razy wolniej. |
| T778 | Przenoszenie z serwera i na serwer: naraz najwyżej tyle, ile przeszło w ostatniej sekundzie (1–32 MB, na początek 4 MB), a dłuższy plik sam. Przy dysku talerzowym albo nieznanym najwyżej 4 MB. Kilka dużych naraz dzieli jedno łącze: wolny serwer nie zdąży z żadnym, a po „Przerwij” zostaje resztka. |
| T779 | Listę strumieni pliku z serwera program czyta od razu do 16 KB, z dysku na miejscu od 1 KB: ksmbd ucina za długą listę bez błędu. |
| T780 | Wynik skanu składa kilka wątków, a spis plików jest czytany z wyprzedzeniem; kolejność i powtórne czytanie bez zmian. |
| T781 | Historia skanów jest w zstd z sumą kontrolną; `.rss.gz` otwiera się dalej. Budowanie i testy wymagają Node 22.15. |
| T782 | Rodzaj pliku poznaje się po literach końcówki, bez tworzenia tekstu z każdej nazwy. |
| T783 | Szukanie czyta najpierw nazwy po kolei, a słowa ścieżki sprawdza dopiero w drzewie. |
| T784 | Agent i usługa pytają harmonogram o cztery zadania naraz; zadanie, które nie odpowiedziało, jest pytane jeszcze raz, samo. |
| T785 | Duplikaty czytają cztery pliki naraz tylko z dysku bez ruchomej głowicy; brak odpowiedzi Windowsa znaczy po jednym. |
| T786 | Część duplikatów rośnie do 4 GB, gdy poprzednia trwała poniżej 8 s, i maleje po błędzie albo powyżej 20 s. Każdy dysk liczy to dla siebie, a część z kilku dysków bierze najmniejszą. |
| T787 | Plik powyżej 16 MB jest przy duplikatach czytany z wyprzedzeniem o 4 MB. |
| T788 | Dysk sieciowy: skan zaczyna od 8 folderów naraz i dochodzi do 32 tylko, dopóki serwer odpowiada szybko; po pierwszej odpowiedzi, która nie przyszła, pyta o 3, a gdy pytał już o więcej niż 8, każdy folder do 5 razy zamiast 3. Dysk na miejscu dalej po 4. |
| T789 | Kosz opróżnia wątek STA, bo z innego Windows robi to trzy razy wolniej. |
