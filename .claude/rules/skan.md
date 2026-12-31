---
paths:
  - "helper/src/Ntfs/**"
  - "helper/src/Walk/**"
  - "helper/src/Service/Scans.cs"
  - "src/scan/**"
  - "src/main/scan/**"
  - "tests/ntfs/**"
  - "tests/windows/scan.spec.ts"
---

# Skan i suma

- Bilans: zajęte według Windowsa = suma `alloc` węzłów + konta + niewyjaśnione. Konto „zarezerwowane” bierze liczbę od Windowsa
  (`FSCTL_GET_NTFS_VOLUME_DATA`), nigdy z różnicy: różnica chowa zmiany w trakcie skanu i „niewyjaśnione” zawsze wychodzi 0 (T115).
- NTFS odpowiada na to pytanie tylko przy otwarciu woluminu z `GENERIC_READ`; z samym `FILE_READ_ATTRIBUTES` jest „Incorrect function”.
- `helper/src/Ntfs` nie woła Windowsa i nie ma `unsafe`: dzięki temu ten sam kod działa w testach na Linuksie.
- Drugi skaner (`tests/ntfs/drugi`) powstał bez wglądu w parser. Nie poprawiaj go „pod” parser: różnica to błąd do wyjaśnienia.
- Nazwa z dysku może zawierać `\` albo połówkę pary znaków. Sklejona ścieżka służy do pokazania, nie jest dowodem, który to plik (T120).
- Żywy dysk zmienia się w trakcie skanu, więc na dysku C: porównuje się z limitem 0,1%, a co do klastra tylko dysk testowy i migawkę (T245).
- `npm run test:ntfs` montuje obrazy, więc potrzebuje roota (w CI `sudo`). Kompresja WOF na VHDX: najpierw `fltmc attach wof X:`.
- Wiele ścieżek szukaj jednym `findPaths`, nigdy `findPath` w pętli: duży folder czytany osobno dla każdej ścieżki daje koszt kwadratowy (T660).
