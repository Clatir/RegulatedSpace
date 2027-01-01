# RegulatedSpace (RS)

Program na Windows 11: co zajmuje dysk, co zamula, czego nie używam, co mogę usunąć. Electron i pomocnik w C#. Interfejs
po polsku, komentarze w kodzie po angielsku. Repozytorium publiczne: bez danych właściciela, prawdziwych ścieżek i wyników.
Ten plik jest indeksem.

## Start sesji
`docs/postep.md` („Teraz”), ostatnie commity, `scripts/start.sh`, potem pierwszy niezamknięty punkt z `docs/gotowe.json`.

## Zasady, których nie wolno złamać (spec. 3)
1. Skan jest zawsze pełny; pominięte miejsce ma ścieżkę i powód.
2. Skan niczego nie zmienia i nie pobiera plików z chmury.
3. Nic nie znika bez kliknięcia, także po terminie kwarantanny (D5).
4. Trwałe usunięcie i zmiana usługi Windowsa zawsze z oknem zgody Windowsa (D24).
5. Pomocnik traktuje każde polecenie jak od obcego programu (T2).
6. Brak danych to „nie wiadomo”. Bez zgadywania i obiecanych procentów.
7. Ta sama rzecz ma tę samą liczbę na każdym ekranie: rozmiar na dysku, plik z wieloma nazwami raz.
8. Rejestru nie czyścimy (D29); zmiany autostartu, usług i zadań z zapisem poprzedniej wartości.
9. Nazwy, ścieżki i wyniki zostają na komputerze.
10. Bez AI i telemetrii. Sieć tylko do aktualizacji, z wyłącznikiem.

## Gdzie co jest
- `docs/specyfikacja.md`: zlecenie; Grep po nagłówku albo D, nie całość
- `docs/kontrakty.md` (rozdz. 10: `docs/kontrakty-siec.md`): format skanu, protokół pomocnika, lista poleceń, kwarantanna, API
  okna. Zmienia tylko sesja główna
- `docs/decyzje.md` (D, właściciel), `docs/decyzje-techniczne.md` (T, nasze)
- `docs/plan.md`: etapy i fale; `docs/postep.md`: stan i kolejka (≤ 20 KB); `docs/odbior.md`: czego nie sprawdzi CI;
  `docs/uslugi-windowsa.md`: propozycja listy usług (D20)
- `docs/pomiar-przegladow.md`: rundy `/code-review`; `docs/archiwum/`: zamknięte wpisy
- `.claude/rules/*.md`: reguły i pułapki modułów (`paths:`); `.claude/skills/etap`: rytm etapu i wydania;
  `.claude/skills/profil-decyzji`: co rozstrzygać samemu; `.claude/wykonawca.md`: dla wykonawców

## Architektura
- `src/main` okno, aktualizacje, rozmowa z agentem, wątek skanu; `src/preload` `window.rs`; `src/renderer` ekrany;
  `src/shared` typy i czyste funkcje; `src/scan` czysty silnik wyniku skanu (sumy, drzewo, mapa, historia)
- `helper/src` C# 5 (bez interpolacji, `?.`, `nameof`, krotek, `out var`): `Common`, `Ntfs` (czysty parser, także na
  Linuksie), `Walk`, `Agent`, `Service`, `Admin`, `Setup`
- Okno → `rs-agent.exe` (stdin/stdout, JSON) → potok → `rs-service.exe`; zgoda Windowsa: `rs-admin.exe`
- `src/main/start.ts` importuje tylko electron i Node (`scripts/check-code.mjs`)

## Polecenia
```
scripts/start.sh                    # narzędzia, zależności, hook, krótki test
npm run typecheck && npm run lint
npx vitest run <plik> --reporter=dot    # w trakcie: tylko powiązany plik
npm test                            # wszystkie jednostkowe
npm run test:ntfs                   # parser na obrazach NTFS (Linux, ntfs-3g, .NET SDK)
npm run build && xvfb-run -a npx playwright test   # E2E z atrapą pomocnika
RS_HELPER_ROSLYN=1 npm run build:helper            # kompilacja pomocnika na Linuksie
node scripts/check-context.mjs      # limity dokumentów
```

## Praca
- Test przed kodem; poprawka ma test, który na starym kodzie nie przechodzi. Dowód zamiast deklaracji.
- PR-y przez `gh api repos/Clatir/RegulatedSpace/pulls`; scala sesja główna przy zielonym CI. Bez force-push i omijania hooka.
- Testy zmieniają pliki tylko w folderze testu, na obrazie albo na maszynie CI.
