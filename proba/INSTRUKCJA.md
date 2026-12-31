# Sterowanie maszynami próby

Jedno narzędzie: `proba/krok.py <maszyna> <<'K' … K` (uruchamiaj z dowolnego folderu, podając pełną ścieżkę). Każde wywołanie
wykonuje podane linie po kolei na prawdziwej maszynie i wypisuje odpowiedź oraz ścieżki obrazów PNG. Obraz obejrzyj narzędziem Read,
dopiero potem wybierz następny krok. Jeden krok trwa kilka–kilkanaście sekund, więc łącz w nim pewne rzeczy (klik, tekst, Enter), a niepewne
rozdzielaj. Zrzut po ostatniej linii robi się sam, gdy ekran się uspokoi.

`--czekaj 600` wydłuża czekanie na odpowiedź (domyślnie 100 s). Gdy krok trwa dłużej: `krok.py <maszyna> --odbierz <nnnn>`.
Polecenia czytają się po kolei: nowy krok ruszy dopiero, gdy poprzedni się skończy. Narzędzie Bash ma limit 10 minut na wywołanie.

## Ekran, mysz, klawiatura (obie maszyny)
Współrzędne w pikselach zrzutu (1440 × 900).
```
klik 700 450          klik 700 450 3 (trzy razy)     dwuklik x y     prawy x y     ruch x y
kolko x y 5           (w dół; ujemne w górę)         ciagnij x1 y1 x2 y2
klawisz win-r         klawisz ctrl-shift-esc         klawisz tab 4   (nazwy: ctrl shift alt altgr win enter esc tab spacja delete
                      backspace home end pgup pgdn up down left right f1…f12 plus minus)
tekst dowolny tekst do końca linii, także ąęł
czekaj 5              spokoj 60 (aż ekran przestanie się zmieniać, najwyżej 60 s)
zrzut                 (dodatkowy zrzut w środku kroku)
wytnij x y szer wys   (powiększony wycinek, gdy tekst jest za mały)
bez-zrzutu            (bez zrzutu na końcu)
limit 900             (ile sekund wolno trwać poleceniom ps/psu/host w tym kroku; domyślnie 120)
```

## Dowody z Windowsa, obok ekranu
```
ps <<X                PowerShell jako SYSTEM, niewidoczny dla użytkownika. Też jedna linia: ps Get-Service WSearch
…
X
psu <<X … X           PowerShell w sesji użytkownika Test, bez praw administratora (HKCU, %APPDATA%, uruchamianie programów okienkowych)
psu! <<X … X          to samo z prawami administratora, bez okna zgody
```
Na maszynie B wszystkie trzy znaczą to samo (użytkownik runneradmin, zawsze administrator). Programy okienkowe uruchamiaj przez `Start-Process`.
To kanał do przygotowania stanu i do sprawdzania prawdy. Program RegulatedSpace obsługuj tylko przez ekran, jak człowiek.

## Tylko maszyna A
Windows 11 Pro po polsku, konto Test (administrator, hasło test1234, loguje się samo), okno zgody włączone, dyski C: i D:, udział `\\nas\dane`
(użytkownik nas, hasło nas12345; Samba na maszynie pod spodem, folder `$DYSKI/nas`).
```
zamknij               zamknięcie Windowsa; potem `start` włącza zasilanie
restart-windows       restart i czekanie na pulpit             czekaj-na-windows
prad                  odcięcie prądu w tej chwili i ponowny start   (`prad zostaw`: bez startu)
migawka nazwa         zapis całej maszyny razem z pamięcią     wroc nazwa      usun-migawke nazwa      migawki
siec off / siec on    wyjęty kabel sieciowy                    host systemctl stop smbd   (sam serwer znika)
zegar 2027-01-07T12:00:00   zegar płyty głównej przy następnym starcie (najpierw `zamknij`, potem `zegar`, `start`)
host <<X … X          polecenie na maszynie pod spodem (root, bash; $DYSKI to folder z dyskami): Samba, pliki na udziale, miejsce na dysku
```
Zegar Windows wyrównuje sam z internetem: przy próbach z zegarem wyłącz to (`ps Stop-Service w32time; Set-Service w32time -StartupType Disabled`).
Po `wroc` zegar Windowsa stoi na chwili migawki. Migawka zajmuje kilka GB na maszynie pod spodem: `migawki` pokazuje, ile zostało. Usuwaj zbędne.
Na maszynie jest usługa QEMU Guest Agent, folder `C:\ProgramData\proba` i czasem zadanie „Proba”: to część stanowiska, nie zgłaszaj ich.

## Czas
Maszyna żyje około 5,5 godziny od „gotowa” (`git show origin/ci-wyniki:proba-kontroli/<maszyna>/0000.txt`) i znika bez śladu.
Wszystko, co ma zostać dowodem, zapisuj od razu u siebie: zrzuty leżą w folderze `zrzuty/<maszyna>/` obok gałęzi.
Zrzuty i polecenia są publiczne: bez kont, haseł i danych właściciela.
