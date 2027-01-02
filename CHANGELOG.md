# Zmiany

## 1.3.0

Kwarantanna, „Cofnij” i trwałe usuwanie są kilka do kilkunastu razy szybsze, gdy małych plików są tysiące. Każdy plik jest sprawdzany tak samo jak dotąd.

Zmierzone na Windows 11 z Defenderem dla 10 000 małych plików, mediana z sześciu przebiegów, na przemian z wersjami 1.1.4 i 1.2.0. Po „zamiast” stoi czas szybszej z nich:

- Odłożenie do kwarantanny: 18 s zamiast 161 s.
- „Cofnij”: 13 s zamiast 74 s.
- Opróżnienie kwarantanny: 10 s zamiast 56 s.
- „Usuń trwale” razem z odłożeniem: 28 s zamiast 216 s.
- Odłożenie jednej rzeczy, gdy w kwarantannie leży już 10 000: 0,6 s zamiast 7,7 s (trzy przebiegi). Ekran „Kwarantanna” odświeża tylko to, co się zmieniło.
- Dziennik przy 10 000 rzeczy otwiera się za to o około 0,2 s dłużej.

Na wolniejszym albo zajętym komputerze czasy będą inne, a pojedyncze przebiegi różniły się nawet kilkukrotnie.

Po aktualizacji kliknij „Zaktualizuj pomocnika”: to on przyspiesza kwarantannę. Windows zapyta raz o zgodę.

## 1.2.0

Szybsze przenoszenie, skan, duplikaty i Kosz, z tym samym sprawdzaniem plików co dotąd. Czasy zmierzone na maszynach testowych, na przemian ze starą wersją.

- Przenoszenie na inny dysk i na dysk sieciowy, gdy plików jest dużo: 30 000 małych plików 14 s zamiast 29 s, a na Windows 11 z Defenderem 139 s zamiast 178 s.
  5000 plików z serwera Samba: 79 s zamiast 192 s. Kopia jest dalej porównywana z oryginałem bajt po bajcie. Kilka dużych plików przenosi się tyle samo co dotąd.
- „Duplikaty”: duże pliki z dysku SSD porównuje dwa razy szybciej (4 pliki po 1 GB: 11 s zamiast 21 s). Z dysku talerzowego czyta jak dotąd, po jednym.
- Opróżnienie Kosza z 10 000 plików: 2 s zamiast 6 s.
- Start programu do pierwszego ekranu z liczbami: 1,1 s zamiast 1,8 s. Zapisany skan otwiera się i zapisuje dwa razy szybciej, a „Rodzaje” cztery razy.
- Skan dysku z milionem plików jest krótszy o jedną dziesiątą (4,4 s zamiast 4,9 s), a skan dysku sieciowego o jedną piątą do prawie połowy, zależnie
  od odległości do serwera. Wynik jest ten sam. Wolnego serwera program nie zasypuje pytaniami: przyspiesza tylko wtedy, gdy serwer nadąża.
- Lista zadań Windowsa i pierwsza rzecz odkładana do kwarantanny po przerwie: dwa razy krócej.
- Poprawka: szybkie kliknięcia „+” i „−” przy wielkości interfejsu liczą się po kolei także wtedy, gdy dysk jest zajęty. Wcześniej wielkość mogła wyjść inna, niż wynikało z kliknięć.

## 1.1.5

Poprawki po kontroli programu na prawdziwych komputerach z Windows 11: program mówi, co się naprawdę stało, także wtedy, gdy coś poszło nie tak.

- Pliki, które Windows 11 oznacza u siebie tak jak pliki z chmury (na przykład raz uruchomione programy), nie są już brane za „tylko w chmurze”. Da się je
  przenieść, usunąć i porównać w „Duplikatach”. Prawdziwe pliki „tylko online” są chronione jak dotąd.
- „Przenieś na inny dysk” działa z serwerami NAS opartymi na Sambie. Wcześniej program od razu odmawiał i pisał, że serwer nie pozwala zmieniać nazw.
  Gdy serwer naprawdę odmówi, program podaje prawdziwy powód. Sprawdzone na Sambie 4.8, 4.15, 4.20 i 4.23, nie na gotowym urządzeniu NAS.
- „Odinstaluj” w kolejce: Firefox i programy, których deinstalator kopiuje się na czas pracy, nie dostają już wyniku „nadal zainstalowany”, a następny
  deinstalator czeka na swoją kolej.
- Autostart pokazuje zwykłe nazwy aplikacji ze Sklepu zamiast „ms-resource:…”.
- „Duplikaty”: programy i rozszerzenia z ukrytych folderów profilu (na przykład `.vscode`) można zaznaczyć tylko pojedynczo.
- Pomocnik przerwał pracę w trakcie czyszczenia albo przywracania: program sprawdza, co naprawdę trafiło do kwarantanny, podaje prawdziwą liczbę, a „Cofnij”
  przywraca wszystko. Gdy nie da się tego sprawdzić, pisze „nie wiadomo” i pokazuje, o które rzeczy chodzi.
- „Usuń trwale” przerwane w połowie albo dysk odłączony w trakcie: jako usunięte program podaje tylko to, co na pewno zniknęło. O reszcie pisze, że leży
  w kwarantannie albo że nie wiadomo.
- Dziennik mówi, ile plików naprawdę zniknęło, a ile zostało, gdy trwałe usuwanie zostało przerwane. Pokazuje też opróżnienie Kosza i sprzątanie Windowsa. Zgadza się z dyskiem także po zaniku prądu.
- Rzecz na odłączonym dysku i całkiem pełny dysk: zwykłe zdanie, co się stało i co zrobić, zamiast „nie ma tej rzeczy” albo numeru błędu.
- „Programy”: po odinstalowaniu przeglądarki program pokazuje jej profil. Nic nie jest zaznaczone, a okno ostrzega o hasłach, zakładkach i historii.
  Folder, z którego korzysta inny zainstalowany program tego samego wydawcy, nie jest proponowany.
- „Czyszczenie” podaje daty skanów, z których są liczby, także gdy dyski były skanowane w różnych dniach.
- Dymki z komunikatami nie zasłaniają już przycisków otwartego okna i dają się zamknąć z klawiatury.
- Sprostowanie do 1.1.4: „prawie od razu” dotyczy rzeczy odkładanych jedna po drugiej, a 10 000 plików zeszło z 3 minut do 1 minuty i 43 sekund.

## 1.1.4

Szybsza kwarantanna i trwałe usuwanie, z tymi samymi zabezpieczeniami.

- Do kwarantanny: setki małych plików trafiają tam w mniej więcej połowie poprzedniego czasu, a pojedyncze rzeczy odkładane jedna po drugiej prawie
  od razu (pierwsza po przerwie tak jak wcześniej). W pomiarze 500 małych plików zeszło z 7,3 do 4 sekund na wolniejszym dysku i z 3,8 do 1,7 sekundy
  na szybkim, a 10 000 plików na wolniejszym z 3 minut do 1 minuty i 43 sekund. Mierzone na maszynie testowej bez programu antywirusowego.
- „Usuń trwale” z kwarantanny: wiele drobnych plików na wolniejszym dysku znika około trzy razy szybciej. Okno zgody Windowsa jest jak dotąd.
- „Cofnij” i „Przywróć”: wiele drobnych plików wraca trochę szybciej na wolniejszym dysku, a na szybkim tak jak wcześniej. Pomocnik zajmuje przy tym
  procesor o połowę krócej.
- Całkiem pełny dysk: rzecz z kwarantanny da się przywrócić także wtedy, gdy nie ma już ani jednego wolnego bajtu. Wcześniej na części dysków
  kończyło się to błędem.
- Zabezpieczenia się nie zmieniły: opis każdej rzeczy jest na dysku, zanim ona się ruszy, i po zaniku prądu jest cała w jednym z dwóch miejsc.

## 1.1.3

Trwałe usuwanie, które kończy się i mówi, co zrobiło, oraz krótsze czekanie w całym programie.

- „Usuń trwale” nie zaczyna od nowa i nie oddaje wszystkiego z powrotem, gdy coś pójdzie nie tak. Jedna zajęta albo zmieniona rzecz zostaje w kwarantannie
  z podanym powodem, a reszta znika. Wcześniej taka rzecz zatrzymywała całość, często dopiero po kilkunastu minutach.
- W trakcie widać, co się dzieje i ile plików już zniknęło. Usuwanie da się przerwać, a okno schować i korzystać z reszty programu.
- Gdy nikt nie odpowie w oknie zgody Windowsa (zamyka się samo po dwóch minutach), rzeczy czekają w kwarantannie. Program pyta wtedy, czy spróbować
  jeszcze raz, czy odłożyć je na miejsce. Wcześniej przenosił wszystko tam i z powrotem i zgłaszał błąd.
- Trwałe usuwanie idzie po kilka plików naraz, a pusty folder nie zatrzymuje go już bez końca.
- „Kwarantanna”: stały przycisk „Opróżnij kwarantannę” usuwa wszystko naraz. Okno przed usunięciem mówi, czemu nie minęło jeszcze 14 dni, a Windows pyta
  o zgodę jak zawsze.
- „Kwarantanna”: szukanie i sortowanie. Zaznaczone rzeczy zasłonięte przez szukanie zostają nietknięte. Po nieudanym odświeżeniu zostaje ostatnia lista
  z godziną odczytu.
- Długie przenoszenie do kwarantanny nie wstrzymuje już „Co zamula”, „Programów” ani skanu.
- Skan: duża kwarantanna nie blokuje już wyniku na minuty. Wynik widać, zanim zapisze się na dysk, pasek nie wraca do zera, a komputer nie zasypia w trakcie.
- „Programy”: mniej czytania od nowa, więc „Zostaw…” i powrót na stronę działają od razu. Po odinstalowaniu program nie czeka na przeglądarkę otwartą
  przez deinstalator, a „Nie czekaj dalej” kończy czekanie w każdej chwili. Foldery, których nie udało się zmierzyć, są pokazane z powodem.
- „Czyszczenie”: widać, ile rzeczy już sprawdzono, a okno da się schować i wrócić do niego. „Nie” w oknie Windowsa nie wygląda jak awaria, zaznaczenia
  zostają i można spróbować jeszcze raz. Gdy czegoś nie da się usunąć trwale, program mówi to przed kliknięciem.
- Duplikaty: jedna zmieniona grupa nie blokuje reszty, przerwane szukanie pokazuje to, co znalazło, a następne nie czyta od nowa tych samych plików.
  Kopie z całego folderu zaznacza jedno kliknięcie.
- Przenoszenie na inny dysk: plik dopisany w trakcie jest kopiowany jeszcze raz, sam. Wcześniej przepadała cała kopia.
- „Co zamula”: „Autostart” zaczyna się od programów, które przy ostatnim starcie zajęły najwięcej. Kolejność wybrana ręcznie zostaje. Opis systemu jest
  teraz tylko w „Diagnozie”, więc na listy jest więcej miejsca.
- „Co zamula”: przyciski wracają zaraz po zmianie, a wolny odczyt ma więcej czasu i pokazuje, ile już trwa.
- „Do zrobienia”: widać, co program jeszcze czyta, lista układa się raz, a każda pozycja prowadzi od razu do właściwego miejsca. Bez pomocnika jest przycisk,
  który go instaluje.

## 1.1.2

Szybsze czyszczenie i kwarantanna.

- „Czyszczenie”: okno „Sprawdzam na dysku, ile tego jest teraz…” nie wisi już przy tysiącach małych plików. Program co kilkadziesiąt plików od nowa czytał
  listę zainstalowanych programów, usług i procesów, choć do samego liczenia jej nie potrzebuje. Kto używa pliku, sprawdza teraz raz, tuż przed przeniesieniem.
- Przenoszenie do kwarantanny, przywracanie i trwałe usuwanie wielu plików trwa krócej, a kwarantanna z tysiącami rzeczy nie spowalnia każdej następnej operacji.
  Zabezpieczenia są te same: plik po zaniku prądu jest cały w jednym z dwóch miejsc.
- Lista kwarantanny i dziennik otwierają się szybciej, gdy jest w nich dużo rzeczy. „Programy” i „Usługi” też, poza pierwszym otwarciem po starcie komputera.

## 1.1.1

- „Co zamula” → „Usługi”: osiem usług Windowsa z krótkiej listy można zmienić. Wyszukiwanie może ruszać z opóźnieniem (jeśli jeszcze tak nie rusza), a wczytywanie programów z wyprzedzeniem,
  dane diagnostyczne, pobrane mapy, asystent zgodności, śledzenie łączy, skanery i drukowanie tylko na żądanie. Program mówi, co się wtedy zmieni, Windows pyta
  o zgodę za każdym razem, a każdą zmianę cofniesz. Zmiana działa po „Uruchom ponownie” i niczego nie zatrzymuje od razu.
- „Programy”: gdy Windows przez jakiś czas nie zapisywał, co uruchamiasz, program nie nazwie potem niczego „nieużywanym” na podstawie śladów sprzed tej przerwy.
- „Zmiany”: wynik zmiany startu usługi czeka na pełny start Windowsa. Szybkie uruchamianie po „Zamknij” go nie zastępuje.

## 1.1.0

Dyski sieciowe z pełną obsługą i kilka rzeczy, o które wcześniej pytał program.

- Dyski sieciowe działają tak jak zwykłe: usuwanie przez kwarantannę, przywracanie, duplikaty, przenoszenie, czyszczenie,
  „Stare pliki” i „Do zrobienia”. Kwarantanna i dziennik są wspólne dla wszystkich dysków. Czego na dysku sieciowym nie ma, program mówi i podaje powód.
  Ten sam plik widziany dwiema drogami liczy się raz. Rzecz, którą do kwarantanny przeniósł inny komputer, wraca dopiero po osobnym pytaniu.
  „Nie ruszać” chroni folder udostępniony w sieci także na zwykłym dysku. Program mówi, gdy serwer ma własny Kosz albo nie podaje, czy w folderze są
  skróty do innych miejsc. Przy trwałym usuwaniu nie rusza plików z innych miejsc podłączonych na serwerze w środku folderu. Skan dysku USB
  podłączonego do serwera nie gubi folderów, a folder, do którego nie wszedł, jest na liście pominiętych z powodem.
- „Przenieś na inny dysk” działa też z dysku sieciowego, na niego i między dwoma. Kopia jest porównana z oryginałem bajt po bajcie, a program przed startem
  mówi, czego serwer nie zachowa. Gdy serwer przestanie odpowiadać, oryginał zostaje, a program mówi, gdzie może leżeć niedokończona kopia.
- „Diagnoza” zmienia plan i tryb zasilania, odświeżanie monitora, hibernację i to, które urządzenia budzą komputer. Każdą zmianę cofniesz.
  Nowe odświeżanie działa najpierw na próbę: bez „Zostaw” poprzednie wraca po 15 sekundach.
- „Diagnoza” umie zmierzyć następny start Windowsa: jednorazowy pomiar po zalogowaniu. Mówi, po ilu sekundach komputer się uspokoił i które programy zajmowały procesor
  i dysk, i porównuje to z poprzednim pomiarem. Potem nic nie zostaje w tle.
- Kilka programów odinstalujesz jeden po drugim. Błąd przy jednym nie zatrzymuje reszty, a na końcu jedno okno pokazuje wynik każdego
  i foldery, które zostały. Gry z bibliotek idą na końcu, po jednej.
- Nagranie z „Co zamula” pokazuje klatki gry: ile było ich na sekundę, kiedy gra się zacięła i co było wtedy u granicy. Mierzy je dołączony
  program PresentMon firmy Intel, tylko w trakcie nagrywania. Wyłączysz to w Ustawieniach.
- Wielkość tekstu i przycisków: Ctrl+Plus, Ctrl+Minus, Ctrl+0 albo Ustawienia. Program ją pamięta.

## 1.0.0

Ostatnia część: duże stare pliki, drugi dysk i chmura.

- „Stare pliki”: duże pliki, których dawno nikt nie ruszał. Program mówi, czy liczy datę otwarcia, czy zmiany, bo Windows nie zawsze zapisuje
  otwarcie. Bez plików Windowsa, programów, gier i kodu.
- „Przenieś na inny dysk”: kopia jest porównana z oryginałem bajt po bajcie, a oryginał idzie do kwarantanny. Można pracować dalej
  i przerwać w każdej chwili.
- „Zostaw tylko w chmurze”: zwalnia miejsce po plikach, które chmura już ma. Plik, którego jeszcze nie wysłano, zostaje na dysku.
- „Do zrobienia” zbiera wszystko: miejsce, dyski, start Windowsa, nieużywane programy, czyszczenie i stare pliki.
- „Usuń trwale” jest przy każdym usuwaniu: także w Duplikatach, Czyszczeniu i przy folderach po odinstalowanym programie. Windows pyta
  o zgodę raz, a bez niej wszystko wraca na miejsce. Czyszczenie pokazuje przedtem, z których folderów i ile zniknie.
- „Co przybyło” ma wybór „W tym tygodniu”: porównuje ze skanem sprzed co najmniej 7 dni i podaje jego datę.
- „Czyszczenie” od razu pokazuje, gdzie leży każda kategoria, i ma grupę „Nie ruszać” z powodami.
- „Programy” mają filtr „Wbudowane”: aplikacje Windowsa, które można odinstalować i pobrać z powrotem ze Sklepu Microsoft.
- „Do zrobienia” podaje datę skanu, z którego jest liczba.
- Te same rzeczy nazywają się wszędzie tak samo, a „nie wiadomo” zastępuje puste miejsca i kreski.
- Od tej wersji starszy program na drugim koncie nie cofa nowszego pomocnika. Gdy używasz programu na kilku kontach, zaktualizuj go na każdym.
- Ustawienie zmienione tuż przed zamknięciem programu nie ginie.
- Długa lista wraca na to samo miejsce także przy wyłączonych animacjach Windowsa, a nowy skan zaczyna ją od góry.
- Instalator uruchomiony ręcznie pyta, zanim zakończy otwarty program. Dotąd zamykał go po 15 sekundach, także w trakcie skanu.

## 0.6.0

Znajdź i porównaj: szukanie, duplikaty i wszystkie dyski razem.

- „Szukaj” w wyniku skanu: po nazwie, ścieżce, rodzaju, rozmiarze i dacie, z sumą tego, co pasuje. Znajduje też nazwy z polskimi znakami
  zapisanymi osobno, np. z Maca.
- „Duplikaty”: pliki o tej samej treści. W każdej grupie jeden zawsze zostaje, a reszta idzie do kwarantanny.
  Dokumenty, zdjęcia i pliki obok programów zaznaczasz sam, nigdy hurtem.
- „Wszystkie dyski”: rodzaje na każdym dysku obok siebie i największe pliki ze wszystkich.
- „Rodzaje” pokazują, które rozszerzenia zajmują najwięcej. Dwuklik na rozszerzeniu prowadzi do listy tych plików.
- „Trzyma Windows”: ile zajmują hibernacja, punkty przywracania, aktualizacje i pamięć zapasowa oraz gdzie to zmienić.
- „Co przybyło” ma wykres zajętości dysku w czasie.
- „Gry” na liście programów: co na którym dysku i kiedy ostatnio grałeś.
- Listę największych plików i programów zapiszesz do pliku CSV.

## 0.5.0

Dlaczego komputer zwalnia: co zmierzono, co to znaczy i gdzie to zmienić.

- „Diagnoza” w „Co zamula”: monitor, pamięć, dysk z Windowsem, tryb zasilania, temperatura, ostatni pełny restart i data BIOS-u. „W normie” też jest wynikiem.
- Kto opóźnił start, zamykanie i wybudzenie, tak jak zapisał to Windows.
- Awarie i zawieszenia z 30 dni, nagłe wyłączenia i chwile, gdy zabrakło pamięci.
- Dyski w czasie: program zapamiętuje liczniki i mówi, gdy w ostatnich 30 dniach przybyło błędów.
- Autostart pokazuje, co doszło od ostatniego otwarcia, czego pliku już nie ma, oraz rzadsze miejsca, z których Windows coś uruchamia.
- „Na żywo” mówi, jakie usługi działają w svchost.exe.
- Na laptopie: ile bateria mieści dziś, a ile mieściła nowa.
- „Diagnoza” tylko czyta. Niczego w Windowsie nie zmienia.
- Programy zapisane w autostarcie i zadaniach krótką nazwą (`TAILSC~1`) są rozpoznawane jako chronione. Wpis prowadzący na obcy serwer
  nie jest sprawdzany w sieci.

## 0.4.0

Co można wyczyścić, z jakim skutkiem i skąd to wiadomo.

- „Czyszczenie”: pliki tymczasowe, pamięć podręczna przeglądarek i programów, resztki aktualizacji, poprzedni Windows, Kosz, zrzuty
  pamięci i stare pliki z Pobranych. Każda kategoria mówi, co się po niej zmieni i jak te pliki wracają.
- „Bezpieczne” to tylko to, o czym pisze producent. Reszta jest „do przejrzenia” i nic nie jest zaznaczone samo.
- Ciasteczka, historia i zalogowane konta stoją osobno.
- Otwarty program jest pomijany. Możesz go zamknąć stąd: najpierw zwykłą prośbą, a wymuszenie to osobne kliknięcie z ostrzeżeniem.
- „Małe pliki” na ekranie „Dysk” mówią, która kategoria opróżni taki folder, i prowadzą prosto do niej.
- Pliki idą do kwarantanny. Poprzedniego Windowsa, składniki Windowsa i Kosz usuwa sam Windows, za Twoją zgodą.
- O rzeczy administratora ze wszystkich kategorii Windows pyta razem, a „Nie” dotyczy ich wszystkich.
- Baza danych przeglądarki jest przenoszona w całości albo wcale.
- Repozytoriów, folderów z kodem, plików z chmury i tego, co oznaczysz „nie ruszać”, program nie proponuje nigdy.
- Komputer nie zasypia, dopóki trwa przenoszenie, przywracanie albo czyszczenie.
- W „Co zamula” wyłączysz autostart, zadanie, usługę i dodatek Eksploratora. Każdą taką zmianę cofniesz.
- „Na żywo” i przy winnym z nagrania zakończysz program i wyłączysz to, co go uruchamia.
- Usługę można zatrzymać tylko na teraz, bez zmiany jej startu.
- Dodatki przeglądarki otworzysz na jej własnej stronie dodatków, bo tylko ona może je zmienić.
- „Odinstaluj program” jest też w „Co zamula”.

## 0.3.0

Druga połowa pytania: czego nie używam i co mogę usunąć.

- „Programy”: kiedy ostatnio używałeś programu i skąd to wiadomo. Bez śladów jest „nie wiadomo”, nie „nieużywany”.
- „Odinstaluj” uruchamia deinstalator programu, a foldery, które po nim zostały, oddajesz do kwarantanny jednym kliknięciem.
- „Odinstaluj” także przy folderze programu na ekranie „Dysk”, również na mapie: od razu rusza jego deinstalator.
- „Małe pliki”: foldery z tysiącami drobnych plików, często o losowych nazwach, i program, z którego pochodzą.
- „Usuń” z każdego widoku skanu. Pliki idą do kwarantanny i wracają z tymi samymi datami i uprawnieniami.
- „Kwarantanna”: po 14 dniach program tylko mówi, że można ją opróżnić. Nic nie znika samo.
- Trwałe usunięcie zawsze potwierdzasz w oknie Windowsa i widzisz przedtem, ile plików zniknie.
- Dziennik wszystkiego, co przeniesiono, przywrócono, usunięto i zmieniono.
- Skan czyta dysk drugi raz, gdy w trakcie zmieniło się na nim tyle, że suma nie zgadza się z Windowsem.
  Pyta wtedy Windowsa o pliki zmienione przed chwilą, bo na dysku zmiany pojawiają się z opóźnieniem.
- „Co przybyło” mówi, gdy plik z kilkoma nazwami liczy się teraz przy innej nazwie. Na dyskach ReFS taki plik liczy się raz.
- Kopia dysku albo inny dysk pod tą samą literą nie pokazuje już cudzych wyników w „Do zrobienia”.
- Pomocnik nie szuka już w sieci programu, który ktoś wpisał w zaplanowanym zadaniu.

## 0.2.0

„Co zamula”: co rusza z Windowsem, co działa teraz i co przycina grę. Każdą zmianę da się cofnąć.

- Autostart z pomiarem ostatniego startu: ile który program zajął procesora i dysku. Program można wyłączyć albo opóźnić o kilka minut.
- Zaplanowane zadania i usługi programów. Usługi Windowsa widać, ale nie da się ich jeszcze zmieniać.
- Program chroniony (na przykład OneDrive) pokazuje przed zmianą, co przestanie działać. Zabezpieczeń komputera program nie zmienia nigdy.
- „Zmiany”: lista wszystkiego, co zmienił RegulatedSpace, z „Cofnij” i z czasem startu przed zmianą i po niej.
- „Na żywo”: procesor, pamięć i dysk każdego programu.
- Dyski i temperatury. Dysk, który sam zgłasza kłopot, trafia do „Do zrobienia”.
- Nagrywanie zacięć: włącz przed grą, a skrót zachowa ostatnie 2 minuty i powie, co było u granicy i który program najwięcej brał.
- Dodatki Chrome, Edge, Firefoksa i Eksploratora, tylko do obejrzenia.
- Listy można przeszukać i sortować, a program pamięta ich ustawienie i ostatni widok dysku.
- Skan kilku dysków naraz: „Skanuj kilka dysków…” albo „Skanuj” na kolejnych kartach. Każdy ma swój postęp i swoje „Przerwij”.
- „Co nowego” po każdej aktualizacji i w ustawieniach.

## 0.1.0

Pierwsze wydanie: pełny skan dysku. Program niczego jeszcze nie usuwa ani nie zmienia.

- Skan całego dysku NTFS prosto z tablicy plików. Suma jest porównana z Windowsem, a reszta ma nazwę: metadane, pliki usunięte, ale nadal
  otwarte, miejsce zarezerwowane i „niewyjaśnione”. Gdy coś zostało pominięte, widać ścieżkę i powód.
- Widoki: foldery, mapa, największe pliki, rodzaje, chmura i porównanie z wcześniejszym skanem. Ta sama rzecz ma wszędzie tę samą liczbę.
- Pliki z OneDrive zostają w chmurze. Osobno widać, ile zajmują na dysku, a ile tylko w chmurze.
- Dyski sieciowe i dyski bez NTFS są skanowane przez foldery, z prawami Twojego konta.
- Oznaczenie „nie ruszać” dla plików i folderów.
- „Do zrobienia”: od największej pozycji.
- Skan wymaga pomocnika z uprawnieniami. Windows pyta o zgodę raz, przy jego instalacji.
- Zamknięcie okna w trakcie skanu najpierw pyta, a aktualizacja czeka, aż skan się skończy.
- Program sam sprawdza, czy jest nowa wersja, i instaluje ją po kliknięciu. Sprawdzanie można wyłączyć w ustawieniach.
