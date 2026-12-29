# Postęp

Stan bieżący i kolejka (≤ 20 KB). Zamknięte wpisy: `docs/archiwum/`.

## Teraz
- **Tryb samodzielny do 29.12.2026, 17:07** (czas warszawski). Raport do właściciela co pół godziny, o :15 i :45.
- Wydane: 0.1.0–0.6.0 (28 i 29.12) i **1.0.0 Całość** 29.12 o 04:19. Dowody: `docs/archiwum/gotowe-<wersja>.json`, wykonawcy: `docs/archiwum/postep-1.0.0.md`.
- **W toku: 1.1.0** na prośbę właściciela z 29.12 (D50–D55): pełna obsługa dysków sieciowych, pomiar następnego startu, wielkość interfejsu, kolejka
  odinstalowania, ustawienia Windowsa z „Cofnij”, klatki gry. Kontrakt: `docs/kontrakty.md` rozdz. 10. Gotowe, gdy: `docs/gotowe.json`.
- Przyciski usług Windowsa zostają wyłączone: właściciel o nich nie wspomniał.
- Zmiany w `helper/**` wypchnięte w trakcie biegu „Windows (gałąź robocza)” anulują go: łączyć po biegu albo świadomie.

## Przed 1.1.0
**Rozstrzygnięte bez pytania:** kwarantanna leży na samym dysku sieciowym, bo kopiowanie przez sieć trwałoby długo i mogłoby się urwać; widać i rusza się tylko
rzeczy przeniesione z tego konta; zgoda Windowsa przy trwałym usuwaniu także w sieci (D24), choć serwer jej nie wymaga; nowe odświeżanie wraca samo po 15 s; pomiar
startu mierzy od zalogowania, bo po szybkim uruchamianiu zadania „przy starcie” się nie włączają; PresentMon działa na koncie `LocalService`, nie SYSTEM.
**Ryzyka:** zmiana nazwy przez SMB i uprawnienia na serwerach NAS (CI ma tylko udział Windowsa); prawdziwa gra i karta graficzna, prawdziwy monitor i laptop: `docs/odbior.md`.

## Zadania
| Zadanie | Wykonawca | Gałąź | Zakres T | Stan |
| --- | --- | --- | --- | --- |
| W26 Kwarantanna na dysku sieciowym: agent i zgoda | Opus xhigh | `claude/w-siec-pomocnik` | T552–T559 | gotowe (trzy przeglądy) |
| W27 Przenoszenie z dysku sieciowego i na niego | Opus xhigh | `claude/w-siec-przenoszenie` | T560–T567 | gotowe (trzy przeglądy) |
| W28 Dyski sieciowe w oknie: kierowanie, dziennik, ekrany | Opus xhigh | `claude/w-siec-okno` | T568–T575 | gotowe (trzy przeglądy), z prawdziwym agentem też |
| W29 Zasilanie, monitor, hibernacja, budzenie | Opus xhigh | `claude/w-ustawienia` | T576–T583 | gotowe (trzy przeglądy) |
| W30 Pomiar następnego startu | Opus xhigh | `claude/w-start` | T584–T591 | gotowe (dwa przeglądy) |
| W31 Wielkość interfejsu i kolejka odinstalowania | Opus high | `claude/w-kolejka` | T592–T599 | gotowe (dwa przeglądy) |
| W32 Klatki gry (PresentMon) | Opus xhigh | `claude/w-klatki` | T600–T607 | gotowe (trzy przeglądy) |

## Decyzje w trybie samodzielnym
| Co | Opcje | Wybór i powód | Commit | Jak cofnąć |
| --- | --- | --- | --- | --- |
| Kod odczytu z 0.2.0 na gałęzi 0.1.0 | wydzielić na osobną gałąź · zostawić bez ekranu | Zostaje: tylko odczytuje, żaden ekran 0.1.0 go nie woła, a rozdzielenie splecionych commitów grozi błędem. Ekran i zmiany w systemie czekają na 0.2.0 | 97c2a0b | `git revert` commitów „Odczyt…” i „Nagrywanie…” |
| Raport co pół godziny | – | Na prośbę właściciela z 28.12; praca idzie dalej bez pauz | – | – |
| Funkcje po przeglądzie konkurencji (D47) | wszystkie · tylko odczyt · wybór | Wybór w paczkach 0.5.0 i 0.6.0 (`docs/plan.md`): odpowiadają na częste pytania i niczego nie zmieniają w Windowsie. Odpadają: przyspieszacz pamięci, czyszczenie rejestru, harmonogram czyszczenia, zamiana duplikatów na dowiązania, wykluczenia w Defenderze, własny sterownik, sieć dla cudzych programów | – | Wykreślić z planu przed wydaniem paczki |
| Pomocnik jako usługa Windowsa | usługa · zaplanowane zadanie | Usługa: nie dziedziczy zmiennych środowiskowych użytkownika, więc zwykły program nie wstrzyknie do niej kodu (T1, T2) | – | Zmiana `helper/src/Setup` i `Service`; protokół zostaje |

## Do przejrzenia
Decyzje przyjęte bez pytania. Bez odpowiedzi do startu następnej paczki: „zostaw”.
1. Termin kwarantanny niczego nie usuwa, tylko proponuje opróżnienie (wynika z D5).
2. Własna historia uruchomień powstaje przy otwarciu programu (D4 wyklucza pracę w tle).
3. „Co urosło w tym tygodniu” porównuje z ostatnim skanem sprzed co najmniej 7 dni i pokazuje jego datę.
4. Maszyny wirtualne, dokumenty, zdjęcia i zapisy gier widać w skanie i na liście starych plików, ale nigdy nie są „bezpieczne” ani zaznaczone hurtem.
5. (nieaktualne od D50) Dyski sieciowe mają od 1.1.0 pełną obsługę.
6. „Usuń” ze skanu pojawia się w 0.3.0, razem z kwarantanną.
7. „Przenieś” działa dla własnych plików, nie dla programów i systemu.
8. Stare pliki z Pobranych: suwak, na start 90 dni, zawsze do przejrzenia.
9. Lista zadań ma dwie części: „Miejsce” (GB) i „Szybkość” (sekundy).
10. Folder Windowsa i pliki rozruchowe są zablokowane na twardo.
11. Nieużywane programy idą przed czyszczeniem.
12. Instalator i pomocnik nie mają podpisu (jest płatny). Windows może ostrzec przy pierwszej instalacji, a obcy program na Twoim koncie mógłby
    podmienić pliki przed oknem zgody albo dopisać wtedy zmienną, która wstrzykuje kod do programów .NET. To drugie program wykrywa
    i ostrzega, ale nie zawsze zdąży zapobiec.
13. Katalog czyszczenia (`src/shared/catalog/index.ts`): co jest „bezpieczne”, a co „do przejrzenia” (T111–T113).
14. To, co leży w kwarantannie, zachowuje swoje uprawnienia, więc inne konto tego komputera, które mogło czytać plik, nadal może.
    Zmiana uprawnień na czas pobytu utrudniłaby wierne przywrócenie.
15. Folder z kodem bez repozytorium: przy usuwaniu jest ostrzeżenie, nie odmowa. Odmowa zatrzymałaby też samo `node_modules`.
16. „Zaznacz resztę” w „Duplikatach” (0.6.0) pomija dokumenty i zdjęcia, bo tak mówi zlecenie. Pojedynczo da się je zaznaczyć. Zdjęcia są
    najczęstszym duplikatem, więc można to zmienić na „hurtem, ale z ostrzeżeniem”.
17. „Zostaw tylko w chmurze” zdejmuje z pliku „Zawsze zachowuj na tym urządzeniu”; okno mówi o tym przed kliknięciem (T503).
18. Dyski sieciowe (1.1.0): kwarantanna to ukryty folder na samym serwerze; trwałe usunięcie z niego też pyta Windowsa, choć serwer tego nie wymaga (D24).
19. Rzecz, którą do kwarantanny na serwerze przeniósł inny komputer, widać, ale wraca dopiero po osobnym pytaniu z pełną ścieżką.
20. Praca offline na kopii dysku sieciowego: skan tak, zmiany nie. Dysk z chmury podłączony pod literę: skan i kwarantanna tak, przenoszenie nie, bo nie wiadomo, czy kopia tam dotarła.
21. Nowe odświeżanie monitora działa na próbę 15 s i samo wraca bez „Zostaw”.
22. Pomiar następnego startu liczy od zalogowania, nie od włączenia zasilania, i trwa, aż komputer się uspokoi.
23. Klatki gry są włączone razem z nagrywaniem; wyłącznik jest w Ustawieniach.
24. Kolejka odinstalowania stawia gry z bibliotek na końcu, po jednej.

## Braki do wersji
Z przeglądów 0.1.0 i z porównania z wcześniejszymi programami właściciela (243 pomysły; same pomysły, bez kodu).
- **0.3.0:** zrobione. Po wydaniu: rzeczy z kwarantanny na odłączonym dysku program mógłby pamiętać z ostatniego odczytu (dziś ich nie widać, dopóki
  dysk nie wróci); foldery gier z Ubisoftu, EA, GOG Galaxy i Xboxa chroni tylko ich wpis na liście programów Windowsa. Skan: plik otwarty dłużej, niż sięga dziennik zmian (dysk maszyny wirtualnej, baza), i rosnący w trakcie
  skanu nie trafia do pytań drugiego odczytu; zdrowy plik ze spóźnionym spisem ma powód „nieczytelne miejsce”, choć dysk jest dobry.
- **0.4.0:** komputer nie zasypia w trakcie czyszczenia i przenoszenia; jedno repozytorium w Koszu nie zeruje całego Kosza.
- **0.5.0:** krótka nazwa po zmiennej (`%ProgramFiles%\TAILSC~1`) w środku polecenia nie jest rozwijana; zostaje sprawdzenie wydawcy.
- **1.0.0:** niezależna wyrocznia i porównanie przeniesionego kodu ze źródłem: zrobione (wyrocznia w `tests/unit/wyrocznia`; pliki pochodzą
  z najnowszego stanu źródeł, więc nie ma nowszych poprawek do wzięcia).
- **1.1.0, dyski sieciowe:** na serwerze, który zmyśla numery plików, folder z zawartością nie daje się usunąć trwale; własny Kosz serwera
  poznajemy tylko po nazwach `#recycle`, `@Recycle` i `.recycle`; folder na serwerze innym niż Windows z czymś otwartym w środku zostaje cały.
  Po przeniesieniu data ostatniego otwarcia głównego folderu może się zmienić: przyczyny nie znamy, program o tym uprzedza.
  Program zabity w ułamku sekundy między zdjęciem a oddaniem „tylko do odczytu” zostawia plik bez tego atrybutu, z całą treścią.
  Skrót do folderu, w którym każdy podfolder też jest skrótem, skan liczy dwa razy; tak samo skróty na serwerze za folderem DFS.
  Bezwzględny skrót do sąsiada w środku rzeczy może zostać po trwałym usunięciu jako martwy.
  Dwa konta naraz mogą na chwilę zająć wszystkie miejsca na polecenia zmieniające; trzecie dostaje „zajęte”.
  Prawdziwy NAS nie był próbowany: O51, O52, O57 i O60 w `docs/odbior.md`.
- **1.1.0, pomiar startu:** zmianę zegara w trakcie poznajemy po dzienniku Windowsa; pewniejsze byłoby porównanie z zegarem, którego nikt nie przestawia.
- **Bez terminu:** odinstalowanie programu z drugiego konta usuwa, za zgodą Windowsa, także pomocnika używanego przez pierwsze; wersja pliku
  programu przy opóźnianiu czytana bez limitu czasu; wynik skanu powyżej 2 GB (około 20 mln plików) nie wczyta się w całości.

## Pytania do właściciela
- Które usługi Windowsa z `docs/uslugi-windowsa.md` wolno zmieniać? Do odpowiedzi przyciski są wyłączone.

## Przebieg fal
| Fala | Start | Koniec | Co wstrzymywało |
| --- | --- | --- | --- |
| 6 (1.1.0) | 29.12, 05:05 | – | – |
