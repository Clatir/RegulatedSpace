/**
 * move.check and move.start with a real Samba, the server of most disks that stand at home. Windows shares its own folders by
 * other rules (system-przenoszenie-siec.spec.ts), and what only Samba refuses does not show there. Two versions of it run
 * here in WSL, each in a small Linux of its own; what came of a move is looked at from there. Windows CI only.
 */
import { expect, test } from '@playwright/test'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { NetPurged, NetWeighed } from '../../src/shared/net'
import type { PutItem, PutResult, QuarantineItem } from '../../src/shared/quarantine'
import { Agent, exe, holdService, PLACE as LOCAL, prepare, PROGRAMS, ps, ROOT, run, service, sleep, stopService, TEST, type Line, type Pipe } from './tools'

interface Server {
  name: string
  /** Of Alpine, whose branches keep their version of Samba. */
  image: string
  sha256: string
  /** What `smbd --version` has to begin with. */
  version: string
  port: number
  /** One name of this computer for each: Windows remembers the port with the name. The test helper takes no other. */
  host: string
}
const SERVERS: readonly Server[] = [
  // The version of Synology DSM 7.2. This branch of Alpine is closed, so it stays as it is.
  { name: 'rs-samba-stara', image: 'v3.16/releases/x86_64/alpine-minirootfs-3.16.9-x86_64.tar.gz', sha256: '74d6fbf7d0717457233b445ef1ae59a86c471f5f70fd53de78ebe34424aae3c0', version: '4.15.', port: 10446, host: '127.0.0.1' },
  // From 4.22 Samba asks whoever has the folder open to let go of it, and waits for the answer.
  { name: 'rs-samba-nowa', image: 'v3.24/releases/x86_64/alpine-minirootfs-3.24.4-x86_64.tar.gz', sha256: 'cdaa38cb8de3537967ee5b6c9b6cd00cc962da2b018e6eea48696bb274923012', version: '4.23.', port: 10447, host: 'localhost' }
]
/** `zwykly`: as Samba comes. `pelny`: as the makers of these servers set it, with room for all a file can have. */
const SHARES = ['zwykly', 'pelny'] as const
const LETTER = 'T:'
/** Another share, on a disk of this size. The program leaves a hundred MB of it free. */
const MB = 1024 * 1024
const SMALL = 200 * MB

const BASE = `${ROOT}\\samba`
const HERE = `${BASE}\\dysk`
const BACK = `${BASE}\\z powrotem`
const PROBA = join(PROGRAMS, 'proba.exe')
const MINUTE = 60_000
/** How long the agent waits for a silent server; two minutes in the ordinary build. */
const PATIENCE = 15_000
const PLACE = 'Oryginał leży tam, gdzie leżał.'

// ------------------------------------------------------------------ the servers

const wsl = (args: string[], input?: string, ms = 3 * MINUTE): string => {
  const r = spawnSync('wsl.exe', args, { input, encoding: 'utf8', timeout: ms, env: { ...process.env, WSL_UTF8: '1' }, windowsHide: true })
  if (r.status !== 0) throw new Error(`wsl ${args.join(' ')} (${r.status}): ${(input ?? '').slice(0, 300)}\n${r.stdout}\n${r.stderr}${r.error ? String(r.error) : ''}`)
  return r.stdout
}
/** The script goes in by the standard input: on the way through the command line its quotes would be lost. */
const linux = (s: Server, script: string): string => wsl(['-d', s.name, '-u', 'root', '--exec', 'sh', '-s'], `set -e\n${script}\n`).trim()

const settings = (s: Server): string => `[global]
  server string = NAS
  security = user
  map to guest = Never
  smb ports = ${s.port}
  load printers = no
  pid directory = /run
[rs-zwykly]
  path = /dane/zwykly
  read only = no
  valid users = nas
[rs-pelny]
  path = /dane/pelny
  read only = no
  valid users = nas
  vfs objects = acl_xattr streams_xattr
  ea support = yes
  store dos attributes = yes
  map archive = no
[rs-maly]
  path = /dane/maly
  read only = no
  valid users = nas
[rs-prawa]
  path = /dane/prawa
  read only = no
  valid users = nas
  vfs objects = acl_xattr
  acl_xattr:ignore system acls = yes
`

const running = new Map<string, ChildProcess>()
async function start(s: Server): Promise<void> {
  const from = Date.now()
  // In front, so that Windows does not put this Linux to sleep; it ends with its standard input, so also with this test.
  const p = spawn('wsl.exe', ['-d', s.name, '-u', 'root', '--exec', 'sh', '-c', 'mkdir -p /run/samba && exec smbd -F --no-process-group'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  let said = ''
  for (const o of [p.stdout, p.stderr]) o.on('data', (d: Buffer) => (said += d.toString('utf8')))
  running.set(s.name, p)
  while (!linux(s, `netstat -ltn | grep -c ':${s.port} ' || true`).match(/[1-9]/)) {
    if (Date.now() - from > MINUTE || p.exitCode !== null) throw new Error(`smbd (${s.name}): ${said}`)
    await sleep(250)
  }
}
async function install(s: Server): Promise<void> {
  const from = Date.now()
  const image = `${BASE}\\${s.name}.tar.gz`
  // Left by a run that was broken off.
  spawnSync('wsl.exe', ['--unregister', s.name], { windowsHide: true })
  if (!existsSync(image)) {
    const r = run('curl.exe', ['-sSfL', '--retry', '5', '--retry-all-errors', '-o', image, `https://dl-cdn.alpinelinux.org/alpine/${s.image}`])
    if (r.code !== 0) throw new Error(`${s.image}: ${r.out}`)
  }
  expect(createHash('sha256').update(readFileSync(image)).digest('hex'), s.image).toBe(s.sha256)
  wsl(['--import', s.name, `${BASE}\\${s.name}`, image, '--version', '2'])
  // The packages are signed, and the keys came with the image.
  linux(s, 'for i in 1 2 3 4 5; do apk add --no-cache samba-server samba-common-tools >/tmp/apk 2>&1 && exit 0; sleep 3; done; cat /tmp/apk; exit 1')
  const version = linux(s, 'smbd --version')
  console.log(`${s.name}: ${version}, ${Date.now() - from} ms`)
  expect(version).toContain(`Version ${s.version}`)
  linux(s, `mkdir -p /dane/zwykly /dane/pelny /dane/maly /dane/prawa /var/lib/samba/private /run/samba
mount -t tmpfs -o size=${SMALL},nr_inodes=200 tmpfs /dane/maly
adduser -D -H nas
chown -R nas /dane
cat > /etc/samba/smb.conf <<'E'
${settings(s)}E
printf 'nas12345\\nnas12345\\n' | smbpasswd -s -a nas`)
  await start(s)
}
/** The quarantine's folder on a server, as the test build names it. */
const KEPT = '$RegulatedSpace.Quarantine.siec Test'
/** Nobody answers and nobody hangs up. */
const silence = (s: Server): string => linux(s, 'killall -STOP smbd')
const speak = (s: Server): string => linux(s, 'killall -CONT smbd')

// net.exe and not PowerShell, whose commands for it take twenty seconds each on the machine of the tests.
const away = (): void => void run('net.exe', ['use', LETTER, '/delete', '/y'])
function connect(s: Server, share: string): void {
  away()
  const r = run('net.exe', ['use', LETTER, `\\\\${s.host}\\rs-${share}`, 'nas12345', '/user:nas', `/tcpport:${s.port}`, '/persistent:no'])
  if (r.code !== 0) throw new Error(`net use ${s.name} ${share}: ${r.out}`)
}

let pipe: Pipe | null = null
test.describe.configure({ timeout: 4 * MINUTE })
test.beforeAll(async () => {
  test.setTimeout(8 * MINUTE)
  prepare()
  // Only it can ask for the consent of Windows, without which nothing goes for good.
  const me = ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value')
  const set = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', LOCAL, '--test-owner', me])
  if (set.code !== 0) throw new Error(`instalacja: ${set.code} ${set.out}`)
  pipe = await holdService(TEST)
  if (!existsSync(PROBA)) {
    const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/out:${PROBA}`, resolve('helper/tests/move-windows/Proba.cs')])
    if (csc.code !== 0) throw new Error(csc.out)
  }
  for (const d of [HERE, BACK]) mkdirSync(d, { recursive: true })
  for (const s of SERVERS) await install(s)
})
test.afterAll(async () => {
  away()
  for (const s of SERVERS) {
    running.get(s.name)?.stdin?.end()
    spawnSync('wsl.exe', ['--unregister', s.name], { windowsHide: true })
  }
  pipe?.close()
  await stopService(TEST)
  if (service(TEST).exists) run(exe('helper-test', 'rs-setup'), ['remove'])
})

// ------------------------------------------------------------------ the agent

let agent: Agent
test.beforeEach(async () => {
  agent = Agent.open('helper-test')
  expect(await agent.ask('init')).toMatchObject({ ok: true })
})
test.afterEach(async () => {
  const said = agent.lines.filter((l) => l.type === 'log')
  if (said.length) console.log(said.map((l) => String(l.message).slice(0, 600)).join('\n'))
  await agent.close()
})

const rootOf = (path: string): string => (path.startsWith('C:') ? BASE : path.slice(0, 3))
const limits = (path: string, to: string, pause?: string): object => ({ from: rootOf(path), to: rootOf(to), pause, patience: PATIENCE })
const ended = (l: Line): boolean => ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type))
async function good(cmd: string, args: Record<string, unknown>): Promise<Line> {
  const r = await agent.ask(cmd, args, MINUTE)
  expect(r, `${cmd}: ${JSON.stringify(r)}`).toMatchObject({ ok: true })
  return r
}
/** Into the quarantine on the server; the id of each. */
async function put(paths: string[]): Promise<string[]> {
  const items = ((await good('files.measure', { paths })).items as PutItem[]).map(({ path, bytes, files, stamp }) => ({ path, record: 0, seq: 0, bytes, files, stamp }))
  const results = (await good('net.put', { items, reason: 'Test', keep: [] })).results as PutResult[]
  expect(results, JSON.stringify(results)).toEqual(paths.map((path) => ({ path, id: expect.any(String) })))
  return results.map((r) => r.id!)
}
const check = (path: string, to: string): Promise<Line> => agent.ask('move.check', { path, to, test: limits(path, to) })
async function move(path: string, to: string, at?: string, then?: (moveId: string) => unknown): Promise<Line> {
  const started = await agent.ask('move.start', { path, to, test: limits(path, to, at) }, 3 * MINUTE)
  if (!started.ok) return started
  const mine = (l: Line): boolean => l.moveId === started.moveId
  if (at) {
    const stop = await agent.until((l) => mine(l) && (l.type === 'move.test' || ended(l)), 2.5 * MINUTE)
    if (ended(stop)) return stop
    await then?.(String(started.moveId))
    await agent.ask('move.test.go')
  }
  return agent.until((l) => mine(l) && ended(l), 2.5 * MINUTE)
}
const done = async (path: string, to: string): Promise<void> => {
  const from = Date.now()
  const r = await move(path, to)
  console.log(`${path} → ${to}: ${Date.now() - from} ms`)
  expect(r, `${path} → ${to}: ${JSON.stringify(r)}`).toMatchObject({ type: 'move.done', path, to })
}

// ------------------------------------------------------------------ what lies there

const proba = (...args: string[]): string => {
  const r = run(PROBA, args, {}, 5 * MINUTE)
  if (r.code !== 0) throw new Error(`proba ${args.join(' ')}: ${r.out}`)
  return r.out
}
/** What is in a folder of the server and is not an ordinary file of somebody, as Linux sees it. */
const leftovers = (s: Server, share: string): string[] =>
  linux(s, `cd /dane/${share}; find . -name '~RegulatedSpace*'`)
    .split('\n')
    .filter(Boolean)
/** „path | contents | seconds of the change” of every file and „path | folder” of every folder; the same words for both sides. */
const behind = (s: Server, share: string, name: string): string[] =>
  linux(s, `cd "/dane/${share}/${name}"; find . -type f -exec sh -c 'for f; do echo "$f | $(sha256sum < "$f" | cut -c 1-64) | $(stat -c %Y "$f")"; done' sh {} +; find . -type d -mindepth 1 -exec sh -c 'for f; do echo "$f | folder | $(stat -c %Y "$f")"; done' sh {} +`)
    .split('\n')
    .sort()
const seconds = (path: string): number => Math.floor(statSync(path).mtimeMs / 1000)
const here = (top: string): string[] => {
  const all: string[] = []
  const walk = (folder: string): void => {
    for (const e of readdirSync(`${top}${folder}`, { withFileTypes: true })) {
      const [path, full] = [`${folder}/${e.name}`, `${top}${folder}/${e.name}`]
      if (e.isDirectory()) walk(path)
      all.push(`.${path} | ${e.isDirectory() ? 'folder' : createHash('sha256').update(readFileSync(full)).digest('hex')} | ${seconds(full)}`)
    }
  }
  walk('')
  return all.sort()
}
/** A folder as people have them, with dates of long ago, given anew with every call: reading a file here may be its last opening. */
function album(name: string, bytes = 3_000_001): string {
  const top = `${HERE}\\${name}`
  const laid = existsSync(top)
  const files: [string, number][] = [
    ['zdjęcie ąęśżźćńół.jpg', bytes],
    ['pusty.txt', 0],
    ['.ukryty jak w Linuksie', 11],
    ['Bardzo długa nazwa pliku, jakie nadają przeglądarki stronom zapisywanym na dysk – część pierwsza i ostatnia.html', 4097],
    ['2019\\Wakacje nad morzem\\raport [kopia] & reszta (1).docx', 70_000],
    ['2019\\Wakacje nad morzem\\emoji \u{1f600}.txt', 5],
    ['2019\\PUSTY i nie\\x.bin', 65_536],
    ...Array.from({ length: 40 }, (_, i): [string, number] => [`drobne\\plik ${i}.txt`, 100 + i])
  ]
  if (!laid) mkdirSync(`${top}\\2019\\całkiem pusty`, { recursive: true })
  for (const [f, size] of laid ? [] : files) {
    mkdirSync(join(top, f, '..'), { recursive: true })
    writeFileSync(`${top}\\${f}`, Buffer.alloc(size, f))
  }
  const date = (path: string, i: number): void => utimesSync(path, 1_400_000_000 + i * 86_400, 1_300_000_000 + i * 86_400)
  files.forEach(([f], i) => date(`${top}\\${f}`, i))
  ;['2019\\Wakacje nad morzem', '2019\\PUSTY i nie', '2019\\całkiem pusty', '2019', 'drobne', ''].forEach((f, i) => date(`${top}\\${f}`, 1000 + i))
  return top
}

// ------------------------------------------------------------------ the tests

for (const s of SERVERS)
  for (const share of SHARES)
    test(`samba: ${s.name}, udział ${share}: a folder and a file go there and back, and nothing else stays`, async () => {
      connect(s, share)
      const listed = here(album('Album'))
      const [folder, file] = [album('Album'), `${HERE}\\jeden plik.bin`]
      writeFileSync(file, Buffer.alloc(1_000_003, 'x'))
      utimesSync(file, 1_200_000_000, 1_234_567_890)
      const before = proba('picture', folder, 'exact')
      const opened = [file, `${folder}\\pusty.txt`, `${folder}\\drobne\\plik 7.txt`].map((f) => Math.floor(statSync(f).atimeMs / 1000))
      await test.step('pytanie przed przeniesieniem', async () => {
        for (const [path, to] of [[folder, `${LETTER}\\Album`], [file, `${LETTER}\\jeden plik.bin`]] as const) {
          const from = Date.now()
          const r = await check(path, to)
          console.log(`sprawdzenie: ${Date.now() - from} ms`, JSON.stringify(r.notes ?? r))
          expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
          // With the answer, not a moment after it.
          expect(leftovers(s, share)).toEqual([])
        }
      })
      await test.step('na serwer', async () => {
        await done(folder, `${LETTER}\\Album`)
        await done(file, `${LETTER}\\jeden plik.bin`)
        // First of all: to read a file here is to open it.
        expect(linux(s, `cd /dane/${share}; stat -c %X 'jeden plik.bin' 'Album/pusty.txt' 'Album/drobne/plik 7.txt'`).split('\n').map(Number), 'daty ostatniego otwarcia').toEqual(opened)
        expect(behind(s, share, 'Album')).toEqual(listed)
        expect(linux(s, `cd /dane/${share}; sha256sum < 'jeden plik.bin' | cut -c 1-64; stat -c %Y 'jeden plik.bin'`).split('\n')).toEqual([createHash('sha256').update(readFileSync(file)).digest('hex'), '1234567890'])
        expect(proba('picture', folder, 'exact'), 'oryginał').toBe(before)
      })
      await test.step('z serwera', async () => {
        await done(`${LETTER}\\Album`, `${BACK}\\Album`)
        await done(`${LETTER}\\jeden plik.bin`, `${BACK}\\jeden plik.bin`)
        expect(here(`${BACK}\\Album`)).toEqual(listed)
        expect(readFileSync(`${BACK}\\jeden plik.bin`).equals(readFileSync(file))).toBe(true)
        expect(seconds(`${BACK}\\jeden plik.bin`)).toBe(1_234_567_890)
        // The original on the server is for the quarantine to take.
        expect(behind(s, share, 'Album')).toEqual(listed)
      })
      // The same pattern elsewhere: the server changes a name inside folders that the program holds open.
      await test.step('kwarantanna na serwerze i z powrotem', async () => {
        const paths = [`${LETTER}\\Album`, `${LETTER}\\jeden plik.bin`]
        const ids = await put(paths)
        expect(linux(s, `cd /dane/${share}; ls -A`)).toBe(KEPT)
        expect(behind(s, share, `\\${KEPT}/${ids[0]!.slice(5)}/item`)).toEqual(listed)
        expect(((await good('net.list', { offset: 0 })).items as QuarantineItem[]).map((i) => i.path).sort()).toEqual(paths)
        expect((await good('net.restore', { ids })).results).toEqual(ids.map((id, i) => ({ id, path: paths[i] })))
        expect(linux(s, `cd /dane/${share}; ls -A`).split('\n')).toEqual(['Album', 'jeden plik.bin'])
        expect(behind(s, share, 'Album')).toEqual(listed)
      })
      expect(leftovers(s, share)).toEqual([])
      linux(s, `rm -rf /dane/${share}/Album "/dane/${share}/jeden plik.bin"`)
      rmSync(BACK, { recursive: true })
      mkdirSync(BACK)
    })

for (const s of SERVERS) {
  test(`samba: ${s.name}: a server that goes silent during the trial keeps no folder of it once it answers`, async () => {
    connect(s, 'pelny')
    const file = `${HERE}\\do próby.txt`
    writeFileSync(file, 'x')
    // Stopped the moment the folder of the trial appears.
    const caught = spawn('wsl.exe', ['-d', s.name, '-u', 'root', '--exec', 'sh', '-c', 'while :; do for f in /dane/pelny/~*; do [ -e "$f" ] && killall -STOP smbd && exit 0; done; done'], { stdio: 'ignore', windowsHide: true })
    await sleep(2000)
    const from = Date.now()
    const r = await check(file, `${LETTER}\\do próby.txt`)
    console.log(`cisza w próbie: ${Date.now() - from} ms`, JSON.stringify(r))
    caught.kill()
    expect(r).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('nie odpowiada') })
    // src/main/helper/client.ts gives move.check 30 seconds.
    expect(Date.now() - from).toBeLessThan(30_000)
    const [stayed] = leftovers(s, 'pelny')
    expect(stayed, 'test niczego nie złapał').toBeTruthy()
    // Where it lies, for whoever wonders what it is.
    await agent.until((l) => l.type === 'log' && String(l.message).includes(`${LETTER}\\${stayed!.slice(2)}`), 5000)
    speak(s)
    await expect.poll(() => leftovers(s, 'pelny'), { timeout: 2 * MINUTE, intervals: [1000] }).toEqual([])
    console.log(`zniknął po ${Date.now() - from} ms`)
    await done(file, `${LETTER}\\do próby.txt`)
    linux(s, `rm '/dane/pelny/do próby.txt'`)
  })

  test(`samba: ${s.name}: of a trial whose server was killed nothing stays once it is back`, async () => {
    connect(s, 'pelny')
    const [file, to] = [`${HERE}\\do próby.txt`, `${LETTER}\\do próby.txt`]
    writeFileSync(file, 'x')
    for (const who of ['ten sam program', 'następna próba'])
      await test.step(who, async () => {
        // Killed while the things of the trial lie in its folder: no server is left to take them away.
        const caught = spawn('wsl.exe', ['-d', s.name, '-u', 'root', '--exec', 'sh', '-c', 'while :; do for f in /dane/pelny/~*/a; do [ -e "$f" ] && killall -KILL smbd && exit 0; done; done'], { stdio: 'ignore', windowsHide: true })
        await sleep(2000)
        const r = await check(file, to)
        caught.kill()
        expect(r, JSON.stringify(r)).toMatchObject({ ok: false, code: 'blad' })
        console.log(`zabity w próbie (${who}): ${String(r.error)}\n${linux(s, 'cd /dane/pelny; find . -mindepth 2')}`)
        expect(leftovers(s, 'pelny'), 'test niczego nie złapał').toHaveLength(1)
        if (who === 'następna próba') {
          agent.child.kill('SIGKILL')
          await agent.gone()
          agent = Agent.open('helper-test')
          expect(await agent.ask('init')).toMatchObject({ ok: true })
        }
        running.get(s.name)!.stdin!.end()
        await start(s)
        if (who === 'następna próba') await expect.poll(async () => (await check(file, to)).ok, { timeout: 1.5 * MINUTE, intervals: [2000] }).toBe(true)
        await expect.poll(() => leftovers(s, 'pelny'), { timeout: 2 * MINUTE, intervals: [1000] }).toEqual([])
      })
  })

  test(`samba: ${s.name}: the folder of the trial goes with the connection and with the program`, async () => {
    connect(s, 'pelny')
    const [file, to] = [`${HERE}\\do próby.txt`, `${LETTER}\\do próby.txt`]
    writeFileSync(file, 'x')
    const looked = async (): Promise<Line> => {
      const started = await good('move.start', { path: file, to, test: limits(file, to, 'looked') })
      await agent.until((l) => l.moveId === started.moveId && l.type === 'move.test')
      expect(leftovers(s, 'pelny')).toHaveLength(1)
      return started
    }
    const started = await looked()
    away()
    // By itself: the program is still waiting for the test.
    await expect.poll(() => leftovers(s, 'pelny'), { timeout: 10_000 }).toEqual([])
    await agent.ask('move.test.go')
    const r = await agent.until((l) => l.moveId === started.moveId && ended(l), MINUTE)
    console.log(JSON.stringify(r))
    // Whole or not at all, and the original is still here.
    expect(linux(s, 'ls -A /dane/pelny')).toBe(r.type === 'move.done' ? 'do próby.txt' : '')
    expect(existsSync(file)).toBe(true)
    linux(s, "rm -f '/dane/pelny/do próby.txt'")
    connect(s, 'pelny')
    await looked()
    agent.child.kill('SIGKILL')
    await agent.gone()
    await expect.poll(() => leftovers(s, 'pelny'), { timeout: 10_000 }).toEqual([])
    expect(linux(s, 'ls -A /dane/pelny')).toBe('')
  })

  test(`samba: ${s.name}: a folder where one may add and not remove is refused, and keeps nothing of the trial`, async () => {
    connect(s, 'prawa')
    const [file, shut] = [`${HERE}\\do próby.txt`, `${LETTER}\\Tylko dodawanie`]
    writeFileSync(file, 'x')
    mkdirSync(shut)
    // Reading, writing and adding for everybody, and nothing else: icacls would leave the owner the full right Samba gave.
    ps(`$s = New-Object Security.AccessControl.DirectorySecurity; $s.SetSecurityDescriptorSddlForm('D:P(A;OICI;0x1201bf;;;WD)', 'Access'); [IO.Directory]::SetAccessControl('${shut}', $s)`)
    mkdirSync(`${shut}\\nie zniknie`)
    expect(() => rmdirSync(`${shut}\\nie zniknie`), 'prawa nie działają').toThrow()
    const r = await check(file, `${shut}\\do próby.txt`)
    const since = Date.now()
    const rest = (): string[] => linux(s, 'ls -AR "/dane/prawa/Tylko dodawanie"').split('\n').filter((l) => l && !l.endsWith(':'))
    console.log(JSON.stringify(r), rest().join(' | '), linux(s, 'smbstatus -L 2>&1 | tail -n +4 || true'))
    await expect.poll(rest, { timeout: MINUTE, intervals: [500] }).toEqual(['nie zniknie'])
    console.log(`po ${Date.now() - since} ms`)
    expect(r).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie pozwala Twojemu kontu tworzyć i usuwać plików') })
    linux(s, 'rm -r /dane/prawa/*')
  })

  test(`samba: ${s.name}: what leaves the quarantine for good is gone from the server, and the rest stays`, async () => {
    connect(s, 'pelny')
    const listed = here(album('Album'))
    for (const n of ['Album', 'Drugi']) cpSync(album('Album'), `${LETTER}\\${n}`, { recursive: true, preserveTimestamps: true })
    const [gone, stays] = (await put([`${LETTER}\\Album`, `${LETTER}\\Drugi`])) as [string, string]
    const w = (await good('net.weigh', { ids: [gone] })) as unknown as NetWeighed
    expect(w).toMatchObject({ files: 47, paths: [`${LETTER}\\Album`] })
    const t = await agent.service('net.ticket', { count: 1, files: w.files, bytes: w.bytes, paths: w.paths, proof: w.proof })
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
    const purge = (): Promise<Line> => agent.ask('net.purge', { ticketId: t.ticketId, ids: [gone] }, MINUTE)
    expect(await purge()).toMatchObject({ ok: false, code: 'zgoda' })
    // The account of CI is an administrator, so nobody has to click.
    expect(run(`${TEST.programs}\\rs-admin.exe`, ['run', '--ticket', String(t.ticketId), '--summary', String(t.summary)])).toMatchObject({ code: 0 })
    const r = (await purge()) as Line & NetPurged
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true, files: 47, bytes: w.bytes, results: [{ id: gone }] })
    expect(linux(s, `ls -A '/dane/pelny/${KEPT}'`)).toBe(stays.slice(5))
    expect((await good('net.restore', { ids: [stays] })).results).toEqual([{ id: stays, path: `${LETTER}\\Drugi` }])
    expect(behind(s, 'pelny', 'Drugi').filter((l) => !l.includes(' | folder | '))).toEqual(listed.filter((l) => !l.includes(' | folder | ')))
    linux(s, 'rm -r /dane/pelny/*')
  })

  test(`samba: ${s.name}: a move that was called off, or whose server went away, leaves the original and nothing half done`, async () => {
    connect(s, 'pelny')
    const folder = album('Album')
    const before = proba('picture', folder, 'exact')
    await test.step('przerwane', async () => {
      const r = await move(folder, `${LETTER}\\Album`, 'copied', (moveId) => agent.ask('move.cancel', { moveId }))
      expect(r, JSON.stringify(r)).toMatchObject({ type: 'move.cancelled' })
      expect(linux(s, 'ls -A /dane/pelny')).toBe('')
    })
    await test.step('serwer zamilkł i wrócił', async () => {
      let from = 0
      const r = await move(folder, `${LETTER}\\Album`, 'copied', () => {
        silence(s)
        from = Date.now()
      })
      console.log(`cisza: ${Date.now() - from} ms`, JSON.stringify(r))
      expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
      expect(Date.now() - from).toBeLessThan(1.5 * MINUTE)
      speak(s)
      const copies = leftovers(s, 'pelny')
      // What stays is said by name.
      for (const c of copies) expect(String(r.error)).toContain(c.slice(2))
      linux(s, 'rm -rf /dane/pelny/~*')
    })
    await test.step('serwer wyłączony i włączony', async () => {
      let from = 0
      const r = await move(folder, `${LETTER}\\Album`, 'copied', () => {
        running.get(s.name)!.stdin!.end()
        linux(s, 'killall -KILL smbd; sleep 1')
        from = Date.now()
      })
      console.log(`wyłączony: ${Date.now() - from} ms`, JSON.stringify(r))
      expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
      await start(s)
      linux(s, 'rm -rf /dane/pelny/~*')
      await expect.poll(async () => (await check(folder, `${LETTER}\\Album`)).ok, { timeout: 1.5 * MINUTE, intervals: [2000] }).toBe(true)
      await done(folder, `${LETTER}\\Album`)
      linux(s, 'rm -rf /dane/pelny/Album')
    })
    expect(proba('picture', folder, 'exact'), 'oryginał').toBe(before)
  })

  test(`samba: ${s.name}: a full server says that it is full`, async () => {
    connect(s, 'maly')
    const [big, small] = [`${HERE}\\duży.bin`, `${HERE}\\średni.bin`]
    writeFileSync(big, Buffer.alloc(150 * MB, 1))
    writeFileSync(small, Buffer.alloc(50 * MB, 2))
    const said: string[] = []
    const no = (r: Line): void => void said.push(`${r.type ?? r.code}: ${String(r.error)}`)
    no(await move(big, `${LETTER}\\duży.bin`))
    // It fills up while the file is on its way.
    no(await move(small, `${LETTER}\\średni.bin`, 'checked', () => linux(s, 'dd if=/dev/zero of=/dane/maly/cudzy bs=1M 2>/dev/null || true')))
    expect(linux(s, 'ls -A /dane/maly')).toBe('cudzy')
    // There is no room even for the folder of the trial.
    linux(s, 'mkdir /dane/maly/cudze; cd /dane/maly/cudze; i=0; while mkdir $i 2>/dev/null; do i=$((i + 1)); done')
    no(await check(small, `${LETTER}\\średni.bin`))
    console.log(said.join('\n'))
    for (const t of said) expect.soft(t).toMatch(/miejsc/)
    expect(linux(s, 'ls -A /dane/maly')).toBe('cudze\ncudzy')
    linux(s, 'rm -r /dane/maly/cud*')
  })
}

test('samba: a file that grows past 4 GB on its way is tried in a folder of a new name', async () => {
  const s = SERVERS[1]!
  connect(s, 'pelny')
  // In a folder: a file that moves alone and has changed is not copied again.
  const folder = `${HERE}\\Rosnący`
  const file = `${folder}\\rosnie.bin`
  mkdirSync(folder)
  writeFileSync(file, 'x')
  // Without it the whole length would be written on both sides.
  expect(run('fsutil.exe', ['sparse', 'setflag', file])).toMatchObject({ code: 0 })
  linux(s, 'rm -f /tmp/koniec; : > /tmp/proby')
  const watch = spawn('wsl.exe', ['-d', s.name, '-u', 'root', '--exec', 'sh', '-c', 'while [ ! -e /tmp/koniec ]; do for f in /dane/pelny/~*proba*; do [ -e "$f" ] || continue; grep -qxF "$f" /tmp/proby || echo "$f" >> /tmp/proby; done; done'], { stdio: 'ignore', windowsHide: true })
  await sleep(2000)
  const from = Date.now()
  const r = await move(folder, `${LETTER}\\Rosnący`, 'copied', () => truncateSync(file, 4 * 1024 * MB + 5))
  console.log(`ponad 4 GB: ${Date.now() - from} ms`, JSON.stringify(r))
  linux(s, 'touch /tmp/koniec')
  watch.kill()
  expect(r).toMatchObject({ type: 'move.done' })
  expect(linux(s, "stat -c %s '/dane/pelny/Rosnący/rosnie.bin'")).toBe(String(4 * 1024 * MB + 5))
  // The first one may still be on its way out when the second one is made.
  const names = linux(s, 'cat /tmp/proby').split('\n')
  expect(names, names.join('\n')).toHaveLength(2)
  expect(leftovers(s, 'pelny')).toEqual([])
  linux(s, "rm -r '/dane/pelny/Rosnący'")
  rmSync(folder, { recursive: true })
})
