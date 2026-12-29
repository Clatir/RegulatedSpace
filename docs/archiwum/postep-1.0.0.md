# Postęp do wersji 1.0.0 (stan z 29.12.2026, 04:20)

## Zadania
| Zadanie | Wykonawca | Gałąź | Zakres T | Stan |
| --- | --- | --- | --- | --- |
| W1 Okno, wygląd, ustawienia, atrapa pomocnika | Sonnet high | `claude/w-okno` | T100–T106 | scalone |
| W2 Pomocnik: usługa, agent, instalacja, odmowy | Opus xhigh | `claude/w-pomocnik` | T130–T179 | scalone |
| W3 CI, instalator, aktualizacje, wydanie | Opus high | `claude/w-ci` | T180–T209 | scalone |
| W4 Parser MFT i zapis wyniku | Opus xhigh | `claude/w-parser` | T210–T239 | scalone |
| W5 Generator obrazów NTFS i niezależny skaner | Opus xhigh | `claude/w-skaner` | T240–T259 | scalone |
| W6 Ekrany skanu i „Do zrobienia” | Sonnet high | `claude/w-ekrany` | T260–T279 | scalone |
| Silnik wyniku, historia, skan przez foldery, katalog, odczyt autostartu i czujników, nagrywanie | sesja główna | gałąź paczki | T107–T129 | gotowe |
| W6b Ekran „Co zamula” (0.2.0) | Sonnet high | `claude/w-ekrany` | T264–T279 | wydane |
| W7 Zmiany w systemie z „Cofnij” (0.2.0) | Opus xhigh | `claude/w-zmiany` | T280–T309 | zamknięte |
| W8 Silnik kwarantanny (0.3.0) | Opus xhigh | `claude/w-kwarantanna` | T310–T339 | połączone; sześć rund przeglądu, ostatnia bez blokujących |
| Programy i ślady użycia (0.3.0) | sesja główna | `claude/w-programy` | T121–T129 | gotowe; ekrany (W10) połączone |
| W9 Przenoszenie i zwalnianie z chmury (1.0.0) | Opus xhigh | `claude/w-przenoszenie` | T340–T359 | połączone |
| W10 Ekrany programów i kwarantanny (0.3.0) | Sonnet high | `claude/w-okna-programy` | T360–T379 | w paczce 0.3.0 |
| W10b Poprawki czyszczenia (0.4.0) | Opus xhigh | `claude/w-czyszczenie-poprawki` | T161–T175, T440–T449 | wydane |
| W11 Poprawki przenoszenia (1.0.0) | Opus xhigh | `claude/w-stare-poprawki` | T375–T379 | połączone |
| W12 Diagnoza (0.5.0) | Opus high | `claude/w-diagnoza` | T400–T419 | połączone |
| W13 Poprawki diagnozy (0.5.0) | Opus high | `claude/w-diagnoza-poprawki` | T450–T459 | połączone; druga runda przeglądu |
| W14 „Wyłącz” w „Co zamula”: pomocnik (0.4.0, D48) | Opus xhigh | `claude/w-wylacz-pomocnik` | T460–T467 | połączone; trzecia runda przeglądu: 2 drobne, poprawione w 0.5.0 |
| W15 „Wyłącz” w „Co zamula”: ekrany (0.4.0, D48) | Opus high | `claude/w-wylacz-okno` | T468–T474 | połączone; przegląd |
| W16 Poprawki liczb (0.3.0) | Opus xhigh | `claude/w-liczby` | T475–T479 | połączone |
| W17 Poprawki ekranów „Wyłącz” (0.4.0) | Opus high | `claude/w-wylacz-poprawki` | T480–T484 | połączone |
| W18 Poprawki diagnozy, runda 2 (0.5.0) | Opus high | `claude/w-diagnoza-poprawki` | T485–T489 | połączone |
| W19 Liczby w 0.6.0: duplikaty, szukanie, wszystkie dyski | Opus xhigh | `claude/w-liczby-060` | T490–T494 | połączone |
| W20 Poprawki przenoszenia i chmury (1.0.0) | Opus xhigh | `claude/w-stare-poprawki-2` | T500–T504 | połączone |
| W21 Dziennik zmian i „Cofnij” usług (0.4.0) | Opus xhigh | `claude/w-wylacz-dziennik` | T495–T499 | połączone; trzecia runda przeglądu: 2 drobne, poprawione w 0.5.0 |
| W22 Drugi odczyt skanu na żywo (0.3.0) | Opus xhigh | `claude/w-skan-zywy` | T505–T507, T527–T529 | połączone, uwagi z przeglądu poprawione |
| W23 Drobne uwagi o uprawnieniach (1.0.0) | Opus xhigh | `claude/w-uprawnienia` | T509–T513 | połączone |
| W24 Spójność ekranów (1.0.0) | Sonnet high | `claude/w-stare-ekrany` | T514–T516 | połączone |
| W25 Ekrany zgodne ze zleceniem punkt po punkcie (1.0.0) | Opus high | `claude/w-zlecenie-ekrany` | T549–T550 | połączone |
| Szukanie i duplikaty (0.6.0) | sesja główna | `claude/w-szukanie` | T420–T439 | przegląd zamknięty |
| Skan kilku dysków (0.2.0) | sesja główna | `claude/w-wiele-dyskow` | T176 | wydane |
| Przegląd konkurencji: dysk i szybkość | świeże subagenty | tylko odczyt | – | zamknięte, wybór niżej |
| Przeglądy 0.1.0 | świeże subagenty | tylko odczyt | T380–T389 (silnik) | zamknięte |
| Porównanie z pomysłami z RegulatedDay, FinancialIntel i Trading Journal | świeże subagenty | tylko odczyt | T147–T152 | zamknięte; braki niżej |

## Przebieg fal
| Fala | Start | Koniec | Co wstrzymywało |
| --- | --- | --- | --- |
| 1 | 28.12, 17:25 | 18:20 | Bieg na Windowsie 5–10 min; wypchnięcie w trakcie anulowało trzy biegi |
| 2 | 28.12, 17:40 | 19:40 | Przegląd silnika i poprawki (68 min) wstrzymały 0.1.0; pełne CI ok. 45 min; E2E mylił się na Linuksie przez dziedziczone połączenie |
| 3 | 28.12, 19:40 | 22:27 | Bieg na Windowsie 13–20 min przy kilku gałęziach naraz; od 22:05 długie obszary podzielone (pełny bieg ok. 8 min), a po poprawce biegnie sam wskazany test (ok. 4 min) |
| 4 | 28.12, 21:20 | 29.12, 02:30 | Uwaga blokująca z wrogiego przeglądu 0.3.0; rzadkie wyścigi na Windowsie (rejestr, kończąca się usługa), każdy z testem; 0.4.0–1.0.0 szły równolegle na swoich gałęziach |
| 5 | 29.12, 02:30 | 03:55 | Sprawdzenie zlecenia punkt po punkcie i „Usuń trwale” wszędzie (dwie rundy przeglądu); pełny bieg ok. 22 min, dwa razy zatrzymany przez błąd |
