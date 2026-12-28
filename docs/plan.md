# Plan

Etapy i warunki „gotowe, gdy” ze specyfikacji (rozdz. 11). Stan bieżący: `docs/postep.md`.

| Paczka | Etap | Gotowe, gdy |
| --- | --- | --- |
| **0.1.0 Skan** | **E0 Fundament** | Instalacja i start na Windowsie w CI, testy zielone na Linuksie i Windowsie, aktualizacja do następnej wersji działa w CI, pomocnik odrzuca nieznane polecenie i ścieżkę spoza zakresu |
| | **E1 Silnik skanu** | Suma co do klastra na obrazach NTFS i dysku VHDX (dowiązania, strumienie, rzadkie, skompresowane, WOF, długie ścieżki, folder bez dostępu); drugi, niezależny skaner daje te same sumy folderów; dysk C: maszyny CI ≤ 0,1% |
| | **E2 Ekrany skanu** | Cztery widoki z tymi samymi liczbami, historia, otwieranie folderu, „nie ruszać”; skan nie pobiera pliku zastępczego (Cloud Files API) |
| **0.2.0 Co zamula** | **E3 Spis i pomiar** | Autostart zgodny z Menedżerem zadań, pomiar startu i obciążenia zapisuje „przed” |
| | **E4 Zmiany i nagrywanie** | Każda zmiana ma „Cofnij” do dokładnie poprzedniego stanu; nagranie sztucznego przycięcia wskazuje właściwy proces |
| **0.3.0 Programy** | **E5 Kwarantanna** | Plik wraca z uprawnieniami, datami i strumieniami; przerwanie w dowolnym momencie nie gubi pliku; `rs-admin` odmawia na zwykłym koncie; świeży subagent nie znalazł sposobu na usunięcie czegoś niedozwolonego |
| | **E6 Nieużywane programy** | Przy każdej dacie źródło, bez śladów „nie wiadomo”; pozostałe foldery do kwarantanny; „Usuń” ze skanu |
| **0.4.0 Czyszczenie** | **E7 Kategorie** | Każda kategoria ma źródło i test na sztucznych plikach; nic z D37; otwarty program pominięty |
| **1.0.0 Całość** | **E8 Stare pliki i chmura** | Duże i stare pliki, „co urosło”, przenoszenie, tylko w chmurze |
| | **E9 Przegląd końcowy** | Świeży subagent szukał powodu, żeby nie ufać liczbom i usuwaniu; potwierdzone znaleziska naprawione |

## Fale
| Fala | Idzie naraz |
| --- | --- |
| **1** (E0 i start E1) | W1 okno i wygląd · W2 pomocnik z odmowami · W3 CI, instalator, aktualizacje · W4 parser MFT · W5 niezależny skaner i generator obrazów |
| **2** (E1, E2, start E3) | silnik wyniku i historia · ekrany skanu na danych próbnych · skan w usłudze i przez foldery · odczyt autostartu, zadań i usług |
| **3** (E3, E4, E5) | pomiar i nagrywanie · zmiany z „Cofnij” · ekrany „Co zamula” · silnik kwarantanny · testy przerwania na Windowsie |
| **4** (E6–E8) | ślady użycia · deinstalacja i pozostałe foldery · katalog kategorii · ekrany programów i czyszczenia · stare pliki, przenoszenie, chmura |
| **5** (E9) | recenzenci: liczby, usuwanie, uprawnienia, spójność ekranów |

Parser i niezależny skaner ruszają już w fali 1, bo zależą tylko od formatu, a nie od okna programu.
