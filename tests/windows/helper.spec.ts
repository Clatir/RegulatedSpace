/**
 * The helper on real Windows (docs/kontrakty.md 3): installed, attacked and removed. Every line it gets here could come from
 * a foreign program on the user's account. The tests follow one another on one installation and run in this order; after a
 * failure the rest goes on with a new one (`ready`).
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, watch, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import {
  Agent, PLACE, Pipe, REAL, ROOT, SHARED, TEST, agentAs, aside, exe, makeAccount, prepare, ps, psAs, run, sddl, service, sleep, startService, stopService, untilState, versionOf,
  type Account, type Line, type Ran
} from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

let owner: Account
let stranger: Account
/** The account that runs the tests: an administrator, signed in to this session. */
let me: string
const NEXT = '9.9.9'

const setup = (build: string, ...args: string[]): Ran => run(exe(build, 'rs-setup'), args)
const install = (build = 'helper-test'): Ran => setup(build, 'install', '--test-root', PLACE, '--test-owner', owner.sid)
/** The installed helper of this version, running. */
async function ready(build = 'helper-test'): Promise<void> {
  const file = `${TEST.programs}\\rs-service.exe`
  if (!service(TEST).exists || !existsSync(file) || versionOf(file) !== versionOf(exe(build, 'rs-service'))) {
    const r = install(build)
    if (r.code !== 0) throw new Error(`instalacja ${build}: ${r.code} ${r.out}`)
  }
  await startService(TEST)
}
const wide = (path: string): string => psAs(owner, `[IO.File]::WriteAllText('${path}', 'x'); Say 'zapisane'`)

test.beforeAll(() => {
  prepare()
  owner = makeAccount('rs-wlasciciel')
  stranger = makeAccount('rs-obcy')
  me = ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value')
  for (const [build, names] of [['helper-test', TEST], ['helper', REAL]] as const) if (service(names).exists) setup(build, 'remove')
})

test.afterAll(() => {
  setup('helper-test', 'remove')
  setup('helper', 'remove')
  ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER -ErrorAction SilentlyContinue`)
})

/** Not what the service has open so that nobody puts another folder in this place. */
const lasting = (name: string): boolean => !name.startsWith('uzywany-')

test('bez uprawnień administratora rs-setup i rs-admin odmawiają i nic nie zmieniają', () => {
  const plain = psAs(owner, `foreach ($n in 'rs-setup','rs-admin') { try { [Diagnostics.Process]::Start((New-Object Diagnostics.ProcessStartInfo("${ROOT}\\programy\\helper-test\\$n.exe") -Property @{UseShellExecute=$false})) | Out-Null; Say "$n uruchomiony" } catch { Say "$n $($_.Exception.GetBaseException().NativeErrorCode)" } }`)
  // 740: Windows itself wants the consent for them (the manifest).
  expect(plain.split('\n')).toEqual(['rs-setup 740', 'rs-admin 740'])
  const around = psAs(owner, `
    $env:__COMPAT_LAYER = 'RunAsInvoker'
    foreach ($x in @('rs-setup','install'),@('rs-setup','remove'),@('rs-admin','run --ticket 00000000000000000000000000000000 --summary x')) {
      $i = New-Object Diagnostics.ProcessStartInfo("${ROOT}\\programy\\helper-test\\$($x[0]).exe", $x[1]) -Property @{UseShellExecute=$false; RedirectStandardOutput=$true}
      $p = [Diagnostics.Process]::Start($i); $o = $p.StandardOutput.ReadToEnd(); $p.WaitForExit(); Say "$($p.ExitCode) $o".Trim()
    }`)
  expect(around.split('\n')).toHaveLength(3)
  for (const l of around.split('\n')) expect(l).toMatch(/^10( |$)/)
  expect(service(TEST).exists).toBe(false)
  expect(existsSync(TEST.programs)).toBe(false)
  expect(existsSync(TEST.data)).toBe(false)
})

test('rs-setup przyjmuje tylko swoje polecenia', () => {
  for (const args of [[], ['format'], ['install', '--test-root'], ['install', '--exec', 'x'], ['remove', 'x']]) expect(setup('helper-test', ...args).code, args.join(' ')).toBe(11)
  expect(setup('helper-test', 'install', '--test-root', 'C:\\', '--test-owner', owner.sid).code).toBe(22)
  expect(setup('helper-test', 'install', '--test-root', 'C:\\Windows\\Temp', '--test-owner', owner.sid).code).toBe(22)
  // The program itself knows no place of a test.
  expect(setup('helper', 'install', '--test-root', PLACE).code).toBe(11)
  expect(service(TEST).exists).toBe(false)
})

test('instalacja nie używa folderu, który ktoś założył w ProgramData wcześniej', () => {
  expect(psAs(owner, `New-Item -ItemType Directory '${TEST.data}\\scans' -Force | Out-Null; [IO.File]::WriteAllText('${TEST.data}\\config.json', '{"owner":"${stranger.sid}"}'); icacls '${TEST.data}' /grant '*S-1-1-0:(OI)(CI)F' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  const r = install()
  expect(r.code, r.out).toBe(0)
  const old = aside(TEST)
  expect(old).toHaveLength(1)
  expect(readFileSync(`${old[0]}\\config.json`, 'utf8')).toContain(stranger.sid)
  expect(JSON.parse(readFileSync(`${TEST.data}\\config.json`, 'utf8'))).toEqual({ owner: owner.sid, testRoot: PLACE })
  ps(`Remove-Item -Recurse -Force '${old[0]}'`)
})

test('foldery pomocnika: właściciel, prawa i brak zapisu ze zwykłego konta', async () => {
  await ready()
  const full = '(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)'
  for (const [d, rest] of [[TEST.data, ''], [TEST.programs, '(A;OICI;0x1200a9;;;BU)'], [`${TEST.data}\\scans`, `(A;OICI;0x1200a9;;;${owner.sid})`], ...['tickets', 'journal', 'journal\\changes', 'seals', 'log'].map((s) => [`${TEST.data}\\${s}`, ''])] as [string, string][]) {
    const s = sddl(d)
    expect(s.slice(0, 4), d).toBe('O:BA')
    // Protected: nothing comes from the folder above.
    expect(s.slice(s.indexOf('D:')), d).toMatch(/^D:P(AI)?\(/)
    expect(s.slice(s.indexOf('(')), d).toBe(full + rest)
  }
  for (const d of [TEST.programs, TEST.data, ...['scans', 'tickets', 'journal', 'seals', 'log'].map((s) => `${TEST.data}\\${s}`)]) expect(wide(`${d}\\x.dll`), d).toMatch(/BŁĄD UnauthorizedAccess/)
  expect(wide(`${TEST.programs}\\rs-service.exe`)).toMatch(/BŁĄD/)
  expect(psAs(owner, `Get-ChildItem '${TEST.data}\\tickets' | Out-Null; Say 'widać'`)).toMatch(/BŁĄD/)
  expect(psAs(owner, `Rename-Item '${TEST.data}' 'inny'; Say 'zmienione'`)).toMatch(/BŁĄD/)
  expect(psAs(stranger, `Get-ChildItem '${TEST.data}\\scans' | Out-Null; Say 'widać'`)).toMatch(/BŁĄD/)
})

test('usługa: ścieżka w cudzysłowie, start na żądanie, prawa tylko dla właściciela', async () => {
  await ready()
  const c = run('sc.exe', ['qc', TEST.service]).out
  expect(c).toContain(`"${TEST.programs}\\rs-service.exe"`)
  expect(c).toMatch(/START_TYPE\s*: 3/)
  expect(c).toMatch(/SERVICE_START_NAME\s*: LocalSystem/)
  // Without the part about auditing (S:), which names everyone.
  const rights = run('sc.exe', ['sdshow', TEST.service]).out.trim().split('S:(')[0]!
  expect(rights).toContain(`(A;;CCLCRPRC;;;${owner.sid})`)
  expect(rights).not.toMatch(/;;;(AU|IU|WD|BU|SU)\)/)
  expect(psAs(owner, `sc.exe config ${TEST.service} binPath= C:\\x.exe | Out-Null; Say $LASTEXITCODE`)).toBe('5')
  expect(psAs(owner, `sc.exe delete ${TEST.service} | Out-Null; Say $LASTEXITCODE`)).toBe('5')
  expect(run('sc.exe', ['qc', TEST.service]).out).toBe(c)
  const privileges = run('sc.exe', ['qprivs', TEST.service]).out
  expect(privileges.match(/Se\w+Privilege/g)?.sort()).toEqual(['SeBackupPrivilege', 'SeChangeNotifyPrivilege', 'SeImpersonatePrivilege', 'SeRestorePrivilege'])
})

test('zwykłe konto właściciela: agent uruchamia usługę, skanuje dysk i oddaje wynik', async () => {
  await ready()
  await stopService(TEST)
  const { answers, lines } = agentAs(owner, 'helper-test', [
    { send: { cmd: 'init' } },
    { send: { cmd: 'volumes' } },
    { send: { cmd: 'helper.status' } },
    { send: { cmd: 'svc', call: { cmd: 'hello' } } },
    { send: { cmd: 'svc', call: { cmd: 'scan.start', letter: 'C' } }, wait: 'scan.done' },
    { send: { cmd: 'svc', call: { cmd: 'scan.release', scanId: '$scanId' } } },
    { send: { cmd: 'svc', call: { cmd: 'scan.release', scanId: '$scanId' } } },
    { send: { cmd: 'svc', call: { cmd: 'usun', path: 'C:\\Users\\Test' } } },
    { send: { cmd: 'walk.start', path: 'C:\\', out: 'x', scanId: 's' } },
    { send: { cmd: 'format' } }
  ])
  const [init, volumes, status, hello, started, released, again, unknown, walk, strange] = answers
  expect(init).toMatchObject({ ok: true })
  const c = (volumes!.volumes as Line[]).find((v) => v.letter === 'C')
  expect(c).toMatchObject({ path: 'C:\\', fs: 'NTFS', kind: 'internal', system: true, method: 'mft', clusterBytes: 4096 })
  expect(Number(c!.usedBytes) + Number(c!.freeBytes)).toBe(c!.totalBytes)
  expect(status).toMatchObject({ ok: true, state: 'ready', detail: null })
  expect(status!.installed).toBe(status!.bundled)
  expect(hello).toMatchObject({ ok: true, test: true, version: status!.installed })
  expect(started).toMatchObject({ ok: true })
  const done = lines.find((l) => l.type === 'scan.done')!
  expect(done).toMatchObject({ scanId: started!.scanId, file: `${TEST.data}\\scans\\${started!.scanId}.rss` })
  // The account cannot list the folder above, but it can read its own result.
  expect(done.bytes).toBeGreaterThan(1000)
  expect(lines.some((l) => l.type === 'scan.progress' && l.scanId === started!.scanId)).toBe(true)
  expect(released).toMatchObject({ ok: true })
  expect(existsSync(String(done.file))).toBe(false)
  expect(again).toMatchObject({ ok: false, code: 'brak' })
  expect(unknown).toMatchObject({ ok: false, code: 'nieznane' })
  expect(walk).toMatchObject({ ok: false, code: 'argument' })
  expect(strange).toMatchObject({ ok: false, code: 'nieznane' })
})

test('usługa kończy się sama, gdy nikt nie jest połączony', async () => {
  await ready()
  const pipe = await Pipe.open(TEST)
  await sleep(9000)
  expect(service(TEST).state).toBe(4)
  pipe.close()
  expect(await untilState(TEST, 1, 20_000)).toMatchObject({ state: 1, win32: 0 })
})

test('inne konto nie uruchomi usługi ani się z nią nie połączy', async () => {
  await ready()
  await stopService(TEST)
  const steps = [{ send: { cmd: 'helper.status' } }, { send: { cmd: 'svc', call: { cmd: 'hello' } } }]
  const stopped = agentAs(stranger, 'helper-test', steps).answers
  expect(stopped[0]).toMatchObject({ ok: true, state: 'error' })
  expect(stopped[0]!.detail).toContain('inne konto')
  expect(stopped[1]).toMatchObject({ ok: false, code: 'odmowa' })
  expect(service(TEST).state).toBe(1)
  // Somebody holds it, so that it does not end by itself before the accounts have tried.
  await ready()
  const holder = await Pipe.open(TEST)
  const open = `$p = New-Object IO.Pipes.NamedPipeClientStream('.', '${TEST.pipe}', [IO.Pipes.PipeAccessRights]'ReadData, WriteData, ReadAttributes, WriteAttributes, ReadPermissions, Synchronize', 'Asynchronous', 'None', 'None'); $p.Connect(3000); Say 'połączone'`
  expect(psAs(stranger, open)).toMatch(/BŁĄD UnauthorizedAccess/)
  expect(psAs(owner, open)).toBe('połączone')
  holder.close()
})

test('nikt nie dołoży drugiej instancji potoku', async () => {
  await ready()
  const pipe = await Pipe.open(TEST)
  const second = `$s = New-Object IO.Pipes.NamedPipeServerStream('${TEST.pipe}', 'InOut', 254); Say 'utworzony'`
  expect(psAs(owner, second)).toMatch(/BŁĄD/)
  expect(psAs(stranger, second)).toMatch(/BŁĄD/)
  expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  pipe.close()
})

test('śmieci w potoku: odmowa, a usługa działa dalej', async () => {
  await ready()
  const before = service(TEST).pid
  const pipe = await Pipe.open(TEST)
  const bad = async (raw: string | Buffer): Promise<Line> => {
    const from = pipe.lines.length
    pipe.raw(raw)
    return pipe.until((l) => pipe.lines.indexOf(l) >= from)
  }
  expect(await bad('nie json\n')).toMatchObject({ re: 0, ok: false, code: 'argument' })
  expect(await bad('[]\n')).toMatchObject({ code: 'argument' })
  expect(await bad(`${'['.repeat(500_000)}\n`)).toMatchObject({ code: 'argument' })
  expect(await bad(`{"id":5,"cmd":"hello","a":${'{"a":'.repeat(100_000)}\n`)).toMatchObject({ code: 'argument' })
  expect(await bad(Buffer.from([0x7b, 0xff, 0xfe, 0x7d, 0x0a]))).toMatchObject({ code: 'argument' })
  expect(await bad('{"id":5}\n')).toMatchObject({ re: 5, code: 'nieznane' })
  expect(await bad('{"id":6,"cmd":["hello"]}\n')).toMatchObject({ re: 6, code: 'nieznane' })
  expect(await bad('{"id":7,"id":8,"cmd":"hello"}\n')).toMatchObject({ code: 'argument' })
  for (const cmd of ['Hello', 'hello ', 'run', 'svc', 'admin.run', 'scan.start\0']) expect(await pipe.ask(cmd), cmd).toMatchObject({ ok: false, code: 'nieznane' })
  expect(await pipe.ask('hello')).toMatchObject({ ok: true, pid: before })
  pipe.close()
})

test('linia dłuższa niż 1 MB zamyka tylko to połączenie', async () => {
  await ready()
  const good = await Pipe.open(TEST)
  const long = await Pipe.open(TEST)
  long.raw(`{"id":1,"cmd":"hello","x":"${'a'.repeat(1024 * 1024)}"}\n`)
  expect(await long.gone()).toBe(true)
  expect(long.lines.filter((l) => l.ok)).toEqual([])
  const edge = `{"id":77,"cmd":"hello","x":"`
  good.raw(`${edge}${'a'.repeat(1024 * 1024 - edge.length - 2)}"}\n`)
  expect(await good.until((l) => l.re === 77)).toMatchObject({ ok: true })
  good.close()
})

test('milczący, urwany i nieczytający klient nie wstrzymuje innych', async () => {
  await ready()
  const silent = await Pipe.open(TEST)
  const half = await Pipe.open(TEST)
  half.raw('{"id":1,"cmd":"he')
  const deaf = await Pipe.open(TEST)
  deaf.socket.pause()
  for (let i = 0; i < 4000; i++) deaf.raw(`{"id":${i},"cmd":"hello"}\n`)
  const good = await Pipe.open(TEST)
  for (let i = 0; i < 20; i++) expect(await good.ask('hello', {}, 2000)).toMatchObject({ ok: true })
  // More clients than places: the newest always gets in, one of the silent ones goes.
  const crowd: Pipe[] = []
  for (let i = 0; i < 12; i++) {
    crowd.push(await Pipe.open(TEST))
    expect(await crowd[i]!.ask('hello', {}, 5000)).toMatchObject({ ok: true })
  }
  expect(await silent.gone()).toBe(true)
  for (const p of [silent, half, deaf, good, ...crowd]) p.close()
})

test('scan.start przyjmuje tylko literę wewnętrznego dysku NTFS', async () => {
  await ready()
  const pipe = await Pipe.open(TEST)
  for (const letter of ['c', 'C:', 'C:\\', '', '..', '\\\\.\\PhysicalDrive0', 'CD', 7, null]) expect(await pipe.ask('scan.start', { letter }), String(letter)).toMatchObject({ ok: false, code: 'argument' })
  expect(await pipe.ask('scan.start', { letter: 'Q' })).toMatchObject({ ok: false, code: 'brak' })
  ps(`subst X: '${ROOT}'`)
  ps(`$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value; New-SmbShare -Name rs-test -Path '${ROOT}' -ReadAccess $all | Out-Null; net use Y: \\\\localhost\\rs-test | Out-Null`)
  try {
    for (const letter of ['X', 'Y']) expect((await pipe.ask('scan.start', { letter })).code, letter).toMatch(/^(brak|odmowa)$/)
    const agent = Agent.open('helper-test')
    const list = (await agent.ask('volumes')).volumes as Line[]
    expect(list.map((v) => v.letter)).not.toContain('X')
    expect(list.find((v) => v.letter === 'Y')).toMatchObject({ kind: 'network', method: 'walk', path: 'Y:\\' })
    await agent.close()
  } finally {
    ps(`subst X: /d; net use Y: /delete /y | Out-Null; Remove-SmbShare rs-test -Force`)
  }
  if (existsSync('D:\\')) expect(await pipe.ask('scan.start', { letter: 'D' })).toMatchObject({ ok: false, code: 'odmowa-test' })
  pipe.close()
})

test('skan: jeden naraz, przerwanie, rozłączenie klienta i cudze numery', async () => {
  const files = (): string[] => readdirSync(`${TEST.data}\\scans`).filter(lasting)
  await ready()
  const pipe = await Pipe.open(TEST)
  const first = await pipe.ask('scan.start', { letter: 'C' })
  expect(first).toMatchObject({ ok: true })
  await pipe.until((l) => l.type === 'scan.progress')
  const other = await Pipe.open(TEST)
  expect(await other.ask('scan.start', { letter: 'C' })).toMatchObject({ ok: false, code: 'zajete' })
  expect(await other.ask('scan.cancel', { scanId: '0'.repeat(32) })).toMatchObject({ ok: false, code: 'brak' })
  expect(await pipe.ask('scan.cancel', { scanId: first.scanId })).toMatchObject({ ok: true })
  await pipe.until((l) => l.type === 'scan.cancelled' && l.scanId === first.scanId)
  expect(files()).toEqual([])
  for (const scanId of ['..\\config', '..\\..\\config.json', 'C:\\Windows\\win.ini', '', null, 5]) expect(await pipe.ask('scan.release', { scanId })).toMatchObject({ ok: false, code: 'argument' })
  expect(existsSync(`${TEST.data}\\config.json`)).toBe(true)

  await other.ask('scan.start', { letter: 'C' })
  await other.until((l) => l.type === 'scan.progress')
  other.close()
  let again = await pipe.ask('scan.start', { letter: 'C' })
  for (let i = 0; i < 40 && !again.ok; i++) {
    await sleep(500)
    again = await pipe.ask('scan.start', { letter: 'C' })
  }
  expect(again).toMatchObject({ ok: true })
  await pipe.ask('scan.cancel', { scanId: again.scanId })
  await pipe.until((l) => l.type === 'scan.cancelled' && l.scanId === again.scanId)
  expect(files()).toEqual([])
  pipe.close()
})

test('usługa zabita w trakcie skanu: agent sam kończy skan, a następne polecenie uruchamia ją od nowa', async () => {
  await ready()
  const agent = Agent.open('helper-test')
  const started = await agent.service('scan.start', { letter: 'C' })
  await agent.until((l) => l.type === 'scan.progress')
  const { pid } = service(TEST)
  run('taskkill.exe', ['/F', '/PID', String(pid)])
  expect(await agent.until((l) => l.type === 'scan.failed')).toMatchObject({ scanId: started.scanId, code: 'blad' })
  const hello = await agent.service('hello')
  expect(hello).toMatchObject({ ok: true })
  expect(hello.pid).not.toBe(pid)
  // What the killed one left is cleaned by the new one.
  expect(readdirSync(`${TEST.data}\\scans`).filter(lasting)).toEqual([])
  await agent.close()
})

test('podstawiony potok: agent nic do niego nie mówi, a usługa nie rusza', async () => {
  await ready()
  await stopService(TEST)
  const done = `${SHARED}\\koniec`
  const heard = psAs(owner, `
    $s = New-Object IO.Pipes.NamedPipeServerStream('${TEST.pipe}', 'InOut', 1, 'Byte', 'Asynchronous'); Say 'czeka'
    $w = $s.WaitForConnectionAsync()
    while (-not (Test-Path '${done}')) { if ($w.IsCompleted) { $b = New-Object byte[] 100; $r = $s.ReadAsync($b, 0, 100); if ($r.Wait(2000)) { Say "bajty $($r.Result)" }; break }; Start-Sleep -Milliseconds 100 }
    while (-not (Test-Path '${done}')) { Start-Sleep -Milliseconds 100 }; $s.Dispose(); Say 'koniec'`, false)
  const said = (): string => (existsSync(heard) ? readFileSync(heard, 'utf8') : '')
  for (let i = 0; i < 100 && !said().includes('czeka'); i++) await sleep(200)
  expect(said()).toContain('czeka')
  const agent = Agent.open('helper-test')
  const r = await agent.service('hello')
  expect(r).toMatchObject({ ok: false })
  expect(r.error).toContain('Inny program zajął połączenie')
  expect(service(TEST)).toMatchObject({ state: 1, win32: 1066, specific: 42 })
  await agent.close()

  // An update in this state must not leave a helper that cannot start.
  const old = versionOf(`${TEST.programs}\\rs-service.exe`)
  expect(install('helper-test-next').code).toBe(18)
  expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  expect(versionOf(`${TEST.programs}\\rs-admin.exe`)).toBe(old)

  writeFileSync(done, '')
  for (let i = 0; i < 100 && !said().includes('koniec'); i++) await sleep(200)
  expect(said()).not.toMatch(/bajty [1-9]/)
  const after = Agent.open('helper-test')
  expect(await after.service('hello')).toMatchObject({ ok: true, version: old })
  await after.close()
})

test('straż ścieżek: przepuszcza tylko zwykły plik i folder w miejscu testu', async () => {
  ps(`
    $m = '${PLACE}'
    New-Item -ItemType Directory "$m\\folder\\pod", '${ROOT}\\poza', '${ROOT}\\miejsce2' | Out-Null
    [IO.File]::WriteAllText("$m\\folder\\plik.txt", 'a'); [IO.File]::WriteAllText("$m\\folder\\Zażółć gęślą.txt", 'b'); [IO.File]::WriteAllText('${ROOT}\\poza\\plik.txt', 'c')
    New-Item -ItemType HardLink "$m\\folder\\druga.txt" -Value "$m\\folder\\plik.txt" | Out-Null
    New-Item -ItemType Junction "$m\\skok" -Value '${ROOT}\\poza' | Out-Null
    New-Item -ItemType SymbolicLink "$m\\dowiazanie.txt" -Value '${ROOT}\\poza\\plik.txt' | Out-Null
    New-Item -ItemType SymbolicLink "$m\\dowiazanie" -Value '${ROOT}\\poza' | Out-Null
    [IO.File]::WriteAllText("$m\\folder\\strumien.txt", 'd'); Set-Content "$m\\folder\\strumien.txt" -Stream tajny -Value 'e'
    foreach ($d in 'C:\\Windows', 'C:\\Windows\\Temp') { [IO.File]::WriteAllText("$d\\rs-test-wspolny.txt", 'f') }
    New-Item -ItemType HardLink "$m\\folder\\systemowy.txt" -Value 'C:\\Windows\\rs-test-wspolny.txt' | Out-Null`)
  await ready()
  const pipe = await Pipe.open(TEST)
  const check = (path: unknown): Promise<Line> => pipe.ask('guard.check', { path })
  const F = `${PLACE}\\folder`

  const file = await check(`${F}\\plik.txt`)
  expect(file).toMatchObject({ ok: true, path: `${F}\\plik.txt`, dir: false, links: 2 })
  expect((await check(`${F}\\druga.txt`)).fileId).toBe(file.fileId)
  expect(await check(F)).toMatchObject({ ok: true, path: F, dir: true })
  expect(await check(`${F}\\Zażółć gęślą.txt`)).toMatchObject({ ok: true, path: `${F}\\Zażółć gęślą.txt` })
  expect(await check(`${F.toLowerCase()}\\PLIK.TXT`)).toMatchObject({ ok: true, path: `${F}\\plik.txt` })

  const refused: [string, string][] = [
    ['skok w środku', `${PLACE}\\skok\\plik.txt`],
    ['skok na końcu', `${PLACE}\\skok`],
    ['dowiązanie do pliku', `${PLACE}\\dowiazanie.txt`],
    ['dowiązanie do folderu', `${PLACE}\\dowiazanie\\plik.txt`],
    ['druga nazwa w Windows', `${F}\\systemowy.txt`],
    ['..', `${F}\\..\\folder\\plik.txt`],
    ['.', `${F}\\.\\plik.txt`],
    ['kropka na końcu', `${F}\\plik.txt.`],
    ['spacja na końcu', `${F}\\plik.txt `],
    ['kropka po folderze', `${PLACE}\\folder.\\plik.txt`],
    ['strumień', `${F}\\strumien.txt:tajny`],
    ['główny strumień', `${F}\\plik.txt::$DATA`],
    ['indeks folderu', `${F}:$I30:$INDEX_ALLOCATION`],
    ['ukośniki', `${F.replaceAll('\\', '/')}/plik.txt`],
    ['podwójny ukośnik', `${PLACE}\\\\folder\\plik.txt`],
    ['ukośnik na końcu', `${F}\\`],
    ['\\\\?\\', `\\\\?\\${F}\\plik.txt`],
    ['\\\\.\\', `\\\\.\\${F}\\plik.txt`],
    ['\\??\\', `\\??\\${F}\\plik.txt`],
    ['wolumin', '\\\\.\\C:'],
    ['sieć', '\\\\localhost\\C$\\rs-test\\miejsce\\folder\\plik.txt'],
    ['ścieżka bez korzenia', 'C:rs-test\\miejsce'],
    ['względna', 'folder\\plik.txt'],
    ['gwiazdka', `${F}\\*`],
    ['zero w środku', `${F}\\plik.txt\0.jpg`],
    ['nazwa 8.3', 'C:\\PROGRA~1\\Common Files'],
    ['korzeń', 'C:\\'],
    ['Windows', 'C:\\Windows'],
    ['w Windows', 'C:\\windows\\System32\\drivers\\etc\\hosts'],
    // The places of the cleaning are open for what lies in them, not for the folders themselves.
    ['Temp Windowsa', 'C:\\Windows\\Temp'],
    ['dziennik CBS', 'C:\\Windows\\Logs\\CBS'],
    ['obok miejsca', 'C:\\Windows\\Temporary\\plik.txt'],
    ['WinSxS', 'C:\\Windows\\WinSxS\\Temp\\plik.txt'],
    ['bootmgr', 'C:\\bootmgr'],
    ['EFI', 'C:\\EFI\\Microsoft'],
    ['Boot', 'C:\\Boot\\BCD'],
    ['Recovery', 'C:\\Recovery'],
    ['pagefile', 'C:\\pagefile.sys'],
    ['pagefile na D', 'D:\\pagefile.sys'],
    ['hiberfil', 'C:\\hiberfil.sys'],
    ['swapfile', 'C:\\swapfile.sys'],
    ['kopie w tle', 'C:\\System Volume Information'],
    ['metadane NTFS', 'C:\\$Extend\\$UsnJrnl'],
    ['$MFT', 'C:\\$MFT'],
    ['własny program', `${TEST.programs}\\rs-service.exe`],
    ['własne dane', `${TEST.data}\\config.json`],
    ['folder nad własnym', 'C:\\ProgramData'],
    ['folder nad programem', 'C:\\Program Files']
  ]
  for (const [what, path] of refused) {
    const r = await check(path)
    expect.soft({ what, code: r.code, ok: r.ok }, String(r.error)).toEqual({ what, code: 'odmowa', ok: false })
  }
  for (const path of ['', null, 5, {}]) expect.soft(await check(path)).toMatchObject({ ok: false, code: 'argument' })
  expect.soft(await check(`${F}\\nie-ma.txt`)).toMatchObject({ ok: false, code: 'brak' })
  expect.soft(await check(`${F}\\plik.txt\\glebiej`)).toMatchObject({ ok: false, code: 'brak' })
  for (const path of [`${ROOT}\\poza\\plik.txt`, `${ROOT}\\miejsce2`, PLACE, 'C:\\Users\\Public', 'C:\\Windows\\Temp\\rs-test-wspolny.txt']) expect.soft(await check(path), path).toMatchObject({ ok: false, code: 'odmowa-test' })
  pipe.close()
  ps(`Remove-Item 'C:\\Windows\\rs-test-wspolny.txt', 'C:\\Windows\\Temp\\rs-test-wspolny.txt' -Force`)
})

test('straż ścieżek: folder podmieniany w trakcie sprawdzania', () => {
  const dir = `${ROOT}\\wyscig`
  ps(`New-Item -ItemType Directory '${dir}\\folder', '${dir}-cel' | Out-Null; [IO.File]::WriteAllText('${dir}\\folder\\file.txt', 'nasz'); [IO.File]::WriteAllText('${dir}-cel\\file.txt', 'obcy'); New-Item -ItemType Junction '${dir}\\link' -Value '${dir}-cel' | Out-Null`)
  const r = run(exe('helper-test', 'rs-service'), ['selftest-guard', dir])
  console.log(`wyścig: ${r.out.trim()}`)
  const n = JSON.parse(r.out) as Record<'swaps' | 'passed' | 'refused' | 'fooled' | 'plainFooled', number>
  expect(n.fooled).toBe(0)
  expect(n.passed).toBeGreaterThan(0)
  expect(n.refused).toBeGreaterThan(0)
  // The proof that the race was real: a plain open by path did read the foreign file.
  expect(n.plainFooled).toBeGreaterThan(0)
  expect(r.code).toBe(0)
})

test('bilet: raz, na czas, z tym samym opisem i tylko od usługi', async () => {
  await ready()
  const pipe = await Pipe.open(TEST)
  const make = async (summary = 'Usuń trwale: 3 pliki, 4,2 GB'): Promise<string> => String((await pipe.ask('ticket.test', { summary })).ticketId)
  const admin = (id: string, summary = 'Usuń trwale: 3 pliki, 4,2 GB'): number | null => run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', id, '--summary', summary]).code
  const file = (id: string): string => `${TEST.data}\\tickets\\${id}.json`

  const once = await make()
  expect(sddl(file(once))).toMatch(/^O:SY/)
  expect(admin(once)).toBe(0)
  expect(existsSync(file(once))).toBe(false)
  expect(admin(once)).toBe(30)

  const other = await make()
  expect(admin(other, 'Usuń trwale: 1 plik, 1 MB')).toBe(32)
  expect(admin(other)).toBe(30)

  const late = await make()
  writeFileSync(file(late), readFileSync(file(late), 'utf8').replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`))
  expect(admin(late)).toBe(31)
  const kind = await make()
  writeFileSync(file(kind), readFileSync(file(kind), 'utf8').replace('"kind":"test"', '"kind":"format"'))
  expect(admin(kind)).toBe(33)
  const forged = 'f'.repeat(32)
  writeFileSync(file(forged), JSON.stringify({ id: forged, kind: 'test', summary: 'x', version: versionOf(`${TEST.programs}\\rs-admin.exe`), createdAt: Date.now() }))
  expect(admin(forged, 'x')).toBe(34)
  for (const args of [[], ['run'], ['run', '--ticket', '..\\..\\config', '--summary', 'x'], ['delete', '--ticket', once, '--summary', 'x']]) expect(run(`${TEST.programs}\\rs-admin.exe`, args).code).toBe(11)
  for (const summary of ['', 'a"b', 'a\nb', 'ab\u202Egpj', 'x'.repeat(201), 'x\\', null]) expect(await pipe.ask('ticket.test', { summary }), String(summary)).toMatchObject({ ok: false, code: 'argument' })

  // Through the agent, as the window does it (this machine gives the consent by itself).
  const agent = Agent.open('helper-test')
  const id = await make('Test zgody: 1 plik')
  expect(await agent.ask('admin.run', { ticketId: id, summary: 'Test zgody: 1 plik' })).toMatchObject({ ok: true, exitCode: 0 })
  expect(await agent.ask('admin.run', { ticketId: id, summary: 'Test zgody: 1 plik' })).toMatchObject({ ok: false, code: 'brak' })
  expect(await agent.ask('admin.run', { ticketId: `${id}" --x "`, summary: 'x' })).toMatchObject({ ok: false, code: 'argument' })
  expect(await agent.ask('admin.run', { ticketId: id, summary: 'x" --y "' })).toMatchObject({ ok: false, code: 'argument' })
  await agent.close()
  pipe.close()
})

/** A program of the owner that starts the service over and over, from another process, until `stop`. */
async function starter(): Promise<{ stop: () => Promise<number> }> {
  const end = `${SHARED}\\dosc-${Date.now()}`
  const said = psAs(owner, `
    Add-Type -AssemblyName System.ServiceProcess; $n = 0; $s = New-Object ServiceProcess.ServiceController('${TEST.service}'); Say 'gotowe'
    while (-not (Test-Path '${end}')) { try { $s.Start(); $n++ } catch { } }
    Say "starty $n"`, false)
  const text = (): string => (existsSync(said) ? readFileSync(said, 'utf8') : '')
  for (let i = 0; i < 100 && !text().includes('gotowe'); i++) await sleep(200)
  expect(text()).toContain('gotowe')
  return {
    stop: async () => {
      writeFileSync(end, '')
      for (let i = 0; i < 100 && !text().includes('starty'); i++) await sleep(200)
      return Number(/starty (\d+)/.exec(text())?.[1] ?? 0)
    }
  }
}

test('ktoś w kółko uruchamia usługę: aktualizacja, cofnięcie i usunięcie i tak się udają', async () => {
  await ready()
  await stopService(TEST)
  const old = versionOf(`${TEST.programs}\\rs-service.exe`)
  const loop = await starter()
  for (let i = 0; i < 50 && service(TEST).state !== 4; i++) await sleep(100)

  // The new version starts and is given up all the same: both files, the service and its owner come back.
  const failed = setup('helper-test-next', 'install', '--test-root', PLACE, '--test-owner', stranger.sid, '--test-fail', 'trial')
  expect(failed.code, failed.out).toBe(18)
  for (const f of ['rs-service', 'rs-admin']) expect(versionOf(`${TEST.programs}\\${f}.exe`), f).toBe(old)
  expect(readdirSync(TEST.programs).filter((f) => f.endsWith('.old') || f.endsWith('.new'))).toEqual([])
  expect(JSON.parse(readFileSync(`${TEST.data}\\config.json`, 'utf8'))).toEqual({ owner: owner.sid, testRoot: PLACE })
  expect(psAs(stranger, `Get-ChildItem '${TEST.data}\\scans' | Out-Null; Say 'widać'`)).toMatch(/BŁĄD/)
  const back = agentAs(owner, 'helper-test', [{ send: { cmd: 'helper.status' } }, { send: { cmd: 'svc', call: { cmd: 'hello' } } }]).answers
  expect(back[0]).toMatchObject({ ok: true, state: 'ready', installed: old })
  expect(back[1]).toMatchObject({ ok: true, version: old })

  const updated = install('helper-test-next')
  expect(updated.code, updated.out).toBe(0)
  expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(NEXT)

  const removed = setup('helper-test-next', 'remove')
  expect(removed.code, removed.out).toBe(0)
  expect(await loop.stop()).toBeGreaterThan(0)
  expect(service(TEST).exists).toBe(false)
  expect(existsSync(TEST.programs)).toBe(false)
  expect(existsSync(TEST.data)).toBe(false)
  expect(ps(`@(Get-Process rs-service -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*Test*' }).Count`)).toBe('0')
})

test('aktualizacja przy działającej usłudze: nowa wersja, bez resztek', async () => {
  await ready()
  const agent = Agent.open('helper-test')
  await agent.service('hello')
  const next = Agent.open('helper-test-next')
  expect(await next.ask('helper.status')).toMatchObject({ state: 'outdated', bundled: NEXT })
  const r = install('helper-test-next')
  expect(r.code, r.out).toBe(0)
  expect(await next.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  expect(await next.service('hello')).toMatchObject({ ok: true, version: NEXT })
  // The old window reconnects by itself, and a newer helper is no reason to install an older one.
  expect(await agent.service('hello')).toMatchObject({ ok: true, version: NEXT })
  expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready', installed: NEXT })
  expect(readdirSync(TEST.programs).sort()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  await agent.close()
  await next.close()
})

test('przerwana aktualizacja (dwie różne wersje plików) wymaga dokończenia', async () => {
  await ready('helper-test-next')
  await stopService(TEST)
  ps(`Copy-Item '${exe('helper-test', 'rs-admin')}' '${TEST.programs}\\rs-admin.exe' -Force`)
  const agent = Agent.open('helper-test-next')
  expect(await agent.ask('helper.status')).toMatchObject({ state: 'outdated' })
  await agent.close()
  expect(install('helper-test-next').code).toBe(0)
  expect(versionOf(`${TEST.programs}\\rs-admin.exe`)).toBe(NEXT)
})

test('folder danych podmieniony na dowiązanie: usługa nie rusza, a instalacja odkłada je na bok', async () => {
  await ready('helper-test-next')
  await stopService(TEST)
  ps(`New-Item -ItemType Directory '${ROOT}\\cel' | Out-Null; [IO.File]::WriteAllText('${ROOT}\\cel\\wazny.txt', 'a'); Remove-Item -Recurse -Force '${TEST.data}'`)
  expect(psAs(owner, `New-Item -ItemType Junction '${TEST.data}' -Value '${ROOT}\\cel' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  const agent = Agent.open('helper-test-next')
  const r = await agent.service('hello')
  expect(r).toMatchObject({ ok: false, code: 'blad' })
  expect(r.error).toContain('zmienione uprawnienia')
  expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
  const again = install('helper-test-next')
  expect(again.code, again.out).toBe(0)
  expect(await agent.service('hello')).toMatchObject({ ok: true })
  await agent.close()
  expect(readdirSync(`${ROOT}\\cel`)).toEqual(['wazny.txt'])
  const old = aside(TEST)
  expect(old).toHaveLength(1)
  ps(`cmd /c rmdir '${old[0]}'`)
})

test('folder pieczęci, do którego pisze zwykłe konto: usługa nie rusza, a instalacja zakłada go od nowa', async () => {
  await ready('helper-test-next')
  await stopService(TEST)
  const seals = `${TEST.data}\\seals`
  const right = sddl(seals)
  ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; [IO.File]::WriteAllText('${seals}\\podrobiona.json', '{}')`)
  const agent = Agent.open('helper-test-next')
  try {
    const r = await agent.service('hello')
    expect(r).toMatchObject({ ok: false, code: 'blad' })
    expect(r.error).toContain('zmienione uprawnienia')
    expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
    const again = install('helper-test-next')
    expect(again.code, again.out).toBe(0)
    expect(await agent.service('hello')).toMatchObject({ ok: true })
    expect(sddl(seals)).toBe(right)
    expect(readdirSync(seals).filter(lasting)).toEqual([])
  } finally {
    await agent.close()
    ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
  }
})

test('podfolder pomocnika podmieniony na dowiązanie: usługa nie rusza i niczego tam nie zapisuje', async () => {
  await ready('helper-test-next')
  await stopService(TEST)
  const foreign = `${ROOT}\\obcy-folder`
  mkdirSync(foreign)
  ps(`Remove-Item -Recurse -Force '${TEST.data}\\seals'; New-Item -ItemType Junction '${TEST.data}\\seals' -Value '${foreign}' | Out-Null`)
  const seen: string[] = []
  const eye = watch(foreign, (what, name) => seen.push(`${what} ${name ?? ''}`))
  const agent = Agent.open('helper-test-next')
  try {
    // The watcher works at all.
    writeFileSync(`${foreign}\\wlasny.txt`, 'a')
    await expect.poll(() => seen.length).toBeGreaterThan(0)
    await sleep(500)
    seen.length = 0
    expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad' })
    expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
    await sleep(500)
    expect(seen).toEqual([])
    const again = install('helper-test-next')
    expect(again.code, again.out).toBe(0)
    expect(await agent.service('hello')).toMatchObject({ ok: true })
    await sleep(500)
    expect(seen).toEqual([])
    expect(readdirSync(foreign)).toEqual(['wlasny.txt'])
  } finally {
    eye.close()
    await agent.close()
    ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | ForEach-Object { cmd /c rmdir $_.FullName }`)
  }
})

test('prawa zmienione w trakcie pracy usługi: ponowna instalacja naprawia folder bez zatrzymywania czegokolwiek ręcznie', async () => {
  await ready('helper-test-next')
  const seals = `${TEST.data}\\seals`
  const right = sddl(seals)
  const agent = Agent.open('helper-test-next')
  try {
    expect(await agent.service('hello')).toMatchObject({ ok: true })
    ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
    expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad' })
    const again = install('helper-test-next')
    expect(again.code, again.out).toBe(0)
    expect(await agent.service('hello')).toMatchObject({ ok: true })
    expect(sddl(seals)).toBe(right)
  } finally {
    await agent.close()
    ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
  }
})

test('folder zmian zwykłego konta z dobrymi prawami: usługa nie rusza, a instalacja zakłada go od nowa', async () => {
  await ready('helper-test-next')
  await stopService(TEST)
  const changes = `${TEST.data}\\journal\\changes`
  const right = sddl(changes)
  // Its owner can give the rights back at any time.
  ps(`icacls '${changes}' /setowner '*${owner.sid}' | Out-Null`)
  expect(sddl(changes)).toContain(`O:${owner.sid}`)
  const agent = Agent.open('helper-test-next')
  try {
    expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad' })
    expect(service(TEST)).toMatchObject({ win32: 1066, specific: 40 })
    const again = install('helper-test-next')
    expect(again.code, again.out).toBe(0)
    expect(await agent.service('hello')).toMatchObject({ ok: true })
    expect(sddl(changes)).toBe(right)
  } finally {
    await agent.close()
    for (const old of aside(TEST)) ps(`Remove-Item -Recurse -Force '${old}'`)
  }
})

test('naprawa, która się nie udała, zostawia usługę włączoną', async () => {
  await ready('helper-test-next')
  const seals = `${TEST.data}\\seals`
  const start = (): string => /START_TYPE\s*:\s*(\d)/.exec(run('sc.exe', ['qc', TEST.service]).out)?.[1] ?? ''
  expect(start()).toBe('3')
  await stopService(TEST)
  ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; [IO.File]::WriteAllText('${seals}\\otwarty.txt', 'a')`)
  // Windows does not move a folder with an open file, so it cannot be set aside.
  const open = openSync(`${seals}\\otwarty.txt`, 'r')
  try {
    const r = install('helper-test-next')
    expect(r.code, r.out).toBe(13)
    expect(start()).toBe('3')
  } finally {
    closeSync(open)
  }
  const again = install('helper-test-next')
  expect(again.code, again.out).toBe(0)
  const agent = Agent.open('helper-test-next')
  expect(await agent.service('hello')).toMatchObject({ ok: true })
  await agent.close()
  ps(`Get-ChildItem -Force '${TEST.data}' | Where-Object { $_.Name -like 'seals?*' } | Remove-Item -Recurse -Force`)
})

test('zmienna wstrzykująca kod do programów .NET: agent nie prosi o zgodę', async () => {
  await ready('helper-test-next')
  ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '{00000000-0000-0000-0000-000000000000}'`)
  const agent = Agent.open('helper-test-next')
  try {
    const r = await agent.ask('helper.remove')
    expect(r).toMatchObject({ ok: false, code: 'odmowa' })
    expect(r.error).toContain('COR_PROFILER')
  } finally {
    ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER`)
    await agent.close()
  }
  expect(service(TEST).exists).toBe(true)
})

test('zwykła wersja obok testowej: konto z sesji Windowsa i bez poleceń testowych', async () => {
  await ready('helper-test-next')
  const agent = Agent.open('helper')
  expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing', installed: null })
  expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'brak' })
  expect(await agent.ask('helper.install')).toMatchObject({ ok: true })
  expect(JSON.parse(readFileSync(`${REAL.data}\\config.json`, 'utf8'))).toEqual({ owner: me })
  expect(await agent.ask('helper.status')).toMatchObject({ state: 'ready' })
  expect(await agent.service('hello')).toMatchObject({ ok: true, test: false })
  expect(await agent.service('guard.check', { path: PLACE })).toMatchObject({ ok: false, code: 'nieznane' })
  expect(await agent.service('ticket.test', { summary: 'x' })).toMatchObject({ ok: false, code: 'nieznane' })
  const started = await agent.service('scan.start', { letter: 'C' })
  expect(started).toMatchObject({ ok: true })
  await agent.until((l) => l.type === 'scan.progress')
  expect(await agent.service('scan.cancel', { scanId: started.scanId })).toMatchObject({ ok: true })
  await agent.until((l) => l.type === 'scan.cancelled')
  expect(service(TEST).exists).toBe(true)
  await agent.close()
})

test('odinstalowanie nie zostawia śladów', async () => {
  const agent = Agent.open('helper')
  await agent.service('hello')
  expect(await agent.ask('helper.remove')).toMatchObject({ ok: true })
  expect(await agent.ask('helper.status')).toMatchObject({ state: 'missing' })
  await agent.close()
  expect(setup('helper-test-next', 'remove').code).toBe(0)
  for (const n of [REAL, TEST]) {
    expect(service(n).exists, n.service).toBe(false)
    expect(existsSync(n.programs), n.programs).toBe(false)
    expect(existsSync(n.data), n.data).toBe(false)
    expect(ps(`Test-Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\${n.service}'`)).toBe('False')
  }
  // A second time there is nothing to do, and that is no failure.
  expect(setup('helper-test-next', 'remove').code).toBe(0)
})
