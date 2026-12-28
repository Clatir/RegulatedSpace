# RegulatedSpace

Program na Windows 11, który pokazuje, co zajmuje dysk, co spowalnia komputer, których programów nie używasz i które
pliki możesz usunąć. Suma zgadza się z tym, co mówi Windows, a brakująca reszta ma nazwę.

- Skan jest zawsze pełny i niczego nie zmienia.
- Nic nie znika bez kliknięcia. Wersja 0.1.0 tylko skanuje; usuwanie, z kwarantanną na 14 dni, dojdzie w 0.3.0.
- Nazwy plików i wyniki zostają na komputerze. Sieć służy tylko do aktualizacji i ma wyłącznik.

Instalator jest w zakładce [Releases](https://github.com/Clatir/RegulatedSpace/releases). Program nie jest podpisany,
więc Windows SmartScreen może zapytać o zgodę przy pierwszym uruchomieniu.

## Jak używać

1. Zainstaluj program i otwórz stronę „Dysk”. Przy pierwszym skanie program poprosi o zainstalowanie pomocnika.
2. Kliknij „Skanuj”. Wynik zostaje w historii, więc następnym razem widać też, co przybyło.
3. Zacznij od „Do zrobienia” albo przejrzyj foldery, mapę, największe pliki i rodzaje.

**Pomocnik** to usługa Windowsa RegulatedSpaceHelper. Czyta tablicę plików dysku, do której zwykły program nie ma dostępu.
Windows pyta o zgodę przy jej instalacji. Usługa działa tylko wtedy, gdy program jej potrzebuje.

**Dane programu** (ustawienia, historia skanów, logi) leżą w `%APPDATA%\RegulatedSpace`. Folder z logami otwiera przycisk
w Ustawieniach.

**Odinstalowanie:** Ustawienia Windowsa → Aplikacje → RegulatedSpace. Windows zapyta o zgodę na usunięcie pomocnika. Ustawienia
i historia zostają; żeby je usunąć, skasuj folder z danymi.

## Znane ograniczenia

- Dyski sieciowe i dyski bez NTFS są skanowane przez foldery: widać tylko to, do czego Twoje konto ma dostęp.
- Skan dysku z ponad 20 milionami plików może się nie otworzyć.
- Najstarszy obsługiwany system to Windows 11 x64.

Dokumenty: [specyfikacja](docs/specyfikacja.md), [decyzje](docs/decyzje.md), [plan](docs/plan.md), [postęp](docs/postep.md).
