---
paths:
  - "src/main/update/**"
  - "resources/installer.nsh"
  - "electron-builder*"
  - ".github/workflows/**"
  - "scripts/build-win.ps1"
  - "scripts/next-version.mjs"
  - "scripts/release-notes.mjs"
  - "tests/update/**"
---

# Instalator, aktualizacje, wydanie

- Wydanie tworzy zadanie „Wynik i wydanie” na `main`, gdy wersji z `package.json` jeszcze nie ma. Wersję zmienia `npm version X --no-git-tag-version`.
- Główny CI po scaleniu rozpoznaje drzewo sprawdzone w PR i wtedy tylko buduje i wydaje.
- Wypchnięcie na gałąź PR anuluje trwający bieg. Akcje mają pełną wersję, zadania z npm token tylko do odczytu (T193).
- `SHA256SUMS.txt` jest obowiązkowy; suma jest sprawdzana przy pobraniu i drugi raz tuż przed instalacją (T183).
- Aktualizacja z programu nie rusza, gdy coś trwa (`busyNow` w `src/main/features.ts`): nowa długa praca musi się tam zgłosić.
- Instalator: tylko moduły Windowsa w PowerShellu, okna przez `MessageBox` z odpowiedzią dla cichej instalacji. Test tekstu: `tests/unit/installer-nsh.test.ts`.
- Nowa wersja pomocnika: podnieś `version` w `helper/version.json`, inaczej program nie zaproponuje jego aktualizacji.
