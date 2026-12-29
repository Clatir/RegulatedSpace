/**
 * Windows' own settings and their „Cofnij” on real Windows (docs/kontrakty.md 10, D54). Every state is read past the helper:
 * powercfg, the registry, WMI and user32. What a virtual machine has not (hibernation, a second refresh rate, devices that wake
 * it) is said in the log; there the refusal is checked, and a stand-in of the test build takes its place where there is one.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Change } from '../../src/shared/slow'
import type { SystemSettings } from '../../src/shared/system'
import { Agent, agentAs, exe, makeAccount, PLACE, prepare, PROGRAMS, ps, run, service, sleep, startService, TEST, untilState, type Account, type Line } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

const SCREEN = `${PROGRAMS}\\screen.exe`
const BALANCED = '381b4222-f694-41f0-9685-ff5bb260df2e', FAST = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', SAVING = 'a1841308-3541-4fab-bc81-f71556f20b4a'
const NO_MODE = '00000000-0000-0000-0000-000000000000', BEST = 'ded574b5-45a0-4f42-8737-46345c09c238'
const sentence = /^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/

let agent: Agent
let owner: Account

type Did = Line & { change?: Change }
const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
async function set(wish: Record<string, unknown>): Promise<Change> {
  const r = await ask('system.set', wish)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown, summary: expect.stringMatching(sentence) as unknown } })
  return r.change!
}
function no(r: Line, code: string, word: string): void {
  expect({ ok: r.ok, code: r.code }, JSON.stringify(r)).toEqual({ ok: false, code })
  expect(r.error).toContain(word)
  expect(r.error).toMatch(sentence)
}
const undo = async (id: string): Promise<void> => expect(await ask('change.undo', { changeId: id })).toMatchObject({ ok: true })
async function told(id: string): Promise<Change> {
  const r = await ask('changes.list')
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return (r.entries as Change[]).find((c) => c.id === id)!
}
const newest = async (): Promise<Change> => ((await ask('changes.list')).entries as Change[]).sort((a, b) => b.at - a.at)[0]!
/** The service ends at this place as if the power went out; the next question starts it again. */
async function cut(cmd: string, args: Record<string, unknown>, at: string): Promise<void> {
  const r = await ask(cmd, { ...args, break: at })
  expect({ at, ok: r.ok }, JSON.stringify(r)).toEqual({ at, ok: false })
  expect((await untilState(TEST, 1)).state).toBe(1)
}
async function settings(of = agent): Promise<SystemSettings> {
  const r = await of.ask('system.settings')
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return r as unknown as SystemSettings
}

const plan = (): string => /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(run('powercfg.exe', ['/getactivescheme']).out)![0]
const usePlan = (id: string): void => expect(run('powercfg.exe', ['/setactive', id])).toMatchObject({ code: 0 })
/** The mode for the mains and for the battery, as Windows' own calls give them. */
const modes = (): string[] =>
  ps(`Add-Type -Namespace R -Name S -MemberDefinition '[DllImport("powrprof.dll")] public static extern uint PowerGetUserConfiguredACPowerMode(out Guid g); [DllImport("powrprof.dll")] public static extern uint PowerGetUserConfiguredDCPowerMode(out Guid g);'
    $g = [Guid]::Empty; [void][R.S]::PowerGetUserConfiguredACPowerMode([ref]$g); "$g"; [void][R.S]::PowerGetUserConfiguredDCPowerMode([ref]$g); "$g"`).split(/\s+/)
const hibernation = (): string => ps(`$k = Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power'; "on=$([int]$k.HibernateEnabled) type=$($k.HiberFileType) percent=$($k.HiberFileSizePercent) file=$((Get-ChildItem C:\\ -Force -Filter hiberfil.sys).Length)"`)
/** The switches the test build uses in place of „may wake the computer”. */
const switches = (): Record<string, boolean> =>
  Object.fromEntries(ps(`Get-CimInstance -Namespace root/wmi MSPower_DeviceEnable -ErrorAction SilentlyContinue | % { "$($_.InstanceName)|$($_.Enable)" }`).split(/\r?\n/).filter(Boolean).map((l) => [l.split('|')[0]!.replace(/_\d+$/, '').toUpperCase(), l.endsWith('True')]))

/** The picture now and as saved for the next start. */
const screen = (): { now: string; saved: string } => {
  const [now, saved] = run(SCREEN, []).out.trim().split(/\r?\n/)
  return { now: now!, saved: saved! }
}

test.beforeAll(async () => {
  prepare()
  if (!existsSync(SCREEN)) expect(run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', `/out:${SCREEN}`, 'helper\\tests\\slow-windows\\Screen.cs'])).toMatchObject({ code: 0 })
  owner = makeAccount('rs-wlasciciel')
  if (!service(TEST).exists) expect(run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])).toMatchObject({ code: 0 })
  await startService(TEST)
  agent = Agent.open('helper-test')
})

test.afterEach(({}, info) => {
  if (info.status === info.expectedStatus) return
  const file = `${TEST.data}\\log\\service.log`
  console.log(`--- service.log\n${existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).slice(-40).join('\n') : 'brak'}`)
})

test.afterAll(async () => {
  await agent?.close()
  run(exe('helper-test', 'rs-setup'), ['remove'])
})

test('odczyt: to samo, co powercfg i Windows, także na zwykłym koncie', async () => {
  const s = await settings()
  console.log(JSON.stringify(s))
  expect(s.gaps).toEqual([])
  const listed = [...run('powercfg.exe', ['/l']).out.matchAll(/([0-9a-f-]{36})\s+\((.+)\)( \*)?/g)].map(([, id, name, active]) => ({ id, name, active: !!active }))
  expect(listed.length).toBeGreaterThan(0)
  expect(s.plans).toEqual(listed)
  // A virtual machine has no battery, so there is one mode; it counts only with the balanced plan.
  expect(s.mode).toEqual(plan() === BALANCED ? { now: expect.any(String) as unknown, choices: ['oszczedny', 'zrownowazony', 'wydajny'], source: null, other: null } : { now: null, choices: [], source: null, other: null })
  const { now } = screen()
  const [, w, h, hz] = /^(\d+)x(\d+)x\d+@(\d+)/.exec(now)!.map(Number)
  expect(s.displays![0]).toMatchObject({ width: w, height: h, hz, dynamic: false })
  expect(s.displays![0]!.choices).toContain(hz)
  if (s.displays![0]!.choices.length === 1) console.log(`ten monitor ma tylko ${hz} Hz: próbę sprawdza zmiana wielkości obrazu, a samo odświeżanie zostaje do odbioru`)
  const ordinary = agentAs(owner, 'helper-test', [{ send: { cmd: 'system.settings' } }]).answers[0]!
  expect(ordinary).toMatchObject({ ok: true, plans: s.plans, mode: s.mode, hibernation: s.hibernation, wake: s.wake, gaps: [] })
  // The real build: what may wake this computer.
  const real = Agent.open('helper')
  const waking = (await settings(real)).wake!
  await real.close()
  const names = run('powercfg.exe', ['/devicequery', 'wake_programmable']).out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l !== 'NONE')
  if (!names.length) console.log('żadne urządzenie tej maszyny nie może jej obudzić: zmianę sprawdza bliźniaczy przełącznik, a prawdziwe urządzenie zostaje do odbioru')
  expect(waking.length).toBe(names.length)
})

test('plan zasilania: zmiana i „Cofnij”, druga zmiana, zmiana gdzie indziej i nieznany plan', async () => {
  const before = plan()
  const [first, second] = [BALANCED, SAVING, FAST].filter((p) => p !== before)
  const c = await set({ what: 'plan', plan: first })
  expect(c).toMatchObject({ what: 'power', target: 'power:plan', name: 'Plan zasilania', state: 'active' })
  expect(plan()).toBe(first)
  no(await ask('system.set', { what: 'plan', plan: first }), 'odmowa', 'już włączony')
  // Another one on top: the first is taken back by itself, and „Cofnij” still leads to what was there before this program.
  const d = await set({ what: 'plan', plan: second })
  expect(plan()).toBe(second)
  expect((await told(c.id)).state).toBe('undone')
  await undo(d.id)
  expect(plan()).toBe(before)
  expect((await told(d.id)).state).toBe('undone')
  // Choosing the old one by hand is „Cofnij” too.
  const e = await set({ what: 'plan', plan: first })
  expect(await set({ what: 'plan', plan: before })).toMatchObject({ id: e.id, state: 'undone' })
  expect(plan()).toBe(before)

  const f = await set({ what: 'plan', plan: first })
  usePlan(second!)
  no(await ask('change.undo', { changeId: f.id }), 'zmienione', 'ktoś inny')
  expect(plan()).toBe(second)
  expect((await told(f.id)).state).toBe('changed-elsewhere')
  usePlan(before)

  no(await ask('system.set', { what: 'plan', plan: '11111111-f694-41f0-9685-ff5bb260df2e' }), 'brak', 'Nie ma takiego planu')
  no(await ask('system.set', { what: 'plan' }), 'brak', 'Nie ma takiego planu')
  no(await ask('system.set', { what: 'rejestr' }), 'argument', 'nie zmienia')
  expect(plan()).toBe(before)
})

test('przerwana zmiana i przerwane „Cofnij”: następny start usługi mówi prawdę i kończy', async () => {
  const before = plan(), other = before === BALANCED ? FAST : BALANCED
  const wish = { what: 'plan', plan: other }
  await cut('system.set', wish, 'journal')
  expect(plan()).toBe(before)
  expect(await newest()).toMatchObject({ target: 'power:plan', state: 'undone' })
  await cut('system.set', wish, 'part1')
  expect(plan()).toBe(other)
  const c = await newest()
  expect(c).toMatchObject({ target: 'power:plan', state: 'active' })
  await cut('change.undo', { changeId: c.id }, 'undo-journal')
  expect(plan()).toBe(other)
  expect((await told(c.id)).state).toBe('active')
  await cut('change.undo', { changeId: c.id }, 'undo-part1')
  expect(plan()).toBe(before)
  expect((await told(c.id)).state).toBe('undone')
})

test('tryb zasilania: tylko ten, który teraz działa, i z powrotem; bez planu „Zrównoważony” odmowa', async () => {
  const before = plan()
  usePlan(BALANCED)
  try {
    const was = modes()
    expect(was).toEqual([NO_MODE, NO_MODE])
    const c = await set({ what: 'mode', mode: 'wydajny' })
    expect(c).toMatchObject({ what: 'power', target: 'power:mode:prad', summary: 'Tryb zasilania: wydajny zamiast: zrównoważony.' })
    expect(modes()).toEqual([BEST, NO_MODE])
    expect((await settings()).mode).toMatchObject({ now: 'wydajny' })
    no(await ask('system.set', { what: 'mode', mode: 'wydajny' }), 'odmowa', 'już włączony')
    await undo(c.id)
    expect(modes()).toEqual(was)
    no(await ask('system.set', { what: 'mode', mode: 'gra' }), 'argument', 'Nie ma takiego trybu')
    usePlan(FAST)
    expect((await settings()).mode).toMatchObject({ now: null, choices: [] })
    no(await ask('system.set', { what: 'mode', mode: 'oszczedny' }), 'odmowa', 'Zrównoważony')
    expect(modes()).toEqual(was)
  } finally {
    usePlan(before)
  }
})

test('hibernacja: zmiana i „Cofnij” z tym samym plikiem, a gdy komputer jej nie ma, odmowa i nic się nie zmienia', async () => {
  const before = hibernation()
  const s = (await settings()).hibernation!
  console.log(before, JSON.stringify(s))
  if (s.possible) {
    const c = await set({ what: 'hibernation', on: !s.on })
    expect((await settings()).hibernation!.on).toBe(!s.on)
    await undo(c.id)
    expect(hibernation()).toBe(before)
    return
  }
  console.log('ta maszyna nie ma hibernacji: wyłączenie i „Cofnij” z rodzajem pliku zostają do odbioru')
  expect(s).toEqual({ on: false, possible: false, fileBytes: null, fastStart: false })
  no(await ask('system.set', { what: 'hibernation', on: true }), 'odmowa', 'nie obsługuje hibernacji')
  no(await ask('system.set', { what: 'hibernation', on: false }), 'odmowa', 'już wyłączona')
  no(await ask('system.set', { what: 'hibernation' }), 'argument', 'Nie wiadomo')
  expect(hibernation()).toBe(before)
  // Past the first question Windows itself refuses, and writes the switch down all the same: it has to be put back.
  no(await ask('system.set', { what: 'hibernation', on: true, anyway: true }), 'blad', 'Windows nie włączył hibernacji')
  expect(hibernation()).toContain('on=0')
  expect(await newest()).toMatchObject({ target: 'hibernation', state: 'undone' })
  // Not for lack of a right: STATUS_NOT_SUPPORTED, not STATUS_PRIVILEGE_NOT_HELD.
  expect(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toContain('hibernacja, on: 0xC00000BB')
})

test('urządzenie: zmienia się tylko wskazane, „Cofnij” przywraca, a odłączone to nie błąd listy', async () => {
  const before = switches()
  const list = (await settings()).wake!
  console.log(JSON.stringify(list))
  expect(Object.fromEntries(list.map((d) => [d.id.toUpperCase(), d.armed]))).toEqual(before)
  no(await ask('system.set', { what: 'wake', device: 'USB\\VID_0000&PID_0000\\1', on: false }), 'brak', 'Nie ma teraz takiego urządzenia')
  no(await ask('system.set', { what: 'wake', device: list[0]?.id ?? 'x', on: true }), 'argument', 'tylko wyłączyć')
  const armed = list.filter((d) => d.armed)
  if (!armed.length) console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zmiana urządzenia zostaje do odbioru')
  for (const d of armed) {
    const r = await ask('system.set', { what: 'wake', device: d.id, on: false })
    if (!r.ok) {
      console.log(`${d.name}: sterownik nie przyjął zmiany: ${r.error}`)
      expect(r.error).toMatch(sentence)
      expect(switches()).toEqual(before)
      continue
    }
    expect(r.change).toMatchObject({ what: 'wake', target: `wake:${d.id}`, name: d.name, state: 'active' })
    expect(switches()).toEqual({ ...before, [d.id.toUpperCase()]: false })
    await undo(r.change!.id)
    expect(switches()).toEqual(before)
  }
})

test.describe('odświeżanie monitora na próbę', () => {
  let id = '', start = { now: '', saved: '' }, hz = 0
  const small = { width: 800, height: 600 }
  const SMALL = /^800x600x/
  test.beforeAll(async () => {
    const d = (await settings()).displays![0]!
    id = d.id
    hz = d.hz!
    start = screen()
    expect(start.now).toBe(start.saved)
  })
  test.afterEach(() => expect(screen()).toEqual(start))
  const attempt = (a: Agent, more: Record<string, unknown> = small): Promise<Line> => a.ask('display.try', { display: id, hz, ...more })

  test('Nowe odświeżanie monitora bez potwierdzenia wraca samo po 15 s', async () => {
    const from = Date.now()
    const r = await attempt(agent)
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true, display: id, hz, before: hz })
    expect(Math.abs((r.until as number) - from - 15_000)).toBeLessThan(3000)
    // Tried, and not saved.
    expect(screen()).toEqual({ now: expect.stringMatching(SMALL) as unknown, saved: start.saved })
    no(await attempt(agent), 'zajete', 'Trwa już próba')
    await sleep((r.until as number) - Date.now() - 2000)
    expect(screen().now).toMatch(SMALL)
    await sleep(4000)
    expect(screen()).toEqual(start)
    no(await agent.ask('display.keep'), 'brak', '15 sekund')
    expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  })

  test('wraca także po zamknięciu okna, po pożegnaniu i po nagłym końcu pomocnika', async () => {
    for (const end of ['koniec wejścia', 'quit', 'zabity'] as const) {
      const a = Agent.open('helper-test')
      expect(await attempt(a), end).toMatchObject({ ok: true })
      expect(screen().now, end).toMatch(SMALL)
      const from = Date.now()
      if (end === 'quit') a.child.stdin!.write('{"id":99,"cmd":"quit"}\n')
      if (end === 'zabity') a.child.kill()
      else if (end === 'koniec wejścia') a.child.stdin!.end()
      await expect(() => expect(a.child.exitCode ?? a.child.signalCode).not.toBeNull()).toPass({ timeout: 5000, intervals: [50] })
      console.log(`${end}: pomocnik skończył po ${Date.now() - from} ms`)
      await expect(() => expect(screen(), end).toEqual(start)).toPass({ timeout: 3000, intervals: [100] })
    }
  })

  test('„Przywróć” od razu, „Zostaw” na stałe, a „Cofnij” tylko z tego, co zostawiono', async () => {
    expect(await attempt(agent)).toMatchObject({ ok: true })
    expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
    expect(screen()).toEqual(start)

    expect(await attempt(agent)).toMatchObject({ ok: true })
    expect(await agent.ask('display.keep')).toMatchObject({ ok: true, display: id, before: hz, after: hz })
    expect(screen()).toEqual({ now: expect.stringMatching(SMALL) as unknown, saved: expect.stringMatching(SMALL) as unknown })
    no(await agent.ask('display.set', { display: id, hz, from: hz + 1, width: 1024, height: 768 }), 'zmienione', 'ktoś inny')
    const [, width, height] = /^(\d+)x(\d+)/.exec(start.now)!.map(Number)
    expect(await agent.ask('display.set', { display: id, hz, from: hz, width, height })).toMatchObject({ ok: true })
    expect(await agent.ask('display.keep')).toMatchObject({ ok: true })
    expect(screen()).toEqual(start)
  })

  test('czego Windows nie ma na liście, tego nie włącza; cudza zmiana w trakcie próby zostaje', async () => {
    no(await agent.ask('display.try', { display: id, hz }), 'odmowa', 'już')
    no(await agent.ask('display.try', { display: id, hz: 9999 }), 'odmowa', 'nie ma dla tego monitora')
    no(await agent.ask('display.try', { display: id, hz: 'dużo' }), 'argument', 'Nieprawidłowe')
    no(await agent.ask('display.try', { display: '\\\\.\\DISPLAY77', hz }), 'brak', 'Nie ma teraz takiego monitora')
    no(await agent.ask('display.try', { display: id, hz, width: 801, height: 601 }), 'odmowa', 'nie przyjmie')
    expect(screen()).toEqual(start)

    expect(await attempt(agent)).toMatchObject({ ok: true })
    expect(run(SCREEN, ['1280', '720']).code).toBe(0)
    no(await agent.ask('display.keep'), 'zmienione', 'ktoś inny')
    expect(screen().now).toMatch(/^1280x720x/)
    const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
    expect(run(SCREEN, [w!, h!]).code).toBe(0)
  })
})

test('sonda: obraz przy obcym pulpicie i zablokowanym ekranie', async () => {
  const start = screen()
  const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
  const input = (): string => run(SCREEN, ['input']).out.trim()
  console.log(JSON.stringify({ start, input: input() }))
  for (const how of ['desktop', 'lock']) {
    const hold = spawn(SCREEN, ['800', '600', '8000'])
    const ended = new Promise((r) => hold.on('exit', (c) => r(c)))
    await sleep(2000)
    console.log(how, 'próba', screen().now)
    const other = how === 'desktop' ? spawn(SCREEN, ['desktop', '12000']) : null
    if (!other) console.log(how, 'kod', run(SCREEN, ['lock']).code)
    other?.on('exit', (c) => console.log(how, 'koniec pulpitu', c))
    await sleep(3000)
    console.log(how, 'pulpit', input(), 'obraz', screen().now, 'zmiana zwykła', run(SCREEN, ['1280', '720']).code, screen().now)
    console.log(how, 'zmiana z zapisem poprzedniej', run(SCREEN, [w!, h!]).code, screen().now)
    console.log(how, 'koniec procesu', await ended, screen().now)
    await sleep(2000)
    console.log(how, 'po końcu procesu', input(), screen())
    await sleep(8000)
    console.log(how, 'na koniec', input(), screen(), run(SCREEN, [w!, h!]).code, screen().now)
  }
})
