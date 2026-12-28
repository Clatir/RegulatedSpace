/**
 * The second scanner and the images it works on. Each image is checked from four sides: the scanner's own sum against the map of
 * used clusters, the ntfs-3g driver (`stat` of every file and stream), ntfsresize, which counts the clusters of the whole
 * volume in its own way, and numbers worked out by hand below.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { drugiSkaner, porownaj, program, type Wynik } from './drugi'
import { wezly, zapiszRss } from './drugi/zapis-rss'
import { OBRAZY, zrobObraz } from './obrazy'

const tmp = mkdtempSync(join(tmpdir(), 'rs-drugi-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

const KB4 = 4096
const MB = 1 << 20
const klastry = (bajty: number, klaster = KB4) => Math.ceil(bajty / klaster) * klaster
const gotowe = new Map<string, Wynik>()
const json = (nazwa: string) => join(tmp, `${nazwa}.json`)
function wynik(nazwa: string): Wynik {
  if (!gotowe.has(nazwa)) gotowe.set(nazwa, drugiSkaner(zrobObraz(nazwa), json(nazwa)))
  return gotowe.get(nazwa)!
}
const folder = (w: Wynik, sciezka: string) => w.foldery.find((f) => f.sciezka === sciezka)
const plik = (w: Wynik, sciezka: string) => w.pliki.find((f) => f.sciezka === sciezka)
const konto = (w: Wynik, id: string) => w.konta[id]!.bajty

describe.each(OBRAZY)('$nazwa', ({ nazwa, uszkodzony, klaster }) => {
  it('suma plików i kont równa się mapie zajętości co do klastra', () => {
    const w = wynik(nazwa)
    // The set of clusters, not only their number: a cluster counted twice cannot stand in for a missing one.
    expect(w.mapa).toMatchObject({ roznica: 0, niczyje: [], policzone_a_wolne: [] })
    expect(w.suma).toBe(w.mapa.bajty)
    expect(w.wolumin.klaster).toBe(klaster)
    if (uszkodzony) expect(w.bledy.length).toBeGreaterThan(0)
    else expect(w.bledy).toEqual([])
  })

  it('każdy plik zgadza się z tym, co pokazuje zamontowany ntfs-3g', () => {
    wynik(nazwa)
    const p = spawnSync('python3', [program('widok_ntfs3g.py'), zrobObraz(nazwa), json(nazwa)], { encoding: 'utf8' })
    expect(p.stderr).toBe('')
    const widok = JSON.parse(p.stdout)
    expect(widok.rozne).toEqual([])
    expect(widok.porownane.rekord).toBeGreaterThan(0)
  })

  it.skipIf(uszkodzony)('ntfsresize liczy te same klastry i nie widzi niespójności', () => {
    const w = wynik(nazwa)
    const p = spawnSync('ntfsresize', ['-i', '-f', '-f', '--bad-sectors', '--no-progress-bar', zrobObraz(nazwa)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } })
    const tekst = p.stdout + p.stderr
    expect(tekst).toContain('Accounting clusters')
    expect(tekst).not.toMatch(/accounting failed|inconsisten|corrupt/i)
    expect(tekst).toContain(`Space in use       : ${Math.ceil(w.mapa.bajty / 1e6)} MB`) // it rounds up
  })
})

describe('liczby policzone ręcznie', () => {
  it('podstawowy: klastry pliku, dane w rekordzie to 0, folder sumuje swoje pliki', () => {
    const w = wynik('podstawowy')
    expect(plik(w, '\\Programy\\plik 2-0.bin')).toMatchObject({ bajty: 0, rozmiar: 0 })
    expect(plik(w, '\\Programy\\plik 2-300.bin')).toMatchObject({ bajty: 0, rozmiar: 300 })
    expect(plik(w, '\\Programy\\plik 2-4096.bin')).toMatchObject({ bajty: KB4, rozmiar: 4096 })
    expect(plik(w, '\\Programy\\plik 2-4097.bin')).toMatchObject({ bajty: 2 * KB4, rozmiar: 4097 })
    // 700, 1000, 4095 and 4096 bytes take a cluster each, then 2, 4 and 49.
    expect(folder(w, '\\Programy')).toMatchObject({ bajty: 59 * KB4, pliki: 10 })
    expect(folder(w, '\\Dokumenty')).toMatchObject({ bajty: 2 * 59 * KB4, pliki: 20 })
    expect(folder(w, '\\')).toMatchObject({ bajty: 4 * 59 * KB4 + klastry(123456), pliki: 41 })
  })

  it('dowiązania: główna nazwa według T8, reszta 0 B, plik liczony raz', () => {
    const w = wynik('dowiazania')
    const glowne = [
      '\\Windows\\SysWOW64\\biblioteka numer dwa.dll', '\\Windows\\WinSxS\\y\\tylko.dll', '\\Windows\\WinSxS2\\pomocniczy\\plik.dll', '\\Windows\\WinSxS.dll',
      '\\Remis\\Z.bin', '\\Remis\\😀.txt', '\\Remis\\abcd.dat', '\\Wiele\\a\\nazwa 0.bin', '\\Wiele\\bardzo wiele nazw jednego pliku 000.bin', '\\Wiele\\maly 0.bin'
    ]
    expect(w.pliki.filter((f) => f.glowna && !f.folder).map((f) => f.sciezka).sort()).toEqual([...glowne].sort())
    expect(w.pliki.filter((f) => !f.glowna).every((f) => f.bajty === 0)).toBe(true)
    expect(plik(w, '\\Windows\\SysWOW64\\biblioteka numer dwa.dll')!.bajty).toBe(klastry(300000))
    expect(folder(w, '\\Windows\\WinSxS')).toMatchObject({ bajty: klastry(100000), pliki: 1 })
    expect(folder(w, '\\')!.pliki).toBe(10)
  })

  it('strumienie: wchodzą do pliku i do folderu, strumień korzenia do metadanych', () => {
    const w = wynik('strumienie')
    expect(plik(w, '\\Strumienie\\pusty z duzym strumieniem.bin')).toMatchObject({ rozmiar: 0, bajty: 2 * MB })
    expect(plik(w, '\\Strumienie\\jeden.bin')).toMatchObject({ rozmiar: 5000, bajty: klastry(5000) + klastry(700000) })
    expect(plik(w, '\\Strumienie\\folder')!.bajty).toBeGreaterThanOrEqual(klastry(150000))
    expect(folder(w, '\\Strumienie\\folder')!.bajty).toBe(plik(w, '\\Strumienie\\folder')!.bajty + klastry(10000))
    expect(konto(w, 'metadata')! - konto(wynik('podstawowy'), 'metadata')!).toBe(klastry(40000))
  })

  it('rzadkie: dziura to 0', () => {
    const w = wynik('rzadkie')
    expect(plik(w, '\\Rzadkie\\poczatek.bin')).toMatchObject({ rozmiar: 5 * MB + 100000, bajty: klastry(100000) })
    expect(plik(w, '\\Rzadkie\\koniec.bin')).toMatchObject({ rozmiar: 20 * MB, bajty: klastry(100000) })
    expect(plik(w, '\\Rzadkie\\same dziury.bin')).toMatchObject({ rozmiar: 30 * MB, bajty: 0 })
    expect(plik(w, '\\Rzadkie\\wiekszy niz dysk.bin')).toMatchObject({ rozmiar: 3 * 2 ** 40 + 4096, bajty: 2 * KB4 })
    expect(plik(w, '\\Rzadkie\\szachownica.bin')!.atrybuty).toContainEqual([0x80, '', 700 * KB4])
  })

  it('kompresja: mniej niż długość, a zera nie zajmują nic', () => {
    const w = wynik('kompresja')
    expect(plik(w, '\\Skompresowane\\zera.bin')).toMatchObject({ rozmiar: 3 * MB, bajty: 0 })
    expect(plik(w, '\\Skompresowane\\tekst.txt')!.bajty).toBeLessThan(2_080_000 / 4)
    // Each 64 KB of random bytes and zeros: 30000 bytes need 8 clusters; the file has too many pieces for one record.
    expect(plik(w, '\\Skompresowane\\na zmiane.bin')!.atrybuty).toContainEqual([0x80, '', 300 * 8 * KB4])
  })

  it('fragmentacja: listy atrybutów z własnymi klastrami i w rekordzie, tablica plików w setkach kawałków', () => {
    const lista = (w: Wynik) => w.pliki.flatMap((p) => p.atrybuty).filter(([typ]) => typ === 0x20)
    expect(wynik('fragmentacja').wolumin.rekordy_rozszerzajace).toBeGreaterThan(10)
    expect(lista(wynik('fragmentacja')).length).toBeGreaterThan(0)
    expect(wynik('fragmentacja-mft').wolumin.fragmenty_tablicy).toBeGreaterThan(500)
    // Eight files whose list stands in the record: extension records without a single cluster for the list itself.
    expect(wynik('lista-w-rekordzie').wolumin.rekordy_rozszerzajace).toBeGreaterThan(8)
    expect(lista(wynik('lista-w-rekordzie')).length).toBeLessThan(16)
  })

  it('wof i chmura: liczy się to, co jest na dysku, a długość zostaje oryginalna', () => {
    const w = wynik('wof')
    expect(plik(w, '\\WOF\\program 0-3145728.exe')).toMatchObject({ rozmiar: 3 * MB, bajty: klastry(900000) })
    expect(plik(w, '\\WOF\\program 3-9437184.exe')).toMatchObject({ rozmiar: 9 * MB, bajty: 5 * MB })
    const c = wynik('chmura')
    expect(plik(c, '\\Users\\Test\\OneDrive\\Folder 0\\tylko w chmurze.mp4')).toMatchObject({ rozmiar: 700 * MB, bajty: 0 })
    // The tag of the top folder did not fit in its record and has a cluster of its own.
    expect(folder(c, '\\Users\\Test\\OneDrive')).toMatchObject({ bajty: KB4 + 4 * (65536 + 131072 + klastry(250000) + klastry(150000)), pliki: 20 })
  })

  it('punkty: do dowiązania się nie wchodzi, cel liczy się raz', () => {
    const w = wynik('punkty')
    expect(folder(w, '\\Cel')).toMatchObject({ bajty: klastry(500000), pliki: 1 })
    expect(folder(w, '\\Punkty\\junction petla')).toMatchObject({ bajty: 0, pliki: 0 })
    expect(w.pliki.filter((p) => p.sciezka.endsWith('liczy się raz.bin'))).toHaveLength(1)
  })

  it('konta: dziennik zmian, transakcje, usunięte i uszkodzone klastry', () => {
    const w = wynik('extend')
    expect(konto(w, 'usn')).toBe(3 * MB)
    expect(konto(w, 'txf')).toBe(65536 + MB)
    expect(konto(w, 'deleted')).toBe(Array.from({ length: 60 }, (_, i) => klastry(3000 * i)).reduce((a, b) => a + b) + klastry(50000))
    expect(konto(w, 'logfile')).toBe(2 * MB)
    expect(folder(w, '\\')).toMatchObject({ bajty: klastry(100000), pliki: 1 })
    expect(konto(wynik('uszkodzone-klastry'), 'badclusters')).toBe(44 * KB4)
  })

  it('usunięty plik z drugą nazwą zostaje w folderze, w którym ją ma', () => {
    const w = wynik('usuniete-z-druga-nazwa')
    expect(konto(w, 'deleted')).toBe(0)
    expect(plik(w, '\\Zwykłe\\folder z nazwą dłuższą niż ścieżka usuniętego\\zostaje.bin')).toMatchObject({ bajty: klastry(100000), glowna: true })
    expect(w.pliki.filter((p) => !p.folder)).toHaveLength(3) // the names in $Deleted are no nodes of the tree
    expect(folder(w, '\\Zwykłe')).toMatchObject({ bajty: klastry(100000) + klastry(70000), pliki: 2 })
  })

  it('sieroty: osobny folder pod korzeniem, zagubiona druga nazwa nie dodaje rozmiaru', () => {
    const w = wynik('sieroty')
    expect(folder(w, '\\(bez folderu)')).toMatchObject({ rekord: null, pliki: 207, bajty: [0, 1, 2, 3, 4].reduce((a, i) => a + klastry(30000 + i), klastry(44000) + klastry(55000)) })
    expect(folder(w, '\\(bez folderu)\\folder sierota\\Głębiej')).toMatchObject({ bajty: klastry(44000), pliki: 1 })
    expect(plik(w, '\\(bez folderu)\\druga, zagubiona nazwa tego samego pliku.bin')).toMatchObject({ glowna: false, bajty: 0 })
    expect(plik(w, '\\Zostaje\\jedna z dwoch nazw.bin')).toMatchObject({ glowna: true, bajty: klastry(66000) })
  })

  it('nazwy: znaki dokładnie takie jak na dysku, a nazwa 8.3 nie jest drugą nazwą', () => {
    const w = wynik('nazwy')
    for (const n of ['pół znaku \ud83d', 'odwrotnie \udc00\ud83d', 'nowy\nwiersz', 'kropka na końcu.', 'n'.repeat(255), '😀'.repeat(127), 'odwrócony\\ukośnik']) expect(plik(w, `\\Nazwy\\${n}`)).toBeDefined()
    expect(w.pliki.filter((p) => /~\d/.test(p.sciezka))).toEqual([])
    expect(plik(w, '\\Program Files\\Długa nazwa programu 7.exe')!.glowna).toBe(true)
    expect(w.pliki.filter((p) => !p.glowna).map((p) => p.sciezka)).toEqual(['\\Program Files\\krótka i dwie długie.exe'])
  })

  it('pełny dysk i nietypowe rozmiary', () => {
    const pelny = wynik('pelny')
    expect(pelny.mapa.klastry).toBe(pelny.wolumin.klastry)
    expect(wynik('sektory-4k').wolumin.rekord).toBe(4096)
    expect(plik(wynik('klastry-2m'), '\\Rózne\\plik 200000.bin') ?? plik(wynik('klastry-2m'), '\\Windows\\WinSxS\\nazwa 0.bin')).toBeDefined()
    expect(plik(wynik('klastry-64k'), '\\Rózne\\plik 65537.bin')!.bajty).toBe(2 * 65536)
    expect(Math.max(...wynik('dlugie-sciezki').foldery.map((f) => f.sciezka.length))).toBeGreaterThan(7000)
  })
})

describe('czy test w ogóle coś wykrywa', () => {
  it('klaster zaznaczony w mapie bez pliku i klaster pliku zaznaczony jako wolny', () => {
    const obraz = join(tmp, 'zepsuty.img')
    copyFileSync(zrobObraz('podstawowy'), obraz)
    const kod = 'import sys; sys.dont_write_bytecode = True; sys.path.insert(0, sys.argv[1]); from ntfs_surowy import Raw\nwith Raw(sys.argv[2]) as r: r.set_bit(6, 0x80, 15000, 1); r.set_bit(6, 0x80, r.start // r.cluster, 0)'
    execFileSync('python3', ['-c', kod, join(import.meta.dirname, 'obrazy'), obraz])
    const w = drugiSkaner(obraz, join(tmp, 'zepsuty.json'))
    expect(w.mapa).toMatchObject({ roznica: 2, niczyje: [[15000, 1]] })
    expect(w.mapa.policzone_a_wolne).toHaveLength(1)
    // The totals are equal all the same, so the total alone would not have noticed.
    expect(w.suma).toBe(w.mapa.bajty)
  })

  it('obraz zrobiony drugi raz ma te same pliki w tych samych klastrach', () => {
    const drugi = drugiSkaner(zrobObraz('sekwencje', join(tmp, 'drugi raz')), join(tmp, 'drugi raz.json'))
    expect({ ...drugi, zrodlo: '' }).toEqual({ ...wynik('sekwencje'), zrodlo: '' })
  })
})

describe('porownaj.py', () => {
  const zapisz = (nazwa: string, bajty: Buffer) => { const p = join(tmp, `${nazwa}.rss`); writeFileSync(p, bajty); return p }

  it.each(['podstawowy', 'dowiazania', 'nazwy', 'sieroty', 'usuniete-z-druga-nazwa'])('ten sam wynik w obu formatach: %s', (nazwa) => {
    const w = wynik(nazwa)
    expect(porownaj(zapisz(nazwa, zapiszRss(wezly(w), w)), json(nazwa))).toEqual({ kod: 0, tekst: expect.stringContaining(`Zgodne: ${w.foldery.length} folderów`) })
  })

  it('plik większy o klaster: jego ścieżka, obie liczby i każdy folder nad nim', () => {
    const w = wynik('nazwy')
    const lista = wezly(w)
    lista.find((n) => n.nazwa === 'pół znaku \ud83d')!.alloc += KB4
    const { kod, tekst } = porownaj(zapisz('rozne', zapiszRss(lista, w)), json('nazwy'))
    expect(kod).toBe(1)
    // Half of a pair cannot be printed in any encoding.
    expect(tekst).toContain('\\Nazwy\\pół znaku \\ud83d')
    expect(tekst).toContain('główny skaner: 12288 B')
    expect(tekst).toContain('drugi skaner:  8192 B')
    expect(tekst).toContain('Różnice: 3,')
  })

  it('inna główna nazwa przy tej samej sumie', () => {
    const w = wynik('dowiazania')
    const lista = wezly(w)
    const z = lista.findIndex((n) => n.nazwa === 'Z.bin')
    const a = lista.findIndex((n) => n.nazwa === 'a.bin')
    ;[lista[z]!.alloc, lista[a]!.alloc] = [0, lista[z]!.alloc]
    ;[lista[z]!.flags, lista[a]!.flags] = [1024, 2048]
    for (const n of lista) if (n.primary === z) n.primary = a
    const { kod, tekst } = porownaj(zapisz('glowna', zapiszRss(lista, w)), json('dowiazania'))
    expect([kod, tekst.match(/Różnice: \d+/)![0]]).toEqual([1, 'Różnice: 2'])
  })

  it('konto z inną liczbą i konto, którego brakuje', () => {
    const w = wynik('podstawowy')
    const konta = Object.entries(w.konta).filter(([id]) => id !== 'usn').map(([id, k]) => ({ id, bytes: (k.bajty ?? 0) + (id === 'mft' ? 1024 : 0), count: k.liczba }))
    const { kod, tekst } = porownaj(zapisz('konta', zapiszRss(wezly(w), w, konta)), json('podstawowy'))
    expect(kod).toBe(1)
    expect(tekst).toContain('konto „mft”')
    expect(tekst).toMatch(/konto „usn”\n\s+główny skaner: brak/)
  })

  it('najwyżej 50 różnic, potem liczba pozostałych', () => {
    const w = wynik('dowiazania')
    const lista = wezly(w)
    for (const n of lista) n.size += 1
    const { kod, tekst } = porownaj(zapisz('wiele', zapiszRss(lista, w)), json('dowiazania'))
    expect([kod, tekst.match(/główny skaner:/g)!.length]).toEqual([1, 50])
    expect(tekst).toMatch(/i jeszcze \d+ różnic/)
  })

  it('plik niezgodny z formatem', () => {
    const w = wynik('podstawowy')
    const dobry = zapiszRss(wezly(w), w)
    expect(porownaj(zapisz('uciety', dobry.subarray(0, 900)), json('podstawowy')).kod).toBe(2)
    expect(porownaj(zapisz('dluzszy', Buffer.concat([dobry, Buffer.alloc(8)])), json('podstawowy'))).toMatchObject({ kod: 1, tekst: expect.stringContaining('z nagłówka wychodzi') })
    const lista = wezly(w)
    lista[3]!.flags |= 1024
    lista[3]!.alloc = 5
    expect(porownaj(zapisz('wezly', zapiszRss(lista, w)), json('podstawowy')).tekst).toContain('dodatkowe nazwy bez głównego węzła: 1')
  })
})
