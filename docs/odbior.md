# Lista odbioru

Tylko to, czego nie sprawdzi CI. Lista nie wstrzymuje pracy. Do repozytorium trafia tylko „przechodzi” albo „nie przechodzi”.

### O1 Skan dysku C: i zgodność z Windowsem (0.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Dysk → „Skanuj”. Porównaj „Zajęte według Windowsa” z Eksploratorem (Właściwości dysku C:).
- **Oczekiwany efekt:** Obie liczby są takie same. „Niewyjaśnione” to najwyżej 0,1% zajętego miejsca.
- **Co oznacza błąd:** Napis „skan niepełny” albo większa różnica: silnik nie policzył czegoś, co jest na tym dysku, a czego nie ma na maszynie testowej.

### O2 Skan nie pobiera plików z OneDrive (0.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Zapisz wolne miejsce, zrób skan, sprawdź ikony chmurki w folderze OneDrive.
- **Oczekiwany efekt:** Chmurki zostają, wolne miejsce zmienia się tylko o wielkość wyniku skanu. Ekran pokazuje osobno, ile jest na dysku, a ile w chmurze.
- **Co oznacza błąd:** Zielone znaczki zamiast chmurek: skan otworzył treść plików.

### O3 Okno zgody Windowsa przy instalacji pomocnika (0.1.0)
- [ ] Odebrane
- **Jak sprawdzić:** Pierwsze uruchomienie → „Zainstaluj pomocnika”.
- **Oczekiwany efekt:** Jedno okno zgody z nazwą RegulatedSpace. Przy następnym skanie okno się nie pojawia.
- **Co oznacza błąd:** Okno przy każdym skanie: usługa nie przyjęła prawa do uruchomienia przez Twoje konto.
