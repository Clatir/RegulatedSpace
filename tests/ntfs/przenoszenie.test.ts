/** The mover (helper/src/Files) on made-up disks that fail, fill up, change and stop; its rules and its journal. */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let dir = ''
let program = ''
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'rs-move-'))
  execFileSync('dotnet', ['build', resolve('helper/tests/move-cli/move-cli.csproj'), '-c', 'Release', '-v', 'q', '--nologo', '-o', join(dir, 'bin'), `-p:BaseIntermediateOutputPath=${join(dir, 'obj')}/`], { stdio: 'inherit' })
  program = join(dir, 'bin', 'move-cli.dll')
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const lines = (args: string[], input: string[]): string[] => execFileSync('dotnet', [program, ...args], { input: input.join('\n'), encoding: 'utf8' }).trimEnd().split('\n')

describe('moving to another disk', () => {
  it('keeps the original whole and leaves no half of a copy, whatever stops it', () => {
    const seed = Number(process.env.RS_SEED ?? 20261228)
    const r = spawnSync('dotnet', [program, 'random', String(seed), '4000'], { encoding: 'utf8' })
    expect(r.stdout + r.stderr, `ziarno ${seed}`).toMatch(/^anulowanie/)
    const seen = Object.fromEntries(r.stdout.trim().split('\n').map((l) => l.split('=') as [string, string]))
    // Every way of failing really happened, and a way without trouble ends with a copy.
    for (const what of ['nic → przeniesione', 'zabicie → zabite', 'błąd dysku → blad', 'dysk zniknął → blad', 'brak miejsca → blad', 'zmiana oryginału → zmienione', 'zmiana oryginału → przeniesione', 'zmiana i błąd dysku → blad', 'zmiana i anulowanie → anulowane', 'zabrany oryginał → zmienione', 'oryginał bez odpowiedzi → anulowane', 'uszkodzona kopia → blad', 'anulowanie → anulowane', 'anulowanie tuż przed nazwą → anulowane', 'zajęta nazwa → odmowa', 'otwarty plik → uzywane', 'obcy plik w kopii → blad', 'zmieniony plik w kopii → blad', 'ciasny dysk → odmowa', 'bez kompresji → odmowa', 'brak daty → odmowa', 'plik maszyny → odmowa',
      'anulowanie przy opornym dysku → anulowane', 'kopia otwarta przez chwilę → przeniesione', 'kopia otwarta → uzywane'])
      expect(Number(seen[what] ?? 0), what).toBeGreaterThan(50)
  })

  it('copies again only the file somebody wrote to meanwhile, and gives up on one that never rests', () => {
    const again = (when: string, times: number): string => execFileSync('dotnet', [program, 'again', when, String(times)], { encoding: 'utf8' }).trim()
    expect(again('nic', 0)).toBe('przeniesione, taka sama: tak, inne czytane razy 2, policzone od nowa 0, resztek 0')
    for (const when of ['checked', 'krótszy', 'copied', 'compared']) expect(again(when, 1), when).toBe('przeniesione, taka sama: tak, inne czytane razy 2, policzone od nowa 1, resztek 0')
    expect(again('zawsze', 1000)).toBe('zmienione z nazwą, taka sama: nie, inne czytane razy 2, policzone od nowa 3, resztek 0')
  })

  it('does the same with a server on one side or on both, and says what the server left out or did not answer', () => {
    const seed = Number(process.env.RS_SEED ?? 20261229)
    const r = spawnSync('dotnet', [program, 'server', String(seed), '4000'], { encoding: 'utf8' })
    expect(r.stdout + r.stderr, `ziarno ${seed}`).toMatch(/^atrybuty rozszerzone/)
    const seen = Object.fromEntries(r.stdout.trim().split('\n').map((l) => l.split('=') as [string, string]))
    for (const what of ['nic → przeniesione', 'zerwane → blad', 'zerwane źródło → blad', 'cisza przy nazwie → blad', 'cisza przy tworzeniu → blad', 'przerwane w ciszy → anulowane', 'zła nazwa → odmowa', 'to samo miejsce → odmowa', 'dwie wielkości liter → odmowa', 'strumienie → odmowa', 'atrybuty rozszerzone → odmowa', 'fałszywa druga nazwa → przeniesione', 'uszkodzona kopia → blad', 'zmiana oryginału → zmienione', 'zmiana oryginału → przeniesione', 'obcy plik w kopii → blad', 'zmyślone dziury → przeniesione', 'kopia tylko tutaj → odmowa', 'stara kopia oryginału → odmowa', 'za długi plik → odmowa', 'za długi plik bez zapowiedzi → blad', 'serwer zmienia numery → przeniesione', 'nowy numer na dokładnym dysku → zmienione', 'drugie nazwy', 'drugie nazwy jako osobne pliki'])
      expect(Number(seen[what] ?? 0), what).toBeGreaterThan(25)
    // A server that follows its own links: seen where its numbers are true, and never followed round and round.
    for (const what of ['w górę, prawdziwe numery → odmowa', 'w górę, zmyślone numery → odmowa', 'w górę, bez numerów → odmowa', 'gdzie indziej, prawdziwe numery → odmowa', 'gdzie indziej, zmyślone numery → przeniesione', 'nic, zmyślone numery → przeniesione', 'nic, prawdziwe numery → przeniesione', 'obok siebie, prawdziwe numery → odmowa', 'nic, zmienne numery → przeniesione', 'w górę, zmienne numery → odmowa', 'gdzie indziej, zmienne numery → odmowa'])
      expect(Number(seen[`skrót serwera, ${what}`] ?? 0), what).toBeGreaterThan(2)
  })

  // Ten folders with twenty files each on disks that take their time; what happens, happens in the reading of the hundred and eighth.
  const crew = (what: string, threads: number): string => execFileSync('dotnet', [program, 'crew', what, String(threads)], { encoding: 'utf8' }).trim()

  it('asks the disks for several things at once, and it comes out the same as with one', () => {
    // „czytane 2/1”: every original was read twice, and every copy once, from its disk.
    for (const what of ['nic', 'nazwy', 'długie']) expect(crew(what, 8), what).toBe('przeniesione, taka sama, czytane 2/1, naraz więcej')
    for (const what of ['nic', 'nazwy']) expect(crew(what, 1), what).toBe('przeniesione, taka sama, czytane 2/1, naraz 1')
  })

  it('never has two names of one file open at once: each opening keeps everybody else out', () => {
    for (const threads of [1, 2, 8, 16]) expect(crew('jeden plik', threads), String(threads)).toContain('przeniesione, taka sama, czytane 2/1')
  })

  it('stops all of them at the first trouble, leaves no piece of a copy and says which file it was', () => {
    const disk = 'blad: Kopia różni się od oryginału: dysk D: zapisał inne dane niż te, które dostał. Sprawdź ten dysk. (Cel\\f5\\p07), naraz więcej'
    expect(crew('uszkodzona', 8)).toBe(disk)
    expect(crew('błąd odczytu', 8)).toBe('blad: Dysk z oryginałem zwrócił błąd. Awaria. (Cel\\f5\\p07), naraz więcej')
    expect(crew('pełny', 8)).toBe('blad: Na dysku D: skończyło się miejsce., naraz więcej')
    expect(crew('przerwane', 8)).toBe('anulowane, naraz więcej')
    expect(crew('zniknął', 8)).toBe('blad: Dysk D: przestał odpowiadać. Awaria., została ~temp, naraz więcej')
    expect(crew('zabity', 8)).toBe('zabite, została ~temp, naraz więcej')
  })

  it('sends large files one at a time where the line or the disk is slow, and small ones still several at once', () => {
    // A wait nobody ends would be a deadlock, so it has its time.
    const together = (what: string, threads: number): string => execFileSync('dotnet', [program, 'together', what, String(threads)], { encoding: 'utf8', timeout: 60_000 }).trim()
    for (const threads of [2, 8, 16]) {
      expect(together('nic', threads), String(threads)).toMatch(/^przeniesione, taka sama, mieści się, plików naraz ([2-9]|1\d)$/)
      expect(together('przerwane', threads), String(threads)).toMatch(/^anulowane, mieści się, plików naraz ([2-9]|1\d)$/)
      expect(together('błąd odczytu', threads), String(threads)).toMatch(/^Dysk z oryginałem zwrócił błąd\. Awaria\. \(Cel\\f2\\p16d\), mieści się/)
    }
    expect(together('nic', 1)).toBe('przeniesione, taka sama, mieści się, plików naraz 1')
    const between = (sides: string): string => execFileSync('dotnet', [program, 'between', sides], { encoding: 'utf8' }).trim()
    expect(between('serwer')).toBe('wątków 8, dużych naraz 32 MB')
    for (const sides of ['ramię', 'serwer i ramię']) expect(between(sides), sides).toBe('wątków 1, dużych naraz 4 MB')
    expect(between('dwa szybkie dyski')).toBe('wątków 4, dużych naraz ile się da')
  }, 120_000)

  it('has no more on its way to a slow server than gets there in about a second', () => {
    // A server with much left to write is taken for a silent one after „Przerwij”, and a part of the copy stays there.
    const [, same, most] = /^(.+), naraz KB: (\d+)$/.exec(execFileSync('dotnet', [program, 'line', '16', '4000'], { encoding: 'utf8' }).trim()) ?? []
    expect(same).toBe('taka sama')
    expect(Number(most)).toBeGreaterThan(900)
    expect(Number(most)).toBeLessThan(5000)
  }, 60_000)

  it('copies a file again that somebody wrote to while it was one of many on their way', () => {
    expect(crew('zmieniony', 8)).toMatch(/^przeniesione, taka sama, czytane 2 2\.67\d*\/1, naraz więcej$/)
  })

  it('names the first of two open files, whoever comes to them first', () => {
    for (const threads of [1, 2, 8, 16]) expect(crew('dwa otwarte', threads), String(threads)).toMatch(/\(Cel\\f3\\p19\), naraz/)
  })

  it('comes through the same troubles with four threads', () => {
    for (const kind of ['random', 'server']) {
      const r = spawnSync('dotnet', [program, kind, '20270101', '3000', '4'], { encoding: 'utf8' })
      expect(r.stdout + r.stderr, kind).toMatch(kind === 'random' ? /^anulowanie/ : /^atrybuty rozszerzone/)
    }
  }, 60_000)

  it('finds out how many threads a disk is worth', () => {
    const pace = (disk: string, start: number): string => execFileSync('dotnet', [program, 'pace', disk, String(start), '16'], { encoding: 'utf8' }).trim()
    for (const start of [1, 4]) {
      // One arm: whoever sends it to and fro only loses time. Started with more, it is back to one within seconds.
      expect(pace('talerzowy', start)).toMatch(/najczęściej 1, z najlepszego wyniku 9[789]%/)
      expect(pace('chmura', start)).toMatch(/najczęściej [24], z najlepszego wyniku (9[789]|100)%/)
      expect(pace('szybki', start)).toMatch(/najczęściej 8, z najlepszego wyniku 9[789]%/)
      expect(pace('serwer', start)).toMatch(/najczęściej 16, z najlepszego wyniku 9[6789]%/)
      expect(pace('zatyka się', start)).toMatch(/najczęściej 4, z najlepszego wyniku 9[789]%/)
    }
    // Large files among the others go alone, so a trial of more threads tells nothing: it must not last until it does.
    expect(pace('talerzowy z dużymi', 1)).toMatch(/najczęściej 1, z najlepszego wyniku 9[789]%/)
  })

  it('finds every stream of a file, also where a server cuts a list that does not fit and says nothing', () => {
    const streams = (of: string, how: string, count: number): string => execFileSync('dotnet', [program, 'streams', of, how, String(count)], { encoding: 'utf8' }).trim()
    expect(streams('dysk', 'mówi', 0)).toBe('0 z 0, lista 40 bajtów, ostatni „” ma 0')
    for (const [of, how] of [['dysk', 'mówi'], ['serwer', 'mówi'], ['serwer', 'urywa']] as const)
      expect(streams(of, how, 40), `${of} ${how}`).toBe('40 z 40, lista 2600 bajtów, ostatni „strumień 040” ma 400')
    // A disk of this computer says so at any length.
    expect(streams('dysk', 'mówi', 1000)).toContain('1000 z 1000')
  })

  const net = (texts: string[]): string[] => lines(['net'], texts)

  it('takes nothing a server keeps for itself, and from a disk with Windows nothing of Windows', () => {
    expect(net(['S Filmy\\film.mkv', 'S Windows\\kopia', 'W Users\\Test\\Filmy', 'W Zdjęcia', 'T ', 'T Kopie'])).toEqual(Array(6).fill('ok'))
    for (const [line, why] of [
      ['S ', 'cały dysk sieciowy'], ['S #recycle\\x', 'serwer prowadzi sam'], ['S Filmy\\@eaDir', 'serwer prowadzi sam'], ['S a\\.snapshot\\b', 'serwer prowadzi sam'], ['S $RegulatedSpace.Quarantine\\x', 'systemowy'],
      ['S konta\\$RECYCLE.BIN\\x', 'serwer prowadzi sam'], ['S konta\\System Volume Information', 'serwer prowadzi sam'], ['S konta\\.Trash-1000\\x', 'serwer prowadzi sam'], ['K N:\\foto\\$RegulatedSpace.Quarantine.siec\\0\\item', 'kwarantanna'], ['W Windows\\Temp', 'Windowsa'], ['W BOOTNXT', 'Windowsa'], ['W Users', 'konta Windowsa'], ['W Users\\Test', 'konta Windowsa'],
      ['W Users\\Test\\AppData\\Local', 'dane programów'], ['T #recycle', 'Wybierz inne miejsce docelowe.'], ['T Program Files\\x', 'Wybierz inne miejsce docelowe.']
    ] as const) expect(net([line])[0], line).toContain(why)
  })

  it('knows the folders of this account that lie on a server, under every letter', () => {
    expect(net(['K N:\\filmy', 'K \\\\serwer\\inne\\Dokumenty', 'K N:\\Niedbały'])).toEqual(['ok', 'ok', 'ok'])
    for (const [line, why] of [['K N:\\Dokumenty', 'Windows i programy oczekują'], ['K \\\\SERWER\\dane\\dokumenty', 'Windows i programy oczekują'], ['K N:\\Chmura\\x', 'synchronizowany'], ['K N:\\Gry\\Tetris\\zapis', '„Tetris”']] as const) expect(net([line])[0], line).toContain(why)
  })

  it('looks for no path that means something else to Windows', () => {
    expect(net(['P ', 'P a\\b c\\d.txt'])).toEqual(['ok', 'ok'])
    for (const p of ['a:b', 'a\\\\b', 'a\\..\\b', 'a.\\b', 'a \\b', 'a*', 'a/b']) expect(net([`P ${p}`])[0], p).not.toBe('ok')
  })

  it('says why the trial did not work, and not that the server cannot do it', () => {
    const [right, busy, locked, other, mute] = net(['R 5|Odmowa dostępu.', 'R 32|Proces nie może uzyskać dostępu do pliku.', 'R 33|Plik zablokowany.', 'R 58|Określony serwer nie może wykonać żądanej operacji.', 'R 58|']) as [string, string, string, string, string]
    expect(right).toContain('nie pozwala Twojemu kontu')
    // Somebody has something open there for a moment: another place is not the only way out.
    for (const t of [busy, locked]) expect(t).toMatch(/otwarte w innym programie.*Spróbuj jeszcze raz/)
    expect(other).toContain('Odpowiedź serwera: Określony serwer nie może wykonać żądanej operacji. Wybierz')
    expect(mute).not.toContain('Odpowiedź')
    for (const t of [busy, other, mute]) expect(t).not.toMatch(/nie pozwala|nie umie/)
    expect(net(['B 123|Nazwa jest niepoprawna.', 'B 5|Odmowa dostępu.'])).toEqual(['Serwer nie przyjmuje takiej nazwy: „CON”.', 'Serwer nie przyjmuje takiej nazwy: „CON”. Odpowiedź serwera: Odmowa dostępu.'])
  })

  it('calls a server gone for the same answers of Windows in the moving and in the quarantine', () => {
    // The way is broken, the waiting was given up, the open file was lost with the connection.
    const gone = [6, 51, 53, 54, 55, 58, 59, 64, 67, 70, 71, 121, 170, 240, 995, 1167, 1201, 1203, 1222, 1225, 1231, 1232, 1233, 1236, 1237, 1265, 1326, 1460, 2250, 2404]
    expect(net([`G ${gone.join(' ')}`])).toEqual([gone.map((n) => `${n}++`).join(' ')])
    // A refusal is an answer, and a bad disk of this computer is no server.
    expect(net(['G 2 5 32 87 112 145 183', 'G 23 1117 1393'])).toEqual(['2-- 5-- 32-- 87-- 112-- 145-- 183--', '23-+ 1117-+ 1393-+'])
  })

  it('a scan does not take a folder on another server, which refuses this account, for the end of the disk', () => {
    expect(net(['Y 5 1326 2 32 53 64 1460 50 1392'])).toEqual(['5:denied 1326:denied 2:changed 32:busy 53:offline 64:offline 1460:offline 50:damaged 1392:damaged'])
  })

  it('takes two ways for one place only when what it wrote there is seen from both', () => {
    // Folders as number/date from the root down; `f:t` = seen from that one of the first way below that one of the second.
    expect(net(['D 5/1,7/1|5/1,7/1,8/1|1:1'])[0]).toContain('do samej siebie')
    expect(net(['D 5/1,7/1|5/1,9/1|0:0', 'D 6/1,5/1,7/1|5/1,9/1|1:0']).every((l) => l.includes('ten sam dysk'))).toBe(true)
    // Two computers from one copy of a disk have the same numbers and dates.
    expect(net(['D 5/1,7/1|5/1,7/1|9:9'])).toEqual(['ok'])
    // A server without numbers leaves every pair possible, and a file holds nothing.
    expect(net(['D 0/1,0/1|5/1,9/1|1:1'])[0]).toContain('do samej siebie')
    expect(net(['D 5/1,7/1f|6/1,7/1|1:1'])).toEqual(['ok'])
  })

  it('takes a letter for a folder of a share as that share, and letters nobody knows as different disks', () => {
    expect(net(['U N:\\a|M:\\b', 'U N:\\a|\\\\serwer\\DANE\\b', 'U N:\\a|I:\\b', 'U X:\\a|Y:\\b', 'U X:\\a|X:\\b'])).toEqual(['jeden', 'jeden', 'dwa', 'dwa', 'jeden'])
  })

  it('copies only to a server Windows talks with, and only from one that is there now', () => {
    expect(net(['Z mówi smb cel', 'Z mówi smb', 'Z mówi'])).toEqual(['ok', 'ok', 'ok'])
    expect(net(['Z mówi smb offline cel', 'Z mówi smb offline', 'Z mówi offline'])).toEqual(Array(3).fill('Windows pracuje na kopii.'))
    expect(net(['Z mówi cel', 'Z cel']).every((l) => l.includes('Wybierz inne miejsce docelowe.'))).toBe(true)
    expect(net(['Z '])[0]).toContain('Windows nie wie')
  })

  it('says before the start what the server will not keep, each thing once', () => {
    const said = (what: string): string[] => net([`N ${what}`])[0]!.split(' | ')
    expect(said('nic')).toEqual([expect.stringContaining('decyduje serwer')])
    const all = said('strumienie utworzenie otwarcie ukryty spakowany miejsce jeden')
    for (const part of ['ten sam dysk serwera', 'pobrane z internetu', 'daty utworzenia i ostatniego otwarcia', '„ukryty”', 'więcej miejsca', 'ile ma wolnego miejsca']) expect(all.some((n) => n.includes(part)), part).toBe(true)
    // The window shows them as a list keyed by the sentence itself.
    expect(new Set(all).size).toBe(all.length)
    expect(said('daty')[1]).toContain('zaokrągla')
    // Of a folder there is more to lose; each thing is said only when it can happen.
    expect(said('folder')).toEqual([expect.stringContaining('decyduje serwer')])
    const folder = said('folder ukryty-folder nazwy dziury litery fat')
    for (const part of ['oznaczeń folderów: „ukryty”', 'kilka nazw', 'pustych miejsc', 'wielkie i małe litery', 'od 4 GB']) expect(folder.some((n) => n.includes(part)), part).toBe(true)
    expect(said('folder ukryty ukryty-folder').filter((n) => n.includes('oznaczeń'))).toEqual([expect.stringContaining('plików i folderów: „ukryty”')])
    expect(said('ukryty-folder nazwy dziury litery fat')).toHaveLength(1)
    expect(said('rzadki dziury')[1]).toContain('pustych miejsc')
    // As FAT32: the day of the last opening alone, the rest to two seconds.
    expect(said('daty otwarcie').filter((n) => n.includes('dat'))).toEqual([expect.stringContaining('ostatniego otwarcia'), expect.stringContaining('zaokrągla')])
  })

  const rules = (kind: string, texts: string[]): string[] => lines(['rules'], texts.map((t) => `${kind} ${t}`))

  it('takes only the user’s own files', () => {
    const mine = ['C:\\Users\\Test\\Desktop\\film.mkv', 'C:\\Users\\Test\\Nagrania', 'E:\\Zdjęcia', 'E:\\Moje\\Dokumenty\\umowa.pdf', 'E:\\Gry', 'C:\\Users\\Public\\Videos\\x.mp4', 'C:\\WindowsStare', 'E:\\Serwer kopia', 'E:\\Narzedzia\\inne.txt']
    // „E:\Gry” holds an installed program, so it is the one of them that stays.
    expect(rules('S', mine)).toEqual(mine.map((p) => (p === 'E:\\Gry' ? expect.stringContaining('„Tetris”') : 'ok')))
    const others: [string, string][] = [
      ['C:\\Windows', 'folder Windowsa'], ['c:\\windows\\Temp\\x', 'folder Windowsa'], ['C:\\Program Files\\Cos', 'zainstalowanych programów'], ['C:\\Program Files (x86)', 'zainstalowanych programów'],
      ['C:\\ProgramData\\Cos', 'wspólne dla całego komputera'], ['C:\\Users', 'cały folder konta'], ['C:\\Users\\Test', 'cały folder konta'], ['C:\\Users\\Obcy\\a.txt', 'innego konta'],
      ['C:\\Users\\Test\\AppData\\Local\\Gra\\zapis', 'dane programów'], ['C:\\Users\\Test\\AppData', 'dane programów'], ['C:\\Users\\Test\\NTUSER.DAT', 'nie zalogujesz'], ['C:\\Users\\Test\\Desktop', 'Windows i programy oczekują'],
      ['E:\\Moje', 'Windows i programy oczekują'], ['C:\\Users\\Test\\OneDrive\\plik', 'synchronizowany'], ['C:\\Users\\Test\\OneDrive', 'synchronizowany'], ['E:\\Gry\\Tetris\\dane', '„Tetris”'],
      ['E:\\Serwer\\bin', '„Serwer”'], ['E:\\Serwer', '„Serwer”'], ['E:\\Narzedzia', 'edytor.exe'], ['E:\\$RECYCLE.BIN\\x', 'systemowy'],
      ['E:\\foto\\$RegulatedSpace.Quarantine.siec\\0\\item', 'kwarantanna'], ['E:\\Mój dysk\\film.mkv', 'synchronizowany'], ['C:\\Users\\Test\\my drive', 'synchronizowany']
    ]
    const said = rules('S', others.map(([p]) => p))
    others.forEach(([p, why], i) => expect(said[i], p).toContain(why))
  })

  it('puts nothing into the places of Windows, programs and clouds', () => {
    expect(rules('T', ['D:\\', 'D:\\Archiwum', 'C:\\Users\\Test\\Desktop', 'C:\\Users\\Test'])).toEqual(['ok', 'ok', 'ok', 'ok'])
    for (const p of ['C:\\Windows', 'C:\\Program Files\\Cos', 'C:\\ProgramData', 'C:\\Users\\Obcy', 'C:\\Users\\Test\\AppData\\Local', 'C:\\Users\\Test\\OneDrive\\Zdjęcia', 'E:\\foto\\$RegulatedSpace.Quarantine.siec']) expect(rules('T', [p])[0], p).toContain('Wybierz inne miejsce docelowe.')
  })

  it('knows a repository, code, a cloud, a link and names nobody can open', () => {
    expect(rules('I', ['zwykły plik.txt', 'CON', 'koniec.', '👨 zdjęcia'])).toEqual(['ok', 'ok', 'ok', 'ok'])
    for (const [n, why] of [['.git', 'repozytorium'], ['.SVN', 'repozytorium'], ['node_modules', 'z kodem'], ['$RegulatedSpace.Quarantine.siec', 'kwarantanna'], ['.dropbox', 'synchronizowany'], ['a\\b', 'nie umie otworzyć'], ['POŁOWA', 'nie umie otworzyć']] as const) expect(rules('I', [n])[0], n).toContain(why)
    expect(rules('K', ['20 0', '2820 0', '10 0'])).toEqual(['ok', 'ok', 'ok'])
    for (const [k, why] of [['400420 9000601a', 'z chmury'], ['420 9000001a', 'z chmury'], ['80020 0', 'z chmury'], ['1020 0', 'z chmury'], ['410 a0000003', 'dowiązanie'], ['420 a000000c', 'dowiązanie'], ['420 80000017', 'szczególnego rodzaju'], ['4020 0', 'zaszyfrowane']] as const)
      expect(rules('K', [k])[0], k).toContain(why)
    expect(rules('N', ['Film.mkv', 'kon.txt', 'COM10'])).toEqual(['ok', 'ok', 'ok'])
    for (const n of ['nul.txt', 'COM1', 'a:b', 'kropka.', 'spacja ', 'x'.repeat(256)]) expect(rules('N', [n])[0], n).not.toBe('ok')
  })

  it('tells a folder of code by what lies in it; a name of a folder ends with „\\”', () => {
    expect(rules('P', ['kod.js|zdjęcia\\', 'node_modules|x', 'HEAD|objects\\', ''])).toEqual(['ok', 'ok', 'ok', 'ok'])
    for (const n of ['.git\\|x', 'a|.git', '.HG\\', 'HEAD|refs\\|objects\\|config']) expect(rules('P', [n])[0], n).toContain('repozytorium kodu')
    for (const n of ['node_modules\\|package.json', '.venv\\', 'a.py|__pycache__\\']) expect(rules('P', [n])[0], n).toContain('z kodem')
  })

  it('leaves the files of a virtual machine to the program that runs it', () => {
    for (const n of ['ext4.vhdx', 'Dysk.VHD', 'stan.avhdx', 'pamiec.vmem', 'stan.vmrs', 'dysk.vdi', 'dysk.vmdk', 'dysk.qcow2']) expect(rules('F', [n])[0], n).toContain('maszyny wirtualnej')
    expect(rules('F', ['film.mkv', 'vhdx', 'vhdx.txt', 'obraz.iso'])).toEqual(['ok', 'ok', 'ok', 'ok'])
  })

  it('says when a place looks as if a cloud kept it in step, and only then', () => {
    for (const p of ['D:\\Mój dysk\\film.mkv', 'C:\\Users\\Test\\My Drive\\a', 'E:\\Kopie\\google drive\\x', 'E:\\Dysk Google', 'D:\\Chmury\\Dropbox\\x', 'D:\\OneDrive - Firma\\x']) expect(rules('C', [p])[0], p).toContain('wygląda na synchronizowane')
    expect(rules('C', ['D:\\Filmy\\film.mkv', 'D:\\Mój dysk 2\\x', 'D:\\Dropboxy'])).toEqual(['ok', 'ok', 'ok'])
  })

  it('says when other accounts will be able to read what they could not', () => {
    const [me, system, admins, users, everyone, other] = ['S-1-5-21-1-2-3-1001', 'S-1-5-18', 'S-1-5-32-544', 'S-1-5-32-545', 'S-1-1-0', 'S-1-5-21-1-2-3-1002']
    const mine = `${me} ${system} ${admins}`
    expect(rules('R', [`${mine}|${mine}`, `${mine}|${system}`, `${users}|${mine} S-1-5-11 ${users}`, `${everyone}|${users}`, `${mine} ${other}|${other}`, `${mine}|S-1-3-0 S-1-15-2-1`, `${mine}|`])).toEqual(Array(7).fill('ok'))
    for (const r of [`${mine}|${mine} ${users}`, `${mine}|${everyone}`, `${mine}|S-1-5-11`, `${mine}|${other}`]) expect(rules('R', [r])[0], r).toBe('Na nowym miejscu te pliki będą mogły otworzyć także inne konta tego komputera.')
    for (const r of [`?|${mine}`, `${mine}|?`]) expect(rules('R', [r])[0], r).toContain('Nie wiadomo')
  })

  it('remembers its copies over a restart and a torn line', () => {
    const file = join(dir, 'move.json')
    const did = lines(['journal', file], ['list', 'begin a', 'list', 'created a -123456789012345678', 'begin b', 'list', 'gone a', 'list', 'created b 7', 'tear 4', 'list', 'begin c', 'list', 'write {"move":"zly","folder":"C:\\\\"}', 'list', 'gone b', 'gone c', 'list'])
    expect(did.map((l) => l.split('|')[0])).toEqual(['', 'a:0:13', 'a:-123456789012345678:13 b:0:13', 'b:0:13', 'b:0:13', 'b:0:13 c:0:13', 'b:0:13 c:0:13', ''])
    expect(did.at(-1)).toBe('|0')
    // Where the original was, so that the window can say where to look for it.
    expect(lines(['journal', file], ['begin a C:\\Filmy', 'created a 5', 'list'])[0]).toMatch(/^a:5:13:C:\\Filmy\|/)
  })
})
