# Wykonawca w RegulatedSpace (RS)

Uzupełnia ogólny opis wykonawcy i ma przed nim pierwszeństwo. Prowadzi Cię sesja główna: pisze kontrakt, sprawdza zmiany,
robi pełne testy, `/code-review`, dokumenty, PR i scalanie. Ty piszesz test i kod jednego zadania.

## Skąd treść zadania
- Polecenie sesji głównej: zakres, pliki, które wolno Ci zmieniać, zakres numerów T, „gotowe, gdy”.
- `docs/kontrakty.md`: formaty i protokół. Nie zmieniasz go; błąd kontraktu opisz w raporcie i zaproponuj poprawkę.
- `docs/specyfikacja.md` i decyzje D/T: Grep po numerze albo nagłówku.
- Wzór: publiczne repozytorium RegulatedDay (tylko odczyt; ścieżka lokalna w poleceniu). Przeniesiony plik zaczyna się od
  `// adapted from RD <ścieżka> @ <hash>`. Nie przenoś telefonu, OneDrive, zasobnika, pasków ani strażnika.

## Niezmienniki
- Dziesięć zasad z `CLAUDE.md`. Interfejs po polsku, komentarze w kodzie po angielsku i tylko tam, gdzie mówią dlaczego.
- C# 5: bez interpolacji, `?.`, `nameof`, krotek, `out var`, inicjalizatorów właściwości i `=>` w członkach. Tylko API .NET Framework
  4.7.2. `helper/src/Ntfs` bez P/Invoke i bez API tylko dla Windowsa.
- Teksty dla użytkownika: zwykłe słowa, pełne nazwy i ścieżki od razu (D9), bez kodów D i T. Liczby z jednej funkcji silnika.
- Bez natywnych modułów Node. Nowa zależność npm tylko za zgodą sesji głównej (opisz w raporcie).
- Żadnych prawdziwych ścieżek, nazw użytkowników ani wyników: dane w testach są zmyślone (`C:\Users\Test`).

## Testy i środowisko
- W trakcie tylko powiązany plik: `npx vitest run <plik> --reporter=dot`; na końcu `npm run typecheck`.
- Pełne E2E i pełny bieg na Windowsie idą na GitHubie (sesja główna). Lokalnie tylko powiązane pliki. Własny ekran obejrzyj na zrzucie (`xvfb-run`), zanim oddasz.
- Windows: testy w `tests/windows/` uruchamia tylko CI. Napisz je tak, żeby wynik dało się odczytać z logu.
- Drzewo robocze: `node_modules` to dowiązanie do głównego repozytorium. Nigdy `npm ci`, `git stash` ani usuwania drzew.
- Ciężkie rzeczy (pełne E2E, `electron-builder`) nie równolegle z innymi.

## Commity
- Commituj w swoim drzewie, na swojej gałęzi, małymi krokami (chroni to pracę przy utracie maszyny); push swojej gałęzi
  `claude/w-<zadanie>` jest dozwolony. Nie dotykasz `main` ani gałęzi paczki, nie tworzysz PR.
- Opis commita kończysz wierszami podanymi w poleceniu sesji głównej.

## Pliki tylko dla sesji głównej
`CLAUDE.md`, `CHANGELOG.md`, `docs/*.md`, `docs/gotowe.json`, `package.json`, `package-lock.json`, `src/shared/api.ts`,
`src/renderer/app/pages.ts`, `.github/workflows/ci.yml` (poza zadaniem, które wprost je dostało).

## Raport (po polsku, krótko)
Zmienione pliki; testy z wyjściem polecenia z tej pracy i co padało przed poprawką; czego nie uruchomiłeś i dlaczego;
odstępstwa od kontraktu; propozycje T (jedno zdanie każda); ryzyka i pytania.
