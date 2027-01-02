# Postęp 1.1.2–1.1.5 (wpisy zamknięte)

- **1.1.2, szybkość:** okno czyszczenia stało minutami przy „ile tego jest teraz”, bo pomocnik przy każdej setce ścieżek czytał listę
  programów, usług i procesów. Poprawione razem z kwarantanną, dziennikiem i listami programów (T611–T618). Czasów pilnuje
  `tests/windows/system-czyszczenie-czas.spec.ts` i wypisuje je w dzienniku CI. Do sprawdzenia u właściciela: O62.
- **1.1.3, trwałe usuwanie i szybkość (30.12.2026):** właściciel zgłosił, że „Usuń trwale” kręci się kwadrans i kończy błędem. Przyczyna:
  wszystko szło najpierw do kwarantanny, zgoda na końcu, a jedna zła rzecz albo brak odpowiedzi cofały całość. Przegląd całego programu
  i poprawki: T619–T627 (kwarantanna), T640–T650 (programy, „Co zamula”), T660–T669 (skan, „Do zrobienia”), T680–T699 (czyszczenie, duplikaty, przenoszenie).
  Na prośbę właściciela doszły stały przycisk „Opróżnij kwarantannę” (D57, T700) i nowy układ „Co zamula” (D58, T701, T702). PR 12.
  Do sprawdzenia u właściciela: O63–O66. Dziennika programu z jego komputera nie czytano.
- **1.1.4, szybkość kwarantanny (01.01.2027):** właściciel zlecił pomiar wszystkich operacji na plikach i przyspieszenie bez utraty jakości, z góry
  zgodził się na wdrożenie i wydanie. Weszło to, co ma pomiar na przemian z 1.1.3 i dowód jakości: T710–T713. Do następnej wersji: czytanie spisu
  plików kilkoma odczytami naraz (kod jest, na Windowsie nieuruchomiony). Do sprawdzenia u właściciela: O67.
- **1.1.5 i 1.2.0 (od 01.01.2027):** agent, który używał 1.1.3 jak człowiek na prawdziwych maszynach, zgłosił 11 błędów; 10 potwierdził drugi agent. Właściciel
  wybrał naprawę wszystkich i dalsze przyspieszenia (D59–D61). Punkty: `docs/gotowe.json` (P = 1.1.5, S = 1.2.0). Kontrakt: rozdz. 2, 6, 7.
  1.1.5: T720–T749, przeglądy w `docs/pomiar-przegladow.md`, do sprawdzenia u właściciela O52 i O68. 1.2.0 w toku na gałęziach `claude/w-szybko-*`, T750–T789.
- **1.1.5 wydane 01.01.2027, 23:04.** PR 15, bieg 53202255918 (40 zadań zielonych). Zadanie „Skan” powtórzone raz: drugi skaner z testów
  nie dostał blokady dysku (poprawka w 1.2.0). Dwa wcześniejsze biegi zatrzymały testy zależne od czasu (kolejka odinstalowania, zbyt długie
  Oczyszczanie dysku), poprawione przed wydaniem. Dowody: `gotowe-1.1.5.json`.

## Przed etapem 1.1.5 i 1.2.0
| Zadanie | Wykonawca | Pliki | T |
| --- | --- | --- | --- |
| A. Dziennik po przerwanym usuwaniu, Kosz w Dzienniku, zdania pomocnika (P.4, P.5, P.7, P.9) | Opus xhigh | `helper/src/Common/Quarantine*`, `Service/Quarantine*`, `Admin/*`, `tests/windows/quarantine.spec.ts` | 720–729 |
| B. Samba (P.2) | Opus xhigh | `helper/src/Files/MoveNet*`, `tests/windows/system-przenoszenie-siec.spec.ts`, nowy test na Sambie | 730–734 |
| C. Chmura, Firefox, nazwy w Autostarcie (P.1, P.3, P.9) | Opus xhigh | `helper/src/Ntfs/RecordStore.cs`, `helper/src/Inventory/*`, `tests/ntfs` | 735–739 |
| D. Partia bez odpowiedzi (P.6) | Opus xhigh | `src/main/quarantine/*`, `src/main/clean/*`, `tests/unit/*parts*` | 740–744 |
| E. Ekrany (P.5, P.7, P.8, P.9) | Opus high | `src/renderer/*`, `src/shared/leftovers.ts`, `src/main/programs/*`, `tests/web`, `tests/e2e`, `tests/fakes` | 745–749 |
| F. Wspólny opis w kwarantannie i pełna kwarantanna (S.1, S.3): najpierw projekt, potem kod na 1.1.5 | Opus xhigh | jak A i D, po nich | 750–769 |
| G. Przenoszenie (S.2) | Opus xhigh | `helper/src/Files/Mover.cs`, `MoveTree.cs`, `MoveCommand.cs`, `DiskTree.cs`, `MoveNetDisk.cs` | 770–779 |
| H. Skan i pozostałe (S.4, S.5) | Opus xhigh | `helper/src/Ntfs`, `Walk`, `Service/Scan*`, duplikaty, Kosz po A | 780–789 |
