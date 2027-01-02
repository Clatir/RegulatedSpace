# Postęp

Stan bieżący i kolejka (≤ 20 KB). Zamknięte wpisy: `docs/archiwum/`.

## Teraz
- **Plan zamknięty wydaniem 1.1.0 (29.12.2026, 10:32).** Dowody: `docs/archiwum/gotowe-<wersja>.json`, wykonawcy: `docs/archiwum/postep-1.0.0.md` i `postep-1.1.0.md`.
- Wydane: 0.1.0–0.6.0 (28 i 29.12), 1.0.0 (29.12, 04:19), 1.1.0, 1.1.1 (29.12, osiem usług Windowsa z D56), 1.1.2 (29.12, szybkość), 1.1.3 (31.12, trwałe usuwanie i krótsze czekanie), 1.1.4 (01.01.2027, szybkość kwarantanny), 1.1.5 (01.01.2027, 23:04, poprawki po kontroli), 1.2.0 (02.01.2027, 8:43, szybkość przenoszenia, skanu, duplikatów, Kosza i startu). Otwarte: 1.3.0 (niżej).
- **1.1.2–1.1.5:** opis i wykonawcy w `docs/archiwum/postep-1.1.5.md`. Do sprawdzenia u właściciela: O52, O62–O68.
- **1.2.0:** PR 16, T770–T789, dowody w `docs/archiwum/gotowe-1.2.0.json`. Cztery pełne biegi padły na testach zależnych od maszyny (rodzaj dysku, zmiany Windowsa między dwoma
  skanami, „Przerwij” po stałym czasie), a jeden z czerwonych testów pokazał prawdziwy błąd: szybkie kliknięcia wielkości interfejsu. Do sprawdzenia u właściciela: O69.
- **1.3.0:** kwarantanna i trwałe usuwanie wielu małych plików (T750–T766, S.1, S.3), PR 17, kontrakt rozdz. 2, 6, 7. Trzy rundy przeglądu, 15 z 15 mutacji wykrytych, pomiar na Windows 11
  (6 przebiegów na wersję) i pełny bieg 53275373327 (40 z 40) za nami. Zostaje bieg ostatecznego kodu i wydanie.
- Czeka na właściciela: „Do przejrzenia” i `docs/odbior.md`.

## Przed etapem 1.2.0 i 1.3.0
| Zadanie | Wykonawca | Pliki | T |
| --- | --- | --- | --- |
| F. Wspólny opis w kwarantannie i pełna kwarantanna (S.1, S.3), 1.3.0 | Opus xhigh | `helper/src/Common/Quarantine*`, `Service/Quarantine*`, `Admin/*`, `src/main/quarantine/*` | 750–769 |
| G. Przenoszenie (S.2) | Opus xhigh | `helper/src/Files/Mover.cs`, `MoveTree.cs`, `MoveCommand.cs`, `DiskTree.cs`, `MoveNetDisk.cs` | 770–779 |
| H. Skan i pozostałe (S.4, S.5) | Opus xhigh | `helper/src/Ntfs`, `Walk`, `Service/Scan*`, duplikaty, Kosz | 780–789 |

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
25. Brak odpowiedzi w oknie zgody (Windows zamyka je sam po dwóch minutach) zostawia rzeczy w kwarantannie, a program pyta, co dalej. Wcześniej
    wszystko wracało na miejsce i był komunikat o błędzie. Po „Nie” nadal wraca samo (T622).
26. Okno trwałego usuwania można schować; pasek z postępem jest wtedy na każdym ekranie. Okno „Usuń” na „Dysku” zostało bez tego.
27. „Kwarantanna” ma szukanie i sortowanie. Przyciski nie ruszają rzeczy zasłoniętych przez szukanie, nawet zaznaczonych (T627). Wyjątek:
    „Opróżnij kwarantannę” bierze wszystko, a okno mówi, ile z tego zasłania szukanie (T700).
28. Komputer nie zasypia w trakcie skanu i szukania duplikatów, także na baterii (T664).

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
- **1.1.3:** plik otwarty do zapisu dokładnie w chwili ostatniego przeglądu nadal kończy przenoszenie na inny dysk odmową; skróty duplikatów giną
  po zamknięciu programu; Kosz, który zmienił się w trakcie pytania, trzeba policzyć od nowa całym skanem; przerwane liczenie na dysku sieciowym
  agent kończy sam, w tle.
- **1.1.5:** jeden serwer podłączony pod dwiema nazwami to dla kwarantanny dwa serwery; po restarcie usługi porządek w dużej, przerwanej partii na dysku
  talerzowym może nie zmieścić się w 2 minutach i daje wtedy „nie wiadomo” (SSD, 20 092 rzeczy: 7 s, na zimno 20 s); „Przerwij” przy przywracaniu
  z ekranu „Kwarantanna” może rozdzielić bazę danych, bo ten ekran nie zna zestawów; cały plik ze znakiem przerwanego usuwania jest na tym ekranie
  i w dzienniku sieciowym opisany jak usunięty w części; dysk, który nie potwierdza zapisu: do pierwszego udanego porządku stary skan pokazuje
  usuniętą rzecz na miejscu, a gdy resztę po przerwanym usuwaniu usunięto albo przywrócono wcześniej, w Dzienniku brakuje wpisu o pierwszej części; program usunięty poza
  RegulatedSpace po „Nie” w oknie zgody: wiersz kolejki jest prawdziwy, ale „Sprawdź foldery” odpowiada błędem; dysk sieciowy: gdy inny komputer przywróci
  rzecz w chwili trwałego usuwania, a pomocnik padnie bez odpowiedzi, Dziennik mówi „usunięto”, choć rzecz wróciła na miejsce (`settle` w `net.ts`); serwer, który straci prąd w chwili próby przed
  przeniesieniem pliku od 4 GB, może zachować w folderze próbnym plik `f` tej wielkości (ścieżka idzie do logu).
- **1.2.0, przenoszenie:** przycięcie końcówki kopii kończy się odmową, gdy ktoś (antywirus) ma plik zmapowany (1224); gdy zabraknie pamięci na kawałki,
  całość się przerywa zamiast iść dalej z mniejszą liczbą plików; zamknięcie pliku próbnego na serwerze ma 120 s zamiast 600 s.
  Na łączu ok. 1 MB/s „Przerwij” czasem zostawia resztkę (w modelu 1–2 na 8, w 1.1.5 zero): `second` w `MoveCrew.cs` skacze, bo pliki kończą się
  razem; zaczynać od 2 MB i brać mniejszą z dwóch ostatnich sekund.
- **1.3.0, kwarantanna:** nieudane otwarcie grupy nie jest pamiętane w trakcie polecenia, więc 1000 próśb o rzeczy z grupy, której nie da się odczytać,
  trwa ok. 158 s pod blokadą (`QuarantineStore.cs`, `Group`); czekanie przy powrocie za zgodą nie skraca się po pierwszej rzeczy trzymanej przez
  inny program, bo `patience.Lost()` nie jest tam wołane (`QuarantineMover.cs`, `Untouched`).
  Z trzeciej rundy: powrót za zgodą, przy którym raz nie dało się sprawdzić folderu docelowego, zabiera rzeczy z powrotem ze zmienionym USN, więc następna próba
  mówi „ktoś miał dostęp” (w `Unsure` ponawiać jak w `There`, potem dopisać `DoubtOf`); spis uznać za uszkodzony dopiero po czwartej próbie (`Damaged`); „Da się
  cofnąć?” przy grupie chwilowo nieczytelnej ma być „nie wiadomo”; test zabicia usługi między `TakeBack` a `Unsay`.
  `journal.list` dwa razy czyta od nowa opisy wszystkich grup: przy 10 000 rzeczy 0,27 s zamiast 0,03 s (100 wierszy).
  Długie odkładanie, które rusza w trakcie pełnego odczytu listy, kończy go zdaniem „nie wiadomo” do końca operacji (jak w 1.1.5 przy każdym wejściu).
- **Bez terminu:** odinstalowanie programu z drugiego konta usuwa, za zgodą Windowsa, także pomocnika używanego przez pierwsze; wersja pliku
  programu przy opóźnianiu czytana bez limitu czasu; wynik skanu powyżej 2 GB (około 20 mln plików) nie wczyta się w całości.

## Pytania do właściciela
Z przeglądu 1.1.3; praca na nie nie czeka. Dwa pierwsze rozstrzygnięte: D57 i D58.
1. Okno zgody wymienia każdy folder (T339), więc duże czyszczenie z wielu folderów pyta kilka razy. Skrócić opis do „i N innych miejsc”
   i pytać raz? Rekomendacja: zostawić, bo skrót mógłby zasłonić ważny folder.
