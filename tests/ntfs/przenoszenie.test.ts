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
    for (const what of ['nic → przeniesione', 'zabicie → zabite', 'błąd dysku → blad', 'dysk zniknął → blad', 'brak miejsca → blad', 'zmiana oryginału → zmienione', 'zabrany oryginał → zmienione', 'oryginał bez odpowiedzi → anulowane', 'uszkodzona kopia → blad', 'anulowanie → anulowane', 'zajęta nazwa → odmowa', 'otwarty plik → uzywane', 'obcy plik w kopii → blad', 'zmieniony plik w kopii → blad', 'ciasny dysk → odmowa', 'bez kompresji → odmowa', 'brak daty → odmowa', 'plik maszyny → odmowa',
      'anulowanie przy opornym dysku → anulowane', 'kopia otwarta przez chwilę → przeniesione', 'kopia otwarta → uzywane'])
      expect(Number(seen[what] ?? 0), what).toBeGreaterThan(50)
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
