/**
 * A change of a service and its „Cofnij” when something goes wrong in between, on real Windows (docs/kontrakty.md 5, D48):
 * refused, broken off, or both at once. What changes.list says has to be true every time. Only services this file makes.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Change } from '../../src/shared/slow'
import { Agent, exe, makeAccount, PLACE, prepare, PROGRAMS, run, service, sleep, startService, stopService, TEST, untilState, type Line } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

const HERE = `${PLACE}\\cofnij`
const PROGRAM = `${HERE}\\rs program.exe`
/** On the list of protected programs by its folder, so every change of it needs Windows' consent. */
const GUARDED = `${HERE}\\Tailscale\\rs.exe`
const RAW = `${PROGRAMS}\\raw.exe`
const SERVICES = 'SYSTEM\\CurrentControlSet\\Services'
const HELPER_KEY = 'SOFTWARE\\RegulatedSpace Test'
const [PLAIN, SLOW, HANGS, GUARD] = ['RsCofZwykla', 'RsCofWolna', 'RsCofWisi', 'RsCofStraz'] as const
const NOT_YET = 'jeszcze nie działa', STILL = 'nadal działa', OVER = 'nie ma czego cofać'
const OFF = { start: 'disabled', stopNow: true }
const WORDS = `RS usługa ${GUARD} (${GUARD})`
const CONSENT_OFF = `Zmień usługę ${WORDS}: wyłączenie i zatrzymanie teraz`

let agent: Agent

const raw = (...args: string[]): string => {
  const r = run(RAW, args)
  if (r.code !== 0) throw new Error(`raw ${args.join(' ')}: ${r.code} ${r.out}`)
  return r.out.trim()
}
type Did = Line & { change?: Change | null }
const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
async function done(cmd: string, args: Record<string, unknown>): Promise<Change> {
  const r = await ask(cmd, args)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown } })
  return r.change!
}
const sentence = /^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/
async function refused(cmd: string, args: Record<string, unknown>, code: string, word: string): Promise<void> {
  const r = await ask(cmd, args)
  expect({ ok: r.ok, code: r.code }, JSON.stringify(r)).toEqual({ ok: false, code })
  expect(r.error).toContain(word)
  expect(r.error).toMatch(sentence)
}
async function changes(): Promise<Change[]> {
  const r = await ask('changes.list')
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return r.entries as Change[]
}
const told = async (id: string): Promise<Change | undefined> => (await changes()).find((c) => c.id === id)
const newest = async (): Promise<Change> => (await changes())[0]!
/** `trouble`: a part of the sentence; null = there must be none. */
function says(c: Change | null | undefined, state: Change['state'], trouble: string | null): void {
  expect(c, JSON.stringify(c)).toMatchObject({ state })
  if (trouble === null) return expect(c, JSON.stringify(c)).not.toHaveProperty('trouble')
  expect(c!.trouble).toContain(trouble)
  expect(c!.trouble).toMatch(sentence)
}
const consent = (t: Line): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 120_000)
async function ticket(cmd: string, args: Record<string, unknown>, summary: string): Promise<Line & { changeId: string }> {
  const r = await ask(cmd, args)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown, summary, changeId: expect.any(String) as unknown })
  expect(r).not.toHaveProperty('change')
  return r as Line & { changeId: string }
}
/** The service of the helper ends at this place as if the power went out; the next question starts it again. */
async function cut(cmd: string, args: Record<string, unknown>, at: string): Promise<void> {
  const r = await ask(cmd, { ...args, break: at })
  expect({ at, ok: r.ok }, JSON.stringify(r)).toEqual({ at, ok: false })
  expect((await untilState(TEST, 1)).state).toBe(1)
}

const named = (name: string): typeof TEST => ({ ...TEST, service: name })
async function drop(name: string): Promise<void> {
  const s = service(named(name))
  if (!s.exists) return
  if (s.state !== 1) {
    run('sc.exe', ['stop', name])
    if ((await untilState(named(name), 1, 3000)).state !== 1) run('taskkill.exe', ['/f', '/pid', String(s.pid)])
    await untilState(named(name), 1)
  }
  run('sc.exe', ['delete', name])
}
async function make(name: string, mode = 'service'): Promise<string> {
  await drop(name)
  const r = run('sc.exe', ['create', name, 'binPath=', `"${name === GUARD ? GUARDED : PROGRAM}" ${mode}`, 'start=', 'auto', 'DisplayName=', `RS usługa ${name}`])
  if (r.code !== 0) throw new Error(r.out)
  return `service:${name}`
}
const begin = async (name: string): Promise<void> => expect((await startService(named(name))).state, name).toBe(4)
const halt = (name: string): Promise<void> => stopService(named(name))
/** Its start as Windows has it, and whether it runs. */
const now = (name: string): [string, boolean] => [/START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', name]).out)![1]!.replace(/\s+/g, ' ').trim(), service(named(name)).state === 4]
const ON: [string, boolean] = ['AUTO_START', true], STANDS: [string, boolean] = ['AUTO_START', false], GONE: [string, boolean] = ['DISABLED', false]
const dump = (name: string): string => raw('dump', 'HKLM', `${SERVICES}\\${name}`)
/** Somebody puts the start back to the byte, past the program. */
function giveBack(name: string): void {
  expect(run('sc.exe', ['config', name, 'start=', 'auto'])).toMatchObject({ code: 0 })
  raw('set', 'HKLM', `${SERVICES}\\${name}`, 'DelayedAutostart', '-')
}
/** One that is just starting: an order to stop would be lost on it. The answer is its process. */
function starting(name: string): number {
  run('sc.exe', ['start', name])
  const s = service(named(name))
  expect(s).toMatchObject({ state: 2, pid: expect.any(Number) as unknown })
  return s.pid
}
const inForce = async (id: string): Promise<Change> => {
  let c: Change | undefined
  await expect(async () => expect((c = await newest())).toMatchObject({ target: id, state: 'active' })).toPass({ timeout: 10_000, intervals: [200] })
  return c!
}

const install = (sid: string): void => expect(run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', sid])).toMatchObject({ code: 0 })

test.beforeAll(async () => {
  prepare()
  mkdirSync(`${HERE}\\Tailscale`, { recursive: true })
  if (!existsSync(RAW)) expect(run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', `/out:${RAW}`, 'helper\\tests\\slow-windows\\Raw.cs'])).toMatchObject({ code: 0 })
  for (const f of [PROGRAM, GUARDED]) if (!existsSync(f)) copyFileSync(RAW, f)
  if (!service(TEST).exists) install(makeAccount('rs-wlasciciel').sid)
  await startService(TEST)
  agent = Agent.open('helper-test')
})

test.afterEach(({}, info) => {
  if (info.status === info.expectedStatus) return
  for (const log of ['service.log', 'admin.log']) {
    const file = `${TEST.data}\\log\\${log}`
    console.log(`--- ${log}\n${existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).slice(-40).join('\n') : 'brak'}`)
  }
})

test.afterAll(async () => {
  await agent?.close()
  for (const n of [PLAIN, SLOW, HANGS, GUARD]) await drop(n)
  run(exe('helper-test', 'rs-setup'), ['remove'])
})

/** As programs that guard themselves do it: nobody may change its settings, not even Windows itself. */
function lock(name: string): void {
  const rights = run('sc.exe', ['sdshow', name]).out.trim()
  expect(run('sc.exe', ['sdset', name, rights.replace('D:', 'D:(D;;DC;;;BA)')])).toMatchObject({ code: 0 })
}

/** raw.exe holding something until letGo, already at it. */
async function holding(...args: string[]): Promise<ChildProcess> {
  const p = spawn(RAW, args, { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((go) => p.stdout!.once('data', go))
  return p
}
async function letGo(p: ChildProcess): Promise<void> {
  p.kill()
  await new Promise((go) => p.once('exit', go))
}

test('zmiana usługi, której nie ma: ani odmowa Windowsa, ani przerwanie nie zostawia zdania, że usługa nadal działa', async () => {
  const id = await make(PLAIN)
  await begin(PLAIN)
  await cut('service.set', { target: id, ...OFF }, 'journal')
  const broken = await newest()
  expect(broken.target).toBe(id)
  says(broken, 'undone', null)
  expect(now(PLAIN)).toEqual(ON)

  // Its start got through, the stopping did not: here the sentence is true, and only as long as it runs.
  await cut('service.set', { target: id, ...OFF }, 'part1')
  const half = await newest()
  says(half, 'active', STILL)
  expect(now(PLAIN)).toEqual(['DISABLED', true])
  await halt(PLAIN)
  says(await told(half.id), 'active', null)
  says(await done('change.undo', { changeId: half.id }), 'undone', null)
  expect(now(PLAIN)).toEqual(ON)

  lock(PLAIN)
  await refused('service.set', { target: id, ...OFF }, 'odmowa', 'jej program na to nie zezwala')
  const no = await newest()
  expect(no.id).not.toBe(half.id)
  says(no, 'undone', null)
  expect(now(PLAIN)).toEqual(ON)

  const guarded = await make(GUARD)
  await begin(GUARD)
  lock(GUARD)
  const t = await ticket('service.set', { target: guarded, ...OFF, ack: true }, CONSENT_OFF)
  expect(await consent(t)).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('Zostały takie, jakie były') as unknown })
  says(await told(t.changeId), 'undone', null)
  expect(now(GUARD)).toEqual(ON)
})

test('przerwane „Cofnij” usługi: lista mówi, że jeszcze nie działa, aż ruszy, a drugie „Cofnij” kończy to, co zostało', async () => {
  const id = await make(PLAIN)
  await begin(PLAIN)
  const cutBack = async (at: string): Promise<string> => {
    const c = await done('service.set', { target: id, ...OFF })
    expect(now(PLAIN)).toEqual(GONE)
    await cut('change.undo', { changeId: c.id }, at)
    return c.id
  }
  // Before anything was put back: it is in force as it was.
  const early = await cutBack('undo-journal')
  says(await told(early), 'active', null)
  says(await done('change.undo', { changeId: early }), 'undone', null)
  expect(now(PLAIN)).toEqual(ON)

  const first = await cutBack('undo-part1')
  says(await told(first), 'undone', NOT_YET)
  expect(now(PLAIN)).toEqual(STANDS)
  says(await done('change.undo', { changeId: first }), 'undone', null)
  expect(now(PLAIN)).toEqual(ON)
  says(await told(first), 'undone', null)
  await refused('change.undo', { changeId: first }, 'brak', 'już cofnięta')

  // Started by somebody else: what was left is done, and its next stop is nothing of ours.
  const second = await cutBack('undo-part1')
  says(await told(second), 'undone', NOT_YET)
  await begin(PLAIN)
  says(await told(second), 'undone', null)
  await halt(PLAIN)
  says(await told(second), 'undone', null)
  await refused('change.undo', { changeId: second }, 'brak', 'już cofnięta')

  // One that did not run before the change is owed nothing.
  const idle = await done('service.set', { target: id, start: 'manual', stopNow: true })
  await cut('change.undo', { changeId: idle.id }, 'undo-part1')
  says(await told(idle.id), 'undone', null)
  expect(now(PLAIN)).toEqual(STANDS)
})

test('przerwane „Cofnij” za zgodą Windowsa: to samo zdanie, a reszta znowu za zgodą', async () => {
  const id = await make(GUARD)
  await begin(GUARD)
  const t = await ticket('service.set', { target: id, ...OFF, ack: true }, CONSENT_OFF)
  expect(await consent(t)).toMatchObject({ ok: true })
  expect(now(GUARD)).toEqual(GONE)

  // rs-admin put the start back and was gone before it started the service.
  await ticket('change.undo', { changeId: t.changeId }, `Cofnij zmianę usługi ${WORDS}: start automatyczny i uruchomienie teraz`)
  await stopService(TEST)
  const file = `${TEST.data}\\journal\\changes\\${t.changeId}.json`
  const { signature, ...entry } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  expect(signature).toBeTruthy()
  expect(entry).toMatchObject({ state: 'active', startDue: true })
  const body = JSON.stringify({ ...entry, state: 'undoing' }).slice(0, -1)
  const key = Buffer.from(raw('get', 'HKLM', `${HELPER_KEY}\\Signature`, 'Key').slice(2), 'hex')
  writeFileSync(file, `${body},"signature":"${createHmac('sha256', key).update(`changes\n${body}`).digest('hex')}"}\n`)
  giveBack(GUARD)

  says(await told(t.changeId), 'undone', NOT_YET)
  const rest = await ticket('change.undo', { changeId: t.changeId }, `Cofnij zmianę usługi ${WORDS}: uruchomienie teraz`)
  expect(now(GUARD)).toEqual(STANDS)
  expect(await consent(rest)).toMatchObject({ ok: true })
  says(await told(t.changeId), 'undone', null)
  expect(now(GUARD)).toEqual(ON)
})

test('„Cofnij” w trakcie zatrzymywania: usługa na końcu działa, a obie odpowiedzi mówią to samo', async () => {
  // It can be stopped only once it has started: by then nobody wants that any more, and it is the same process.
  const slow = await make(SLOW, 'slow 10000'), pid = starting(SLOW)
  const set = ask('service.set', { target: slow, ...OFF })
  const c = await inForce(slow)
  says(await done('change.undo', { changeId: c.id }), 'undone', null)
  const answer = await set
  expect(answer, JSON.stringify(answer)).toMatchObject({ ok: true, change: { id: c.id } })
  says(answer.change, 'undone', null)
  await sleep(1000)
  expect(service(named(SLOW))).toMatchObject({ state: 4, pid })
  says(await told(c.id), 'undone', null)
})

test('„Cofnij”, gdy usługa przyjęła już polecenie zatrzymania: staje i rusza znowu', async () => {
  const hangs = await make(HANGS, 'hang 6000')
  await begin(HANGS)
  for (const [cmd, args] of [['service.set', OFF], ['service.stop', {}]] as const) {
    const stopping = ask(cmd, { target: hangs, ...args })
    expect((await untilState(named(HANGS), 3, 10_000)).state).toBe(3)
    const c = await inForce(hangs)
    says(await done('change.undo', { changeId: c.id }), 'undone', null)
    says((await stopping).change, 'undone', null)
    await sleep(1000)
    expect(now(HANGS)).toEqual(ON)
    says(await told(c.id), 'undone', null)
  }
})

test('„Cofnij” przygotowane, gdy poprzednia zgoda jeszcze zatrzymuje usługę: zgoda jest ważna, a usługa działa', async () => {
  const id = await make(GUARD, 'slow 15000')
  for (const wait of [true, false]) {
    await halt(GUARD)
    const pid = starting(GUARD)
    const t = await ticket('service.set', { target: id, ...OFF, ack: true }, CONSENT_OFF)
    const stopping = consent(t)
    expect((await inForce(id)).id).toBe(t.changeId)
    const back = await ticket('change.undo', { changeId: t.changeId }, `Cofnij zmianę usługi ${WORDS}: start automatyczny i uruchomienie teraz`)
    if (wait) {
      expect(await stopping).toMatchObject({ ok: true })
      expect(now(GUARD)).toEqual(GONE)
    }
    expect(await consent(back)).toMatchObject({ ok: true })
    expect(await stopping).toMatchObject({ ok: true })
    await sleep(1000)
    expect(now(GUARD)).toEqual(ON)
    says(await told(t.changeId), 'undone', null)
    if (!wait) expect(service(named(GUARD)).pid).toBe(pid)
  }
})

test('usługa, która wymaga zgody: bez niej „Cofnij” nie uruchomi jej także wtedy, gdy start przywrócił już ktoś inny', async () => {
  const id = await make(GUARD)
  await begin(GUARD)
  const before = dump(GUARD)
  const off = await ticket('service.set', { target: id, ...OFF, ack: true }, CONSENT_OFF)
  expect(await consent(off)).toMatchObject({ ok: true })
  const all = await ticket('change.undo', { changeId: off.changeId }, `Cofnij zmianę usługi ${WORDS}: start automatyczny i uruchomienie teraz`)
  giveBack(GUARD)
  expect(dump(GUARD)).toBe(before)
  const rest = await ticket('change.undo', { changeId: off.changeId }, `Cofnij zmianę usługi ${WORDS}: uruchomienie teraz`)
  expect(now(GUARD)).toEqual(STANDS)
  expect(await consent(all)).toMatchObject({ ok: false, code: 'brak' })
  expect(now(GUARD)).toEqual(STANDS)
  expect(await consent(rest)).toMatchObject({ ok: true })
  expect(now(GUARD)).toEqual(ON)
  says(await told(off.changeId), 'undone', null)

  // One that did not run: nobody is told of a start, and with its start back there is nothing to consent to.
  await halt(GUARD)
  const later = await ticket('service.set', { target: id, start: 'manual', ack: true }, `Zmień usługę ${WORDS}: start ręczny`)
  expect(await consent(later)).toMatchObject({ ok: true })
  await ticket('change.undo', { changeId: later.changeId }, `Cofnij zmianę usługi ${WORDS}: start automatyczny`)
  giveBack(GUARD)
  says(await done('change.undo', { changeId: later.changeId }), 'undone', null)
  expect(now(GUARD)).toEqual(STANDS)
})

test('usługa, która przyjmuje polecenie i wisi: po 30 sekundach zdanie, które znika, gdy usługa stanie', async () => {
  const id = await make(HANGS, 'hang 45000')
  await begin(HANGS)
  const from = Date.now()
  const c = await done('service.set', { target: id, ...OFF })
  expect(Date.now() - from).toBeGreaterThan(29_000)
  says(c, 'active', 'po 30 sekundach nadal działa')
  expect(service(named(HANGS)).state).toBe(3)
  says(await told(c.id), 'active', c.trouble!)
  expect((await untilState(named(HANGS), 1)).state).toBe(1)
  says(await told(c.id), 'active', null)
  says(await done('change.undo', { changeId: c.id }), 'undone', null)
  expect(now(HANGS)).toEqual(ON)
})

// ------------------------------------------------------------------ stopped only now, with the start as it is

async function stopped(id: string): Promise<Change> {
  const r = await ask('service.stop', { target: id })
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, running: false, trouble: null, change: { what: 'stop', target: id } })
  says(r.change, 'active', null)
  return r.change!
}

test('samo zatrzymanie usługi jest na liście zmian: „Cofnij” uruchamia ją znowu, a gdy nie ma czego cofać, mówi to', async () => {
  const id = await make(PLAIN)
  await begin(PLAIN)
  const before = dump(PLAIN), a = await stopped(id)
  expect(a.summary).toBe(`Zatrzymanie usługi „RS usługa ${PLAIN}” (${PLAIN}). Jej start się nie zmienił.`)
  says(await told(a.id), 'active', null)
  expect(now(PLAIN)).toEqual(STANDS)
  // Not running, so there is nothing to stop and nothing to write down.
  const count = (await changes()).length
  expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null, change: null })
  expect(await changes()).toHaveLength(count)
  says(await done('change.undo', { changeId: a.id }), 'undone', null)
  expect(now(PLAIN)).toEqual(ON)
  await refused('change.undo', { changeId: a.id }, 'brak', 'już cofnięta')

  // It runs again without „Cofnij”.
  const b = await stopped(id)
  await begin(PLAIN)
  says(await told(b.id), 'changed-elsewhere', OVER)
  await refused('change.undo', { changeId: b.id }, 'zmienione', OVER)
  await halt(PLAIN)
  says(await told(b.id), 'changed-elsewhere', OVER)

  // The computer was started anew: what tells one run of Windows from another is gone.
  await begin(PLAIN)
  const c = await stopped(id)
  raw('remove', 'HKLM', `${HELPER_KEY}\\Session`)
  says(await told(c.id), 'changed-elsewhere', 'uruchomiono ponownie')
  await refused('change.undo', { changeId: c.id }, 'zmienione', OVER)
  expect(now(PLAIN)).toEqual(STANDS)

  // Stopped and then switched off: two changes, each with a way back of its own. While it is off, Windows starts it for nobody.
  await begin(PLAIN)
  const d = await stopped(id), e = await done('service.set', { target: id, start: 'disabled' })
  await refused('change.undo', { changeId: d.id }, 'zmienione', 'jest teraz wyłączona')
  says(await done('change.undo', { changeId: e.id }), 'undone', null)
  expect(now(PLAIN)).toEqual(STANDS)
  says(await told(d.id), 'active', null)
  says(await done('change.undo', { changeId: d.id }), 'undone', null)
  expect(now(PLAIN)).toEqual(ON)
  // The other way round it was running when it was switched off, so that „Cofnij” starts it too.
  const f = await done('service.set', { target: id, start: 'disabled' }), g = await stopped(id)
  says(await done('change.undo', { changeId: f.id }), 'undone', null)
  expect(now(PLAIN)).toEqual(ON)
  says(await told(g.id), 'changed-elsewhere', OVER)
  expect(dump(PLAIN)).toBe(before)

  // Refused by the program: nothing has happened.
  const stubborn = await make(SLOW, 'stubborn')
  await begin(SLOW)
  const all = (await changes()).length
  expect(await ask('service.stop', { target: stubborn })).toMatchObject({ ok: true, running: true, trouble: expect.stringContaining('nie przyjmuje polecenia') as unknown, change: null })
  expect(await changes()).toHaveLength(all)
})

test('zatrzymanie usługi, która nie odpowiada Windowsowi: wpis zostaje, bo usługa i tak staje', async () => {
  // How long Windows waits for an answer is a setting of the computer: 30 seconds unless it says otherwise, and CI does.
  const set = /^4:(..)(..)(..)(..)$/.exec(raw('get', 'HKLM', 'SYSTEM\\CurrentControlSet\\Control', 'ServicesPipeTimeout'))
  const waits = set ? parseInt(set.slice(1).reverse().join(''), 16) : 30_000
  const id = await make(HANGS, `deaf ${waits + 15_000} 0`)
  await begin(HANGS)
  const r = (await agent.ask('svc', { call: { cmd: 'service.stop', target: id } }, waits + 60_000)) as Did
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { what: 'stop', target: id, state: 'active' } })
  // Windows has given up on it, but says so only once the program has ended.
  expect(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${r.change!.id}, service:${HANGS}: .*nie odpowiada`))
  expect((await untilState(named(HANGS), 1)).state).toBe(1)
  says(await told(r.change!.id), 'active', null)
  says(await done('change.undo', { changeId: r.change!.id }), 'undone', null)
  expect(now(HANGS)).toEqual(ON)
  run('taskkill.exe', ['/f', '/pid', String(service(named(HANGS)).pid)])
})

test('zatrzymanie usługi, która przyjęła polecenie i dalej działa: „Cofnij” czeka, aż stanie, i uruchamia ją znowu', async () => {
  const id = await make(HANGS, 'deaf 0 45000')
  await begin(HANGS)
  const { pid } = service(named(HANGS))
  const r = await ask('service.stop', { target: id })
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, running: true, change: { what: 'stop', target: id } })
  says(r.change, 'active', 'po 30 sekundach nadal działa')
  // Windows shows no trace of the order.
  expect(service(named(HANGS))).toMatchObject({ state: 4, pid })
  says(await done('change.undo', { changeId: r.change!.id }), 'undone', null)
  await sleep(20_000)
  expect(now(HANGS)).toEqual(ON)
  expect(service(named(HANGS)).pid).not.toBe(pid)
  says(await told(r.change!.id), 'undone', null)
  run('taskkill.exe', ['/f', '/pid', String(service(named(HANGS)).pid)])
})

test('zatrzymanie usługi, która wymaga zgody: wpis jest dopiero po zgodzie, a „Cofnij” pyta znowu', async () => {
  const id = await make(GUARD)
  await begin(GUARD)
  const t = await ticket('service.stop', { target: id, ack: true }, `Zatrzymaj usługę ${WORDS}`)
  expect(await told(t.changeId)).toBeUndefined()
  expect(now(GUARD)).toEqual(ON)
  expect(await consent(t)).toMatchObject({ ok: true })
  says(await told(t.changeId), 'active', null)
  expect(now(GUARD)).toEqual(STANDS)
  const back = await ticket('change.undo', { changeId: t.changeId }, `Cofnij zatrzymanie usługi ${WORDS}: uruchomienie teraz`)
  says(await told(t.changeId), 'active', null)
  expect(now(GUARD)).toEqual(STANDS)
  expect(await consent(back)).toMatchObject({ ok: true })
  expect(now(GUARD)).toEqual(ON)
  says(await told(t.changeId), 'undone', null)
})

test('dwie zmiany naraz, z usługi i za zgodą: druga czeka na swoją kolej, a gdy się nie doczeka, mówi to i niczego nie rusza', async () => {
  // Another program is in the middle of a change: it has the file both of them take first.
  const lockFile = (ms: number): Promise<ChildProcess> => holding('hold', `${TEST.data}\\journal\\changes.lock`, String(ms), 'alone')
  const id = await make(PLAIN), guarded = await make(GUARD)
  await begin(PLAIN)
  await begin(GUARD)
  await lockFile(3000)
  const from = Date.now(), c = await done('service.set', { target: id, ...OFF })
  expect(Date.now() - from).toBeGreaterThan(1000)
  says(await done('change.undo', { changeId: c.id }), 'undone', null)

  const t = await ticket('service.set', { target: guarded, ...OFF, ack: true }, CONSENT_OFF)
  const holder = await lockFile(60_000)
  try {
    await refused('service.set', { target: id, ...OFF }, 'zajete', 'Trwa inna zmiana')
    expect(await consent(t)).toMatchObject({ ok: false, code: 'zajete', error: expect.stringContaining('Nic nie zostało zmienione') as unknown })
  } finally {
    await letGo(holder)
  }
  expect([now(PLAIN), now(GUARD)]).toEqual([ON, ON])
  says(await newest(), 'undone', null)
})

for (const [what, cmd, args, summary] of [['zmianę usługi', 'service.set', { start: 'manual' }, `Zmień usługę ${WORDS}: start ręczny`], ['zatrzymanie usługi', 'service.stop', {}, `Zatrzymaj usługę ${WORDS}`]] as const)
  test(`zgoda na ${what}, która czeka na plik trzymany przez obcy program, nie wstrzymuje innych zmian`, async () => {
    const id = await make(PLAIN), guarded = await make(GUARD)
    await begin(PLAIN)
    if (cmd === 'service.stop') await begin(GUARD)
    const t = await ticket(cmd, { target: guarded, ...args, ack: true }, summary)
    // Whoever opens the file of the service waits until this program is gone.
    const holder = await holding('oplock', GUARDED), waits = consent(t)
    try {
      await expect(() => expect(readFileSync(`${TEST.data}\\log\\admin.log`, 'utf8')).toContain(String(t.ticketId))).toPass({ timeout: 20_000, intervals: [100] })
      await sleep(1000)
      const from = Date.now(), c = await done('service.set', { target: id, ...OFF })
      says(await done('change.undo', { changeId: c.id }), 'undone', null)
      expect(Date.now() - from).toBeLessThan(10_000)
      // It has really been waiting all the time.
      expect(await told(t.changeId)).toBeUndefined()
    } finally {
      await letGo(holder)
    }
    expect(await waits).toMatchObject({ ok: true })
    says(await told(t.changeId), 'active', null)
    expect(await consent(await ask('change.undo', { changeId: t.changeId }))).toMatchObject({ ok: true })
    says(await told(t.changeId), 'undone', null)
  })

test('usunięcie pomocnika: zatrzymana usługa nie jest zmianą, która zostaje', async () => {
  const id = await make(PLAIN)
  await begin(PLAIN)
  await stopped(id)
  expect((await changes()).filter((c) => c.state === 'active')).toMatchObject([{ what: 'stop', target: id }])
  await agent.close()
  expect(run(exe('helper-test', 'rs-setup'), ['remove'])).toMatchObject({ code: 0 })
  expect(existsSync(TEST.data)).toBe(false)
})
