/**
 * move.check, move.start and move.left with a network disk on one side or on both, on a real Windows that serves its own
 * folders to itself. What came of it is looked at from behind the server, on the disk it serves, and not through the network
 * and the code under test. Windows CI only.
 */
import { expect, test } from '@playwright/test'
import { execFile } from 'node:child_process'
import { closeSync, existsSync, linkSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { connect, createServer, type Socket } from 'node:net'
import { join, resolve } from 'node:path'
import type { MoveDone } from '../../src/shared/files'
import { Agent, prepare, ps, PROGRAMS, ROOT, run, sleep, type Line } from './tools'

const BASE = `${ROOT}\\przenoszenie-siec`
/** Things of this computer, and the folder behind the share N:, both on the disk with Windows. */
const HERE = `${BASE}\\dysk`
const NEAR = `${BASE}\\serwer`
/** Another disk: the folder behind the share O:, and a place that is not shared. */
// Not V:, where the tests of the disks of this computer have theirs: a part of the area can hold both files.
const DISK = 'S:\\'
const FAR = `${DISK}serwer`
const LOCAL = `${DISK}lokalne`
const VHD = `${ROOT}\\dysk-siec.vhdx`
const PROBA = join(PROGRAMS, 'proba.exe')
const PORT = 10445
/** A test that hangs ends by itself, long before the machine is taken away (`minut` in obszary-windows.yml). */
const MINUTE = 60_000
/** How long the agent waits for a silent server; two minutes in the ordinary build. */
const PATIENCE = 15_000
const TRIAL = /^~RegulatedSpace proba [0-9a-f]{32}\.tmp$/
const TEMPORARY = /^~RegulatedSpace [0-9a-f]{32}\.tmp$/
const PLACE = 'Oryginał leży tam, gdzie leżał.'

// ------------------------------------------------------------------ what a tree is

const proba = (...args: string[]): string => {
  const r = run(PROBA, args, {}, 300_000)
  if (r.code !== 0) throw new Error(`proba ${args.join(' ')}: ${r.out}`)
  return r.out
}
const exact = (path: string): string => proba('picture', path, 'exact')
/** The folder nobody may write to keeps the date of the last opening for itself. */
const closed = (text: string): string => text.replace(/^(\\Tylko odczyt.*?) \| otw \d+/gm, '$1')
/** Without what a server decides for itself: rights, and on a server also how its disk packs things. */
const picture = (path: string, server: boolean): string =>
  closed(proba('picture', path))
    .replace(/ \| prawa [^|\n]*/g, '')
    .replace(/ \| atr ([0-9a-f]+)/g, (_, a: string) => ` | atr ${(parseInt(a, 16) & (server ? ~0x800 : ~0)).toString(16)}`)
    .replace(server ? / skompresowany/g : /$^/g, '')
const same = (is: string, was: string, what: string): void => {
  if (is === was) return
  const fields = (text: string): Map<string, string[]> => new Map(text.trim().split('\n').map((l) => l.split(' | ').map((f) => f.trim())).map((f) => [f[0]!, f.slice(1)]))
  const [a, b] = [fields(is), fields(was)]
  const lines: string[] = []
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    const [now, before] = [a.get(path), b.get(path)]
    const differs = (x?: string[], y?: string[]): string => (x ? x.filter((f) => !y?.includes(f)).join(' | ').slice(0, 400) : 'nie ma')
    if (differs(now, before) || differs(before, now)) lines.push(`${path.length > 90 ? `${path.slice(0, 40)}…${path.slice(-40)}` : path}\n    jest: ${differs(now, before)}\n    było: ${differs(before, now)}`)
  }
  throw new Error(`${what} (${lines.length}):\n${lines.slice(0, 12).join('\n')}`)
}
/**
 * The date of the last opening of a folder on a server: the agent asks the server to leave it alone, as on a disk of this
 * computer, and still some folders get a new one, not always the same ones. Why is not known, so move.check says that it may
 * change, and the first test looks for that sentence.
 */
const listed = (text: string): string => text.replace(/^(?!.* \| plik nr ).*$/gm, (folder) => folder.replace(/ \| otw \d+/, ''))
const untouched = (path: string, before: string, what: string): void => {
  const plain = (text: string): string => (path.startsWith(NEAR) ? listed(closed(text)) : closed(text))
  same(plain(exact(path)), plain(before), `${what}: oryginał się zmienił`)
}
const tree = (path: string, megabytes: number): string => {
  if (!existsSync(path)) {
    const made = proba('tree', path, String(megabytes), 'siec')
    console.log(made)
    expect(made, 'maszyna odmówiła zbyt wielu przypadków').not.toMatch(/(BRAK[^]*){3}/)
  }
  return path
}

// ------------------------------------------------------------------ servers and disks

// With net.exe: the commands of PowerShell for it take twenty seconds each on the machine of the tests.
const net = (...args: string[]): boolean => run('net.exe', args).code === 0
const me = run('whoami.exe', []).out.trim()
const share = (name: string, path: string, right = 'FULL'): void => {
  if (net('share', name)) return
  const r = run('net.exe', ['share', `${name}=${path}`, `/GRANT:${me},${right}`])
  if (r.code !== 0) throw new Error(`net share ${name}: ${r.out}`)
}
/** This account may only look there. */
const shareToRead = (name: string, path: string): void => share(name, path, 'READ')
const unshare = (name: string): void => {
  const r = run('net.exe', ['share', name, '/delete', '/y'])
  if (r.code !== 0) throw new Error(`net share ${name} /delete: ${r.out}`)
}
/** Not with `spawnSync`: the way through this test (Between) has to keep working meanwhile. */
const use = (...args: string[]): Promise<void> => new Promise((ok, no) => execFile('net.exe', ['use', ...args], (e, out, err) => (e ? no(new Error(`net use ${args.join(' ')}: ${out}${err}`)) : ok())))
const letter = async (name: string, address: string, ...more: string[]): Promise<void> => {
  if (!net('use', name)) await use(name, address, ...more)
}
const diskpart = (...lines: string[]): void => {
  const file = `${ROOT}\\diskpart-siec.txt`
  writeFileSync(file, lines.join('\r\n'))
  const r = run('diskpart.exe', ['/s', file])
  if (r.code !== 0) throw new Error(`diskpart: ${r.out}`)
}
const disk = (file: string, fs: string, at: string): void => {
  if (existsSync(`${at}:\\`)) return
  if (existsSync(file)) diskpart(`select vdisk file=${file}`, 'attach vdisk')
  else diskpart(`create vdisk file=${file} maximum=1500 type=expandable`, `select vdisk file=${file}`, 'attach vdisk', 'create partition primary', `format fs=${fs} quick label=RSSIEC`, `assign letter=${at}`)
}

/** A cable between the program and the server of this machine that can be cut or go quiet. */
class Between {
  private readonly all = new Set<Socket>()
  private quiet = false
  private readonly server = createServer((a) => {
    const b = connect({ host: '127.0.0.1', port: 445 })
    for (const [from, to] of [[a, b], [b, a]] as const) {
      this.all.add(from)
      from.setNoDelay()
      from.on('data', (d) => void to.write(d))
      from.on('error', () => undefined)
      from.on('close', () => {
        this.all.delete(from)
        to.destroy()
      })
      if (this.quiet) from.pause()
    }
  })
  open(): Promise<void> {
    return new Promise((ok) => this.server.listen(PORT, ok))
  }
  freeze(): void {
    this.quiet = true
    for (const s of this.all) s.pause()
  }
  thaw(): void {
    this.quiet = false
    for (const s of this.all) s.resume()
  }
  close(): void {
    this.server.close()
    for (const s of this.all) s.destroy()
  }
}

test.describe.configure({ timeout: 4 * MINUTE })
test.beforeAll(async () => {
  test.setTimeout(4 * MINUTE)
  prepare()
  if (!existsSync(PROBA)) {
    const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/out:${PROBA}`, resolve('helper/tests/move-windows/Proba.cs')])
    if (csc.code !== 0) throw new Error(csc.out)
  }
  console.log(run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '0']).out)
  disk(VHD, 'ntfs', DISK[0]!)
  for (const d of [HERE, NEAR, FAR, LOCAL]) mkdirSync(d, { recursive: true })
  share('rs-near', NEAR)
  share('rs-far', FAR)
  await letter('N:', '\\\\localhost\\rs-near')
  await letter('O:', '\\\\localhost\\rs-far')
})

// ------------------------------------------------------------------ the agent

let agent: Agent
async function fresh(): Promise<Agent> {
  agent = Agent.open('helper-test')
  expect(await agent.ask('init')).toMatchObject({ ok: true })
  return agent
}
/** What one test left must not decide about the next; each of them looks for leftovers of its own. */
test.beforeEach(() => {
  for (const d of [FAR, LOCAL, NEAR]) for (const n of leftovers(d)) wipe(`${d}\\${n}`)
})
test.afterEach(async () => {
  const slow = agent?.lines.filter((l) => l.type === 'log') ?? []
  if (slow.length) console.log(slow.map((l) => String(l.message).slice(0, 600)).join('\n'))
  await agent?.close()
})

const rootOf = (path: string): string => (path.startsWith('\\\\') ? path.split('\\').slice(0, 4).join('\\') : path.startsWith('C:') ? BASE : path.slice(0, 3))
const limits = (path: string, to: string, pause?: string): object => ({ from: rootOf(path), to: rootOf(to), pause, patience: PATIENCE })
const ended = (l: Line): boolean => ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type))

interface Pause {
  at: 'checked' | 'copied' | 'compared' | 'ready' | 'named'
  then: (moveId: string) => unknown
}
async function move(path: string, to: string, pause?: Pause): Promise<Line> {
  const started = await agent.ask('move.start', { path, to, test: limits(path, to, pause?.at) }, 180_000)
  if (!started.ok) return started
  if (pause) {
    const at = await agent.until((l) => l.moveId === started.moveId && (l.type === 'move.test' || ended(l)), 2.5 * MINUTE)
    // It ended before the test could do anything: that is the answer.
    if (ended(at)) return at
    await pause.then(String(started.moveId))
    // Calling it off ends the pause too.
    await agent.ask('move.test.go')
  }
  return agent.until((l) => l.moveId === started.moveId && ended(l), 2.5 * MINUTE)
}
const check = (path: string, to: string): Promise<Line> => agent.ask('move.check', { path, to, test: limits(path, to) })
const notes = async (path: string, to: string): Promise<string[]> => {
  const r = await check(path, to)
  expect(r, `${path} → ${to}: ${JSON.stringify(r)}`).toMatchObject({ ok: true })
  const all = r.notes as string[]
  // The window lists them keyed by the sentence itself (MoveDialog.tsx).
  expect(new Set(all).size, all.join('\n')).toBe(all.length)
  return all
}
const left = async (): Promise<string[]> => {
  const r = await agent.ask('move.left')
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return (r.items as { path: string }[]).map((i) => i.path)
}
/** Copies without a name and folders of a trial, behind the server and on the disk here. */
const leftovers = (folder: string): string[] => readdirSync(folder).filter((n) => n.startsWith('~RegulatedSpace'))
const wipe = (path: string): void => {
  const shut = `${path}\\Tylko odczyt`
  if (existsSync(shut)) ps(`icacls '${shut}' /reset /T /Q | Out-Null`)
  // A name the server still holds for a moment after the last handle is closed.
  rmSync(path, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
}

// ------------------------------------------------------------------ the tests

// The area is cut in parts by the order of the tests (obszary-windows.yml), so the longest one stands first.
test('network: a server that stops answering does not hang anything', async () => {
  test.setTimeout(7 * MINUTE)
  const mine = tree(`${HERE}\\Mały`, 8)
  const before = exact(mine)
  const between = new Between()
  await between.open()
  await letter('X:', '\\\\127.0.0.1\\rs-far', `/tcpport:${PORT}`)
  await fresh()
  const quiet = async (at: Pause['at'], then?: (moveId: string) => unknown): Promise<[Line, number]> => {
    let from = 0
    const r = await move(mine, 'X:\\Cisza', {
      at,
      then: (moveId) => {
        between.freeze()
        from = Date.now()
        if (then) setTimeout(() => void then(moveId), 3000)
      }
    })
    const took = Date.now() - from
    console.log(`cisza (${at}${then ? ', z przerwaniem' : ''}): ${took} ms`, JSON.stringify(r))
    untouched(mine, before, `cisza: ${at}`)
    return [r, took]
  }
  /** What is there once the server answers again, and that the program knows it. */
  const after = async (r: Line, at: string): Promise<void> => {
    between.thaw()
    let shown: string[] = []
    for (let i = 0; i < 40; i++) {
      shown = await left()
      if (shown.length === leftovers(FAR).length) break
      await sleep(1000)
    }
    expect(shown, at).toEqual(leftovers(FAR).map((n) => `X:\\${n}`))
    if (existsSync(`${FAR}\\Cisza`)) same(picture(`${FAR}\\Cisza`, true), picture(mine, true), `${at}: kopia pod nazwą`)
    for (const n of [...leftovers(FAR), 'Cisza']) {
      if (existsSync(`${FAR}\\${n}`) && r.type !== 'move.done') expect(String(r.error), at).toContain(`X:\\${n}`)
      wipe(`${FAR}\\${n}`)
    }
  }
  try {
    for (const at of ['checked', 'copied', 'ready'] as const)
      await test.step(at, async () => {
        const [r, took] = await quiet(at)
        expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
        expect(took).toBeLessThan(1.5 * MINUTE)
        if (at === 'checked') {
          // The server is still silent and the files on it are only now being closed: the answer has not waited for that, and
          // the next move does not either. The log says how long each closing takes.
          const small = `${HERE}\\obok ciszy.txt`
          writeFileSync(small, 'x')
          expect(await move(small, `${LOCAL}\\obok ciszy.txt`)).toMatchObject({ type: 'move.done' })
          rmSync(`${LOCAL}\\obok ciszy.txt`)
          await sleep(1.25 * MINUTE)
        }
        await after(r, at)
      })
    await test.step('przerwane w ciszy', async () => {
      const [r, took] = await quiet('copied', (moveId) => agent.ask('move.cancel', { moveId }))
      expect(r).toMatchObject({ type: 'move.cancelled' })
      // Called off three seconds after the server went silent; the opening that waits for it cannot be, and is left behind.
      expect(took).toBeLessThan(15_000)
      await after(r, 'przerwane')
    })
    await test.step('przerwane w ciszy, gdy kopia dostaje nazwę', async () => {
      const [r, took] = await quiet('ready', (moveId) => agent.ask('move.cancel', { moveId }))
      // The new name was left on its way and may still come, so both names are said.
      expect(r).toMatchObject({ type: 'move.cancelled', error: expect.stringContaining('nie wiadomo, czy dostała już swoją nazwę') })
      expect(took).toBeLessThan(45_000)
      await after(r, 'przerwane przy nazwie')
    })
    await test.step('okno dostaje odpowiedź, zanim przestanie czekać, a inne przenoszenie rusza od razu', async () => {
      // One copy that stayed there, so that move.left has something to ask the silent server about.
      const r = await move(mine, 'X:\\Cisza', { at: 'copied', then: () => between.close() })
      expect(r).toMatchObject({ type: 'move.failed' })
      const deaf = createServer(() => undefined)
      await new Promise<void>((ok) => void deaf.listen(PORT, ok))
      const small = `${HERE}\\mały plik.txt`
      writeFileSync(small, 'x')
      const from = Date.now()
      const asked = Promise.all([check(small, 'X:\\mały plik.txt'), left()])
      await sleep(500)
      expect(await move(small, `${LOCAL}\\mały plik.txt`)).toMatchObject({ type: 'move.done' })
      const free = Date.now() - from
      const [no, none] = await asked
      console.log(`przenoszenie obok: ${free} ms, odpowiedzi: ${Date.now() - from} ms`, JSON.stringify(no))
      // src/main/helper/client.ts gives move.check 30 seconds.
      expect(Date.now() - from).toBeLessThan(30_000)
      expect(free).toBeLessThan(5000)
      expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('Dysk X: nie odpowiada.') })
      expect(none).toEqual([])
      rmSync(`${LOCAL}\\mały plik.txt`)
      deaf.close()
    })
  } finally {
    between.close()
    await use('X:', '/delete', '/y').catch(() => undefined)
    for (const n of leftovers(FAR)) wipe(`${FAR}\\${n}`)
  }
  // The copy is gone and its share answers by its address, without the letter: the program forgets it.
  expect(await left()).toEqual([])
})

test('network: to a server, from it and between two the copy is the same, and the original is as it was', async () => {
  const [mine, theirs] = [tree(`${HERE}\\Wszystko`, 40), tree(`${NEAR}\\Wszystko`, 40)]
  await fresh()
  for (const [what, path, to, original, copy] of [
    ['na dysk sieciowy', mine, 'O:\\Na dysk', mine, `${FAR}\\Na dysk`],
    ['na adres', mine, '\\\\localhost\\rs-far\\Na adres', mine, `${FAR}\\Na adres`],
    ['z dysku sieciowego', 'N:\\Wszystko', `${LOCAL}\\Z sieci`, theirs, `${LOCAL}\\Z sieci`],
    ['między serwerami', 'N:\\Wszystko', 'O:\\Między', theirs, `${FAR}\\Między`]
  ] as const)
    await test.step(what, async () => {
      const [before, wanted] = [exact(original), picture(original, copy.startsWith(FAR))]
      const said = (await notes(path, to)).some((n) => n.includes('Data ostatniego otwarcia folderów'))
      expect(said, 'uprzedzenie o dacie otwarcia').toBe(original === theirs)
      const from = Date.now()
      const at = agent.lines.length
      const end = await move(path, to)
      console.log(`${what}: ${Date.now() - from} ms`, JSON.stringify(end))
      // The window takes the original to the quarantine by this path, with the numbers it had from files.measure.
      expect(end).toMatchObject({ type: 'move.done', path, to, shared: false, ...(path.startsWith('N:') && { record: 0, seq: 0 }) })
      const dated = said ? listed : (text: string): string => text
      const is = picture(copy, copy.startsWith(FAR))
      same(dated(is), dated(wanted), `${what}: kopia różni się od oryginału`)
      if (said) console.log('data otwarcia samego folderu w kopii jak w oryginale:', is.split('\n')[0] === wanted.split('\n')[0])
      untouched(original, before, what)
      for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
      expect(new Set(agent.lines.slice(at).filter((l) => l.type === 'move.progress').map((l) => l.phase))).toEqual(new Set(['check', 'copy', 'compare']))
      expect(await left()).toEqual([])
      wipe(copy)
    })
})

test('network: one file, and a file whose other name stays behind', async () => {
  await fresh()
  const file = `${NEAR}\\jeden.bin`
  writeFileSync(file, Buffer.alloc(3_000_001, 7))
  const before = exact(file)
  expect(await move('N:\\jeden.bin', 'O:\\pod nową nazwą.bin')).toMatchObject({ type: 'move.done', files: 1, shared: false, record: 0, seq: 0 })
  same(picture(`${FAR}\\pod nową nazwą.bin`, true), picture(file, true), 'kopia pliku')
  untouched(file, before, 'plik')
  linkSync(file, `${NEAR}\\ten sam plik.bin`)
  const end = (await move('N:\\jeden.bin', `${LOCAL}\\jeden.bin`)) as unknown as MoveDone
  expect(end).toMatchObject({ type: 'move.done', shared: true })
  for (const f of [`${FAR}\\pod nową nazwą.bin`, `${LOCAL}\\jeden.bin`, `${NEAR}\\ten sam plik.bin`]) rmSync(f)
})

test('network: before the start the window hears what the server decides, and the trial leaves nothing', async () => {
  tree(`${HERE}\\Mały`, 8)
  tree(`${NEAR}\\Mały`, 8)
  await fresh()
  const from = Date.now()
  const far = await notes(`${HERE}\\Mały`, 'O:\\Mały')
  console.log(`${Date.now() - from} ms`, far)
  expect(far).toContainEqual(expect.stringContaining('decyduje serwer'))
  expect(far.join(' '), 'serwer Windowsa przechowuje strumienie, daty i oznaczenia').not.toMatch(/strumieni|daty|oznaczeń/)
  expect(await notes('N:\\Mały', `${LOCAL}\\Mały`)).toEqual([expect.stringContaining('Data ostatniego otwarcia folderów'), expect.stringContaining('prawa dostępu nowego folderu')])
  for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
  for (const [path, to, code, why] of [
    [`${HERE}\\Mały`, 'O:\\nie ma\\x', 'brak', 'Nie ma takiego'],
    ['N:\\nie ma', `${LOCAL}\\x`, 'brak', 'Nie ma takiego'],
    [`${HERE}\\Mały`, 'O:\\nul', 'odmowa', 'zastrzeżona'],
    ['N:\\', `${LOCAL}\\x`, 'odmowa', 'cały dysk sieciowy']
  ] as const) {
    const r = await check(path, to)
    expect.soft(r, `${path} → ${to}`).toMatchObject({ ok: false, code })
    expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  }
  mkdirSync(`${FAR}\\zajęte`, { recursive: true })
  expect(await move(`${HERE}\\Mały`, 'O:\\zajęte')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('niczego nie nadpisuje') })
  rmSync(`${FAR}\\zajęte`, { recursive: true })
})

test('network: of what an ended trial left on the server only a folder of exactly that name goes, with nothing of anybody in it', async () => {
  const place = `${FAR}\\Po próbie`
  const file = `${HERE}\\do próby.txt`
  mkdirSync(place)
  writeFileSync(file, 'x')
  const name = (digits: string, end = '.tmp'): string => `~RegulatedSpace proba ${digits}${end}`
  const hex = (first: string, length = 32): string => first.padEnd(length, '0a1b2c3d')
  const [empty, full, open, link, plain] = ['1', '2', '3', '4', '5'].map((n) => name(hex(n))) as [string, string, string, string, string]
  // Ended just when the file of the trial had its second name: that one does not go by itself.
  const [second, long, more] = ['c', 'd', 'e'].map((n) => name(hex(n))) as [string, string, string]
  const alike = [name(hex('6', 31)), name(hex('7', 33)), name(hex('g')), name(hex('8'), '.tmp — kopia'), `x${name(hex('9'))}`, name(hex('a'), ''), `~RegulatedSpace ${hex('b')}.tmp`]
  for (const n of [empty, full, open, second, long, more, ...alike]) mkdirSync(`${place}\\${n}`)
  writeFileSync(`${place}\\${full}\\praca.docx`, 'praca')
  writeFileSync(`${place}\\${plain}`, 'plik')
  for (const [n, text] of [[second, '\0'], [long, 'praca'], [more, '\0']] as const) writeFileSync(`${place}\\${n}\\c`, text)
  writeFileSync(`${place}\\${more}\\d`, '')
  symlinkSync(NEAR, `${place}\\${link}`, 'junction')
  const there = (): string[] => readdirSync(place).sort()
  const all = there()
  expect(all).toHaveLength(15)
  await fresh()
  const held = openSync(`${place}\\${open}`, 'r')
  try {
    await notes(file, 'O:\\Po próbie\\x.txt')
    // The folder of the new trial goes with its last handle, a moment after the answer.
    await expect.poll(there, { timeout: 15_000 }).toEqual(all.filter((n) => n !== empty && n !== second))
  } finally {
    closeSync(held)
  }
  expect(readFileSync(`${place}\\${full}\\praca.docx`, 'utf8')).toBe('praca')
  expect(readFileSync(`${place}\\${plain}`, 'utf8')).toBe('plik')
  expect([readFileSync(`${place}\\${long}\\c`, 'utf8'), readdirSync(`${place}\\${more}`)]).toEqual(['praca', ['c', 'd']])
  expect(existsSync(`${place}\\${link}`) && existsSync(NEAR)).toBe(true)
  // Nobody has it open any more; the rest stays also then.
  await notes(file, 'O:\\Po próbie\\x.txt')
  await expect.poll(there, { timeout: 15_000 }).toEqual(all.filter((n) => n !== empty && n !== second && n !== open))
  // Only the link itself, or everything behind it would go with the folder.
  rmdirSync(`${place}\\${link}`)
  rmSync(place, { recursive: true })
})

test('network: what must not move is refused before anything is written', async () => {
  await fresh()
  const make = (name: string, script = ''): string => {
    const p = `${NEAR}\\odmowy\\${name}`
    mkdirSync(p, { recursive: true })
    writeFileSync(`${p}\\plik.txt`, 'treść')
    if (script) ps(script.replaceAll('$p', p))
    return `N:\\odmowy\\${name}`
  }
  const refused = async (path: string, to: string, code: string, why: string): Promise<void> => {
    const r = await move(path, to)
    expect.soft(r, `${path} → ${to}`).toMatchObject({ code })
    expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
  }
  const junction = "New-Item -ItemType Junction '$p\\link' -Target 'C:\\Windows' | Out-Null"
  await refused(make('junction', junction), 'O:\\x', 'odmowa', 'dowiązanie')
  // The server would follow it by itself and without a word.
  await refused(`${make('na ścieżce', junction)}\\link\\Fonts`, 'O:\\x', 'odmowa', 'dowiązanie')
  await refused(make('kod', "New-Item -ItemType Directory '$p\\a\\.git' | Out-Null"), 'O:\\x', 'odmowa', 'repozytorium')
  await refused(`${make('w kodzie', "New-Item -ItemType Directory '$p\\.git','$p\\w środku' | Out-Null")}\\w środku`, 'O:\\x', 'odmowa', 'repozytorium')
  await refused(make('szyfrowany', "[IO.File]::Encrypt('$p\\plik.txt')"), 'O:\\x', 'odmowa', 'zaszyfrowane')
  make('#recycle')
  await refused('N:\\odmowy\\#recycle\\plik.txt', 'O:\\x', 'odmowa', 'serwer prowadzi sam')
  const plain = make('zwykły')
  const open = openSync(`${NEAR}\\odmowy\\zwykły\\plik.txt`, 'r+')
  await refused(plain, 'O:\\x', 'uzywane', 'otwarty')
  closeSync(open)
  // A name this server does not take: known from the trial, not after an hour of copying.
  const named = `${HERE}\\nazwy`
  mkdirSync(named, { recursive: true })
  writeFileSync(`\\\\?\\${named}\\CON`, 'x')
  await refused(named, 'O:\\x', 'odmowa', 'nie przyjmuje takiej nazwy: „CON”')
  expect(readdirSync(FAR).filter((n) => n === 'x')).toEqual([])
  for (const d of [FAR, LOCAL, NEAR]) expect(leftovers(d), d).toEqual([])
})

test('network: an original that could not be taken away afterwards is not copied', async () => {
  const path = `${NEAR}\\prawa`
  mkdirSync(`${path}\\w środku`, { recursive: true })
  writeFileSync(`${path}\\w środku\\plik.txt`, 'treść')
  await fresh()
  const refused = async (from: string, why: string): Promise<void> => {
    for (const r of [await check(from, `${LOCAL}\\x`), await move(from, `${LOCAL}\\x`)]) expect.soft(r, from).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining(why) })
  }
  shareToRead('rs-read', path)
  await refused('\\\\localhost\\rs-read\\w środku', 'tylko czytać')
  await refused('\\\\localhost\\rs-read\\w środku\\plik.txt', 'tylko czytać')
  unshare('rs-read')
  // May write inside, but not make a folder in the root, where the quarantine is.
  share('rs-root', path)
  ps(`icacls '${path}' /deny ((whoami) + ':(AD)') | Out-Null`)
  await refused('\\\\localhost\\rs-root\\w środku', 'w głównym folderze')
  ps(`icacls '${path}' /remove:d (whoami) | Out-Null`)
  expect(await move('\\\\localhost\\rs-root\\w środku\\plik.txt', `${LOCAL}\\x`)).toMatchObject({ type: 'move.done' })
  unshare('rs-root')
  expect(readFileSync(`${LOCAL}\\x`, 'utf8')).toBe('treść')
  // It was only asked: no folder of the quarantine came of it.
  expect(readdirSync(path)).toEqual(['w środku'])
  rmSync(`${LOCAL}\\x`)
  expect(leftovers(LOCAL)).toEqual([])
})

test('network: files from before 1980 and after 2038 keep their dates on both ways', async () => {
  await fresh()
  for (const [year, name] of [[1970, 'stary.txt'], [2050, 'przyszły.txt']] as const) {
    for (const folder of [HERE, NEAR]) {
      mkdirSync(`${folder}\\Daty`, { recursive: true })
      for (const f of [`${folder}\\${name}`, `${folder}\\Daty\\${name}`]) {
        writeFileSync(f, name)
        ps(`$f = Get-Item '${f}'; $f.CreationTime = '${year}-03-01'; $f.LastWriteTime = '${year}-03-02'; $f.LastAccessTime = '${year}-03-03'`)
      }
    }
    for (const [path, to, original, copy] of [
      [`${HERE}\\${name}`, `O:\\${name}`, `${HERE}\\${name}`, `${FAR}\\${name}`],
      [`N:\\${name}`, `${LOCAL}\\${name}`, `${NEAR}\\${name}`, `${LOCAL}\\${name}`],
      [`${HERE}\\Daty`, 'O:\\Daty', `${HERE}\\Daty`, `${FAR}\\Daty`]
    ] as const) {
      const before = picture(original, true)
      const end = await move(path, to)
      expect(end, `${path} → ${to}: ${JSON.stringify(end)}`).toMatchObject({ type: 'move.done' })
      same(picture(copy, true), before, `${path}: daty`)
      rmSync(copy, { recursive: true })
    }
  }
})

test('network: one place under two names is one place', async () => {
  tree(`${HERE}\\Mały`, 8)
  const near = tree(`${NEAR}\\Mały`, 8)
  share('rs-deep', `${near}\\Pusty`)
  await letter('P:', '\\\\localhost\\rs-near')
  await letter('R:', '\\\\localhost\\rs-near\\Mały\\Pusty')
  await fresh()
  const [disk, itself] = ['ten sam dysk', 'trafiłaby do samej siebie']
  for (const [path, to, why] of [
    [`${HERE}\\Mały`, 'N:\\x', disk],
    [near, 'N:\\Mały\\Pusty\\x', itself],
    ['N:\\Mały', `${near}\\Pusty\\x`, itself],
    ['N:\\Mały', `${HERE}\\x`, disk],
    ['N:\\Mały', 'N:\\x', disk],
    ['N:\\Mały', 'P:\\x', disk],
    ['N:\\Mały', 'P:\\Mały\\Pusty\\x', itself],
    ['N:\\Mały', '\\\\localhost\\rs-near\\Mały\\Pusty\\x', itself],
    // Another name of the same server: only what was written there tells.
    ['N:\\Mały', '\\\\127.0.0.1\\rs-near\\Mały\\Pusty\\x', itself],
    ['N:\\Mały', '\\\\127.0.0.1\\rs-near\\x', disk],
    ['N:\\Mały', '\\\\localhost\\rs-deep\\x', itself],
    ['N:\\jeden plik.txt', '\\\\localhost\\rs-deep\\x', disk],
    // A letter that stands for a folder of the same share.
    ['R:\\W środku', 'N:\\x', disk],
    ['N:\\Mały', 'R:\\x', itself]
  ] as const) {
    if (path.endsWith('.txt')) writeFileSync(`${NEAR}\\jeden plik.txt`, 'x')
    for (const r of [await check(path, to), await move(path, to)]) {
      expect.soft(r, `${path} → ${to}`).toMatchObject({ ok: false, code: 'odmowa' })
      expect.soft(String(r.error), `${path} → ${to}`).toContain(why)
    }
  }
  expect(readdirSync(`${near}\\Pusty`)).toEqual(['W środku'])
  expect(leftovers(NEAR)).toEqual([])
  unshare('rs-deep')
  await use('P:', '/delete', '/y')
  await use('R:', '/delete', '/y')
})

test('network: a server that keeps less says so, and nothing it would lose is moved', async () => {
  disk(`${ROOT}\\dysk-fat.vhdx`, 'fat32', 'W')
  mkdirSync('W:\\serwer', { recursive: true })
  share('rs-fat', 'W:\\serwer')
  const to = '\\\\localhost\\rs-fat\\Zdjęcia'
  const path = `${HERE}\\Zdjęcia`
  mkdirSync(`${path}\\2019`, { recursive: true })
  writeFileSync(`${path}\\jeden.jpg`, Buffer.alloc(200_001, 3))
  writeFileSync(`${path}\\jeden.jpg:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
  writeFileSync(`${path}\\2019\\dwa.jpg`, 'dwa')
  if (!existsSync(`${path}\\2019\\to samo.jpg`)) linkSync(`${path}\\2019\\dwa.jpg`, `${path}\\2019\\to samo.jpg`)
  const before = exact(path)
  await fresh()
  const said = await notes(path, to)
  console.log(said)
  for (const part of ['decyduje serwer', 'pobrane z internetu', 'zaokrągla', 'kilka nazw', 'pustych miejsc', 'od 4 GB']) expect(said.join('\n')).toContain(part)

  await test.step('znacznik pobrania znika, reszta jest cała', async () => {
    const end = await move(path, to)
    // Both names of the file went along, though the server keeps two files.
    expect(end, JSON.stringify(end)).toMatchObject({ type: 'move.done', shared: false })
    // Before the test itself opens it.
    untouched(path, before, 'FAT32')
    for (const f of ['jeden.jpg', '2019\\dwa.jpg', '2019\\to samo.jpg']) {
      const [a, b] = [`${path}\\${f}`, `W:\\serwer\\Zdjęcia\\${f}`]
      expect(readFileSync(b).equals(readFileSync(a)), f).toBe(true)
      expect(Math.abs(statSync(b).mtimeMs - statSync(a).mtimeMs), f).toBeLessThanOrEqual(2000)
    }
    rmSync('W:\\serwer\\Zdjęcia', { recursive: true })
  })
  await test.step('strumień z czymś więcej to odmowa', async () => {
    writeFileSync(`${path}\\2019\\dwa.jpg:notatka`, 'coś ważnego')
    const r = await move(path, to)
    expect(r).toMatchObject({ code: 'odmowa' })
    expect(String(r.error)).toContain('dwa.jpg')
    expect(readdirSync('W:\\serwer')).toEqual([])
    rmSync(path, { recursive: true })
  })
  await test.step('plik od 4 GB to odmowa, zanim cokolwiek powstanie', async () => {
    const long = `${HERE}\\Długie\\film.mkv`
    mkdirSync(`${HERE}\\Długie`, { recursive: true })
    // One hole: it takes no room here.
    ps(`$f = [IO.File]::Create('${long}'); fsutil sparse setflag '${long}' | Out-Null; $f.SetLength(4GB); $f.Close()`)
    for (const r of [await check(long, '\\\\localhost\\rs-fat\\film.mkv'), await move(long, '\\\\localhost\\rs-fat\\film.mkv')]) expect(r).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('od 4 GB') })
    const r = await move(`${HERE}\\Długie`, '\\\\localhost\\rs-fat\\Długie')
    expect(r).toMatchObject({ code: 'odmowa', error: expect.stringContaining('film.mkv') })
    expect(readdirSync('W:\\serwer')).toEqual([])
    rmSync(`${HERE}\\Długie`, { recursive: true })
  })
  await test.step('daty, której ten dysk nie zapisze, nie ma w kopii po cichu', async () => {
    const old = `${HERE}\\stary na FAT.txt`
    writeFileSync(old, 'x')
    ps(`(Get-Item '${old}').LastWriteTime = '1970-03-02'`)
    const r = await move(old, '\\\\localhost\\rs-fat\\stary.txt')
    expect(r).toMatchObject({ code: 'odmowa', error: expect.stringContaining('1970') })
    expect(readdirSync('W:\\serwer')).toEqual([])
    rmSync(old)
  })
  unshare('rs-fat')
  diskpart(`select vdisk file=${ROOT}\\dysk-fat.vhdx`, 'detach vdisk')
})

test('network: called off in every phase leaves nothing of the copy', async () => {
  const [mine, theirs] = [tree(`${HERE}\\Mały`, 8), tree(`${NEAR}\\Mały`, 8)]
  await fresh()
  for (const [path, to, original, folder] of [[mine, 'O:\\Przerwane', mine, FAR], ['N:\\Mały', `${LOCAL}\\Przerwane`, theirs, LOCAL], ['N:\\Mały', 'O:\\Przerwane', theirs, FAR]] as const) {
    const before = exact(original)
    for (const at of ['checked', 'copied', 'compared', 'ready'] as const) {
      const r = await move(path, to, { at, then: (moveId) => agent.ask('move.cancel', { moveId }) })
      expect(r, `${path} → ${to}, ${at}`).toMatchObject({ type: 'move.cancelled' })
      expect(r.error, at).toBeUndefined()
      expect(leftovers(folder), at).toEqual([])
      expect(existsSync(`${folder}\\Przerwane`), at).toBe(false)
      untouched(original, before, at)
    }
    // Too late: the copy has its name and the move is over.
    expect(await move(path, to, { at: 'named', then: (moveId) => agent.ask('move.cancel', { moveId }) })).toMatchObject({ type: 'move.done' })
    same(listed(picture(`${folder}\\Przerwane`, folder === FAR)), listed(picture(original, folder === FAR)), 'kopia mimo przerwania')
    untouched(original, before, 'przerwanie na końcu')
    wipe(`${folder}\\Przerwane`)
  }
})

test('network: a change of the original on the server is noticed, and the only copy left stays', async () => {
  const path = tree(`${NEAR}\\Zmieniany`, 8)
  await fresh()
  const file = `${path}\\plik 65536.bin`
  const secretly = (): void => void ps(`$t = [IO.File]::GetLastWriteTimeUtc('${file}'); $s = [IO.File]::OpenWrite('${file}'); $s.Position = 100; $s.WriteByte(7); $s.WriteByte(8); $s.Close(); [IO.File]::SetLastWriteTimeUtc('${file}', $t)`)
  for (const at of ['checked', 'copied', 'compared'] as const) {
    expect(await move('N:\\Zmieniany', 'O:\\Zmieniany', { at, then: secretly }), at).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining(PLACE) })
    expect(leftovers(FAR), at).toEqual([])
  }
  const only = `${path}\\Pusty\\jedyny.txt`
  writeFileSync(only, 'jedyna treść')
  const r = await move('N:\\Zmieniany', 'O:\\Zmieniany', { at: 'copied', then: () => rmSync(only) })
  const [name] = leftovers(FAR)
  expect(r).toMatchObject({ type: 'move.failed', code: 'zmienione', error: expect.stringContaining('Oryginału „N:\\Zmieniany\\Pusty\\jedyny.txt” nie ma już na swoim miejscu.') })
  expect(readFileSync(`${FAR}\\${name}\\Pusty\\jedyny.txt`, 'utf8')).toBe('jedyna treść')
  expect(await left()).toEqual([`O:\\${name}`])
  wipe(`${FAR}\\${name}`)
  expect(await left()).toEqual([])
})

test('network: a share that goes away at any moment leaves the original whole, and the program shows the copy when it is back', async () => {
  const mine = tree(`${HERE}\\Mały`, 8)
  const before = exact(mine)
  await fresh()
  for (const at of ['checked', 'copied', 'compared', 'ready', 'named'] as const)
    await test.step(`cel znika: ${at}`, async () => {
      const from = Date.now()
      const r = await move(mine, 'O:\\Zerwane', { at, then: () => unshare('rs-far') })
      console.log(`${at}: ${Date.now() - from} ms`, JSON.stringify(r))
      untouched(mine, before, at)
      const stayed = leftovers(FAR)
      if (at === 'named') expect(r).toMatchObject({ type: 'move.done' })
      else {
        expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
        expect(existsSync(`${FAR}\\Zerwane`)).toBe(false)
        expect(stayed.every((n) => TEMPORARY.test(n)), stayed.join()).toBe(true)
        // It says where the copy is, or that it may be there.
        if (at === 'checked') expect(String(r.error)).toContain('Nie wiadomo, czy na dysku docelowym powstał')
        else expect(String(r.error)).toContain(`O:\\${stayed[0]}`)
      }
      // The disk is away: nothing can be shown, and nothing is forgotten.
      const asked = Date.now()
      expect(await left()).toEqual([])
      expect(Date.now() - asked).toBeLessThan(20_000)
      share('rs-far', FAR)
      expect(await left()).toEqual(stayed.map((n) => `O:\\${n}`))
      const whole = at === 'named' ? 'Zerwane' : at === 'ready' ? stayed[0]! : null
      if (whole) same(picture(`${FAR}\\${whole}`, true), picture(mine, true), `${at}: gotowa kopia`)
      for (const n of [...stayed, 'Zerwane']) wipe(`${FAR}\\${n}`)
      expect(await left()).toEqual([])
    })
  await test.step('sesja zamknięta przez serwer', async () => {
    const r = await move(mine, 'O:\\Zerwane', { at: 'copied', then: () => net('session', '/delete', '/y') })
    console.log(JSON.stringify(r))
    expect(r).toMatchObject({ type: 'move.failed', code: 'blad', error: expect.stringContaining(PLACE) })
    untouched(mine, before, 'sesja')
    expect(await left()).toEqual(leftovers(FAR).map((n) => `O:\\${n}`))
    for (const n of leftovers(FAR)) wipe(`${FAR}\\${n}`)
  })
})

test('network: when the original goes away with its share, the copy that may be the only one stays', async () => {
  const theirs = tree(`${NEAR}\\Mały`, 8)
  const theirsBefore = exact(theirs)
  await fresh()
  for (const at of ['checked', 'copied', 'compared', 'ready'] as const)
    await test.step(`oryginał znika: ${at}`, async () => {
      const r = await move('N:\\Mały', `${LOCAL}\\Zerwane`, { at, then: () => unshare('rs-near') })
      console.log(`${at}:`, JSON.stringify(r))
      share('rs-near', NEAR)
      untouched(theirs, theirsBefore, at)
      const stayed = leftovers(LOCAL)
      if (r.type === 'move.done') {
        // Everything had been read and compared by then.
        expect(at).toBe('ready')
        same(listed(picture(`${LOCAL}\\Zerwane`, false)), listed(picture(theirs, false)), 'kopia')
      } else {
        expect(r).toMatchObject({ type: 'move.failed', code: 'blad' })
        // Nobody could see whether the original is still there, and that is what it says.
        if (stayed.length) expect(String(r.error)).toContain('Nie udało się sprawdzić, czy oryginał jest na swoim miejscu')
        expect(existsSync(`${LOCAL}\\Zerwane`)).toBe(false)
      }
      expect(await left()).toEqual(stayed.map((n) => `${LOCAL}\\${n}`))
      for (const n of [...stayed, 'Zerwane']) wipe(`${LOCAL}\\${n}`)
    })
})

test('network: pomiar dokładny', async () => {
  test.setTimeout(9 * MINUTE)
  const mine = tree(`${HERE}\\Pomiar`, 8)
  const start = Date.now()
  const open = (): string => ps(`Get-SmbOpenFile | Where-Object { $_.Path -like '*proba*' } | ForEach-Object { $_.ShareRelativePath }`).trim().replace(/\s+/g, ' ')
  const inside = (n: string): string => { try { return readdirSync(`${FAR}\\${n}`).join() } catch (e) { return String(e).slice(0, 80) } }
  let trials = 0, withSecond = 0, slow = 0, seenSecond = 0
  for (let i = 0; i < 60 && Date.now() - start < 7 * MINUTE; i++) {
    const killed = Agent.open('helper-test')
    await killed.ask('init')
    killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path: mine, to: 'O:\\Pomiar', test: limits(mine, 'O:\\Pomiar') })}\n`)
    const sent = Date.now()
    let trialFolder: string | undefined, hit = false
    while (!hit && Date.now() - sent < 5000) {
      trialFolder ??= leftovers(FAR).find((n) => TRIAL.test(n))
      if (trialFolder) hit = existsSync(`${FAR}\\${trialFolder}\\c`)
      if (trialFolder && !hit && !existsSync(`${FAR}\\${trialFolder}`)) break
      if (Date.now() - sent > 20 && !trialFolder) await new Promise((ok) => setImmediate(ok))
    }
    killed.child.kill('SIGKILL')
    const wait = Date.now() - sent
    if (hit) seenSecond++
    await killed.gone()
    const at = Date.now()
    await sleep(500)
    const trial = leftovers(FAR).filter((n) => TRIAL.test(n))
    if (trial.length) {
      trials++
      if (inside(trial[0]!)) withSecond++
      const say: string[] = [`${i}: po ${wait} ms, w środku „${inside(trial[0]!)}”`]
      await fresh()
      await left()
      for (let n = 0; n < 12; n++) {
        const seenBefore = readdirSync('O:\\').filter((x) => TRIAL.test(x)).length
        const from = Date.now() - at
        const r = await check(mine, 'O:\\Sprzątanie')
        const still = leftovers(FAR)
        say.push(`pytanie ${n} +${from}..${Date.now() - at}: ok=${String(r.ok)} ${r.ok ? '' : JSON.stringify(r).slice(0, 200)} przez sieć widać ${seenBefore}, zostało ${still.length}`)
        if (!still.length) break
        if (n === 0) slow++
        say.push(`w środku „${inside(still[0]!)}”, otwarte „${open()}”`)
        await sleep(500)
      }
      await agent.close()
      console.log(say.join(' | '))
    }
    for (const n of [...leftovers(FAR), 'Pomiar']) wipe(`${FAR}\\${n}`)
  }
  console.log(`druga nazwa widziana przed zabiciem: ${seenSecond}, folderów próby: ${trials}, w tym z drugą nazwą ${withSecond}, nieposprzątanych za pierwszym razem ${slow}`)
  expect(slow).toBe(0)
  expect(withSecond).toBeGreaterThan(0)
})

test('network: the program ended at any moment leaves the original whole and nothing it does not know of', async () => {
  test.setTimeout(6 * MINUTE)
  const mine = tree(`${HERE}\\Zabijany`, 48)
  const before = exact(mine)
  await fresh()
  const from = Date.now()
  expect(await move(mine, 'O:\\Zabijany')).toMatchObject({ type: 'move.done' })
  const whole = Date.now() - from
  wipe(`${FAR}\\Zabijany`)
  await agent.close()
  const seed = Number(process.env.RS_SEED ?? Date.now() % 1_000_000)
  console.log(`ziarno ${seed}, całe przenoszenie ${whole} ms`)
  let state = seed
  const random = (): number => (state = (state * 48271 + 11) % 2147483647) / 2147483647
  const seen: Record<string, number> = {}
  for (let i = 0; i < 12; i++) {
    // Every third one while the server is still being tried.
    const wait = Math.round(random() * (i % 3 === 0 ? 400 : whole * 1.05))
    const killed = Agent.open('helper-test')
    await killed.ask('init')
    killed.raw(`${JSON.stringify({ cmd: 'move.start', id: 99, path: mine, to: 'O:\\Zabijany', test: limits(mine, 'O:\\Zabijany') })}\n`)
    await sleep(wait)
    killed.child.kill('SIGKILL')
    await killed.gone()
    // The server closes what the program had open a moment later.
    await sleep(500)
    const phase = String(killed.lines.filter((l) => l.type === 'move.progress').at(-1)?.phase ?? 'przed kopią')
    // The folder of the trial on the server is empty then, and the next question sweeps it away.
    const stayed = leftovers(FAR).filter((n) => !TRIAL.test(n))
    if (stayed.length < leftovers(FAR).length) seen['folder próby'] = (seen['folder próby'] ?? 0) + 1
    const done = existsSync(`${FAR}\\Zabijany`)
    const key = `${phase}${stayed.length ? ', została kopia tymczasowa' : ''}${done ? ', nazwa docelowa' : ''}`
    seen[key] = (seen[key] ?? 0) + 1
    const what = `próba ${i}, ziarno ${seed}, po ${wait} ms (${key})`
    untouched(mine, before, what)
    expect(stayed.every((n) => TEMPORARY.test(n)), `${what}: ${stayed.join()}`).toBe(true)
    expect(stayed.length + Number(done), what).toBeLessThanOrEqual(1)
    if (done) same(picture(`${FAR}\\Zabijany`, true), picture(mine, true), `${what}: niecała kopia pod nazwą docelową`)
    await fresh()
    expect(await left(), what).toEqual(stayed.map((n) => `O:\\${n}`))
    await check(mine, 'O:\\Sprzątanie')
    expect(leftovers(FAR), what).toEqual(stayed)
    for (const n of [...stayed, 'Zabijany']) wipe(`${FAR}\\${n}`)
    await agent.close()
  }
  console.log('zabicia:', JSON.stringify(seen))
  expect(Object.keys(seen).some((k) => k.includes('tymczasowa')), 'żadna próba nie trafiła w kopiowanie').toBe(true)
})

test('network: the ordinary build moves a file to a server and back', async () => {
  agent = Agent.open('helper')
  await agent.ask('init')
  const file = `${HERE}\\zwykła wersja.txt`
  writeFileSync(file, 'treść')
  const go = async (path: string, to: string): Promise<void> => {
    const started = await agent.ask('move.start', { path, to })
    expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
    expect(await agent.until((l) => l.moveId === started.moveId && ended(l))).toMatchObject({ type: 'move.done', path, to })
  }
  await go(file, 'O:\\zwykła wersja.txt')
  expect(readFileSync(`${FAR}\\zwykła wersja.txt`, 'utf8')).toBe('treść')
  renameSync(`${FAR}\\zwykła wersja.txt`, `${FAR}\\wraca.txt`)
  // From the other disk to the one with Windows.
  await go('O:\\wraca.txt', `${HERE}\\wraca.txt`)
  same(picture(`${HERE}\\wraca.txt`, false), picture(`${FAR}\\wraca.txt`, false), 'droga powrotna')
})
