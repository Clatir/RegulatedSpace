# RegulatedSpace: specyfikacja

Zbuduj od zera **RegulatedSpace**, program na Windows 11, który odpowiada na cztery pytania:
1. Co dokładnie zajmuje dysk?
2. Co zamula komputer?
3. Których programów nie używam?
4. Które pliki mogę usunąć?

Najważniejsza jest prawdziwa liczba. Znam programy, które pokazują 5 GB, gdy Windows mówi o 400. Tutaj suma ma się zgadzać z Windowsem, a brakująca reszta ma mieć nazwę. Jeśli musisz wybierać między ładniejszym ekranem a pełnym skanem, wybierz pełny skan.

Ten plik jest wynikiem wywiadu z 28.12.2026. Moje decyzje mają numery **D1–D44**. Rozstrzygnięcia podjęte za mnie są w rozdziale 12 i trafiają do „Do przejrzenia”.

## 1. Warunki pracy: chmura

Praca odbywa się w sesji Claude Code **w chmurze**. Jedynym trwałym miejscem jest to repozytorium.

### Co działa inaczej w chmurze
- **Maszyna jest tymczasowa i linuksowa.** Trwałe jest tylko to, co wypchnięte. Wypychaj po każdym zamkniętym kroku.
- **`scripts/start.sh`** odtwarza narzędzia: Node z `.node-version`, `ntfs-3g`, .NET SDK do kompilacji pomocnika, zależności npm, hook gita i krótki test. .NET SDK nie jest zainstalowany domyślnie.
- **Hooki z `.claude/settings.json` w wątku projektu się nie uruchamiają**, a `~/.claude` jest pusty. Bramki zbuduj jako hook gita (`.githooks/`) i kontrolę w CI. Wzór: `Clatir/StrategyTester`.
- **Wykonawcy:** nie ma globalnych agentów. Użyj `general-purpose` z modelem i `effort` z `agents/wykonawca-*.md` w `claude-config` i poleceniem, żeby przeczytał ten plik oraz `.claude/wykonawca.md`.
- **GitHub:** `gh pr` i `gh issue` nie działają, bo używają GraphQL. Pull requesty twórz i scalaj przez `gh api repos/Clatir/RegulatedSpace/pulls`. Tagów nie da się wypchnąć, a gałęzi usunąć, więc tag i wydanie tworzy workflow po scaleniu do `main`.
- **Polecenia dłuższe niż 10 minut** uruchamiaj w tle. Na CI czekaj przez subskrypcję pull requesta, jeśli ją masz.
- **Prowadzi jedna sesja.** Jeśli jesteś koordynatorem projektu, uruchom jeden wątek prowadzący z całym tym dokumentem. Do `main` pisze naraz tylko on, a zadania wykonują równolegle jego wykonawcy (rozdział 11, „Równoległość prac”).

### Jak zbudować program na Windows bez Windowsa pod ręką
1. **Czytanie MFT oddziel od Windowsa.** Parser jest czystym kodem C# 5, który czyta ze strumienia: raz z woluminu, raz z pliku obrazu. Te same źródła kompilujesz dla Windowsa i do testów na Linuksie.
2. **Na Linuksie testuj na obrazach NTFS** z `mkntfs` i `ntfs-3g`. Ta droga jest sprawdzona przed wysłaniem zlecenia: na obrazie 64 MB z twardym dowiązaniem, dodatkowym strumieniem i plikiem rzadkim suma klastrów z MFT zgadza się z mapą zajętości co do klastra.
3. **Windowsem jest GitHub Actions** (`windows-latest`, dla publicznego repozytorium za darmo). Lekkie zadanie na Windowsie uruchamiaj też na gałęzi roboczej, gdy zmienia się pomocnik albo testy Windowsa. To wyjątek od zasady „CI tylko na PR”, bo inaczej błędy wyjdą dopiero na końcu paczki.
4. **Tam sprawdzasz naprawdę:** dysk VHDX z kompresją, WOF i folderem bez dostępu, skan dysku C: tej maszyny, autostart, usługi, zadania, kwarantannę, instalację i aktualizację. Maszyna znika po zadaniu, więc wolno na niej usuwać. To Windows Server, więc aplikacje ze Sklepu, część śladów użycia programów, kartę graficzną i OneDrive dopisz do odbioru.
5. **Okna zgody Windowsa tam nie zobaczysz**, bo te maszyny mają je wyłączone. Testuj to, co się da: program do trwałego usuwania wymaga uprawnień w manifeście, a uruchomiony ze zwykłego konta odmawia. Prawdziwe okno sprawdzam ja.
6. **Wyniki z Windowsa muszą do Ciebie wrócić.** Jeśli nie pobierzesz logów ani artefaktów, wypisz błędy jako adnotacje zadania, a zrzuty i małe obrazy testowe niech workflow zapisze na osobnej gałęzi `ci-wyniki`. Tylko dane syntetyczne.
7. **Ekrany** oglądaj na Linuksie: Electron pod `xvfb` z atrapą pomocnika, jak w RD. Obejrzyj zrzut każdego ekranu, zanim zamkniesz etap.

## 2. Metodyka: skopiuj, nie wymyślaj

Pracujesz tak jak w moich trzech projektach. Zasady już istnieją, więc przenieś je z repozytoriów i zmień tylko to, co dotyczy tego programu. Repozytoria źródłowe są **tylko do odczytu**. RegulatedDay, FinancialIntel i StrategyTester są publiczne, więc sklonuj je zwykłym `git clone`.

| Co | Skąd |
| --- | --- |
| Zasady ogólne i opisy wykonawców | `Clatir/claude-config` (prywatne, podpięte do sesji). Czytaj, ale nie kopiuj do publicznego repozytorium. Gdy go nie ma, nie przerywaj pracy: wystarczą odpowiedniki z RegulatedDay |
| Skill `profil-decyzji` z sumą `SHA256` | `Clatir/RegulatedDay` (stan 36452d6), zgodny ze źródłem |
| Skill `etap`, układ `docs/`, krótki `CLAUDE.md` jako indeks, `.claude/rules/` z `paths:` | RegulatedDay |
| Tabela prac przed etapem (decyzja FI D96) i pomiar przeglądów (FI D107) | `Clatir/FinancialIntel` (stan 61accf1), skill `etap` |
| `scripts/check-context.mjs`, `profile-sum.mjs`, `check-code.mjs`, `check-node.mjs`, `release-notes.mjs`, `next-version.mjs`, CI, `build-windows.cmd` | RegulatedDay, bez części telefonu |
| Hook gita, kontrola danych osobistych przed commitem, wydanie bez wypychania tagu | `Clatir/StrategyTester` |

Przeniesiony plik zaczyna się od `// adapted from RD <ścieżka> @ <hash>` (dla FI podobnie). Gdy projekty się różnią, wygrywa RegulatedDay, bo jest najnowszy. Wyjątek to równoległość: RD opisuje ją najsłabiej, więc obowiązuje rozdział 11.

**Rytm pracy (D40).** Komunikat „Przed etapem N” do mnie, pytania przez AskUserQuestion z rekomendacją i **pauza po etapie do mojego „dalej”**. Jedna paczka to jeden PR i jedno wydanie.

**Poziom przeglądu:** `xhigh` dla silnika skanu, pomocnika z uprawnieniami, kwarantanny, trwałego usuwania i zmian w systemie; `high` dla reszty kodu; `medium` dla dokumentów. Gdy `/code-review` nie jest dostępny, użyj świeżego subagenta tylko do odczytu.

**Dowód zamiast deklaracji.** Punkt w `docs/gotowe.json` zamykasz dopiero z wynikiem polecenia, biegu CI albo obejrzanym zrzutem.

**Załóż `.claude/profil-projektu.md`** z dodatkowymi strefami „zawsze pytaj”:
- co pomocnik może zrobić bez zgody Windowsa,
- nowa kategoria w grupie „bezpieczne”,
- lista usług Windowsa do zmiany,
- lista chronionych programów i folderów,
- próg dokładności skanu.

Do dziennika korekt wpisz od razu trzy odpowiedzi inne niż przewidywania: pełne nazwy i ścieżki od razu (D9, wyjątek od R15), pierwsze usuwanie na PC zamiast w maszynie wirtualnej (D44), trwałe usuwanie zawsze ze zgodą Windowsa (D24, wyjątek od R2).

## 3. Zasady, których nie wolno złamać

1. **Skan jest zawsze pełny.** Nie ma szybkiego trybu, który pomija foldery. Pominięte miejsce ma ścieżkę i powód.
2. **Skan niczego nie zmienia** i nigdy nie pobiera plików z chmury.
3. **Nic nie znika bez mojego kliknięcia** (D5), także po upływie terminu kwarantanny.
4. **Trwałe usunięcie i zmiana usługi Windowsa zawsze pokazują okno zgody Windowsa** (D24).
5. **Pomocnik z uprawnieniami traktuje każde polecenie tak, jakby wysłał je obcy program** (rozdział 10).
6. **Brak danych to „nie wiadomo”.** Bez zgadywania i bez obiecanych procentów przyspieszenia.
7. **Ta sama rzecz ma tę samą liczbę na każdym ekranie.** Liczy się rozmiar na dysku, a plik z wieloma nazwami liczy się raz.
8. **Rejestru nie czyścimy** (D29). Zmieniasz tylko wpisy autostartu, usług i zadań, każdy z zapisem poprzedniej wartości.
9. **Nazwy plików, ścieżki i wyniki skanów zostają na komputerze.** Do publicznego repozytorium nie trafiają też w testach, zrzutach, commitach ani raportach.
10. **Bez asystenta AI i telemetrii.** Sieć służy tylko do aktualizacji i ma wyłącznik.

## 4. Podstawy

- **D1** Cel: wiem dokładnie, co zajmuje dysk, i znikają programy, których nie używam. Gdy coś trzeba odłożyć, te dwie rzeczy mają pierwszeństwo.
- **D2** Działa na PC i laptopie, na każdym osobno. Bez wspólnego folderu na OneDrive.
- **D3** Nazwa RegulatedSpace, publiczne repozytorium `Clatir/RegulatedSpace`, bez moich danych.
- **D4** Program działa tylko wtedy, gdy go otworzę: bez ikony przy zegarze, autostartu, zadań w tle i powiadomień.
- **D5** Nigdy nie usuwa niczego sam.
- **D6** Wygląd 6a z RegulatedDay i Financial Intel, wersja ciemna, menu boczne, zielony akcent. Tokeny i komponenty przenieś z RD.
- **D7** Ekran startowy to lista zadań od największego zysku.
- **D8** Po otwarciu widać ostatni wynik z datą. Nowy skan rusza po kliknięciu.
- **D9** Pełne nazwy techniczne i ścieżki widać od razu, bez rozwijania. Interfejs po polsku.

## 5. Skan dysku

- **D10** Dokładność: suma różni się od zajętego miejsca według Windowsa **najwyżej o 0,1%**. Reszta ma wiersz „Niewyjaśnione” z kwotą. Gdy próg nie jest spełniony, wynik ma widoczny napis „skan niepełny” i listę powodów.
- **D11** Dyski: C:, pozostałe wewnętrzne i sieciowe. Bez USB.
- **D12** OneDrive osobno: ile zajmuje na dysku, a ile w chmurze.
- **D13** Cztery widoki tego samego wyniku: drzewo folderów od największych, mapa prostokątów, największe pliki, podział na rodzaje (gry, filmy, programy, system i inne).
- **D14** Historia: co przybyło i ubyło od ostatniego skanu.
- **D15** Z wyniku mogę otworzyć folder, usunąć z „Cofnij”, przenieść na inny dysk, zostawić tylko w chmurze i oznaczyć „nie ruszać”. Które akcje wchodzą kiedy, mówi rozdział 11.

**Jak liczyć na dysku NTFS**
- Czytaj tablicę plików (MFT) bezpośrednio z woluminu, z uprawnieniami administratora. Chodzenie po folderach zostaje jako sposób zapasowy dla dysków sieciowych i innych systemów plików.
- Licz przydzielone klastry, nie długość pliku. Uwzględnij pliki rzadkie, skompresowane, dodatkowe strumienie danych i pliki skompresowane przez Windows (WOF), których treść siedzi w strumieniu `WofCompressedData`.
- Plik z kilkoma nazwami (twarde dowiązania, na przykład w WinSxS) licz raz i pokaż, gdzie ma pozostałe nazwy.
- Nie wchodź przez dowiązania i punkty montowania, bo policzysz to samo dwa razy.
- Osobne wiersze dostają: MFT i metadane, indeksy folderów, dziennik zmian, kopie w tle z „System Volume Information”, miejsce zarezerwowane przez Windows, plik stronicowania i hibernacji.
- Zajęte miejsce według Windowsa odczytaj przed skanem i po nim. Pokaż, ile zmieniło się w trakcie.
- Do metadanych plików z OneDrive wystarczy `FILE_READ_ATTRIBUTES`. Prośba o odczyt treści potrafi uruchomić pobieranie.
- Dysk sieciowy: pokaż tylko to, do czego konto ma dostęp, i napisz to wprost. Próg 0,1% go nie dotyczy. Proces z podniesionymi uprawnieniami zwykle nie widzi zmapowanych dysków użytkownika, więc ten skan robi zwykły proces.

Wynik liczy się w milionach plików. Trzymaj go w zwartym pliku na komputerze, a do okna wysyłaj tylko widoczne wiersze.

## 6. Co zamula

- **D16** Zamula w grach, przy włączonym VirtualBoxie i losowo. Te trzy sytuacje są podstawą odbioru.
- **D17** Każda zmiana ma pomiar przed i po: czas startu, procesor, pamięć. Bez pomiaru program nie twierdzi, że pomogło.
- **D18** Sprawdza autostart, zaplanowane zadania, usługi, dodatki do przeglądarek i Eksploratora, procesy na żywo oraz temperatury i stan dysków.
- **D19** Program z autostartu można wyłączyć i włączyć z powrotem, tak jak w Menedżerze zadań, albo opóźnić o kilka minut.
- **D20** Usługi programów można zmieniać. Usługi Windowsa tylko z krótkiej, sprawdzonej listy.
- **D21** Losowe przycięcia: włączam nagrywanie przed grą i trwa ono, aż je wyłączę. Gdy zamuli, naciskam skrót, a program zachowuje ostatnie 2 minuty i pokazuje winnych.
- **D22** Osobne ostrzeżenie, które mówi, co przestanie działać, przed zmianą: Vanguard (bez niego nie ruszy LoL), Defender i zabezpieczenia, OneDrive (dane moich aplikacji), Tailscale i SSH, Argus Monitor (wentylatory), Regulated Day.

**Wskazówki**
- Stan autostartu trzymaj tam, gdzie Menedżer zadań (`StartupApproved`), żeby oba programy pokazywały to samo.
- Czas startu jest w dzienniku `Diagnostics-Performance/Operational`, zdarzenia 100 i dalsze. Nie przy każdym starcie powstają; wtedy pokaż „nie wiadomo”. Odróżnij szybkie uruchamianie od pełnego startu.
- Nagranie musi rozróżnić przyczyny: procesor, pamięć, kolejkę dysku, kartę graficzną i czas przerwań sterowników. Samo nagrywanie ma zużywać najwyżej 2% procesora na sześciordzeniowym i5-8400.
- **Żadnego własnego ani dołączonego sterownika jądra.** Defender oznacza WinRing0 jako podatny, a Vanguard blokuje podatne sterowniki. Temperatury bierz z interfejsów, które ich nie wymagają: karta przez NVML, dyski przez SMART i NVMe, procesor z Data API programu Argus Monitor, jeśli jest włączone. W pozostałych przypadkach napisz „brak danych”.
- Nie wstrzykuj niczego do gier i nie rysuj nic nad nimi.
- Lista usług Windowsa ma najwyżej 10 pozycji, każda z powodem i skutkiem. Zatwierdzam ją ja, do tego czasu zmiana jest wyłączona. Nigdy nie ma na niej aktualizacji, zabezpieczeń, zapory, sieci, dźwięku ani SSH.

## 7. Usuwanie i kwarantanna

- **D23** Domyślnie wszystko trafia do kwarantanny na 14 dni. Mogę opróżnić ją wcześniej, a przy każdym usuwaniu wybrać też „Usuń trwale” z pominięciem kwarantanny.
- **D24** Trwałe usunięcie i każda zmiana usługi Windowsa pokazują okno zgody Windowsa **za każdym razem**, jedno na operację, nie na plik. Poza tym Windows pyta tylko przy instalacji.
- **D25** Bez punktów przywracania. Wystarczy „Cofnij”.

**Jak ma działać**
- Kwarantanna leży na tym samym dysku co plik, więc przeniesienie jest natychmiastowe. Program mówi wprost, że miejsce wróci dopiero po opróżnieniu.
- Przywrócenie oddaje plik na stare miejsce, z tymi samymi uprawnieniami, datami i strumieniami. Gdy miejsce jest zajęte, powstaje druga kopia i nic nie zostaje nadpisane.
- Po 14 dniach pozycja trafia na górę listy zadań jako „gotowe do usunięcia” i czeka na mnie.
- Przed trwałym usunięciem widać liczbę plików, rozmiar i ścieżki. Przycisk nazywa się „Usuń trwale: 4,2 GB”.
- Dziennik operacji: co, kiedy, skąd, ile miejsca i czy da się cofnąć.
- Kwarantanna nie obejmie resztek aktualizacji Windowsa, opróżniania Kosza ani odinstalowania programu. Te pozycje mają napis „bez cofnięcia”. Dwie pierwsze wymagają zgody z D24, a odinstalowanie prowadzi deinstalator danego programu i pyta po swojemu.

## 8. Nieużywane programy

- **D26** Próg to suwak, na start 6 miesięcy.
- **D27** Gdy nie wiadomo, kiedy program był używany, pokazuje „nie wiadomo” i nie sugeruje usunięcia. Od instalacji zbiera też własną historię uruchomień.
- **D28** Pokazuje rozmiar i datę ostatniego użycia, uruchamia własny deinstalator programu, a potem szuka pozostawionych folderów. Po jednym programie naraz.
- **D29** Rejestru po odinstalowaniu nie rusza.
- **D30** Proponuje usunięcie aplikacji wbudowanych w Windowsa, jeśli da się je bezpiecznie usunąć i wrócić do nich ze Sklepu.
- **D31** Nie oznacza jako nieużywane: sterowników i zabezpieczeń, programów potrzebnych raz w roku i programów na studia.

**Wskazówki**
- Windows nie ma jednego pewnego miejsca z tą datą. Zestaw kilka śladów: UserAssist, Prefetch, SRUM, BAM, a dla gier dane launcherów. Przy dacie pokaż jej źródło.
- „Nieużywany” wolno napisać tylko wtedy, gdy program jest zainstalowany dłużej niż próg, a ślady obejmują cały ten okres. SRUM zwykle sięga 30–60 dni, więc sam nie wystarczy.
- Własna historia powstaje bez pracy w tle: przy każdym otwarciu program odczytuje ślady Windowsa i dopisuje nowe daty.
- Sterowniki i zabezpieczenia rozpoznaje sam. „Raz w roku” i „na studia” zaznaczam ja przyciskiem „Zostaw”, z powodem.
- Folder pozostały po programie jest propozycją do przejrzenia i trafia do kwarantanny. Folder, z którego korzysta inny program, nie jest pozostałością.

## 9. Czyszczenie, stare pliki i to, co urosło

- **D32** Wolno proponować: pliki tymczasowe i logi Windowsa, cache programów i przeglądarek, resztki aktualizacji i poprzedni Windows, cache gier i karty graficznej, Kosz i stare pliki z Pobranych, zrzuty pamięci. Cache narzędzi programisty tylko widać w skanie.
- **D33** Trzy grupy: bezpieczne, do przejrzenia, nie ruszać.
- **D34** Zaznaczam kategorie i zatwierdzam.
- **D35** Gdy program jest otwarty, pomija jego cache i mówi o tym. Obok jest przycisk wymuszonego zamknięcia.
- **D36** Ciasteczka, historia i zalogowane konta to osobny wybór, domyślnie wyłączony.
- **D37** Nigdy nie proponuje danych moich aplikacji na OneDrive ani repozytoriów i folderów z kodem.
- **D38** Osobny ekran: duże i dawno nieotwierane pliki.
- **D39** Osobny widok: co urosło w tym tygodniu.

**Katalog kategorii** to dane, nie kod rozsiany po ekranach. Każda pozycja ma: ścieżki, program, który jest właścicielem, grupę, skutek usunięcia, sposób odtworzenia i źródło, z którego wiadomo, że to bezpieczne. Folder bez źródła nigdy nie trafia do grupy „bezpieczne”.

- **WinSxS nigdy nie usuwaj ręcznie.** Użyj narzędzi Windowsa (DISM `/StartComponentCleanup`). Bez `/ResetBase`, bo po nim nie da się odinstalować aktualizacji.
- **Prefetch nie jest śmieciem.** Pomaga w starcie programów i jest źródłem dat dla rozdziału 8.
- **Cache shaderów idzie do przejrzenia.** Po usunięciu gry mogą przez chwilę przycinać, a właśnie z tym walczymy.
- **Wymuszone zamknięcie:** najpierw zwykła prośba, potem osobne kliknięcie z ostrzeżeniem o niezapisanej pracy. Nigdy dla programów z D22.
- **Data ostatniego otwarcia** bywa w Windowsie wyłączona. Sprawdź `fsutil behavior query disablelastaccess`. Gdy jest wyłączona, pokaż datę zmiany i tak ją nazwij.

## 10. Uprawnienia i technika

- **D41** Pracujesz w chmurze Claude Code. Jedynym trwałym miejscem jest repozytorium na GitHubie, a Windowsem do testów GitHub Actions.
- **D42** Electron i mały pomocnik w C#, jak w RD: ten sam stos i przypięte wersje, bez natywnych modułów Node, C# 5 kompilowany przez `csc.exe` na Windowsie i Roslyn na Linuksie. Z RD przenieś instalator, aktualizacje, komunikację z pomocnikiem, menu boczne, okna, „Cofnij” i granice błędów.

**Różnica wobec RD.** RD instaluje się bez uprawnień i tak samo się aktualizuje. Tutaj okno programu może zostać takie samo, ale pomocnik działa jako administrator, więc:
- leży w `Program Files`, w folderze, do którego może pisać tylko administrator, i nie ładuje nic z innych miejsc,
- instaluje się raz, za zgodą Windowsa; o zgodę pyta ponownie tylko aktualizacja, która zmienia samego pomocnika,
- zna zamkniętą listę poleceń i nigdy nie przyjmuje dowolnej komendy ani programu do uruchomienia,
- sprawdza ścieżkę na otwartym uchwycie, nie na napisie, i nie podąża za dowiązaniami, żeby nikt nie podmienił folderu w trakcie,
- listę kwarantanny trzyma w miejscu dostępnym tylko dla administratora i przywraca pliki wyłącznie tam, skąd je wziął,
- włącza tylko to, co sam wcześniej wyłączył.

**Bez okna Windowsa** pomocnik może skanować, przenieść do kwarantanny i przywrócić plik, wyłączyć lub opóźnić autostart i zmienić usługę programu spoza listy z D22. **Z oknem Windowsa** trwale usuwa i zmienia usługi Windowsa; robi to osobny program uruchamiany na jedną operację.

**Odmawia zawsze:** folderu Windowsa poza opisanymi kategoriami, plików rozruchowych, własnych plików i korzenia dysku.

Sposób uruchamiania pomocnika (usługa albo zadanie Windowsa) wybierz sam i zapisz jako decyzję T, z opisem, co się stanie, gdy polecenie wyśle mu obcy program.

## 11. Kolejność pracy

- **D43** Pierwsze wydanie to sam skan, drugie „Co zamula”. Reszta w kolejnych paczkach.
- **D44** Pierwsze usuwanie na prawdziwym komputerze robię ja, na PC, po przejściu testów automatycznych. Wydania możesz publikować wcześniej.

Przed każdą paczką zapisz podział na równoległych wykonawców, model, thinking, szacunek z godziną końca i zysk czasu wobec pracy po kolei. Modelu sesji głównej nie zmieniaj w środku etapu. Domyślnie: Opus xhigh dla silnika, pomocnika i kwarantanny; Sonnet high dla ekranów na gotowej logice; sesja główna Opus high.

| Paczka | Etap | Gotowe, gdy |
| --- | --- | --- |
| **0.1.0 Skan** | **E0 Fundament** | Program instaluje się i uruchamia na maszynie z Windowsem w CI (Windows 11 to punkt odbioru), testy na Linuksie i Windowsie są zielone, aktualizacja do następnej wersji działa w CI, pomocnik odrzuca nieznane polecenie i ścieżkę spoza zakresu |
| | **E1 Silnik skanu** | Na obrazach NTFS (Linux) i dysku VHDX (Windows) suma zgadza się co do klastra. Obejmują one twarde dowiązania, strumienie, pliki rzadkie, skompresowane i WOF, dowiązania, bardzo długie ścieżki i folder bez dostępu. Drugi, prosty skaner napisany przez wykonawcę, który zna tylko ten dokument, daje te same sumy folderów. Na dysku C: maszyny z GitHub Actions różnica wobec Windowsa wynosi najwyżej 0,1% |
| | **E2 Ekrany skanu** | Cztery widoki pokazują te same liczby, działa historia, otwieranie folderu i „nie ruszać”. Skan nie pobiera pliku zastępczego utworzonego w teście przez Cloud Files API. Mój dysk C: i prawdziwy OneDrive to punkty odbioru |
| **0.2.0 Co zamula** | **E3 Spis i pomiar** | Lista autostartu zgadza się z Menedżerem zadań, pomiar startu i obciążenia zapisuje stan „przed” |
| | **E4 Zmiany i nagrywanie** | Każda zmiana ma „Cofnij”, które przywraca dokładnie poprzedni stan. Nagranie sztucznie wywołanego przycięcia wskazuje właściwy proces |
| **0.3.0 Programy** | **E5 Kwarantanna** | Plik wraca z tymi samymi uprawnieniami, datami i strumieniami. Przerwanie w dowolnym momencie nie gubi pliku. Program do trwałego usuwania odmawia na zwykłym koncie, a okno zgody jest punktem odbioru |
| | **E6 Nieużywane programy** | Przy każdej dacie jest źródło, a program bez śladów ma „nie wiadomo”. Pozostałe foldery trafiają do kwarantanny. Działa „Usuń” ze skanu |
| **0.4.0 Czyszczenie** | **E7 Kategorie** | Każda kategoria ma źródło i test na sztucznych plikach. Nic z D37 nie pojawia się w propozycjach. Program otwarty w trakcie jest pominięty |
| **1.0.0 Całość** | **E8 Stare pliki i chmura** | Działa ekran dużych i starych plików, „co urosło”, przenoszenie na inny dysk i zostawianie tylko w chmurze |
| | **E9 Przegląd końcowy** | Świeży subagent szukał powodu, żeby nie ufać liczbom i usuwaniu, a każde potwierdzone znalezisko jest naprawione |

### Równoległość prac

Dotyczy budowania projektu, a nie działania gotowego programu. **Domyślnie wszystko, co niezależne, idzie naraz.** Praca po kolei wymaga jednego zdania powodu w postępie.

**Zasady**
1. **Najpierw kontrakt.** Zanim ruszą wykonawcy, sesja główna zapisuje i wypycha to, co ich łączy: typy, komunikację okna z pomocnikiem, listę poleceń pomocnika, format wyniku skanu, format kwarantanny. Dzięki temu ekrany powstają na danych próbnych, zanim gotowy jest silnik.
2. **Dziel najdrobniej, jak się bezpiecznie da:** po funkcjach i po warstwach (silnik, pomocnik, ekrany, testy na Windowsie, dokumenty).
3. **Do 5 wykonawców naraz**, każdy we własnym drzewie (`isolation: "worktree"`), z listą plików, które wolno mu zmieniać, własnym zakresem numerów T i warunkiem „gotowe, gdy”. Dwóch wykonawców nie zmienia tego samego pliku. Nawigację, `api.ts`, `package.json`, rejestry decyzji i postęp zmienia tylko sesja główna.
4. **Bez czekania na całą falę.** Gdy jeden wykonawca kończy, od razu dostaje następne niezależne zadanie. Czekanie na CI, przegląd albo obliczenia to czas na inną pracę.
5. **Sesja główna** pisze kontrakty, sprawdza zmiany w kolejności napływu, łączy je w gałęzi paczki i po każdym połączeniu uruchamia powiązane testy. Pełny zestaw uruchamia raz, przed pull requestem.
6. **Ciężkie zadania po jednym.** Maszyna ma około 4 rdzeni, 16 GB pamięci i 30 GB dysku, więc pełne E2E i budowanie nie idą równolegle ze sobą. Nowe drzewa dostają dowiązanie do `node_modules` zamiast własnej instalacji.
7. **CI też równolegle.** Testy na Windowsie podziel na osobne zadania: skan, pomocnik, zmiany w systemie, kwarantanna, instalacja z aktualizacją.
8. **Przeglądy równolegle:** osobny recenzent tylko do odczytu dla każdego obszaru ryzyka.
9. **Gdy kończy się limit użycia**, dokończ i wypchnij zaczęte zadania, zamiast otwierać nowe.

**Czego nie dzielić:** scaleń do `main`, wydań, listy poleceń pomocnika i silnika kwarantanny z trwałym usuwaniem. Każdą z tych rzeczy robi w danej chwili jeden wykonawca albo sesja główna, bo błąd na styku kosztowałby pliki albo uprawnienia.

**Plan fal.** To punkt wyjścia. Popraw go, jeśli zależności w kodzie okażą się inne.

| Fala | Idzie naraz |
| --- | --- |
| **1. Fundament (E0)** | okno programu i wygląd z RD · szkielet pomocnika z odmowami · CI, instalator i aktualizacje · dokumenty, `start.sh` i hook gita |
| **2. Skan (E1, E2) i początek E3** | parser MFT · drugi, niezależny skaner i generator obrazów NTFS, bez wglądu w kod parsera · format wyniku, sumy i historia · ekrany skanu na danych próbnych · odczyt autostartu, zadań i usług |
| **3. Co zamula (E3, E4) i kwarantanna (E5)** | pomiar i nagrywanie · zmiany z „Cofnij” · ekrany „Co zamula” · silnik kwarantanny · testy przerwania i przywracania na Windowsie |
| **4. Programy, czyszczenie, stare pliki (E6–E8)** | ślady użycia i historia uruchomień · deinstalacja i pozostałe foldery · katalog kategorii z testami · ekrany programów i czyszczenia · duże pliki, przenoszenie i OneDrive |
| **5. Przegląd (E9)** | recenzenci: liczby, usuwanie, uprawnienia, spójność ekranów |

Równoległość nie zmienia kolejności wydań (D43). Kod zrobiony na zapas czeka na gałęzi swojej paczki i nie wchodzi do wcześniejszego wydania.

W postępie prowadź tabelę: zadanie, wykonawca, gałąź, pliki, stan, czas. Po każdej fali dopisz, ile trwała i co wstrzymywało resztę, i popraw podział następnej.

### Wybory wykonawcy (do przejrzenia)
- **Wygląd ekranów (E2 i dalej):** układ według wzorów z RD i FI. Zapisz zrzut wybranego i jednego innego wariantu, żebym mógł zmienić zdanie.
- **Skrót do nagrywania (E4):** taki, który nie koliduje z grami ani z polskimi znakami (AltGr), zmieniany w ustawieniach.
- **Usługi Windowsa:** propozycja listy z powodem i skutkiem. Program pokazuje listę i tłumaczy, przycisk zmiany jest wyłączony do mojego zatwierdzenia.
- **Pomiar następnego startu Windowsa:** nie buduj bez mojej zgody.

### Lista odbioru dla mnie
W `docs/odbior.md` zbieraj tylko to, czego nie sprawdzi CI. Każdy punkt ma trzy części: jak sprawdzić, oczekiwany efekt, co oznacza błąd. Ta lista **nigdy nie wstrzymuje pracy**. Na pewno trafią tam: skan mojego dysku i zgodność z Windowsem, OneDrive, okno zgody Windowsa, nagranie przycięcia w grze, temperatury, pierwsze usuwanie na żywo.

Mój dysk skanuję ja. Jeśli podam Ci wynik, do repozytorium trafia tylko „przechodzi” albo „nie przechodzi”.

### Bezpieczeństwo testów
- Testy zmieniają pliki tylko w folderze tymczasowym testu, na testowym obrazie albo na jednorazowej maszynie w GitHub Actions.
- Wersja testowa pomocnika odmawia każdej ścieżki poza wskazanym miejscem testu, i to sprawdza osobny test.
- Zanim opublikujesz wydanie z usuwaniem (0.3.0), świeży subagent szuka sposobu, żeby program usunął coś, czego nie powinien. Potwierdzone znaleziska blokują wydanie.

## 12. Rozstrzygnięte za mnie: do przejrzenia

Wpisz to do `docs/postep.md`, sekcja „Do przejrzenia”.

1. Termin kwarantanny niczego nie usuwa, tylko proponuje opróżnienie. Wynika z D5.
2. Własna historia uruchomień powstaje przy otwarciu programu, bo D4 wyklucza pracę w tle.
3. „Co urosło w tym tygodniu” porównuje z ostatnim skanem sprzed co najmniej 7 dni i pokazuje jego datę, bo skan nie rusza sam.
4. Maszyn wirtualnych, dokumentów, zdjęć i zapisów gier nie wykluczyłem. Widać je w skanie i na liście starych plików, ale nigdy nie są „bezpieczne” ani zaznaczone hurtem.
5. Dyski sieciowe są tylko do oglądania. Kwarantanna na nich nie działa, więc usunięcie byłoby ostateczne.
6. „Usuń” ze skanu pojawia się w 0.3.0, razem z kwarantanną. Wcześniej nie dałoby się tego cofnąć.
7. „Przenieś” działa dla moich plików. Dla programów i systemu nie, bo przestałyby działać.
8. Stare pliki z Pobranych: suwak, na start 90 dni, zawsze do przejrzenia.
9. Lista zadań ma dwie części, „Miejsce” (GB) i „Szybkość” (sekundy), bo tych zysków nie da się uczciwie ułożyć w jednej kolejce.
10. Folder Windowsa i pliki rozruchowe są zablokowane na twardo. To wyjątek od zasady „ostrzegaj, nie blokuj”, bo chodzi o działanie komputera.
11. Nieużywane programy idą przed czyszczeniem, bo to drugi cel z D1.

## 13. Czego nie robić

- Nie dodawaj „przyspieszacza pamięci”, defragmentacji SSD ani czyszczenia rejestru.
- Nie wyłączaj zabezpieczeń, aktualizacji ani ochrony systemu, żeby pokazać lepszy wynik.
- Nie kopiuj cudzych list czyszczenia (na przykład winapp2) bez sprawdzenia licencji i każdej pozycji.
- Nie luzuj progu 0,1% i nie wyłączaj testu, żeby przeszedł.
- Nie zmieniaj nic w RegulatedDay, FinancialIntel, TradingJournal, StrategyTester ani claude-config.
