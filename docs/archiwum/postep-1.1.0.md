# Postęp do wersji 1.1.0 (stan z 29.12.2026, 10:32)

## Przed 1.1.0
**Rozstrzygnięte bez pytania:** kwarantanna leży na samym dysku sieciowym, bo kopiowanie przez sieć trwałoby długo i mogłoby się urwać; widać i rusza się tylko
rzeczy przeniesione z tego konta; zgoda Windowsa przy trwałym usuwaniu także w sieci (D24), choć serwer jej nie wymaga; nowe odświeżanie wraca samo po 15 s; pomiar
startu mierzy od zalogowania, bo po szybkim uruchamianiu zadania „przy starcie” się nie włączają; PresentMon działa na koncie `LocalService`, nie SYSTEM.
**Ryzyka:** zmiana nazwy przez SMB i uprawnienia na serwerach NAS (CI ma tylko udział Windowsa); prawdziwa gra i karta graficzna, prawdziwy monitor i laptop: `docs/odbior.md`.

## Zadania
| Zadanie | Wykonawca | Gałąź | Zakres T | Stan |
| --- | --- | --- | --- | --- |
| W26 Kwarantanna na dysku sieciowym: agent i zgoda | Opus xhigh | `claude/w-siec-pomocnik` | T552–T559 | gotowe (trzy przeglądy) |
| W27 Przenoszenie z dysku sieciowego i na niego | Opus xhigh | `claude/w-siec-przenoszenie` | T560–T567 | gotowe (trzy przeglądy) |
| W28 Dyski sieciowe w oknie: kierowanie, dziennik, ekrany | Opus xhigh | `claude/w-siec-okno` | T568–T575 | gotowe (trzy przeglądy), z prawdziwym agentem też |
| W29 Zasilanie, monitor, hibernacja, budzenie | Opus xhigh | `claude/w-ustawienia` | T576–T583 | gotowe (trzy przeglądy) |
| W30 Pomiar następnego startu | Opus xhigh | `claude/w-start` | T584–T591 | gotowe (dwa przeglądy) |
| W31 Wielkość interfejsu i kolejka odinstalowania | Opus high | `claude/w-kolejka` | T592–T599 | gotowe (dwa przeglądy) |
| W32 Klatki gry (PresentMon) | Opus xhigh | `claude/w-klatki` | T600–T607 | gotowe (trzy przeglądy) |

## Przebieg fal
| Fala | Start | Koniec | Co wstrzymywało |
| --- | --- | --- | --- |
| 6 (1.1.0) | 29.12, 05:05 | 29.12, 10:32 | kolejka maszyn CI; błąd z ostatniego przeglądu (cudze pliki za skrótem do miejsca podłączonego) i jeden z biegu końcowego (folder próbny); trzy biegi zatrzymane przez same testy: litera dysku, drugi odczyt, limit 15 minut |
