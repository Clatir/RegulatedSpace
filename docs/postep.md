# Postęp

Stan bieżący i kolejka (≤ 20 KB). Zamknięte wpisy: `docs/archiwum/`.

## Teraz
- **Tryb samodzielny do 29.12.2026, 17:07** (czas warszawski; start 28.12.2026, 17:07). Raport do właściciela co pół godziny, o :15 i :45, do wydania 1.0.0.
- Wydane 28.12.2026: **0.1.0 Skan** o 19:51, **0.2.0 Co zamula** o 22:27. Wydane 29.12.2026: **0.3.0 Programy** o 01:35, **0.4.0 Czyszczenie** o 02:25,
  **0.5.0 Diagnoza** o 02:45 i **0.6.0 Szukanie i duplikaty** ([PR #6](https://github.com/Clatir/RegulatedSpace/pull/6)). Dowody: `docs/archiwum/gotowe-<wersja>.json`.
- **1.0.0 Całość** ([PR #7](https://github.com/Clatir/RegulatedSpace/pull/7)): ostatnia paczka planu; wydanie powstaje samo po scaleniu. Dowody: `docs/gotowe.json`.
- **Kolejka jest pusta.** Dalej idą tylko odpowiedzi na „Pytania do właściciela” i uwagi z `docs/odbior.md`.
- **Praca równoległa** (D49, od 28.12, 23:45): poprawki po drugich rundach przeglądu szły obok wydań. Zasady: `.claude/skills/etap`.
- Ostatnia gałąź robocza: `claude/w-stare` (1.0.0), zawiera wszystkie poprzednie.
- Czerwony test długiego folderu z biegu 1.0.0 miał przyczynę w programie (T551), nie w maszynie testowej.
- Zmiany w `helper/**` wypchnięte w trakcie biegu „Windows (gałąź robocza)” anulują go: łączyć po biegu albo świadomie.
- Na prośbę właściciela z 28.12 (D45–D47): skan kilku dysków w 0.2.0, „Odinstaluj” z dysku i „Małe pliki” w 0.3.0, nowe paczki 0.5.0 i 0.6.0 w `docs/plan.md`.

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
| W6b Ekran „Co zamula” (0.2.0) | Sonnet high | `claude/w-ekrany` | T264–T279 | wydane |
| W7 Zmiany w systemie z „Cofnij” (0.2.0) | Opus xhigh | `claude/w-zmiany` | T280–T309 | zamknięte |
| W8 Silnik kwarantanny (0.3.0) | Opus xhigh | `claude/w-kwarantanna` | T310–T339 | połączone; sześć rund przeglądu, ostatnia bez blokujących |
| Programy i ślady użycia (0.3.0) | sesja główna | `claude/w-programy` | T121–T129 | gotowe; ekrany (W10) połączone |
| W9 Przenoszenie i zwalnianie z chmury (1.0.0) | Opus xhigh | `claude/w-przenoszenie` | T340–T359 | połączone |
| W10 Ekrany programów i kwarantanny (0.3.0) | Sonnet high | `claude/w-okna-programy` | T360–T379 | w paczce 0.3.0 |
| W10b Poprawki czyszczenia (0.4.0) | Opus xhigh | `claude/w-czyszczenie-poprawki` | T161–T175, T440–T449 | wydane |
| W11 Poprawki przenoszenia (1.0.0) | Opus xhigh | `claude/w-stare-poprawki` | T375–T379 | połączone |
| W12 Diagnoza (0.5.0) | Opus high | `claude/w-diagnoza` | T400–T419 | połączone |
| W13 Poprawki diagnozy (0.5.0) | Opus high | `claude/w-diagnoza-poprawki` | T450–T459 | połączone; druga runda przeglądu |
| W14 „Wyłącz” w „Co zamula”: pomocnik (0.4.0, D48) | Opus xhigh | `claude/w-wylacz-pomocnik` | T460–T467 | połączone; trzecia runda przeglądu: 2 drobne, poprawione w 0.5.0 |
| W15 „Wyłącz” w „Co zamula”: ekrany (0.4.0, D48) | Opus high | `claude/w-wylacz-okno` | T468–T474 | połączone; przegląd |
| W16 Poprawki liczb (0.3.0) | Opus xhigh | `claude/w-liczby` | T475–T479 | połączone |
| W17 Poprawki ekranów „Wyłącz” (0.4.0) | Opus high | `claude/w-wylacz-poprawki` | T480–T484 | połączone |
| W18 Poprawki diagnozy, runda 2 (0.5.0) | Opus high | `claude/w-diagnoza-poprawki` | T485–T489 | połączone |
| W19 Liczby w 0.6.0: duplikaty, szukanie, wszystkie dyski | Opus xhigh | `claude/w-liczby-060` | T490–T494 | połączone |
| W20 Poprawki przenoszenia i chmury (1.0.0) | Opus xhigh | `claude/w-stare-poprawki-2` | T500–T504 | połączone |
| W21 Dziennik zmian i „Cofnij” usług (0.4.0) | Opus xhigh | `claude/w-wylacz-dziennik` | T495–T499 | połączone; trzecia runda przeglądu: 2 drobne, poprawione w 0.5.0 |
| W22 Drugi odczyt skanu na żywo (0.3.0) | Opus xhigh | `claude/w-skan-zywy` | T505–T507, T527–T529 | połączone, uwagi z przeglądu poprawione |
| W23 Drobne uwagi o uprawnieniach (1.0.0) | Opus xhigh | `claude/w-uprawnienia` | T509–T513 | połączone |
| W24 Spójność ekranów (1.0.0) | Sonnet high | `claude/w-stare-ekrany` | T514–T516 | połączone |
| W25 Ekrany zgodne ze zleceniem punkt po punkcie (1.0.0) | Opus high | `claude/w-zlecenie-ekrany` | T549–T550 | połączone |
| Szukanie i duplikaty (0.6.0) | sesja główna | `claude/w-szukanie` | T420–T439 | przegląd zamknięty |
| Skan kilku dysków (0.2.0) | sesja główna | `claude/w-wiele-dyskow` | T176 | wydane |
| Przegląd konkurencji: dysk i szybkość | świeże subagenty | tylko odczyt | – | zamknięte, wybór niżej |
| Przeglądy 0.1.0 | świeże subagenty | tylko odczyt | T380–T389 (silnik) | zamknięte |
| Porównanie z pomysłami z RegulatedDay, FinancialIntel i Trading Journal | świeże subagenty | tylko odczyt | T147–T152 | zamknięte; braki niżej |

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
5. Dyski sieciowe są tylko do oglądania: kwarantanna na nich nie działa.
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

## Braki do wersji
Z przeglądów 0.1.0 i z porównania z wcześniejszymi programami właściciela (243 pomysły; same pomysły, bez kodu).
- **0.3.0:** zrobione. Po wydaniu: rzeczy z kwarantanny na odłączonym dysku program mógłby pamiętać z ostatniego odczytu (dziś ich nie widać, dopóki
  dysk nie wróci); foldery gier z Ubisoftu, EA, GOG Galaxy i Xboxa chroni tylko ich wpis na liście programów Windowsa. Skan: plik otwarty dłużej, niż sięga dziennik zmian (dysk maszyny wirtualnej, baza), i rosnący w trakcie
  skanu nie trafia do pytań drugiego odczytu; zdrowy plik ze spóźnionym spisem ma powód „nieczytelne miejsce”, choć dysk jest dobry.
- **0.4.0:** komputer nie zasypia w trakcie czyszczenia i przenoszenia; jedno repozytorium w Koszu nie zeruje całego Kosza.
- **0.5.0:** krótka nazwa po zmiennej (`%ProgramFiles%\TAILSC~1`) w środku polecenia nie jest rozwijana; zostaje sprawdzenie wydawcy.
- **1.0.0:** niezależna wyrocznia i porównanie przeniesionego kodu ze źródłem: zrobione (wyrocznia w `tests/unit/wyrocznia`; pliki pochodzą
  z najnowszego stanu źródeł, więc nie ma nowszych poprawek do wzięcia).
- **Bez terminu:** odinstalowanie programu z drugiego konta usuwa, za zgodą Windowsa, także pomocnika używanego przez pierwsze; wersja pliku
  programu przy opóźnianiu czytana bez limitu czasu; wynik skanu powyżej 2 GB (około 20 mln plików) nie wczyta się w całości.

## Pytania do właściciela
- Które usługi Windowsa z `docs/uslugi-windowsa.md` wolno zmieniać? Do odpowiedzi przyciski są wyłączone.
- Jednorazowy pomiar następnego startu Windowsa: budować?
- Rozmiar interfejsu na Ctrl+Plus i Ctrl+Minus, jak w FinancialIntel: dodać? Specyfikacja o tym nie mówi.
- Kilka programów do odinstalowania naraz (deinstalatory po kolei): D28 mówi „po jednym”. Dodać kolejkę?
- Zmiany z „Cofnij”: plan zasilania, odświeżanie monitora, urządzenie budzące komputer, hibernacja. Do odpowiedzi program tylko pokazuje i otwiera Ustawienia.
- Klatki gry w nagraniu wymagają dołączenia cudzego programu (PresentMon, licencja MIT). Dodać?

## Przebieg fal
| Fala | Start | Koniec | Co wstrzymywało |
| --- | --- | --- | --- |
| 1 | 28.12, 17:25 | 18:20 | Bieg na Windowsie 5–10 min; wypchnięcie w trakcie anulowało trzy biegi |
| 2 | 28.12, 17:40 | 19:40 | Przegląd silnika i poprawki (68 min) wstrzymały 0.1.0; pełne CI ok. 45 min; E2E mylił się na Linuksie przez dziedziczone połączenie |
| 3 | 28.12, 19:40 | 22:27 | Bieg na Windowsie 13–20 min przy kilku gałęziach naraz; od 22:05 długie obszary podzielone (pełny bieg ok. 8 min), a po poprawce biegnie sam wskazany test (ok. 4 min) |
| 4 | 28.12, 21:20 | 29.12, 02:30 | Uwaga blokująca z wrogiego przeglądu 0.3.0; rzadkie wyścigi na Windowsie (rejestr, kończąca się usługa), każdy z testem; 0.4.0–1.0.0 szły równolegle na swoich gałęziach |
| 5 | 29.12, 02:30 | 03:55 | Sprawdzenie zlecenia punkt po punkcie i „Usuń trwale” wszędzie (dwie rundy przeglądu); pełny bieg ok. 22 min, dwa razy zatrzymany przez błąd |
