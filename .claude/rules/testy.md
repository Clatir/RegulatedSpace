---
paths:
  - "tests/**"
  - "playwright*.config.ts"
  - "vitest.config.mts"
---

# Testy

- Poprawka ma test, który na starym kodzie nie przechodzi. Bez `.catch(() => undefined)` i bez warunków, które pozwalają testowi nic nie sprawdzić.
- E2E bierze `test` i `launch` z `tests/e2e/app.ts`: po każdym teście sprawdza błędy w oknie. Test, który psuje celowo, czyści `errors`.
- Atrapa pomocnika: przełączniki `RS_FAKE_*` są opisane na początku plików w `tests/fakes/`. Nowe polecenie dostaje w niej tę samą odpowiedź co w kontrakcie.
- `tests/update/from-release.spec.ts` zaczyna od wydanej wersji (najstarszej i ostatniej): nowa rzecz zapisywana na dysku albo w usłudze, która ma przetrwać aktualizację, dostaje tam sprawdzenie.
- Filtr Playwrighta pasuje do pełnej ścieżki, także do nazwy folderu roboczego: podawaj `tests/e2e/<plik>.spec.ts`.
- `closeWindow(app)`, gdy test sprawdza zapis przy zamykaniu; `app.close()` kończy proces bez niego.
- Zrzuty do obejrzenia: `RS_SHOTS=<folder>`. Lokalnie zawsze `--trace off`.
- Test w `tests/windows` zmienia tylko miejsce testu. Bieg na Windowsie rusza po wypchnięciu zmian w `helper/**` albo `tests/windows/**`, a nowe wypchnięcie go anuluje.
- Ścieżki w testach: tylko `C:\Users\Test`. Kontrola publikacji zatrzyma inne.
