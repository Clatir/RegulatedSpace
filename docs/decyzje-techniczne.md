# Decyzje techniczne (T)

Rozstrzygnięcia wykonawcze. Szukaj po numerze. Nowy zakres dla każdego wykonawcy przydziela sesja główna w `docs/postep.md`.

| Nr | Decyzja i powód |
| --- | --- |
| T1 | **Pomocnik to usługa Windowsa** (`RegulatedSpaceHelper`, konto LocalSystem, start na żądanie), nie zaplanowane zadanie. Zadanie z najwyższymi uprawnieniami działa na koncie użytkownika i dziedziczy jego zmienne środowiskowe (`COR_PROFILER`, `windir` w `HKCU\Environment`), więc zwykły program mógłby wstrzyknąć do niego kod. Usługa ich nie dziedziczy. Zamyka się sama 60 s po rozłączeniu ostatniego okna, więc nic nie działa w tle (D4). |
| T2 | **Gdy polecenie wyśle obcy program** działający na koncie użytkownika: może zeskanować dysk, przenieść plik do kwarantanny i go przywrócić, wyłączyć lub opóźnić autostart i zmienić usługę programu spoza listy chronionej. Wszystko to da się cofnąć w programie i jest w dzienniku. Nie może: usunąć na stałe, zmienić usługi Windowsa, dostać się do folderu Windowsa, plików rozruchowych, korzenia dysku ani plików pomocnika, podać komendy do uruchomienia, zapisać czegoś w miejscu, z którego plik nie pochodzi. Program z innego konta ani z sieci w ogóle się nie połączy. |
| T3 | **Cztery programy C#**: `rs-agent.exe` (zwykłe konto, proces potomny okna, linie JSON), `rs-service.exe` (usługa), `rs-admin.exe` (jedna operacja z oknem zgody), `rs-setup.exe` (instalacja, aktualizacja i odinstalowanie usługi; ma w środku dwa poprzednie). Okno programu nigdy nie rozmawia z usługą bezpośrednio. |
| T4 | **Bilet operacji**: trwałe usunięcie i zmianę usługi Windowsa usługa zapisuje jako bilet w folderze tylko dla administratora, a `rs-admin.exe` dostaje jego numer i opis (liczba plików, rozmiar). Opis w wierszu poleceń musi zgadzać się z biletem, więc szczegóły okna zgody mówią prawdę. Bilet jest jednorazowy i ważny 10 minut. |
| T5 | **Wersja pomocnika jest osobna** (`helper/version.json`: numer i suma źródeł). Zmiana źródeł bez podbicia numeru nie przechodzi `check-code`. Dzięki temu zwykła aktualizacja programu nie pyta o zgodę Windowsa. |
| T6 | **Wynik skanu** to jeden plik binarny z kolumnami (`docs/kontrakty.md`), zapisany przez usługę w `%ProgramData%\RegulatedSpace\scans`, tylko do odczytu dla użytkownika. Usługa nigdy nie pisze do folderu użytkownika. Program kopiuje plik do swojej historii, skompresowany. Sumy, drzewo, mapę, rodzaje i historię liczy czysty TypeScript w osobnym wątku, dzięki czemu testy działają na Linuksie. |
| T7 | **Jedno równanie bilansu**: zajęte według Windowsa (rozmiar − wolne z `GetDiskFreeSpaceEx`, więc z miejscem zarezerwowanym) = pliki + wiersze specjalne + niewyjaśnione. Próg 0,1% dotyczy ostatniego składnika. |
| T8 | **Plik z wieloma nazwami liczy się przy jednej, głównej nazwie**: najpierw nazwa spoza `\Windows\WinSxS`, potem najkrótsza pełna ścieżka, potem kolejność znaków. Pozostałe nazwy mają 0 B i odsyłacz do głównej. WinSxS pokazuje więc tylko to, co naprawdę dokłada. |
| T9 | **Aktualizacja programu ścieżką FI**: pobrany instalator sprawdzony sumą SHA-256 startuje po zamknięciu okna. Bez strażnika i pomocnika instalacji z RD, bo program nie działa w tle (D4). |
| T10 | **`ci-wyniki`**: zrzuty, logi i małe syntetyczne obrazy z Windowsa trafiają na tę gałąź zwykłymi commitami, każde zadanie do swojego folderu. |
| T100 | Trzy tożsamości jak w RD (zwykła, `Dev`, `Test`), rozpoznawane po znaczniku instalatora `rs-installed`; `RS_USER_DATA` daje folder danych testu. |
| T101 | Wywołania z okna przechodzą jedną bramą (`src/main/ipc/handle.ts`): tylko główna ramka własnego okna, argumenty sprawdzone, najwyżej 500 wierszy naraz. |
| T102 | Z uszkodzonych ustawień zostają czytelne części, kopia idzie do `settings.uszkodzone.json`. Pliku, którego nie da się odczytać, program nie nadpisuje. |
| T103 | `RS_AGENT_PATH` (atrapa pomocnika) działa tylko w programie niezainstalowanym. |
| T104 | Rozmiary zaokrąglone, z jednym miejscem po przecinku poniżej 100; dokładna liczba bajtów w dymku. Eksplorator ucina do trzech cyfr, więc ostatnia cyfra może się różnić, bajty nigdy. |
| T105 | Pasek przewijania listy dłuższej niż 10 mln px jest skalowany. |
| T106 | Najmniejsze okno 960×640. |
| T107 | Historia skanów: 4 ostatnie zostają zawsze, starsze (do 8) są rozrzedzane tam, gdzie leżą najgęściej, więc „co urosło w tym tygodniu” zawsze znajdzie skan sprzed około tygodnia. |
| T108 | Porównanie skanów idzie po ścieżkach. Wiersze zmian sumują się do zmiany plików, a z kontami do zmiany liczby Windowsa; drobne zmiany folderu mają wspólny wiersz „reszta”. |
| T109 | Rodzaj pliku: najpierw miejsce (Windows, gry, programy, kod), potem rozszerzenie. Każdy bajt należy do dokładnie jednego rodzaju. |
| T110 | **Skan przez foldery** (dyski sieciowe i wewnętrzne inne niż NTFS) działa w agencie, bo proces z podniesionymi prawami nie widzi liter sieciowych. Pyta tylko o listy folderów, więc nie otwiera plików. Numerowi pliku wierzy tylko na NTFS i tylko przy zgodnym rozmiarze. Trzy odpowiedzi „dysk zniknął” z rzędu kończą skan jednym wpisem o pominiętych folderach. |
| T111 | **Źródło kategorii „bezpieczne”** to strona producenta programu albo Microsoftu. Wpis na forum, także forum producenta, nie wystarcza: raporty o błędach, zrzuty pamięci, dzienniki CBS, Discord, Steam, Opera i Brave są „do przejrzenia”. |
| T112 | Kategorie ciasteczek i historii nie obejmują zapisanych haseł ani historii Firefoksa (leży w jednym pliku z zakładkami). |
| T113 | Pobrane pliki aktualizacji Windowsa są „do przejrzenia”, choć Microsoft opisuje ich usuwanie, bo opis dotyczy naprawy przy zatrzymanej usłudze. |
| T114 | Dodatki przeglądarek czyta proces główny okna, nie agent: to zwykłe pliki JSON na koncie użytkownika, a test działa na każdym systemie. |
