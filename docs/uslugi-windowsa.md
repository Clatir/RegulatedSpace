# Usługi Windowsa, które można zmienić (D20, D56)

Właściciel zatwierdził wszystkie osiem 29.12.2026. Nowa pozycja czeka na jego zgodę: program pokazuje ją z opisem, a przycisk jest
wyłączony (`approved: false`). Zmiana zawsze idzie przez okno zgody Windowsa, działa po „Uruchom ponownie” i ma „Cofnij”, które
uruchamia też usługę, jeśli przed zmianą działała. Programem nie da się ich zatrzymać ani wyłączyć (T608). Źródło: Microsoft, [Security guidelines for system
services](https://learn.microsoft.com/en-us/windows-server/security/windows-services/security-guidelines-for-disabling-system-services-in-windows-server)
(dokument dotyczy Windows Server; „bez zaleceń” znaczy, że Microsoft nie mówi ani tak, ani nie).

| Usługa | Zmiana | Po co | Co się zmieni | Microsoft |
| --- | --- | --- | --- | --- |
| `SysMain` (wczytywanie z wyprzedzeniem) | ręcznie | Czyta z dysku w tle, co na wolnym dysku bywa przyczyną losowych przycięć | Często używane programy mogą otwierać się wolniej. Windows przestaje zapisywać Prefetch, więc program wie mniej o tym, kiedy ostatnio ich używano. Warto tylko wtedy, gdy nagranie wskaże tę usługę | bez zaleceń |
| `WSearch` (wyszukiwanie) | start opóźniony | Indeksuje pliki tuż po starcie. W Windowsie 11 zwykle rusza z opóźnieniem od początku, wtedy nie ma czego zmieniać | Przez pierwsze minuty po starcie wyszukiwarka znajdzie mniej | bez zaleceń dla Windows 11 |
| `DiagTrack` (dane diagnostyczne) | ręcznie | Zbiera i wysyła dane o użyciu | Dopóki coś jej nie uruchomi, Microsoft nie dostaje danych diagnostycznych; część funkcji zależnych od nich nie działa | bez zaleceń |
| `MapsBroker` (pobrane mapy) | ręcznie | Startuje, choć map bez internetu prawie nikt nie używa | Aplikacje z mapami offline mogą ich nie pokazać | można wyłączyć |
| `PcaSvc` (asystent zgodności) | ręcznie | Obserwuje uruchamiane programy | Windows nie zaproponuje ustawień zgodności dla starych programów | można wyłączyć |
| `TrkWks` (śledzenie łączy) | ręcznie | Działa stale dla skrótów do przeniesionych plików | Skrót do przeniesionego pliku może go nie znaleźć | bez zaleceń |
| `stisvc` (skanery i aparaty) | ręcznie | Potrzebna tylko przy skanerze lub aparacie | Skanowanie może wymagać ręcznego uruchomienia usługi | można wyłączyć |
| `Spooler` (drukowanie) | ręcznie | Potrzebna tylko przy drukarce | Do czasu uruchomienia usługi nie da się drukować, także do PDF | można wyłączyć, gdy komputer nie drukuje |

Nie ma tu i nie będzie usług aktualizacji, zabezpieczeń, zapory, sieci, dźwięku ani SSH. Nie ma też `DPS`: bez niej Windows przestaje
zapisywać czas startu, który program pokazuje.
