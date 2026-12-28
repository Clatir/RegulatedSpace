# Postęp

Stan bieżący i kolejka (≤ 20 KB). Zamknięte wpisy: `docs/archiwum/`.

## Teraz
- **Tryb samodzielny do 29.12.2026, 17:07** (czas warszawski; start 28.12.2026, 17:07).
- Gałąź paczki 0.1.0: `claude/hopeful-bardeen-1arrvc`. Trwa fala 1 i część fali 2.
- Następny krok: testy `tests/windows/scan.spec.ts` na zielono, dołączyć W2–W6 (tabela niżej), przegląd xhigh silnika i pomocnika, PR 0.1.0.

## Zadania
| Zadanie | Wykonawca | Gałąź | Pliki | Zakres T | Stan |
| --- | --- | --- | --- | --- | --- |
| W1 Okno, wygląd, ustawienia, atrapa pomocnika | Sonnet high | `claude/w-okno` | `src/main` (bez `update`, `scan`), `src/preload`, `src/renderer`, `tests/e2e`, `tests/web` | T100–T129 | scalone |
| W2 Pomocnik: usługa, agent, instalacja, odmowy | Opus xhigh | `claude/w-pomocnik` | `helper/src` (bez `Ntfs`), `scripts/build-helper.mjs`, `tests/windows`, `src/main/helper` | T130–T179 | trwa |
| W3 CI, instalator, aktualizacje, wydanie | Opus high | `claude/w-ci` | `.github`, `electron-builder.cjs`, `resources`, `src/main/update`, `tests/update` | T180–T209 | trwa |
| W4 Parser MFT i zapis wyniku | Opus xhigh | `claude/w-parser` | `helper/src/Ntfs`, `helper/tests`, `tests/ntfs/parser*` | T210–T239 | trwa |
| W6 Ekrany skanu i „Do zrobienia” | Sonnet high | `claude/w-ekrany` | `src/renderer/features/{scan,todo}`, `tests/e2e/skan*`, `docs/uklady` | T260–T279 | trwa |
| Silnik wyniku, historia, przebieg skanu, skan przez foldery, katalog czyszczenia | sesja główna | gałąź paczki | `src/scan`, `src/main/scan`, `helper/src/Walk`, `src/shared/catalog`, `tests/windows/scan.spec.ts` | T107–T129 | testy skanu na Windowsie w toku |
| W5 Generator obrazów NTFS i niezależny skaner (bez wglądu w parser) | Opus xhigh | `claude/w-skaner` | `tests/ntfs/obraz*`, `tests/ntfs/drugi*` | T240–T259 | trwa |

## Decyzje w trybie samodzielnym
| Co | Opcje | Wybór i powód | Commit | Jak cofnąć |
| --- | --- | --- | --- | --- |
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
12. Katalog czyszczenia (`src/shared/catalog/index.ts`): co jest „bezpieczne”, a co „do przejrzenia” (T111–T113).

## Pytania do właściciela
- Które usługi Windowsa z `docs/uslugi-windowsa.md` wolno zmieniać? Do odpowiedzi przyciski są wyłączone.
- Jednorazowy pomiar następnego startu Windowsa: budować?

## Przebieg fal
| Fala | Start | Koniec | Co wstrzymywało |
| --- | --- | --- | --- |
| 1 | 28.12, 17:25 | – | – |
