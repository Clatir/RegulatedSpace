# Lista odbioru

Tylko to, czego nie sprawdzi CI. Lista nie wstrzymuje pracy. Do repozytorium trafia tylko „przechodzi” albo „nie przechodzi”.

### O1 Skan dysku C: i zgodność z Windowsem (0.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Dysk → „Skanuj”. Porównaj „Zajęte według Windowsa” z Eksploratorem (Właściwości dysku C:).
- **Oczekiwany efekt:** Obie liczby są takie same. „Niewyjaśnione” to najwyżej 0,1% zajętego miejsca.
- **Co oznacza błąd:** Napis „skan niepełny” albo większa różnica: silnik nie policzył czegoś, co jest na tym dysku, a czego nie ma na maszynie testowej.

### O2 Skan nie pobiera plików z OneDrive (0.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Zapisz wolne miejsce, zrób skan, sprawdź ikony chmurki w folderze OneDrive.
- **Oczekiwany efekt:** Chmurki zostają, wolne miejsce zmienia się tylko o wielkość wyniku skanu. Ekran pokazuje osobno, ile jest na dysku, a ile w chmurze.
- **Co oznacza błąd:** Zielone znaczki zamiast chmurek: skan otworzył treść plików.

### O3 Okno zgody Windowsa przy instalacji pomocnika (0.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Pierwsze uruchomienie → „Zainstaluj pomocnika”.
- **Oczekiwany efekt:** Jedno okno zgody z nazwą RegulatedSpace. Kliknij najpierw „Nie”: program mówi, że nic się nie zmieniło. Przy następnym
  skanie po instalacji okno się nie pojawia.
- **Co oznacza błąd:** Okno przy każdym skanie: usługa nie przyjęła prawa do uruchomienia przez Twoje konto.

### O4 Zmiana wielkości ekranu i czytnik (0.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Ustaw w Windowsie skalę 125% i 150% i przejrzyj „Dysk”. Potem włącz Narratora (Win+Ctrl+Enter) i przejdź po drzewie folderów klawiaturą.
- **Oczekiwany efekt:** Nic nie jest ucięte, a Narrator czyta nazwę i rozmiar wiersza.
- **Co oznacza błąd:** Ucięty tekst albo cisza: ekran nie był sprawdzony w tej skali.

### O8 Zamknięcie w trakcie skanu i odinstalowanie (0.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Zacznij skan i zamknij okno. Wybierz „Zostań”, potem zamknij jeszcze raz i wybierz „Zamknij i przerwij”. Na końcu testów
  odinstaluj program i w oknie zgody kliknij „Nie”.
- **Oczekiwany efekt:** Po „Zostań” skan trwa dalej. Po odmowie program znika, a komunikat mówi, że pomocnik został i jak go usunąć.
- **Co oznacza błąd:** Program zamyka się bez pytania albo odinstalowanie milczy o pomocniku.

### O9 Pomiar startu i zdrowie dysków (0.2.0)
- [ ] Odebrane
- **Jak sprawdzić:** Uruchom Windowsa ponownie, po 10 minutach otwórz „Co zamula”. Zajrzyj do „Autostartu” i do „Dysków i temperatur”.
- **Oczekiwany efekt:** Widać czas ostatniego startu, przy programach czas procesora i MB dysku, a przy dyskach ich stan.
  Potem coś wyłącz, użyj „Zamknij” i włącz komputer (szybkie uruchamianie): po 10 minutach przy zmianie jest też pomiar „po”.
- **Co oznacza błąd:** „Nie wiadomo” przy wszystkim: Windows na tym komputerze nie zapisuje pomiaru startu albo zapisuje go w innym kształcie.
  Maszyna testowa nie ma ani prawdziwego pomiaru, ani prawdziwego dysku NVMe.

### O10 Opóźniony start (0.2.0)
- [ ] Odebrane
- **Jak sprawdzić:** Opóźnij o 3 minuty zwykły program z autostartu i uruchom Windowsa ponownie. Potem „Cofnij”.
- **Oczekiwany efekt:** Program rusza po około 3 minutach. Po „Cofnij” i następnym starcie rusza od razu.
- **Co oznacza błąd:** Program nie rusza wcale: harmonogram zadań nie uruchomił go na tym koncie.

### O5 Aktualizacja z prawdziwej strony wydań (0.2.0)
- [ ] Odebrane
- **Jak sprawdzić:** Mając 0.1.0, otwórz program po wydaniu 0.2.0 i kliknij „Zainstaluj” przy nowej wersji.
- **Oczekiwany efekt:** Program zamyka się, instaluje i sam otwiera jako 0.2.0. Ustawienia i historia skanów zostają.
- **Co oznacza błąd:** Komunikat z adresem strony wydań: pobierz stamtąd instalator i napisz, jaki był komunikat.

### O6 Czujniki (0.2.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Co zamula” → „Dyski i temperatury”, podczas gry i w spoczynku. Porównaj kartę graficzną z Argus Monitorem.
- **Oczekiwany efekt:** Temperatura karty różni się najwyżej o 2°C, dyski mają temperaturę, a procesor ma „brak danych”.
- **Co oznacza błąd:** „Brak danych” przy karcie: sterownik nie oddał odczytu.

### O7 Nagrywanie w grze (0.2.0)
- [ ] Odebrane
- **Jak sprawdzić:** Włącz nagrywanie, zagraj 10 minut, przy przycięciu naciśnij skrót (na start Ctrl+Shift+F9).
- **Oczekiwany efekt:** Słychać dźwięk potwierdzenia, raport pokazuje chwilę przycięcia. Program zużywa najwyżej 2% procesora w Menedżerze zadań, gra nie zwalnia.
- **Co oznacza błąd:** Brak dźwięku: gra przejęła skrót, zmień go w ustawieniach.

### O15 Okno zgody przy usłudze chronionej (0.2.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Co zamula” → „Usługi” → „Wszystkie”. Przy usłudze Argus Monitor wybierz „Tylko na żądanie”, a potem „Cofnij”.
- **Oczekiwany efekt:** Najpierw ostrzeżenie programu, potem okno zgody Windowsa z opisem tej jednej zmiany. „Nie” niczego nie zmienia. Cofnięcie też pyta.
- **Co oznacza błąd:** Zmiana bez okna zgody: przerwij i zgłoś, to błąd blokujący.

### O16 „Na żywo” przy zminimalizowanym oknie (0.2.0)
- [ ] Odebrane
- **Jak sprawdzić:** Otwórz „Co zamula” → „Na żywo”, zminimalizuj okno i przez minutę patrz na RegulatedSpace w Menedżerze zadań.
- **Oczekiwany efekt:** Procesor spada do 0%, bo pomiar się zatrzymuje.
- **Co oznacza błąd:** Stałe użycie procesora: pomiar działa w tle.

### O11 Plik do kwarantanny i z powrotem (0.3.0)
- [ ] Odebrane
- **Jak sprawdzić:** Skopiuj niepotrzebny plik, zeskanuj dysk, usuń kopię z ekranu „Dysk” i przywróć ją z ekranu „Kwarantanna”.
- **Oczekiwany efekt:** Plik znika z folderu, a po przywróceniu jest w tym samym miejscu, z tą samą datą i zawartością.
- **Co oznacza błąd:** Pliku nie ma ani w folderze, ani na liście: niczego nie usuwaj i zgłoś, to błąd blokujący.

### O12 Trwałe usunięcie (0.3.0)
- [ ] Odebrane
- **Jak sprawdzić:** Tę samą kopię przenieś do kwarantanny i wybierz „Usuń trwale”. Raz odpowiedz „Nie” w oknie Windowsa, raz „Tak”.
  Od 1.0.0 ten sam przycisk jest w Duplikatach, Czyszczeniu i przy folderach po odinstalowanym programie: sprawdź go na kopii pliku w Duplikatach.
- **Oczekiwany efekt:** Okno zgody pokazuje tę samą liczbę plików i GB co przycisk. „Nie” niczego nie zmienia. Po „Tak” rośnie wolne miejsce.
- **Co oznacza błąd:** Usunięcie bez okna zgody albo z inną liczbą: przerwij i zgłoś, to błąd blokujący.

### O13 Nieużywane programy (0.3.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Programy” → „Nieużywane”. Sprawdź pięć programów, których dawno nie otwierasz, i pięć używanych co tydzień.
- **Oczekiwany efekt:** Żaden używany nie jest na liście „Nieużywane”. Przy braku śladów jest „nie wiadomo” z powodem.
- **Co oznacza błąd:** Używany program jako „nieużywany”: napisz, jak go uruchamiasz (skrót, gra z biblioteki, inny program).

### O14 Odinstalowanie i resztki (0.3.0)
- [ ] Odebrane
- **Jak sprawdzić:** Odinstaluj z programu coś, czego nie potrzebujesz, i obejrzyj listę folderów, które zostały.
- **Oczekiwany efekt:** Otwiera się deinstalator tego programu. Na liście resztek nic nie jest zaznaczone, a są na niej tylko foldery tego programu.
- **Co oznacza błąd:** Na liście jest cudzy folder: niczego nie zaznaczaj i zgłoś jego nazwę.

### O19 Kwarantanna po zaniku prądu i na dysku z BitLockerem (0.3.0)
- [ ] Odebrane
- **Jak sprawdzić:** Na dysku z BitLockerem przenieś do kwarantanny kopię dużego folderu i wyłącz komputer przyciskiem w trakcie.
- **Oczekiwany efekt:** Po starcie każdy plik jest w folderze albo na liście kwarantanny. Program mówi, co zostało przerwane.
- **Co oznacza błąd:** Pliku nie ma w żadnym z dwóch miejsc: niczego nie usuwaj i zgłoś, to błąd blokujący.

### O34 Poprzedni Windows (0.4.0)
- [ ] Odebrane
- **Jak sprawdzić:** Gdy na C: jest folder `Windows.old`, zeskanuj dysk i wyczyść „Poprzedni Windows”. Nie zamykaj programu i patrz na okno.
- **Oczekiwany efekt:** Jedno okno zgody Windowsa, potem widać, że sprzątanie trwa i jak długo. Na końcu jest zmierzone wolne miejsce, a w skanie „usunięte”.
- **Co oznacza błąd:** Po 30 minutach zdanie „Windows nadal sprząta w tle”: zajrzyj na dysk za godzinę. Folder nadal pełny: Windows go nie oddał, program sam go nie ruszy.

### O35 Zamknięcie przeglądarki i ciasteczka (0.4.0)
- [ ] Odebrane
- **Jak sprawdzić:** Przy otwartym Chrome albo Edge kliknij „Zamknij” przy jego kategorii. Potem wyczyść ciasteczka i od razu „Cofnij”.
- **Oczekiwany efekt:** Przeglądarka zamyka się jak po kliknięciu „×”. Po czyszczeniu strony wylogowują, a po „Cofnij” konta znów są zalogowane.
- **Co oznacza błąd:** Po „Cofnij” nadal wylogowane: napisz, która przeglądarka. Kwarantanna nadal ma te pliki.

### O36 Otwarty Steam i programy Adobe (0.4.0)
- [ ] Odebrane
- **Jak sprawdzić:** Otwórz Steam i program Adobe, wejdź w „Czyszczenie” i sprawdź ich kategorie.
- **Oczekiwany efekt:** Przy obu jest napisane, że program jest otwarty, i kategoria jest pomijana.
- **Co oznacza błąd:** Kategorię da się zaznaczyć mimo otwartego programu: nie czyść jej i napisz, jak nazywa się proces w Menedżerze zadań.

### O43 Jedna zgoda na kilka kategorii (0.4.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Czyszczenie” → zaznacz dwie kategorie, przy których jest napisane, że Windows zapyta o zgodę → „Wyczyść”. Drugi raz to samo, ale w oknie Windowsa kliknij „Nie”.
- **Oczekiwany efekt:** Windows pyta raz o wszystko. Po „Nie” rzeczy administratora zostają na miejscu z tym powodem, reszta jest w kwarantannie, a drugie pytanie się nie pojawia.
- **Co oznacza błąd:** Kilka okien zgody pod rząd: zgłoś, ile ich było i przy jakich kategoriach.

### O44 Zamknięcie i zakończenie programu (0.4.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Co zamula” → „Na żywo”. Otwórz Notatnik, wpisz coś bez zapisywania i wybierz przy nim „Zakończ”. Potem to samo z programem uruchomionym jako administrator.
- **Oczekiwany efekt:** Notatnik najpierw sam pyta o zapis. Zakończenie siłą to osobne okno z ostrzeżeniem, a przy programie administratora pyta też Windows.
- **Co oznacza błąd:** Notatnik znika bez pytania: zgłoś, to błąd blokujący.

### O45 Wyłączenie usługi, od której zależą inne (0.4.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Co zamula” → „Usługi” → usługa programu, której nie potrzebujesz (np. aktualizator) → „Wyłącz”. Uruchom komputer ponownie i wybierz „Cofnij”.
- **Oczekiwany efekt:** Usługa staje od razu i nie rusza po starcie. Gdy coś od niej zależy, okno mówi co. „Cofnij” przywraca poprzedni sposób startu.
- **Co oznacza błąd:** Po starcie działa: program sam ją włącza, zgłoś jaki.

### O46 Dodatki przeglądarek i Eksploratora (0.4.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Co zamula” → „Dodatki”. Przy dodatku Chrome, Edge i Firefoksa otwórz stronę dodatków. Wyłącz jeden dodatek Eksploratora i zaloguj się ponownie.
- **Oczekiwany efekt:** Otwiera się strona dodatków w tym profilu, z którego jest dodatek. Dodatek Eksploratora znika z menu, a „Cofnij” go przywraca.
- **Co oznacza błąd:** Otwiera się inny profil albo pusta karta: podaj przeglądarkę.

### O33 Opóźniony wpis wspólny na dwóch kontach (0.2.0)
- [ ] Odebrane
- **Jak sprawdzić:** Na komputerze z dwoma kontami opóźnij o 2 min program, który startuje dla wszystkich, i zaloguj się kolejno na oba konta.
- **Oczekiwany efekt:** Na każdym koncie program rusza 2 min po zalogowaniu, bez praw administratora.
- **Co oznacza błąd:** Na drugim koncie nie rusza: zadanie działa tylko dla jednego konta.

### O30 Skan kilku dysków naraz (0.2.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Dysk” → „Skanuj kilka dysków…” → zaznacz C: i drugi dysk (na innym urządzeniu) → „Skanuj 2 dyski”.
- **Oczekiwany efekt:** Oba postępy idą równolegle, „Przerwij” działa osobno, a oba wyniki są „pełne”, z „Niewyjaśnione” najwyżej 0,1%. Dwie partycje jednego dysku idą po kolei („czeka na inny dysk”).
- **Co oznacza błąd:** Skan C: „niepełny” tylko wtedy, gdy idzie razem z innym: zgłoś, to błąd kolejki zapisu.

### O37 Co opóźniało start (0.5.0)
- [ ] Odebrane
- **Jak sprawdzić:** Podgląd zdarzeń → Diagnostics-Performance → Operational, zdarzenia 101–110, 200–203 i 300–. Porównaj z „Diagnoza” → „Start i zamykanie”.
- **Oczekiwany efekt:** Te same nazwy i czasy („Degradation Time”). Ostatni start ma w „Autostarcie” tych samych winnych.
- **Co oznacza błąd:** Pusta lista przy wpisach w dzienniku: prześlij widok XML jednego zdarzenia, bez ścieżek.

### O38 Monitor i zasilanie (0.5.0)
- [ ] Odebrane
- **Jak sprawdzić:** Ustaw niższą częstotliwość, odczytaj ponownie i kliknij „Otwórz ustawienia Windowsa”. To samo z oszczędnym trybem zasilania.
- **Oczekiwany efekt:** Obie liczby i nazwa monitora są jak w Ustawieniach, a przycisk otwiera właściwą stronę.
- **Co oznacza błąd:** Inna liczba niż w Ustawieniach albo zła strona: podaj obie.

### O39 Pamięć (0.5.0)
- [ ] Odebrane
- **Jak sprawdzić:** Porównaj szybkość i liczbę kości z Menedżerem zadań → Wydajność → Pamięć.
- **Oczekiwany efekt:** Te same liczby albo „nie wiadomo” z powodem.
- **Co oznacza błąd:** „Do sprawdzenia” przy poprawnej szybkości: podaj obie liczby.

### O40 Temperatura i karta (0.5.0)
- [ ] Odebrane
- **Jak sprawdzić:** Odczytaj w spoczynku i w trakcie gry.
- **Oczekiwany efekt:** Zdanie o cieple tylko wtedy, gdy karta naprawdę zwalnia. „Brak danych” jest dopuszczalne.
- **Co oznacza błąd:** Zwalnianie przez temperaturę w spoczynku: zgłoś.

### O41 Dyski w czasie (0.5.0)
- [ ] Odebrane
- **Jak sprawdzić:** Otwórz „Diagnozę” dziś i pojutrze.
- **Oczekiwany efekt:** Pierwszego dnia „jeszcze nie ma”, potem liczby z datą. Na dysku SSD jest „Windows jest na dysku SSD”.
- **Co oznacza błąd:** Zły rodzaj dysku albo zamienione dyski: zgłoś.

### O42 Bateria (laptop) (0.5.0)
- [ ] Odebrane
- **Jak sprawdzić:** Porównaj z `powercfg /batteryreport`.
- **Oczekiwany efekt:** Ta sama pojemność dziś i fabryczna. Na komputerze stacjonarnym nie ma tej sekcji.
- **Co oznacza błąd:** Inne liczby: podaj obie.

### O31 Duplikaty na prawdziwym dysku (0.6.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Dysk” → „Duplikaty” na dysku ze zdjęciami i folderem OneDrive. Otwórz trzy pary z listy i porównaj je.
- **Oczekiwany efekt:** W każdej parze jest to samo. Pliki „tylko w chmurze” nie są na liście i nie zaczynają się pobierać.
- **Co oznacza błąd:** Dwa różne pliki w jednej grupie: niczego nie przenoś i zgłoś, to błąd blokujący.

### O32 „Trzyma Windows” (0.6.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Dysk” → C: → „Trzyma Windows”. Porównaj hibernację i pamięć zapasową z Eksploratorem (widok ukrytych plików systemowych).
- **Oczekiwany efekt:** Te same rozmiary, a opisane miejsca w Ustawieniach istnieją pod tymi nazwami.
- **Co oznacza błąd:** Inna nazwa w Ustawieniach: podaj, jak brzmi u Ciebie.

### O20 „Tylko w chmurze” w prawdziwym OneDrive (1.0.0)
- [ ] Odebrane
- **Jak sprawdzić:** Zostaw tylko w chmurze zsynchronizowany folder. Wyłącz OneDrive, zmień jeden plik i spróbuj z nim to samo.
- **Oczekiwany efekt:** Pierwszy folder dostaje chmurki. Zmieniony plik zostaje na dysku, a program mówi, że chmura nie ma jeszcze ostatnich zmian.
- **Co oznacza błąd:** Zmieniony plik jest tylko w chmurze: nie używaj tej funkcji i zgłoś, to błąd blokujący.

### O21 Przeniesienie na drugi dysk fizyczny (1.0.0)
- [ ] Odebrane
- **Jak sprawdzić:** Przenieś folder z filmami (ponad 20 GB) na drugi dysk w komputerze.
- **Oczekiwany efekt:** Kopia ma te same daty i się otwiera, oryginał leży w kwarantannie. Przed startem okno mówi, czy pliki otworzą inne konta.
- **Co oznacza błąd:** Nie ma zdania o innych kontach, choć drugie konto otwiera pliki: okno źle odczytało prawa dysku.

### O22 Zanik prądu i uśpienie w trakcie przenoszenia (1.0.0)
- [ ] Odebrane
- **Jak sprawdzić:** W trakcie kopiowania uśpij komputer i go obudź. Przy drugiej próbie wyłącz go przyciskiem.
- **Oczekiwany efekt:** Po uśpieniu praca idzie dalej albo kończy się zdaniem z powodem. Po wyłączeniu oryginał jest cały, a program pokazuje resztkę kopii i czeka na kliknięcie.
- **Co oznacza błąd:** Brakuje oryginału: niczego nie usuwaj i zgłoś, to błąd blokujący. Resztka jest na dysku, a program o niej milczy: usuń ją ręcznie i zgłoś.

### O23 Folder kopii lustrzanej Google Drive (1.0.0)
- [ ] Odebrane
- **Jak sprawdzić:** Włącz w Google Drive kopię lustrzaną i wybierz „Przenieś” na pliku z niej, potem folder na innym dysku. Nie zaczynaj.
- **Oczekiwany efekt:** Okno odmawia i mówi, że to folder synchronizowany. Przy folderze o zmienionej nazwie i bez plików roboczych Google może być tylko ostrzeżenie albo nic.
- **Co oznacza błąd:** Przy zwykłej nazwie („Mój dysk”, „My Drive”) nie ma odmowy: program nie rozpoznał folderu. Podaj jego nazwę i czy była zmieniona.

### O24 Gra z Epic Games (1.0.0)
- [ ] Odebrane
- **Jak sprawdzić:** Znajdź folder gry z Epica na „Dysku” i wybierz „Przenieś”, także na folderze nad nim.
- **Oczekiwany efekt:** Odmowa: „To część programu albo gry. Po przeniesieniu przestałyby działać.”
- **Co oznacza błąd:** Kopiowanie się zaczyna: przerwij je i sprawdź, czy gra jest na liście „Programy”.

### O48 Zatrzymanie usługi i ponowny start komputera (0.4.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Co zamula” → „Usługi” → „Zatrzymaj teraz” przy usłudze programu. Wybierz „Uruchom ponownie” i otwórz „Zmiany”. Potem to samo jeszcze raz, ale z „Zamknij” i włączonym szybkim uruchamianiem.
- **Oczekiwany efekt:** Po „Uruchom ponownie” wpis mówi, że nie ma czego cofać, i nie ma „Cofnij”. Po „Zamknij”, jeśli usługa nadal stoi, „Cofnij” ją uruchamia.
- **Co oznacza błąd:** „Cofnij” przy działającej usłudze albo zdanie o ponownym uruchomieniu, którego nie było: zgłoś.

### O47 Skan dysku, na którym właśnie coś się dzieje (0.3.0)
- [ ] Odebrane
- **Jak sprawdzić:** Uruchom skan C: w trakcie pobierania gry albo dużej aktualizacji, a potem skan dysku talerzowego, jeśli go masz.
- **Oczekiwany efekt:** Skan jest „pełny”, „Niewyjaśnione” najwyżej 0,1%. Może trwać dłużej, bo czyta dysk drugi raz.
- **Co oznacza błąd:** „Niewyjaśnione” powyżej 0,1% mimo spokojnego dysku przy powtórzeniu albo skan dłuższy niż kilka minut na dysku talerzowym: zgłoś czas i rozmiar dysku.

### O49 Drugie konto ze starszą wersją programu (1.0.0)
- [ ] Odebrane
- **Jak sprawdzić:** Zaktualizuj program i pomocnika na jednym koncie. Na drugim otwórz starszą wersję (co najmniej 1.0.0) → Ustawienia → Pomocnik.
- **Oczekiwany efekt:** „Na tym komputerze jest już nowszy pomocnik … Zaktualizuj program na tym koncie”, bez przycisku instalacji. Pierwsze konto działa jak przedtem.
- **Co oznacza błąd:** Jest przycisk albo pierwsze konto traci pomocnika: zgłoś.

### O50 Gra z Game Pass i „Zabezpieczenia Windows” (0.4.0)
- [ ] Odebrane
- **Jak sprawdzić:** Uruchom grę z Game Pass → „Co zamula” → „Na żywo” → zaznacz jej proces. Potem otwórz okno „Zabezpieczenia Windows” i zaznacz jego proces.
- **Oczekiwany efekt:** Przy grze „Zakończ” jest czynne, bez zdania o nieodczytanym pliku. Przy zabezpieczeniach jest odmowa.
- **Co oznacza błąd:** Gry nie da się zakończyć albo zabezpieczenia można: zgłoś.

### O51 Kwarantanna na serwerze NAS (1.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Dysk → wybierz dysk sieciowy → „Skanuj”. Na zbędnym folderze: „Do kwarantanny”, potem w „Kwarantannie” „Przywróć”. Powtórz i wybierz „Usuń trwale”. Na końcu otwórz na innym komputerze plik z podfolderu rzeczy w kwarantannie i dopiero wtedy kliknij „Usuń trwale”.
- **Oczekiwany efekt:** Folder znika od razu, bez kopiowania, i wraca na miejsce ze swoimi datami. Przy trwałym usunięciu Windows pyta o zgodę, a miejsce na serwerze się zwalnia. Gdy serwer ma własny Kosz, program mówi to przed zgodą i w wyniku. Rzecz przeniesiona na innym komputerze ma dopisek, a „Przywróć” pyta i podaje pełną ścieżkę. Podfolder z otwartym plikiem zostaje, a program podaje jego nazwę; po zamknięciu usuniesz go drugim razem.
- **Co oznacza błąd:** Zdanie „serwer na to nie pozwala” przy folderze, który możesz usunąć w Eksploratorze: serwer inaczej obsługuje zmianę nazwy. Zapisz nazwę serwera i zgłoś. Folder z końcówką `~` i ośmioma znakami: „Przywróć” oddaje właściwą nazwę; jeśli nie, zgłoś.

### O52 Przeniesienie na NAS i z powrotem (1.1.0)
- [ ] Odebrane
- **Co już sprawdzono (1.1.5):** Samba 4.8, 4.15, 4.20 i 4.23 na Linuksie, w oknie na Windows 11: na serwer i z powrotem, zabity serwer, wyjęty kabel (4.23), pełny udział, folder bez praw. Zostaje prawdziwe urządzenie (Synology, QNAP) i dysk USB w nim.
- **Jak sprawdzić:** „Przenieś na inny dysk” na folderze z kilkoma plikami, cel na dysku sieciowym. Potem w drugą stronę. Przy trzeciej próbie wyłącz Wi-Fi albo odłącz kabel w połowie i kliknij „Przerwij”. Jeśli używasz plików trybu offline, spróbuj też wtedy, gdy Windows pracuje bez połączenia. Jeśli do NAS-a jest podłączony dysk USB (exFAT), powtórz próbę na nim.
- **Oczekiwany efekt:** Kopia jest porównana z oryginałem, a oryginał trafia do kwarantanny na swoim dysku. Po zerwaniu połączenia oryginał zostaje, program odpowiada zwykle do dwóch minut, najdłużej około trzech (po „Przerwij” do pół minuty) i mówi, gdzie leży niedokończona kopia. W trybie offline odmawia.
- **Co oznacza błąd:** Brak oryginału i pełnej kopii naraz: nie używaj przenoszenia przez sieć i zgłoś. „Oryginał zmienił się” bez powodu: serwer numeruje pliki inaczej, niż zakładamy; zgłoś.

### O53 Pomiar następnego startu (1.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Co zamula” → „Diagnoza” → „Zmierz następny start”, uruchom komputer ponownie, zaloguj się i po 6 minutach otwórz program. Potem zrób to samo przez „Zamknij” i włączenie. Na laptopie powtórz na baterii i raz wyloguj się w trakcie.
- **Oczekiwany efekt:** Widać, po ilu sekundach komputer się uspokoił i które programy zajmowały procesor i dysk. Pierwszy wynik ma „(pełny start)”, drugi „(szybkie uruchamianie)” i zdanie, że nie da się ich porównać. Po wylogowaniu wynik mówi, że pomiar się urwał. W Harmonogramie zadań, w folderze RegulatedSpace, nie ma już zadania pomiaru.
- **Co oznacza błąd:** Brak wyniku albo zadanie, które zostało: kliknij „Anuluj” i zgłoś zdanie z ekranu.

### O54 Odświeżanie monitora (1.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Co zamula” → „Diagnoza” → wybierz inne odświeżanie i nie klikaj nic. Drugi raz w trakcie próby naciśnij Win+L i odblokuj po 20 s, a przy innej próbie uśpij komputer. Trzeci raz kliknij „Zostaw”, a na końcu „Cofnij”.
- **Oczekiwany efekt:** Bez odpowiedzi poprzednie odświeżanie wraca po 15 s. „Zostaw” je zapisuje, „Cofnij” przywraca poprzednie. Drugi monitor się nie zmienia.
- **Co oznacza błąd:** Czarny ekran dłużej niż 15 s: naciśnij Win+Ctrl+Shift+B i zgłoś.

### O55 Zasilanie, hibernacja i budzenie (1.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Zapisz wynik `powercfg /a`, rozmiar `hiberfil.sys` i `powercfg /devicequery wake_armed`. W tej samej sekcji zmień tryb zasilania, wyłącz hibernację i zabierz myszy prawo do budzenia. Uśpij komputer i rusz myszą, potem cofnij wszystko w „Zmiany”. Na laptopie powtórz tryb na baterii.
- **Oczekiwany efekt:** Ustawienia Windowsa pokazują to samo co program, a tryb zmienia się tylko dla zasilania używanego teraz. Mysz nie budzi. Po cofnięciu `hiberfil.sys` ma ten sam rozmiar, a trzy polecenia dają to samo co przedtem.
- **Co oznacza błąd:** Inny stan w Ustawieniach Windowsa niż w programie: zgłoś, którego ustawienia dotyczy. „Nie wiadomo” przy urządzeniach: zwykłe konto nie może ich odczytać, też zgłoś.

### O56 Klatki gry w nagraniu (1.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Zaktualizuj pomocnika, włącz nagrywanie, zagraj kilka minut (osobno w grze z Vanguardem) i naciśnij skrót przy zacięciu. W trakcie zsumuj w Menedżerze zadań procesor `rs-service`, `rs-agent` i `PresentMon`. Zrób to też w grze powyżej 200 klatek na sekundę i raz, gdy gra zamarła i Windows pisze „nie odpowiada”. Potem wyłącz nagrywanie.
- **Oczekiwany efekt:** Nagranie pokazuje klatki na sekundę, bliskie licznikowi w grze, i najdłuższe klatki z tej chwili; przy zamarłej grze „trwa co najmniej”. Gra działa jak bez nagrywania, a trzy programy razem biorą do 2% procesora. Po wyłączeniu `PresentMon` znika w kilka sekund.
- **Co oznacza błąd:** Zdanie, że klatek nie widać: gra blokuje śledzenie, reszta nagrania działa. Ostrzeżenie zabezpieczeń gry: wyłącz „Klatki gier” w Ustawieniach i zgłoś.

### O57 Dysk lokalny i sieciowy naraz (1.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** W „Kwarantannie” zaznacz jedną zbędną rzecz z C: i jedną z dysku sieciowego, „Usuń trwale”, a w drugim pytaniu Windowsa kliknij „Nie”. Potem wyłącz serwer i otwórz „Kwarantannę” jeszcze raz.
- **Oczekiwany efekt:** Po „Nie” obie rzeczy dalej leżą w kwarantannie. Bez serwera widać rzeczy lokalne, a o sieciowych jest zdanie. Gdy serwer zniknie w połowie przenoszenia, po powrocie rzecz ma wpis w dzienniku i „Cofnij”.
- **Co oznacza błąd:** Brak którejś rzeczy po „Nie”: przestań używać „Usuń trwale” i zgłoś od razu. Okno, które się zawiesza bez serwera: zgłoś.

### O58 Wielkość interfejsu (1.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Ctrl+Plus kilka razy, także klawiszem z części numerycznej, potem wpisz „ąęż” w wyszukiwarkę. Zamknij i otwórz program przy 150%. Kliknij kilka folderów na mapie. Na końcu Ctrl+0.
- **Oczekiwany efekt:** Wielkość zmienia się o jeden krok, polskie znaki się wpisują, a program otwiera się od razu w wybranej wielkości. Klik na mapie trafia w ten folder, który wskazujesz.
- **Co oznacza błąd:** Klik w inny folder: podaj skalowanie Windowsa (Ustawienia → Ekran) i wielkość z programu.

### O59 Kilka programów naraz (1.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Programy” → zaznacz cztery zbędne, w tym dwie gry ze Steama → „Odinstaluj zaznaczone”. W deinstalatorze drugiego programu kliknij „Anuluj”. Na laptopie zostaw raz otwarty deinstalator i uśpij komputer na ponad godzinę.
- **Oczekiwany efekt:** Otwarty jest zawsze tylko jeden deinstalator, także po uśpieniu. Gry idą na końcu, a okno drugiej otwiera się dopiero po usunięciu pierwszej albo po „Dalej”. Jedno okno pokazuje wynik każdego programu i foldery, które po nich zostały.
- **Co oznacza błąd:** Dwa deinstalatory naraz albo wynik niezgodny z listą programów w Windowsie: zgłoś, przy którym programie. Gra z innej biblioteki zniknęła, a kolejka stoi: zamknij okno biblioteki i zgłoś, której.

### O60 Ten sam udział dwa razy (1.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Zmapuj ten sam folder z serwera pod dwiema literami, a trzecią zmapuj folder tego komputera (`\\localhost\nazwa`). Zeskanuj wszystkie i otwórz „Wszystkie dyski”, „Duplikaty” i „Czyszczenie”. Oznacz „nie ruszać” na zwykłym folderze, który jest też udostępniony, i spróbuj go usunąć przez literę sieciową. Osobno poszukaj duplikatów zdjęć, które masz na D: i na serwerze. Jeśli masz pendrive albo dysk USB w routerze, zrób to też dla niego.
- **Oczekiwany efekt:** Folder z serwera liczy się raz, a folder tego komputera wcale, ze zdaniem dlaczego. Żaden plik nie jest kopią samego siebie. „Nie ruszać” chroni folder także przez literę sieciową. Prawdziwa kopia zdjęć na serwerze jest duplikatem. Dysk USB w routerze może dać zdanie „nie wiadomo”.
- **Co oznacza błąd:** Plik pokazany jako kopia samego siebie: niczego nie zaznaczaj i zgłoś nazwę serwera.

### O61 Usługa Windowsa na żądanie (1.1.1)
- [ ] Odebrane
- **Jak sprawdzić:** „Co zamula” → „Usługi” → „Windowsa” → „Menedżer pobranych map” (albo inna, której nie potrzebujesz) → „Tylko na żądanie”. W oknie zgody kliknij najpierw „Nie”, potem powtórz i kliknij „Tak”. Uruchom komputer ponownie, a na końcu wybierz „Cofnij”.
- **Oczekiwany efekt:** Po „Nie” nic się nie zmienia. Po „Tak” kolumna „Rusza” mówi „na żądanie”, a po ponownym starcie usługa stoi, chyba że coś jej potrzebowało. „Cofnij” też pyta o zgodę, oddaje poprzedni start i uruchamia usługę, jeśli przed zmianą działała.
- **Co oznacza błąd:** Usługa znów rusza sama bez „Cofnij”: Windows albo aktualizacja przestawiły ją z powrotem. Napisz, która to usługa. Maszyna testowa zmienia i cofa prawdziwe usługi, ale nie uruchamia się ponownie.

### O62 Czas czyszczenia (1.1.2)
- [ ] Odebrane
- **Jak sprawdzić:** „Czyszczenie” → pliki tymczasowe (najlepiej kilka tysięcy plików) → „Wyczyść…”. Zmierz, ile trwa okno „Sprawdzam na dysku, ile tego jest teraz…”, a ile samo przenoszenie do kwarantanny. Potem otwórz „Kwarantannę” i przywróć jedną rzecz.
- **Oczekiwany efekt:** Sprawdzanie trwa sekundy, nie minuty, także przy dziesiątkach tysięcy plików. Przenoszenie pokazuje postęp i daje się przerwać; trwa dłużej niż sprawdzanie, bo przy każdym pliku program czeka, aż dysk potwierdzi zapis.
- **Co oznacza błąd:** Okno nadal stoi minutami: napisz, ile plików miała kategoria i który to dysk. Czas zmierzyła tylko maszyna testowa, z małą liczbą programów.

### O63 Trwałe usuwanie (1.1.3)
- [ ] Odebrane
- **Jak sprawdzić:** W „Kwarantannie” zaznacz kilka rzeczy, w tym folder z tysiącami plików i plik otwarty w innym programie. „Usuń trwale”, a w oknie zgody „Tak”. W trakcie schowaj okno, przejdź na inny ekran i wróć. Drugi raz nie odpowiadaj w oknie zgody przez dwie minuty. Trzeci raz kliknij „Przerwij” w połowie.
- **Oczekiwany efekt:** Widać, ile plików już zniknęło. Otwarty plik zostaje z podanym powodem, a reszta znika. Po dwóch minutach bez odpowiedzi nic nie znika, a program pyta, co dalej. Po „Przerwij” okno mówi, co zniknęło, a co zostało.
- **Co oznacza błąd:** Pasek stoi minutami albo na końcu jest sam komunikat o błędzie: napisz, ile plików to było, jaki dysk i co było w komunikacie. Prawdziwego okna zgody maszyna testowa nie pokazuje.

### O64 Odinstalowanie, które otwiera przeglądarkę (1.1.3)
- [ ] Odebrane
- **Jak sprawdzić:** W „Programach” odinstaluj program, który na końcu otwiera stronę w przeglądarce. Nie zamykaj jej. Przy innym programie kliknij „Nie czekaj dalej”, gdy jego okno jest jeszcze otwarte.
- **Oczekiwany efekt:** Wynik pojawia się kilka sekund po zniknięciu programu z listy, choć przeglądarka działa. Po „Nie czekaj dalej” program pisze, że nie wie, czy deinstalator skończył, i niczego nie zamyka.
- **Co oznacza błąd:** Lista folderów pojawia się, zanim deinstalator skończył: napisz, który to program.

### O65 Czyszczenie i przenoszenie z oknem schowanym (1.1.3)
- [ ] Odebrane
- **Jak sprawdzić:** W „Czyszczeniu” zaznacz kilka kategorii, kliknij „Wyczyść…” i schowaj okno w trakcie sprawdzania. Gdy wróci, uruchom czyszczenie i na jedno pytanie Windowsa odpowiedz „Nie”. Osobno przenieś na inny dysk duży folder, do którego jakiś program właśnie coś dopisuje.
- **Oczekiwany efekt:** Okno wraca samo z pytaniem i z wynikiem. Po „Nie” zaznaczenia zostają i jest „Spróbuj jeszcze raz…”. Przenoszenie kończy się mimo dopisywania, a na nowym dysku jest najnowsza treść.
- **Co oznacza błąd:** Pytanie nie wraca albo przenoszenie kończy się słowem „zmienione”: napisz, jaki program pisał do folderu.

### O66 Opróżnianie kwarantanny i kolejność autostartu (1.1.3)
- [ ] Odebrane
- **Jak sprawdzić:** W „Kwarantannie” kliknij „Opróżnij kwarantannę”, gdy leży tam coś młodszego niż 14 dni, i przeczytaj okno, zanim potwierdzisz. Potem otwórz „Co zamula” → „Autostart” niedługo po włączeniu komputera.
- **Oczekiwany efekt:** Okno mówi, ile rzeczy nie ma jeszcze 14 dni, a Windows pyta o zgodę. Na górze autostartu są programy z największym czasem procesora przy ostatnim starcie, a niezmierzone na końcu. Po kliknięciu nagłówka „Program” kolejność zostaje także po ponownym uruchomieniu programu.
- **Co oznacza błąd:** Lista jest po nazwie, choć w kolumnie „Przy ostatnim starcie” są liczby: pomiar przyszedł później niż po 3 sekundach. Napisz, ile minut minęło od włączenia komputera.

### O67 Szybkość kwarantanny (1.1.4)
- [ ] Odebrane
- **Jak sprawdzić:** „Czyszczenie” → pliki tymczasowe (kilkaset albo więcej) → „Wyczyść…”, „Cofnij”, jeszcze raz „Wyczyść…” i na końcu „Opróżnij kwarantannę”.
- **Oczekiwany efekt:** Przy wielu małych plikach odkładanie i trwałe usuwanie są wyraźnie krótsze niż w 1.1.3, a „Cofnij” nie dłuższe.
- **Co oznacza błąd:** Dysk tego komputera potwierdza zapis inaczej niż dyski maszyn testowych. Napisz, ile było plików, który to dysk i ile trwało. Plikom nic nie grozi.

### O68 Kolejka odinstalowania i profil przeglądarki (1.1.5)
- [ ] Odebrane
- **Jak sprawdzić:** „Programy” → zaznacz zbędną przeglądarkę i jeszcze jeden zbędny program → „Odinstaluj zaznaczone”. Potem „Czyszczenie” → opróżnij Kosz i otwórz „Kwarantanna” → „Dziennik”.
- **Oczekiwany efekt:** Drugi deinstalator otwiera się dopiero po zamknięciu pierwszego. Profil przeglądarki jest na liście, niezaznaczony, z ostrzeżeniem o hasłach i zakładkach. Kosz ma w Dzienniku tę samą liczbę co wynik czyszczenia.
- **Co oznacza błąd:** „Nadal zainstalowany” przy programie, którego już nie ma: napisz, który to program. Plikom nic nie grozi.

### O69 Szybkość przenoszenia, skanu i Kosza (1.2.0)
- [ ] Odebrane
- **Jak sprawdzić:** „Dysk” → folder z wieloma małymi plikami → „Przenieś na inny dysk”, a potem z powrotem. Jeśli masz dysk talerzowy albo NAS, przenieś tam to samo. Zrób skan dysku sieciowego i opróżnij Kosz w „Czyszczeniu”.
- **Oczekiwany efekt:** Przy wielu małych plikach wyraźnie krócej niż w 1.1.5, a na dysku talerzowym nie dłużej. Skan dysku sieciowego jest pełny, z tą samą liczbą plików co poprzedni.
- **Co oznacza błąd:** Maszyny testowe mają tylko dyski SSD i serwer Samba. Napisz, jaki to dysk, ile było plików i ile trwało. Plikom nic nie grozi: oryginał znika dopiero po porównaniu kopii.
