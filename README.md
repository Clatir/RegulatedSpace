# RegulatedSpace

Program na Windows 11, który pokazuje, co zajmuje dysk, co spowalnia komputer, których programów nie używasz i które
pliki możesz usunąć. Suma zgadza się z tym, co mówi Windows, a brakująca reszta ma nazwę.

- Skan jest zawsze pełny i niczego nie zmienia.
- Każdą zmianę w autostarcie, zadaniach i usługach da się cofnąć.
- Nic nie znika bez kliknięcia. Usunięte pliki czekają w kwarantannie, a trwałe usunięcie potwierdzasz w oknie Windowsa.
- Nazwy plików i wyniki zostają na komputerze. Sieć służy tylko do aktualizacji i ma wyłącznik.

Instalator jest w zakładce [Releases](https://github.com/Clatir/RegulatedSpace/releases). Program nie jest podpisany,
więc Windows SmartScreen może zapytać o zgodę przy pierwszym uruchomieniu.

## Jak używać

1. Zainstaluj program i otwórz stronę „Dysk”. Przy pierwszym skanie program poprosi o zainstalowanie pomocnika.
2. Kliknij „Skanuj”, a gdy masz więcej dysków, „Skanuj kilka dysków…”. Wynik zostaje w historii, więc następnym razem widać też, co przybyło.
3. Zacznij od „Do zrobienia” albo przejrzyj foldery, mapę, największe pliki i rodzaje.
   „Szukaj” znajduje pliki po nazwie, rodzaju i rozmiarze, a „Duplikaty” te same pliki w kilku miejscach.
4. „Co zamula” pokazuje, co rusza z Windowsem i co działa teraz. Tam też to wyłączysz, zakończysz albo opóźnisz. Przed grą włącz nagrywanie, a przy przycięciu naciśnij skrót.
   „Diagnoza” mówi, kto opóźnił start Windowsa, jakie były awarie i co w sprzęcie albo ustawieniach hamuje komputer. Niczego nie zmienia.
5. „Programy” mówią, czego dawno nie używasz. „Odinstaluj”, także przy folderze programu na stronie „Dysk”,
   uruchamia deinstalator, a potem pokazuje, co po nim zostało.
6. „Czyszczenie” zbiera to, co programy i Windows odkładają na dysku. Przeczytaj skutek, zaznacz i zatwierdź.
7. „Stare pliki” pokazują duże pliki, których dawno nie ruszano. Możesz je usunąć, przenieść na inny dysk albo zostawić tylko w chmurze.
8. „Kwarantanna” trzyma usunięte pliki na tym samym dysku. Miejsce wraca dopiero, gdy ją opróżnisz.

**Pomocnik** to usługa Windowsa RegulatedSpaceHelper. Czyta spis plików dysku, do którego zwykły program nie ma dostępu.
Windows pyta o zgodę przy jej instalacji. Usługa działa tylko wtedy, gdy program jej potrzebuje.
Po jej usunięciu zmiany z „Co zamula” zostają w mocy, a cofnąć je można po ponownej instalacji.

**Dane programu** (ustawienia, historia skanów, logi) leżą w `%APPDATA%\RegulatedSpace`. Folder z logami otwiera przycisk
w Ustawieniach.

**Odinstalowanie:** Ustawienia Windowsa → Aplikacje → RegulatedSpace. Windows zapyta o zgodę na usunięcie pomocnika. Najpierw opróżnij kwarantannę
albo przywróć z niej pliki: bez programu nie da się tego zrobić. Ustawienia
i historia zostają; żeby je usunąć, skasuj folder z danymi.

## Znane ograniczenia

- Dyski sieciowe i dyski bez NTFS są skanowane przez foldery: widać tylko to, do czego Twoje konto ma dostęp.
- Skan dysku z ponad 20 milionami plików może się nie otworzyć.
- Kwarantanna działa na dyskach wewnętrznych z NTFS i na dyskach sieciowych. Plik z dysku sieciowego czeka w kwarantannie na tym samym
  dysku, a na stałe znika dopiero po Twoim kliknięciu i zgodzie Windowsa. Serwer z własnym Koszem może go tam jeszcze zatrzymać.
- Dysków USB program nie skanuje i niczego z nich nie usuwa.
- Najstarszy obsługiwany system to Windows 11 x64.

Dokumenty: [specyfikacja](docs/specyfikacja.md), [decyzje](docs/decyzje.md), [plan](docs/plan.md), [postęp](docs/postep.md).
