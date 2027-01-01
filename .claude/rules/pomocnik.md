---
paths:
  - "helper/src/**"
  - "scripts/build-helper.mjs"
  - "tests/windows/**"
  - "src/main/helper/**"
---

# Pomocnik w C#

- C# 5 i `csc.exe` z ostrzeżeniami jako błędy: bez `$""`, `?.`, `nameof`, krotek, `out var`. Szybka próba: `RS_HELPER_ROSLYN=1 npm run build:helper`.
- `Json.Long`, `Json.Str`; odmowa to `Refusal(Codes.X, "zdanie po polsku.")`. Nowe polecenie: `Agent/AgentMain.cs` albo `Service/Commands.cs`.
- Programy uruchamia tylko `Common/Programs.cs`. Stałe miejsca daje `Common/Places.cs`, nigdy zmienne środowiskowe (zwykły program może je zmienić).
- `Guarded.cs` = chronione programy (D22), `Protected.cs` i `PathGuard.cs` = chronione ścieżki.
- `EnumServicesStatusEx` przyjmuje bufor do 256 KB. Kopie usług dla zalogowania (typ 0x80) pomija się, zostaje oryginał (T117).
- Windows liczy bajty zapisu dopiero po zakończeniu wywołania: jeden zapis 300 MB może nie być widoczny w próbce 2 s.
- Maszyna CI to Windows Server i różni się od Windowsa 11: na serwerze nie ma Prefetch, a Sklep ma mało aplikacji.
- Każda zmiana źródeł zmienia sumę: przed PR podnieś `helper/version.json` i wpisz wynik `node scripts/check-code.mjs --helper-sum`.
- Szybkość: polecenie wołane partiami nie robi od nowa rzeczy o stałym koszcie (lista programów, usług, procesów, przegląd całej kwarantanny). `QuarantineLook.Uses` tylko przed przeniesieniem, przegląd raz na minutę (`InOrder`, T612).
- Wiele rzeczy naraz tylko przez `QuarantineCrew` albo `AtOnce`: praca nie dotyka niczego wspólnego bez blokady, a błąd jednej rzeczy to jej wynik.
- Długie polecenie kwarantanny idzie drugim połączeniem, żeby nie wstrzymać reszty. Nowe polecenie, które trwa ponad sekundę, dopisz do listy `Slow` w `Agent/AgentMain.cs` (T623).
- `rs-admin` nie rozmawia z oknem: postęp, „Przerwij” i wynik to pliki obok biletu (`Common/PurgeSteps.cs`), a usługa podaje je tylko kontu z biletu.
- Czekanie na wątki: pusty folder i praca bez żadnej rzeczy kończą się od razu. O tym, czy coś zostało, decyduje się po zakończeniu wszystkich wątków.
- Odpowiedź musi zmieścić się w linii 1 MB: licz też zdania z powodem, nie tylko ścieżki. Rzecz, na którą brakło miejsca, ma w odpowiedzi chociaż `id`.
- Czekanie na zapis wielu rzeczy tylko przez `DiskFlush.Lasting`. Wynik „zapisane” wolno podać dopiero po nim, a nieudanego zrzutu się nie ponawia (T710).
- Kwarantannę sprawdzaj też przy dokładnie 0 B wolnego i na dysku z krótkimi nazwami: znak przywracania i usuwania musi się tam zmieścić (T713).
- Kilka buildów na jednej maszynie: `prepare()` w `tests/windows/tools.ts` kopiuje pomocnika tylko raz. Usuń kopię, inaczej test sprawdza poprzedni.
