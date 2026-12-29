/**
 * The helper on real Windows (docs/kontrakty.md 3): installed, attacked and removed. Every line it gets here could come from
 * a foreign program on the user's account. The tests follow one another on one installation and run in this order; after a
 * failure the rest goes on with a new one (`ready`).
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, symlinkSync, watch, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import {
  Agent, PLACE, PROGRAMS, Pipe, REAL, ROOT, SHARED, TEST, agentAs, aside, exe, holdService, makeAccount, prepare, ps, psAs, run, sddl, service, sleep, startService, stopService, untilState, versionOf,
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
  // An older setup does not replace a newer helper.
  if (build !== 'helper-test-next' && service(TEST).exists && existsSync(file) && versionOf(file) === NEXT) setup('helper-test-next', 'remove')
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
  expect(privileges.match(/Se\w+Privilege/g)?.sort()).toEqual(['SeAssignPrimaryTokenPrivilege', 'SeBackupPrivilege', 'SeChangeNotifyPrivilege', 'SeCreatePagefilePrivilege', 'SeImpersonatePrivilege', 'SeIncreaseQuotaPrivilege', 'SeRestorePrivilege', 'SeTcbPrivilege'])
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

/** A question the service answers after 10 s: the disk of the test says nothing. */
const slowAnswer = (pipe: Pipe): Promise<Line> => pipe.ask('disks.health', { silent: 0 }, 30_000)

test('tłok w trakcie długiego polecenia: wypada milczący, a nie ten, kto czeka na odpowiedź', async () => {
  await ready()
  const waiting = await Pipe.open(TEST)
  const answer = slowAnswer(waiting).catch((e: Error) => ({ ok: false, error: e.message }) as Line)
  await sleep(500)
  // Heard of later than the one that waits, so by silence alone it would be the last to go.
  const silent = await Pipe.open(TEST)
  await silent.ask('hello')
  const crowd: Pipe[] = []
  for (let i = 0; i < 10; i++) {
    crowd.push(await Pipe.open(TEST))
    expect(await crowd[i]!.ask('hello', {}, 5000)).toMatchObject({ ok: true })
  }
  expect(await answer).toMatchObject({ ok: true })
  expect(await silent.gone()).toBe(true)
  for (const p of [waiting, silent, ...crowd]) p.close()
})

test('milczące połączenie nie trzyma usługi bez końca, a okno po długim czekaniu dalej ma pomocnika', async () => {
  await ready()
  await stopService(TEST)
  const short = `${TEST.data}\\krotkie-milczenie`
  writeFileSync(short, '')
  try {
    await startService(TEST)
    const window = Agent.open('helper-test')
    const first = await window.service('hello')
    expect(first).toMatchObject({ ok: true })
    const silent = await Pipe.open(TEST)
    const half = await Pipe.open(TEST)
    half.raw('{"id":1,"cmd":"he')
    const waiting = await Pipe.open(TEST)
    const answer = slowAnswer(waiting)
    expect(await silent.gone(15_000), 'milczący').toBe(true)
    expect(await half.gone(5000), 'urwany').toBe(true)
    // Longer than anybody may be silent, but it is the service that is at work.
    expect(await answer).toMatchObject({ ok: true })
    expect(await untilState(TEST, 1, 30_000)).toMatchObject({ state: 1, win32: 0 })
    const later = await window.service('hello')
    expect(later).toMatchObject({ ok: true })
    expect(later.pid).not.toBe(first.pid)
    await window.close()
    for (const p of [silent, half, waiting]) p.close()
  } finally {
    ps(`Remove-Item '${short}' -Force -ErrorAction SilentlyContinue`)
    await stopService(TEST)
  }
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
  for (const f of ['rs-service', 'rs-admin', 'rs-agent']) expect(versionOf(`${TEST.programs}\\${f}.exe`), f).toBe(old)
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
  expect(readdirSync(TEST.programs).sort()).toEqual([expect.stringMatching(/^PresentMon-[\d.]+-x64\.exe$/), 'rs-admin.exe', 'rs-agent.exe', 'rs-service.exe'])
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

const noNewer = /Na tym komputerze jest już nowszy pomocnik[\s\S]*Zaktualizuj program na tym koncie/

test('starszy program nie zastępuje nowszego pomocnika, a naprawa i powrót po przerwanej aktualizacji działają', async () => {
  await ready('helper-test-next')
  const hello = (): Line => agentAs(owner, 'helper-test-next', [{ send: { cmd: 'svc', call: { cmd: 'hello' } } }]).answers[0]!
  const versions = (): string[] => ['rs-service', 'rs-admin'].map((f) => versionOf(`${TEST.programs}\\${f}.exe`))
  const old = versionOf(exe('helper-test', 'rs-setup'))
  const config = readFileSync(`${TEST.data}\\config.json`, 'utf8'), rights = sddl(`${TEST.data}\\scans`)

  // Another account with an older program: it is told what to do, and its installation is refused.
  const other = agentAs(stranger, 'helper-test', [{ send: { cmd: 'helper.status' } }]).answers[0]!
  expect.soft(other).toMatchObject({ ok: true, state: 'newer', installed: NEXT, bundled: old })
  expect.soft(String(other.detail)).toMatch(noNewer)
  const held = await holdService(TEST)
  const { pid } = service(TEST)
  const r = setup('helper-test', 'install', '--test-root', PLACE, '--test-owner', stranger.sid)
  expect(r.code, r.out).toBe(26)
  expect(r.out).toMatch(noNewer)
  expect(versions()).toEqual([NEXT, NEXT])
  expect(readFileSync(`${TEST.data}\\config.json`, 'utf8')).toBe(config)
  expect(sddl(`${TEST.data}\\scans`)).toBe(rights)
  expect(service(TEST).pid).toBe(pid)
  expect(await held.ask('hello')).toMatchObject({ ok: true, version: NEXT })
  held.close()
  expect(hello()).toMatchObject({ ok: true, version: NEXT })
  // With a program just as new the other account may take the helper over, as before.
  expect(agentAs(stranger, 'helper-test-next', [{ send: { cmd: 'helper.status' } }]).answers[0]).toMatchObject({ state: 'error', detail: expect.stringContaining('inne konto') as unknown })

  // The same version repairs itself.
  await stopService(TEST)
  ps(`Remove-Item '${TEST.programs}\\rs-admin.exe' -Force`)
  expect(install('helper-test-next').code).toBe(0)
  expect(versions()).toEqual([NEXT, NEXT])
  expect(hello()).toMatchObject({ ok: true, version: NEXT })

  // Cut off between the two files, whichever of them is the new one: there is no newer helper that works, so the older
  // program may put its own back.
  for (const newer of ['rs-admin', 'rs-service']) {
    await ready('helper-test-next')
    await stopService(TEST)
    const older = newer === 'rs-admin' ? 'rs-service' : 'rs-admin'
    ps(`Copy-Item '${exe('helper-test', older)}' '${TEST.programs}\\${older}.exe' -Force`)
    const back = install('helper-test')
    expect(back.code, `${newer}: ${back.out}`).toBe(0)
    expect(versions(), newer).toEqual([old, old])
  }
})

test('po przerwanej aktualizacji nie wchodzi pomocnik starszy od obu wersji, a okno mówi, że trzeba zaktualizować program', async () => {
  await ready('helper-test-next')
  await stopService(TEST)
  const versions = (): string[] => ['rs-service', 'rs-admin'].map((f) => versionOf(`${TEST.programs}\\${f}.exe`))
  // Only the number in the file counts here, and that of Node is a third one, newer than both builds.
  ps(`Copy-Item '${PROGRAMS}\\node.exe' '${TEST.programs}\\rs-admin.exe' -Force`)
  const cut = versions()
  expect(cut[0]).toBe(NEXT)
  expect(Number(cut[1]!.split('.')[0]), cut[1]).toBeGreaterThan(9)
  for (const who of [stranger, owner]) {
    const said = agentAs(who, 'helper-test', [{ send: { cmd: 'helper.status' } }]).answers[0]!
    expect.soft(said, who.name).toMatchObject({ ok: true, state: 'newer', detail: expect.stringMatching(/nowsz[\s\S]*Zaktualizuj program/) as unknown })
  }
  const r = install('helper-test')
  expect.soft(r.code, r.out).toBe(26)
  expect.soft(r.out).toMatch(noNewer)
  expect.soft(versions()).toEqual(cut)
  // One of the two may still finish what was begun.
  const next = Agent.open('helper-test-next')
  expect.soft(await next.ask('helper.status')).toMatchObject({ state: 'outdated' })
  await next.close()
  const end = install('helper-test-next')
  expect(end.code, end.out).toBe(0)
  expect(versions()).toEqual([NEXT, NEXT])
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

test('prawa folderu danych zmienione, gdy usługa działa: nie ma biletu, a ponowna instalacja pomaga bez zamykania programu', async () => {
  await ready('helper-test-next')
  const pipe = await Pipe.open(TEST), tickets = (): string[] => readdirSync(`${TEST.data}\\tickets`), old = aside(TEST)
  try {
    expect(await pipe.ask('ticket.test', { summary: 'przed' })).toMatchObject({ ok: true })
    const from = Date.now()
    for (let i = 0; i < 300; i++) await pipe.ask('hello')
    console.log(`300 poleceń: ${Date.now() - from} ms`)
    const before = tickets()
    // What „Kontynuuj” in the Explorer does to it.
    ps(`icacls '${TEST.data}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
    const r = await pipe.ask('ticket.test', { summary: 'po' })
    expect(r).toMatchObject({ ok: false, code: 'blad' })
    expect(r.error).toContain('zmienione uprawnienia')
    expect(tickets()).toEqual(before)
    const agent = Agent.open('helper-test-next')
    expect(await agent.service('hello')).toMatchObject({ ok: false, code: 'blad', error: r.error })
    // The program is open, so the service runs and holds the very folder that has to be set aside.
    expect(service(TEST).state).toBe(4)
    const again = install('helper-test-next')
    expect(again.code, again.out).toBe(0)
    expect(aside(TEST).filter((f) => !old.includes(f))).toHaveLength(1)
    expect(await agent.service('hello')).toMatchObject({ ok: true })
    await agent.close()
  } finally {
    pipe.close()
    for (const f of aside(TEST)) ps(`Remove-Item -Recurse -Force '${f}'`)
  }
})

test('dziennik usługi nie prowadzi zapisu gdzie indziej, a po zmianie praw folderu milknie aż do ponownej instalacji', async () => {
  await ready('helper-test-next')
  const held = await Pipe.open(TEST), folder = `${TEST.data}\\log`, log = `${folder}\\service.log`, target = `${PLACE}\\cudzy.txt`
  // The service writes a line for it, and nobody has to send a command before.
  const tooLong = async (): Promise<void> => {
    const p = await Pipe.open(TEST)
    p.raw(`{"id":1,"cmd":"hello","x":"${'a'.repeat(1024 * 1024)}"}\n`)
    expect(await p.gone()).toBe(true)
  }
  try {
    await tooLong()
    expect(readFileSync(log, 'utf8')).toContain('linia dłuższa niż 1 MB')
    // „Kontynuuj” in the Explorer, and a program of the account that puts a link in place of the log.
    ps(`icacls '${folder}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
    writeFileSync(target, 'moje')
    rmSync(log)
    symlinkSync(target, log, 'file')
    await tooLong()
    expect.soft(readFileSync(target, 'utf8')).toBe('moje')
    rmSync(log)
    writeFileSync(log, '')
    expect(await held.ask('hello')).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('zmienione uprawnienia') as unknown })
    await tooLong()
    expect.soft(readFileSync(log, 'utf8')).toBe('')
    const again = install('helper-test-next')
    expect(again.code, again.out).toBe(0)
    held.close()
    await startService(TEST)
    const { pid } = service(TEST)
    await tooLong()
    const lines = readFileSync(log, 'utf8')
    expect(lines).toContain(`start ${NEXT}, proces ${pid}`)
    expect(lines).toContain('linia dłuższa niż 1 MB')
  } finally {
    held.close()
    rmSync(target, { force: true })
    // The folder with the other rights, which the installation has set aside.
    ps(`Get-ChildItem '${TEST.data}' -Force -Filter 'log.obcy-*' | Remove-Item -Recurse -Force`)
  }
})

const SCHEDULER = `$s = New-Object -ComObject Schedule.Service; $s.Connect(); $own = '\\RegulatedSpace Test'`
const rightsOf = (what: string): string => ps(`${SCHEDULER}; ${what}.GetSecurityDescriptor(7)`)
/** A program every account starts with Windows, delayed by the helper; `undo` takes it all back. */
async function delayed(name: string): Promise<{ task: string; undo: () => Promise<void> }> {
  const program = `${PLACE}\\rs opozniony.exe`
  if (!existsSync(program)) ps(`Copy-Item '${PROGRAMS}\\node.exe' '${program}'`)
  ps(`Set-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' '${name}' '"${program}" -v'`)
  // The service of the tests ends after a few seconds without a client.
  await ready()
  const pipe = await Pipe.open(TEST)
  const r = await pipe.ask('startup.set', { target: `run-machine:${name}`, state: 'delay', minutes: 5 })
  pipe.close()
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { state: 'active' } })
  const { id } = r.change as { id: string }
  const agent = Agent.open('helper-test')
  const tasks = ((await agent.ask('tasks.list', {}, 180_000)).entries as { path: string }[]).filter((t) => t.path.startsWith('\\RegulatedSpace Test\\') && t.path.endsWith(`(${id.slice(0, 8)})`))
  await agent.close()
  expect(tasks).toHaveLength(1)
  return {
    task: tasks[0]!.path.split('\\').pop()!,
    undo: async () => {
      await ready()
      const again = await Pipe.open(TEST)
      expect(await again.ask('change.undo', { changeId: id })).toMatchObject({ ok: true })
      again.close()
      ps(`Remove-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' '${name}'`)
    }
  }
}
/** Whatever a test left there, so that the next one starts with nothing. */
const noFolder = (): void => void ps(`${SCHEDULER}; try { $f = $s.GetFolder($own); foreach ($t in $f.GetTasks(1)) { $f.DeleteTask($t.Name, 0) }; foreach ($k in $f.GetFolders(0)) { $f.DeleteFolder($k.Name, 0) }; $s.GetFolder('\\').DeleteFolder($own, 0) } catch [IO.FileNotFoundException] { }`)
const trusted = /^O:(SY|BA)G:\w+D:P(AI)?(\(A;[A-Z]*;[^;]*;;;(SY|BA)\)|\(A;[A-Z]*;(FRFX|0x1200a9);;;BU\))+$/

test('folder zadań założony wcześniej przez obce konto: opóźnionego startu nie da się usunąć', async () => {
  await ready()
  noFolder()
  expect(psAs(stranger, `${SCHEDULER}; $s.GetFolder('\\').CreateFolder($own, $null) | Out-Null; Say 'założony'`)).toBe('założony')
  console.log(`folder obcego: ${rightsOf(`$s.GetFolder($own)`)}`)
  const one = await delayed('RS obcy folder')
  console.log(`folder po zmianie: ${rightsOf(`$s.GetFolder($own)`)}`)
  expect.soft(rightsOf(`$s.GetFolder($own)`)).toMatch(trusted)
  expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).DeleteTask('${one.task}', 0); Say 'usunięte'`)).toMatch(/BŁĄD/)
  expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).CreateFolder('moje', $null) | Out-Null; Say 'założony'`)).toMatch(/BŁĄD/)
  expect.soft(psAs(stranger, `${SCHEDULER}; $s.GetFolder($own).SetSecurityDescriptor('D:(A;;FA;;;WD)', 0); Say 'zmienione'`)).toMatch(/BŁĄD/)
  expect(ps(`${SCHEDULER}; $s.GetFolder($own).GetTasks(1).Count`)).toBe('1')
  await one.undo()
  expect(existsSync('C:\\Windows\\System32\\Tasks\\RegulatedSpace Test')).toBe(false)
})

test('folder zadań z 0.2.0: opóźnienia, które w nim są, zostają takie, jakie były', async () => {
  await ready()
  noFolder()
  // As 0.2.0 made it: without rights of its own, and a task in it with closed ones.
  ps(`${SCHEDULER}; $s.GetFolder('\\').CreateFolder($own, $null) | Out-Null
    $xml = '<?xml version="1.0" encoding="UTF-16"?><Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers/><Principals><Principal id="Author"><GroupId>S-1-5-32-545</GroupId><RunLevel>LeastPrivilege</RunLevel></Principal></Principals><Actions Context="Author"><Exec><Command>C:\\Windows\\System32\\where.exe</Command><Arguments>cmd</Arguments></Exec></Actions></Task>'
    $s.GetFolder('\\').RegisterTask("$own\\stare", $xml, 2, $null, $null, 4, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FRFX;;;BU)') | Out-Null`)
  const old = `$s.GetFolder($own).GetTask('stare')`
  const look = (): string => ps(`${SCHEDULER}; $t = ${old}; $t.GetSecurityDescriptor(7); $t.Xml; $t.Enabled`)
  console.log(`folder z 0.2.0: ${rightsOf(`$s.GetFolder($own)`)}\nzadanie: ${rightsOf(old)}`)
  const before = look()
  const one = await delayed('RS nowy wpis')
  expect.soft(rightsOf(`$s.GetFolder($own)`)).toMatch(trusted)
  expect(look()).toBe(before)
  // An ordinary account still sees both and the old one still starts.
  expect(psAs(stranger, `${SCHEDULER}; Say $s.GetFolder($own).GetTasks(0).Count`)).toBe('2')
  expect(ps(`${SCHEDULER}; ${old}.Run($null) | Out-Null; for ($i = 0; $i -lt 60 -and (${old}).LastTaskResult -ne 0; $i++) { Start-Sleep -Milliseconds 500 }; (${old}).LastTaskResult`)).toBe('0')
  await one.undo()
  // Not the helper's own any more, so the folder stays for it.
  expect(look()).toBe(before)
  noFolder()
})

const TRAPPED = 27
test('zmienna wstrzykująca kod dopisana w trakcie zgody: rs-setup i rs-admin nic nie robią', async () => {
  await ready()
  const pipe = await Pipe.open(TEST)
  const { ticketId } = await pipe.ask('ticket.test', { summary: 'zmienna' })
  pipe.close()
  const admin = (env: NodeJS.ProcessEnv = {}): Ran => run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', String(ticketId), '--summary', 'zmienna'], env)
  const remove = (env: NodeJS.ProcessEnv = {}): Ran => run(exe('helper-test', 'rs-setup'), ['remove'], env)
  const refused = (r: Ran): void => {
    expect.soft(r.code, r.out).toBe(TRAPPED)
    expect.soft(r.out).toContain('niczego nie zmienił')
  }
  const profiler = '{00000000-0000-0000-0000-000000000000}'
  // Already in the program, whoever took it back from the account meanwhile.
  for (const name of ['COR_PROFILER', 'cor_enable_profiling', 'COMPlus_Rs', 'APPDOMAIN_MANAGER_RS']) refused(admin({ [name]: profiler }))
  refused(remove({ COR_PROFILER: profiler }))
  // In the account, written after the agent has looked.
  try {
    ps(`Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '${profiler}'`)
    refused(admin())
    refused(remove())
  } finally {
    ps(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER`)
  }
  expect(service(TEST).exists).toBe(true)
  // Set by an administrator for the whole computer (a program that watches .NET does so): nobody's trick.
  const machine = `HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment`
  try {
    ps(`Set-ItemProperty '${machine}' COR_PROFILER '${profiler}'`)
    expect(run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', 'f'.repeat(32), '--summary', 'x'], { COR_PROFILER: profiler }).code).toBe(30)
    refused(admin({ COR_PROFILER: 'inny' }))
  } finally {
    ps(`Remove-ItemProperty '${machine}' COR_PROFILER`)
  }
  // The ticket was not used up by any of them.
  expect(admin().code).toBe(0)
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
