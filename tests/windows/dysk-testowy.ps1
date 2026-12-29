#requires -Version 7
#requires -RunAsAdministrator
<#
A test disk made by the real Windows: a VHDX with NTFS, filled with everything that is hard to count. For CI machines only.

  dysk-testowy.ps1 -Zbuduj    [-Litera X] [-Plik D:\rs-test.vhdx] [-RozmiarMB 1500] [-Klaster 4096]
                   -Klaster 512 needs a file .vhd: the disk in a .vhdx has physical sectors of 4 KB
  dysk-testowy.ps1 -Sprawdz   the second scanner against $Bitmap and against what Windows says is used
                   -Zablokuj  closes the held files first and locks the volume for the time of the scan
                   -Wynik     where the JSON of the second scanner goes, for tests/ntfs/drugi/porownaj.py
  dysk-testowy.ps1 -Sprzatnij closes the held files, deletes the shadow copies, detaches and deletes the disk

-Zbuduj writes <Plik>.json: the letter, the cases that worked and those the machine refused, and the process that holds the
deleted files open. A refused case is not an error of the script: servers differ. The exit code is 1 when the disk itself
could not be made, or when -Sprawdz finds a difference.
#>
param(
  [switch]$Zbuduj, [switch]$Sprawdz, [switch]$Zablokuj, [switch]$Sprzatnij,
  [string]$Litera = 'X', [string]$Plik = 'D:\rs-test.vhdx', [int]$RozmiarMB = 1500, [int]$Klaster = 4096,
  [string]$Wynik = ''
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$d = "${Litera}:"
$stan = "$Plik.json"

function Uruchom([string]$program, [string[]]$argumenty) {
  $tekst = & $program @argumenty 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw "$program $($argumenty -join ' '): kod $LASTEXITCODE, $($tekst.Trim())" }
  $tekst
}

function PoleceniaDysku([string[]]$polecenia) {
  $f = New-TemporaryFile
  $polecenia | Out-File $f -Encoding ascii
  try { Uruchom diskpart.exe @('/s', "$f") } finally { Remove-Item $f }
}

# The same bytes on every run: the sums can then be compared between two runs.
$losowe = [Random]::new(20260731)
function Bajty([int]$ile) { $b = [byte[]]::new($ile); $losowe.NextBytes($b); , $b }
function Plik([string]$sciezka, [int]$ile) { [IO.File]::WriteAllBytes($sciezka, (Bajty $ile)) }
function Folder([string]$sciezka) { [void][IO.Directory]::CreateDirectory($sciezka); $sciezka }
function Tekst([int]$ile) { , [Text.Encoding]::ASCII.GetBytes(('To samo zdanie wiele razy, latwe do skompresowania. ' * ([math]::Ceiling($ile / 52))).Substring(0, $ile)) }

function Zbuduj {
  if (Test-Path $Plik) { throw "Plik $Plik już istnieje: najpierw -Sprzatnij" }
  if (Test-Path "$d\") { throw "Litera $d jest zajęta" }
  PoleceniaDysku @("create vdisk file=$Plik maximum=$RozmiarMB type=expandable", "select vdisk file=$Plik", 'attach vdisk', 'create partition primary',
    "format fs=ntfs quick label=RSTEST unit=$Klaster", "assign letter=$Litera") | Out-Null
  Add-Type -Namespace Rs -Name Kernel -MemberDefinition @'
[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool CreateHardLinkW(string name, string existing, IntPtr security);
'@
  $wyniki = [ordered]@{}
  function Przypadek([string]$nazwa, [scriptblock]$zrob) {
    try { & $zrob | Out-Null; $wyniki[$nazwa] = 'OK' } catch { $wyniki[$nazwa] = "$_" -replace '\s+', ' ' }
    Write-Host ('{0,-34} {1}' -f $nazwa, $wyniki[$nazwa])
    if ($wyniki[$nazwa] -ne 'OK') { Write-Host "::warning::Dysk testowy bez przypadku $nazwa. Powód: $($wyniki[$nazwa])" }
  }
  function Nazwa([string]$nowa, [string]$stara) {
    if (-not [Rs.Kernel]::CreateHardLinkW($nowa, $stara, [IntPtr]::Zero)) { throw "CreateHardLink: błąd $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }
  }

  # Before any file: the journal records everything below, the short names are given at creation.
  Przypadek 'krótkie nazwy 8.3' { Uruchom fsutil @('8dot3name', 'set', $d, '0') }
  Przypadek 'dziennik zmian' { Uruchom fsutil @('usn', 'createjournal', 'm=33554432', 'a=4194304', $d) }

  Przypadek 'zwykłe pliki' {
    $f = Folder "$d\Zwykle\Folder z dluga nazwa"
    foreach ($n in 0, 1, 500, 700, 4095, 4096, 4097, 65536, 1000000) { Plik "$f\plik $n.bin" $n }
    Plik "$d\w korzeniu.bin" 300000
  }
  # Windows compresses only on volumes with clusters up to 4 KB.
  if ($Klaster -le 4096) { Przypadek 'kompresja NTFS' {
    $f = Folder "$d\Kompresja"
    Uruchom compact @('/c', $f)
    [IO.File]::WriteAllBytes("$f\tekst.txt", (Tekst 5000000))
    Plik "$f\losowy.bin" 3000000
    $s = [IO.File]::Create("$f\na zmiane.bin")
    # A run for nearly every 64 KB: the list of runs does not fit in one record.
    $zera = [byte[]]::new(65536)
    for ($i = 0; $i -lt 1600; $i++) { if ($i % 2) { $s.Write((Bajty 30000), 0, 30000); $s.Write($zera, 0, 35536) } else { $s.Write($zera, 0, 65536) } }
    $s.Close()
    [IO.File]::WriteAllBytes("$d\skompresowany pozniej.txt", (Tekst 2000000))
    Uruchom compact @('/c', '/i', "$d\skompresowany pozniej.txt")
    [IO.File]::WriteAllBytes("$f\tekst.txt:strumien", (Tekst 900000))
  } }
  Przypadek 'WOF: podłączenie filtra' { Uruchom fltmc @('attach', 'wof', $d) }
  foreach ($a in 'xpress4k', 'xpress8k', 'xpress16k', 'lzx') {
    Przypadek "WOF: $a" {
      $f = Folder "$d\WOF"
      [IO.File]::WriteAllBytes("$f\$a.txt", (Tekst 6000000))
      Copy-Item C:\Windows\System32\shell32.dll "$f\$a.dll"
      $w = Uruchom compact @('/c', '/i', "/exe:$a", "$f\$a.txt", "$f\$a.dll")
      if ($w -match '\[ERR\]') { throw $w }
    }
  }
  Przypadek 'pliki rzadkie' {
    $f = Folder "$d\Rzadkie"
    foreach ($n in 'poczatek', 'srodek', 'koniec', 'same dziury', 'szachownica') { [IO.File]::Create("$f\$n.bin").Close(); Uruchom fsutil @('sparse', 'setflag', "$f\$n.bin") }
    function Kawalek($n, $gdzie, $ile, $dlugosc) { $s = [IO.File]::OpenWrite("$f\$n.bin"); $s.SetLength($dlugosc); foreach ($g in $gdzie) { $s.Position = $g; $s.Write((Bajty $ile)) }; $s.Close() }
    Kawalek 'poczatek' @(20MB) 100000 (20MB + 100000)
    Kawalek 'srodek' @(0, 30MB) 200000 (30MB + 200000)
    Kawalek 'koniec' @(0) 300000 50MB
    Kawalek 'same dziury' @() 1 2GB
    Kawalek 'szachownica' @(0..2999 | ForEach-Object { $_ * 131072L }) 5000 400MB
    Plik "$f\wyciete.bin" 4000000
    Uruchom fsutil @('sparse', 'setflag', "$f\wyciete.bin")
    Uruchom fsutil @('sparse', 'setrange', "$f\wyciete.bin", '1048576', '1048576')
  }
  Przypadek 'twarde dowiązania' {
    $f = Folder "$d\Windows\WinSxS\skladnik"; $g = Folder "$d\Windows\System32"
    Plik "$f\biblioteka.dll" 500000
    Nazwa "$g\biblioteka.dll" "$f\biblioteka.dll"
    Nazwa "$g\bibliotekb.dll" "$f\biblioteka.dll"
    Plik "$f\tylko tutaj.dll" 90000
    Nazwa "$f\tylko tutaj 2.dll" "$f\tylko tutaj.dll"
    $h = Folder "$d\Dowiazania"
    Plik "$h\nazwa 000.bin" 250000
    foreach ($i in 1..400) { Nazwa ("$h\nazwa {0:000}.bin" -f $i) "$h\nazwa 000.bin" }
  }
  Przypadek 'strumienie' {
    $f = Folder "$d\Strumienie\folder ze strumieniem"
    [IO.File]::WriteAllBytes("${f}:duzy", (Bajty 400000))
    Plik "$d\Strumienie\plik.bin" 1000
    foreach ($i in 1..150) { [IO.File]::WriteAllBytes("$d\Strumienie\plik.bin:strumien $i", (Bajty ($i * 97))) }
  }
  Przypadek 'strumień na korzeniu' { [IO.File]::WriteAllBytes("$d\:na korzeniu", (Bajty 70000)) }
  Przypadek 'junction' {
    $f = Folder "$d\Dowiazane"
    New-Item -ItemType Junction "$f\do WOF" -Target "$d\WOF"
    New-Item -ItemType Junction "$f\petla" -Target $f
    New-Item -ItemType Junction "$f\korzen" -Target "$d\"
  }
  Przypadek 'symlink' {
    $f = Folder "$d\Dowiazane"
    New-Item -ItemType SymbolicLink "$f\plik" -Target "$d\w korzeniu.bin"
    New-Item -ItemType SymbolicLink "$f\folder" -Target "$d\Zwykle"
    New-Item -ItemType SymbolicLink "$f\donikad" -Target "$d\nie ma" -Force
  }
  Przypadek 'punkt montowania' {
    $f = Folder "$d\Dowiazane\punkt"
    Uruchom mountvol @("$f\", ((Uruchom mountvol @("$d\", '/L')).Trim()))
  }
  Przypadek 'ścieżki dłuższe niż 1000 znaków' {
    $f = "\\?\$d\Dlugie"
    foreach ($i in 1..12) { $f = "$f\" + ("$i".PadLeft(3, '0')) + ('d' * 180); [void](Folder $f); Plik "$f\plik.bin" (5000 * $i) }
  }
  Przypadek 'nietypowe nazwy' {
    $f = Folder "\\?\$d\Nazwy"
    foreach ($n in 'kropka na koncu.', 'spacja na koncu ', 'CON', 'zażółć gęślą jaźń', "rodzina $([char]::ConvertFromUtf32(0x1F468))", "pol znaku $([char]0xD83D)", ('n' * 255)) { Plik "$f\$n" 9000 }
  }
  Przypadek 'nazwy różne wielkością liter' {
    $f = Folder "$d\Wielkosc liter"
    Uruchom fsutil @('file', 'setCaseSensitiveInfo', $f, 'enable')
    Plik "$f\Plik.bin" 11000; Plik "$f\plik.bin" 22000
  }
  Przypadek 'wielki folder' {
    $f = Folder "$d\Wielki"
    foreach ($i in 1..15000) { [IO.File]::WriteAllText("$f\plik o dosyc dlugiej nazwie numer $i.txt", "$i") }
    foreach ($i in 1..15000) { if ($i % 3) { [IO.File]::Delete("$f\plik o dosyc dlugiej nazwie numer $i.txt") } }
    foreach ($i in 1..500) { Plik "$f\po usuwaniu $i.bin" 5000 }
  }
  Przypadek 'plik szyfrowany' { Plik "$d\szyfrowany.bin" 150000; [IO.File]::Encrypt("$d\szyfrowany.bin") }
  Przypadek 'folder bez dostępu' {
    $f = Folder "$d\Zakazany"
    Plik "$f\tajny.bin" 777000
    [void](Folder "$f\glebiej"); Plik "$f\glebiej\drugi.bin" 123000
    Uruchom icacls @($f, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)F')
    Uruchom icacls @($f, '/setowner', '*S-1-5-18')
    # Last, because it takes away the right to do any of this: the administrators' own entry.
    Uruchom icacls @($f, '/remove:g', '*S-1-5-32-544')
    foreach ($proba in { [IO.Directory]::GetFiles($f) }, { [IO.File]::OpenRead("$f\tajny.bin").Close() }) {
      $dostep = $true
      try { & $proba | Out-Null } catch { $dostep = $false }
      if ($dostep) { throw "administrator nadal ma dostęp: $proba" }
    }
  }
  Przypadek 'kopia w tle' {
    $w = Uruchom vssadmin @('create', 'shadow', "/for=$d")
    # Overwritten after the copy: Windows keeps the old clusters in System Volume Information.
    Plik "$d\Zwykle\Folder z dluga nazwa\plik 1000000.bin" 1000000
    $w
  }
  $trzyma = $null
  Przypadek 'usunięte, ale otwarte' {
    # A path longer than the one Windows gives a deleted file in \$Extend\$Deleted.
    $f = Folder "$d\Otwarte\folder z nazwa dluzsza niz sciezka usunietego pliku"
    Plik "$f\usuniety.bin" 640000; Plik "$f\zostaje.bin" 320000
    Nazwa "$f\druga nazwa.bin" "$f\zostaje.bin"
    [void](Folder "$f\folder"); Plik "$f\folder\w srodku.bin" 160000
    # Another process keeps the handles, so that they stay open when this script ends.
    $kod = "`$p = foreach (`$n in 'usuniety.bin', 'druga nazwa.bin', 'folder\w srodku.bin') { [IO.File]::Open('$f\' + `$n, 'Open', 'Read', 'ReadWrite, Delete') }; " +
      "New-Item '$Plik.otwarte' | Out-Null; Start-Sleep 7200"
    $script:trzyma = Start-Process pwsh -ArgumentList '-NoProfile', '-EncodedCommand', ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($kod))) -PassThru -WindowStyle Hidden
    foreach ($i in 1..100) { if (Test-Path "$Plik.otwarte") { break }; Start-Sleep -Milliseconds 300 }
    if (-not (Test-Path "$Plik.otwarte")) { throw 'proces trzymający pliki nie ruszył' }
    [IO.File]::Delete("$f\usuniety.bin"); [IO.File]::Delete("$f\druga nazwa.bin"); [IO.Directory]::Delete("$f\folder", $true)
  }
  [ordered]@{ litera = $Litera; plik = $Plik; klaster = $Klaster; proces = $script:trzyma.Id; przypadki = $wyniki } | ConvertTo-Json | Out-File $stan -Encoding utf8
  Write-VolumeCache -DriveLetter $Litera
}

# Free bytes and reserved clusters, as Windows tells them now.
function Windows {
  $info = Uruchom fsutil @('fsinfo', 'ntfsinfo', $d)
  [IO.DriveInfo]::new($d).TotalFreeSpace
  [long](([regex]'Total Reserved Clusters\s*:\s*([\d,.\s]+?)\s*\(').Match($info).Groups[1].Value -replace '\D')
}

function Sprawdz {
  $py = "$PSScriptRoot\..\ntfs\drugi\drugi_skaner.py"
  $json = if ($Wynik) { $Wynik } else { "$Plik.drugi.json" }
  $argumenty = @($py, "\\.\$d", '--pliki', '--wynik', $json)
  if ($Zablokuj) { Pusc; $argumenty += '--zablokuj' }
  $rozmiar = [IO.DriveInfo]::new($d).TotalSize
  # Nothing writes to this disk any more, but Windows itself may still turn what it used into what it reserves. The numbers
  # speak of one moment only when Windows says the same before the scan and after it.
  foreach ($raz in 1..5) {
    # What Windows still keeps in memory goes to the disk.
    Write-VolumeCache -DriveLetter $Litera
    $wolne, $zarezerwowane = Windows
    Write-Host (Uruchom fsutil @('volume', 'diskfree', $d))
    Uruchom python ($argumenty + '--wolne', "$wolne") | Write-Host
    $potem = Windows
    if ($potem[0] -eq $wolne -and $potem[1] -eq $zarezerwowane) { break }
    Write-Host "Windows zmienił dysk w trakcie ($raz): wolne $wolne -> $($potem[0]) B, zarezerwowane $zarezerwowane -> $($potem[1]) klastrów"
    if ($raz -eq 5) { throw 'Windows zmieniał dysk przy każdym z 5 odczytów' }
  }
  $w = Get-Content $json -Raw | ConvertFrom-Json -AsHashtable
  $w.konta.GetEnumerator() | ForEach-Object { Write-Host ('{0,-12} {1,14:N0} B' -f $_.Key, $_.Value.bajty) }
  Write-Host "pliki i konta: $($w.suma) B, mapa zajętości: $($w.mapa.bajty) B, różnica: $($w.mapa.roznica) klastrów"
  Write-Host "Windows: zajęte $($rozmiar - $wolne) B, zarezerwowane $zarezerwowane klastrów"
  foreach ($b in $w.bledy) { Write-Host "  uwaga: $b" }
  if ($w.mapa.roznica) { Write-Host "  niczyje: $($w.mapa.niczyje | ForEach-Object { $_ -join '+' })`n  policzone, a wolne: $($w.mapa.policzone_a_wolne | ForEach-Object { $_ -join '+' })" }
  $zle = @()
  if ($w.mapa.roznica -ne 0) { $zle += 'drugi skaner nie zgadza się z mapą zajętości' }
  if ($w.bledy.Count) { $zle += 'drugi skaner zgłosił błędy' }
  if ($w.suma + $w.konta.reserved.bajty -ne $rozmiar - $wolne) { $zle += 'suma nie zgadza się z zajętym miejscem według Windowsa' }
  if ($w.konta.reserved.bajty -ne $zarezerwowane * $w.wolumin.klaster) { $zle += 'zarezerwowane miejsce jest inne niż w fsutil' }
  if ($zle) { $zle | ForEach-Object { Write-Host "::error::$_" }; exit 1 }
  Write-Host 'Zgodne co do klastra.'
}

# Lets go of the deleted files that another process keeps open.
function Pusc {
  if (-not (Test-Path $stan)) { return }
  $s = Get-Content $stan -Raw | ConvertFrom-Json
  if ($s.proces) { Stop-Process -Id $s.proces -Force -ErrorAction SilentlyContinue; Wait-Process -Id $s.proces -ErrorAction SilentlyContinue }
}

function Sprzatnij {
  Pusc
  if (Test-Path "$d\") { vssadmin delete shadows /for=$d /all /quiet | Out-Null }
  if (Test-Path $Plik) { try { PoleceniaDysku @("select vdisk file=$Plik", 'detach vdisk') | Out-Null } catch { Write-Host "Odłączanie: $_" } }
  Start-Sleep 1
  Remove-Item $Plik, $stan, "$Plik.otwarte", "$Plik.drugi.json" -Force -ErrorAction SilentlyContinue
  if (Test-Path $Plik) { throw "Nie udało się usunąć $Plik" }
}

if ($Zbuduj) { Zbuduj }
if ($Sprawdz) { Sprawdz }
if ($Sprzatnij) { Sprzatnij }
if (-not ($Zbuduj -or $Sprawdz -or $Sprzatnij)) { throw 'Podaj -Zbuduj, -Sprawdz albo -Sprzatnij' }
