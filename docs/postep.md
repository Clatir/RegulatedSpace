# Postęp

Stan bieżący i kolejka (≤ 20 KB). Zamknięte wpisy: `docs/archiwum/`.

## Teraz
- **Tryb samodzielny do 29.12.2026, 17:07** (czas warszawski; start 28.12.2026, 17:07). Raport do właściciela co pół godziny, o :15 i :45.
- Gałąź paczki 0.1.0: `claude/hopeful-bardeen-1arrvc`, [PR #1](https://github.com/Clatir/RegulatedSpace/pull/1). Dwie rundy przeglądu zamknięte.
- Następny krok: zielone CI na PR #1, scalenie, sprawdzenie wydania 0.1.0. Potem PR 0.2.0 z `claude/w-paczka-2`.
- Kod 0.2.0–1.0.0 czeka na gałęziach: `claude/w-paczka-2` → `claude/w-programy` → `claude/w-czyszczenie` → `claude/w-stare`; każda zawiera poprzednią.
- Zmiany w `helper/**` wypchnięte w trakcie biegu „Windows (gałąź robocza)” anulują go: łączyć po biegu albo świadomie.

## Zadania
| Zadanie | Wykonawca | Gałąź | Zakres T | Stan |
| --- | --- | --- | --- | --- |
| W1 Okno, wygląd, ustawienia, atrapa pomocnika | Sonnet high | `claude/w-okno` | T100–T106 | scalone |
| W2 Pomocnik: usługa, agent, instalacja, odmowy | Opus xhigh | `claude/w-pomocnik` | T130–T179 | scalone |
| W3 CI, instalator, aktualizacje, wydanie | Opus high | `claude/w-ci` | T180–T209 | scalone |
| W4 Parser MFT i zapis wyniku | Opus xhigh | `claude/w-parser` | T210–T239 | scalone |
| W5 Generator obrazów NTFS i niezależny skaner | Opus xhigh | `claude/w-skaner` | T240–T259 | scalone |
| W6 Ekrany skanu i „Do zrobienia” | Sonnet high | `claude/w-ekrany` | T260–T279 | scalone |
| Silnik wyniku, historia, skan przez foldery, katalog, odczyt autostartu i czujników, nagrywanie | sesja główna | gałąź paczki | T107–T129 | gotowe |
| W6b Ekran „Co zamula” (0.2.0) | Sonnet high | `claude/w-ekrany` | T264–T279 | w paczce 0.2.0 |
| W7 Zmiany w systemie z „Cofnij” (0.2.0) | Opus xhigh | `claude/w-zmiany` | T280–T309 | trwa |
| W8 Silnik kwarantanny (0.3.0) | Opus xhigh | `claude/w-kwarantanna` | T310–T339 | trwa |
| Programy i ślady użycia (0.3.0) | sesja główna | `claude/w-programy` | T121–T129 | gotowe; ekrany (W10) połączone |
| W9 Przenoszenie i zwalnianie z chmury (1.0.0) | Opus xhigh | `claude/w-przenoszenie` | T340–T359 | trwa |
| W10 Ekrany programów i kwarantanny (0.3.0) | Sonnet high | `claude/w-okna-programy` | T360–T379 | w paczce 0.3.0 |
| Przeglądy 0.1.0 | świeże subagenty | tylko odczyt | T380–T389 (silnik) | zamknięte |
| Porównanie z pomysłami z RegulatedDay, FinancialIntel i Trading Journal | świeże subagenty | tylko odczyt | T147–T152 | zamknięte; braki niżej |

## Decyzje w trybie samodzielnym
| Co | Opcje | Wybór i powód | Commit | Jak cofnąć |
| --- | --- | --- | --- | --- |
| Kod odczytu z 0.2.0 na gałęzi 0.1.0 | wydzielić na osobną gałąź · zostawić bez ekranu | Zostaje: tylko odczytuje, żaden ekran 0.1.0 go nie woła, a rozdzielenie splecionych commitów grozi błędem. Ekran i zmiany w systemie czekają na 0.2.0 | 97c2a0b | `git revert` commitów „Odczyt…” i „Nagrywanie…” |
| Raport co pół godziny | – | Na prośbę właściciela z 28.12; praca idzie dalej bez pauz | – | – |
| Pomocnik jako usługa Windowsa | usługa · zaplanowane zadanie | Usługa: nie dziedziczy zmiennych środowiskowych użytkownika, więc zwykły program nie wstrzyknie do niej kodu (T1, T2) | – | Zmiana `helper/src/Setup` i `Service`; protokół zostaje |

## Do przejrzenia
Decyzje przyjęte bez pytania. Bez odpowiedzi do startu następnej paczki: „zostaw”.
1. Termin kwarantanny niczego nie usuwa, tylko proponuje opróżnienie (wynika z D5).
2. Własna historia uruchomień powstaje przy otwarciu programu (D4 wyklucza pracę w tle).
3. „Co urosło w tym tygodniu” porównuje z ostatnim skanem sprzed co najmniej 7 dni i pokazuje jego datę.
4. Maszyny wirtualne, dokumenty, zdjęcia i zapisy gier widać w skanie i na liście starych plików, ale nigdy nie są „bezpieczne” ani zaznaczone hurtem.
5. Dyski sieciowe są tylko do oglądania: kwarantanna na nich nie działa.
6. „Usuń” ze skanu pojawia się w 0.3.0, razem z kwarantanną.
7. „Przenieś” działa dla własnych plików, nie dla programów i systemu.
8. Stare pliki z Pobranych: suwak, na start 90 dni, zawsze do przejrzenia.
9. Lista zadań ma dwie części: „Miejsce” (GB) i „Szybkość” (sekundy).
10. Folder Windowsa i pliki rozruchowe są zablokowane na twardo.
11. Nieużywane programy idą przed czyszczeniem.
12. Instalator i pomocnik nie mają podpisu (jest płatny). Windows może ostrzec przy pierwszej instalacji, a obcy program na Twoim koncie mógłby
    podmienić pliki przed oknem zgody.
13. Katalog czyszczenia (`src/shared/catalog/index.ts`): co jest „bezpieczne”, a co „do przejrzenia” (T111–T113).

## Braki do wersji
Z przeglądów 0.1.0 i z porównania z wcześniejszymi programami właściciela (243 pomysły; same pomysły, bez kodu).
- **0.2.0:** zbyt długi sen komputera to nie „zatrzymanie” w nagraniu; nieczytelne nagranie i nieudany zapis ze skrótu widoczne; plik pomiarów
  zajęty przez inny program nie jest zastępowany pustym; nieczytelny wpis dziennika zmian wstrzymuje następną zmianę tej rzeczy; usunięcie pomocnika
  nie gubi zmian w mocy; „Co nowego” po aktualizacji; pamięć widoku i list; szukanie i liczniki w „Co zamula”; plik tylko do odczytu mówi, czym jest;
  czytelny wyłączony przycisk; wspólna kontrola błędów okna w E2E i test wszystkich stron w najmniejszym oknie; „Największe pliki” nie gubią miejsca
  po End i po „nie ruszać”; bardzo długa ścieżka w dymku i w szczegółach jest skracana.
- **0.3.0:** lista kwarantanny dłuższa niż strona; wpis z nieczytelnym opisem widoczny; pomocnik nie znika przy pełnej kwarantannie; przytrzymany
  klawisz i dwuklik nie potwierdzają; „x z N” i „Przerwij”; błędy przywracania w jednej liście; odmowa zgody nie jest błędem; uszkodzona historia
  uruchomień odłożona obok; jeden sposób zaznaczania; znaki zmiany kierunku pisma w nazwie widoczne; reguły `ui.md`, `testy.md`, `aktualizacje.md`.
- **0.4.0:** komputer nie zasypia w trakcie czyszczenia i przenoszenia; jedno repozytorium w Koszu nie zeruje całego Kosza.
- **1.0.0:** niezależna wyrocznia dla rodzajów, „Co przybyło”, kategorii i programów; porównanie przeniesionego kodu z nowszym źródłem (tylko błędy).
- **Bez terminu:** wynik skanu powyżej 2 GB (około 20 mln plików) nie wczyta się w całości; akcje CI wskazane przez pełny SHA (stąd nie widać ich
  repozytoriów); instalator uruchomiony ręcznie kończy program po 15 s mimo „Zostań”.

## Pytania do właściciela
- Które usługi Windowsa z `docs/uslugi-windowsa.md` wolno zmieniać? Do odpowiedzi przyciski są wyłączone.
- Jednorazowy pomiar następnego startu Windowsa: budować?
- Rozmiar interfejsu na Ctrl+Plus i Ctrl+Minus, jak w FinancialIntel: dodać? Specyfikacja o tym nie mówi.

## Przebieg fal
| Fala | Start | Koniec | Co wstrzymywało |
| --- | --- | --- | --- |
| 1 | 28.12, 17:25 | 18:20 | Bieg na Windowsie 5–10 min; wypchnięcie w trakcie anulowało trzy biegi |
| 2 | 28.12, 17:40 | 19:40 | Przegląd silnika i poprawki (68 min) wstrzymały 0.1.0; pełne CI ok. 45 min; E2E mylił się na Linuksie przez dziedziczone połączenie |
| 3 | 28.12, 19:40 | – | – |
