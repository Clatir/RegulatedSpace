---
name: etap
description: Rytm etapu RegulatedSpace – tabela prac i wpis „Przed etapem N”, fale wykonawców, zamknięcie etapu (testy, /code-review, commit, wpis w docs/postep.md, punkty w docs/odbior.md), PR przez gh api, scalanie, wydanie i czekanie na CI. Użyj przed etapem i po nim oraz przed wydaniem.
---
<!-- adapted from RD .claude/skills/etap/SKILL.md @ 36452d6 (tabela prac i pomiar przeglądów: FI @ 61accf1) -->

# Etap – RegulatedSpace

Wiadomości po polsku. Co pytać, a co rozstrzygać samemu: skill `profil-decyzji` i `.claude/profil-projektu.md`.

## Przed etapem N (wpis w `docs/postep.md`)
1. **Co trzeba wiedzieć**: zakres z `docs/plan.md`, stan poprzedniego etapu, rzeczy otwarte, ryzyka.
2. **Pytania** klasy (c) jedną serią z rekomendacją; pod nią „Rozstrzygam sam według profilu”. W trybie samodzielnym
   (data w postępie) zamiast pytań zapis w „Decyzje w trybie samodzielnym”.
3. **Tabela prac** (FI D96): zadanie · wykonawca, model i thinking · pliki · zakres T · szacunek · zysk wobec pracy po kolei.
4. `docs/gotowe.json`: „gotowe, gdy” jako `items` (`id`, `opis`, `test`, `passes: false`).

## Fale wykonawców (spec. 11)
- Najpierw kontrakt w `docs/kontrakty.md` i typy w `src/shared`, wypchnięte. Potem do 5 wykonawców naraz, każdy we własnym
  drzewie, z listą plików i zakresem T. Dwóch nie zmienia tego samego pliku. Kto skończy, dostaje następne zadanie.
- Agent `general-purpose` z modelem i `effort`: Opus xhigh – silnik, pomocnik, kwarantanna, zmiany w systemie; Sonnet
  high – ekrany na gotowej logice. Polecenie każe przeczytać `.claude/wykonawca.md`.
- Drzewo: `git worktree`, `ln -s <repo>/node_modules`. Integracja: `git merge` gałęzi wykonawcy do gałęzi paczki, po każdej
  powiązane testy. Pełny zestaw raz, przed PR.
- Nie dzielisz: scaleń, wydań, listy poleceń pomocnika, silnika kwarantanny z trwałym usuwaniem.

## Po etapie
1. `npm run typecheck`, `npm test`, `npm run test:ntfs`, `npm run build`, `npm run lint`, `xvfb-run -a npx playwright test`.
   Obejrzyj zrzut każdego zmienionego ekranu.
2. `/code-review`: **xhigh** – silnik skanu, pomocnik z uprawnieniami, kwarantanna, trwałe usuwanie, zmiany w systemie;
   **high** – reszta kodu; **medium** – dokumenty. Najwyżej trzy rundy: druga i trzecia tylko na poprawkach. Brak
   `/code-review` → świeży subagent tylko do odczytu. Critical i high zawsze z testem; medium, gdy da się napisać test;
   reszta → „Uwagi na później”. Gdy druga runda poprawia poprawkę z pierwszej, nie łataj dalej: uprość to miejsce. Wiersz rund → `docs/pomiar-przegladow.md`.
3. Commit, push, wpis w `docs/postep.md`, reguła modułu → `.claude/rules/`, zmiany dla użytkownika → `CHANGELOG.md`.
4. Punkty, których nie sprawdzi CI → `docs/odbior.md` (jak sprawdzić, oczekiwany efekt, co oznacza błąd). Nie wstrzymują pracy.
5. Punkt w `docs/gotowe.json` zamykasz tylko z wynikiem polecenia, biegu CI albo obejrzanym zrzutem.

## PR i wydanie
- Jedna paczka = jeden PR = jedno wydanie. `version` w `package.json` + sekcja `## X.Y.Z` w `CHANGELOG.md`.
- `gh pr` nie działa: `gh api repos/Clatir/RegulatedSpace/pulls -f title=… -f head=… -f base=main -f body=…`, scalanie
  `gh api -X PUT repos/Clatir/RegulatedSpace/pulls/<n>/merge -f merge_method=merge` tylko przy zielonym CI, osobnym krokiem po sprawdzeniu stanu.
- Wydanie i tag tworzy zadanie „Wynik i wydanie” na `main`. Sprawdź, że powstało.
- CI czerwone po dwóch poprawkach: diagnoza do postępu i praca, która od tego nie zależy.
- Po wydaniu: lista gotowych → `docs/archiwum/gotowe-<wersja>.json`, wpis → `docs/archiwum/`, w postępie jedna linia.
