/**
 * Windows' own settings and their „Cofnij” on real Windows (docs/kontrakty.md 10, D54). Every state is read past the helper:
 * powercfg, the registry, WMI and user32. What a virtual machine has not (hibernation, a second refresh rate, devices that wake
 * it) is said in the log; there the refusal is checked, and a stand-in of the test build takes its place where there is one.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
/** As the window does it: while Windows is still looking for the devices, the list is read again with the number of that question. */
async function told(id: string, how: Record<string, unknown> = {}): Promise<Change> {
  let wakeReading: unknown
  for (const until = Date.now() + 60_000; ; await sleep(1000)) {
    const r = await ask('changes.list', { ...how, wakeReading })
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
    const c = (r.entries as Change[]).find((x) => x.id === id)!
    if (!c?.reading || Date.now() > until) return c
    wakeReading = r.wakeReading
  }
}
const newest = async (): Promise<Change> => ((await ask('changes.list')).entries as Change[]).sort((a, b) => b.at - a.at)[0]!
/** The service ends at this place as if the power went out; the next question starts it again. */
async function cut(cmd: string, args: Record<string, unknown>, at: string): Promise<void> {
  const r = await ask(cmd, { ...args, break: at })
  expect({ at, ok: r.ok }, JSON.stringify(r)).toEqual({ at, ok: false })
  expect((await untilState(TEST, 1)).state).toBe(1)
}
/** As the window does it: the devices Windows was still looking for are waited for with the number of that very question. */
async function settings(of = agent): Promise<SystemSettings> {
  for (let wakeReading: unknown = undefined; ; ) {
    const r = await of.ask('system.settings', { wakeReading })
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
    if (!r.wakeReading) return r as unknown as SystemSettings
    expect(r).toMatchObject({ wake: null, gaps: [] })
    wakeReading = r.wakeReading
  }
}

const plan = (): string => /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(run('powercfg.exe', ['/getactivescheme']).out)![0]
const usePlan = (id: string): void => expect(run('powercfg.exe', ['/setactive', id])).toMatchObject({ code: 0 })
/** The mode for the mains and for the battery, as Windows' own calls give them. */
const modes = (): string[] =>
  ps(`Add-Type -Namespace R -Name S -MemberDefinition '[DllImport("powrprof.dll")] public static extern uint PowerGetUserConfiguredACPowerMode(out Guid g); [DllImport("powrprof.dll")] public static extern uint PowerGetUserConfiguredDCPowerMode(out Guid g);'
    $g = [Guid]::Empty; [void][R.S]::PowerGetUserConfiguredACPowerMode([ref]$g); "$g"; [void][R.S]::PowerGetUserConfiguredDCPowerMode([ref]$g); "$g"`).split(/\s+/)
const hibernation = (): string => ps(`$k = Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power'; "on=$([int]$k.HibernateEnabled) type=$($k.HiberFileType) percent=$($k.HiberFileSizePercent) file=$((Get-ChildItem C:\\ -Force -Filter hiberfil.sys).Length)"`)
/** What the test build takes for hibernation instead: whether it is on, the kind of its file (0 = Windows does not say, 1 = small, 2 = full), its percent, 1 = no other kind is taken. */
const STAND = `${TEST.data}\\hibernacja.txt`
const stand = (numbers: string): void => writeFileSync(STAND, numbers)
const stood = (): string => readFileSync(STAND, 'utf8').trim()
/** The switches the test build uses in place of „may wake the computer”. */
const switches = (): Record<string, boolean> =>
  Object.fromEntries(ps(`Get-CimInstance -Namespace root/wmi MSPower_DeviceEnable -ErrorAction SilentlyContinue | % { "$($_.InstanceName)|$($_.Enable)" }`).split(/\r?\n/).filter(Boolean).map((l) => [l.split('|')[0]!.replace(/_\d+$/, '').toUpperCase(), l.endsWith('True')]))

/** The picture now and as saved for the next start. */
const screen = (): { now: string; saved: string } => {
  const [now, saved] = run(SCREEN, []).out.trim().split(/\r?\n/)
  return { now: now!, saved: saved! }
}
/** For so long the screen shows another desktop, as under a consent window; then nobody on this one may change the picture. */
const elsewhere = (ms: number): Promise<number | null> => new Promise((done) => spawn(SCREEN, ['desktop', String(ms)]).on('exit', done))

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
  const from = Date.now()
  const s = await settings()
  console.log(`odczyt po ${Date.now() - from} ms`, JSON.stringify(s))
  expect(s.gaps).toEqual([])
  expect(s.wake).not.toBeNull()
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
  // The second one is the end of the first question, and the same answer when that one had ended already.
  const [first, ordinary] = agentAs(owner, 'helper-test', [{ send: { cmd: 'system.settings' } }, { send: { cmd: 'system.settings', wakeReading: 1 } }]).answers
  expect(first).toMatchObject({ ok: true, plans: s.plans, gaps: [] })
  expect(ordinary).toMatchObject({ ok: true, plans: s.plans, mode: s.mode, hibernation: s.hibernation, wake: s.wake, gaps: [] })
  // The real build: what may wake this computer.
  const real = Agent.open('helper')
  const waking = (await settings(real)).wake!
  await real.close()
  const names = run('powercfg.exe', ['/devicequery', 'wake_programmable']).out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l !== 'NONE')
  if (!names.length) console.log('żadne urządzenie tej maszyny nie może jej obudzić: zmianę sprawdza bliźniaczy przełącznik, a prawdziwe urządzenie zostaje do odbioru')
  expect(waking.length).toBe(names.length)
})

test('Windows długo szuka urządzeń: reszta przychodzi od razu, a one dochodzą, i nikt nie mówi, że się nie udało', async () => {
  const a = Agent.open('helper-test')
  await a.ask('volumes')
  const from = Date.now()
  const s = (await a.ask('system.settings', { stall: 6000 })) as unknown as SystemSettings & { wakeReading: number }
  const soon = Date.now() - from
  expect(s).toMatchObject({ ok: true, wake: null, gaps: [], plans: expect.arrayContaining([expect.anything()]) as unknown })
  expect(s.wakeReading).toBeGreaterThan(0)
  expect(soon).toBeLessThan(3000)
  // Whoever asks in the meantime starts no question of their own beside it: all of them end soon after the first.
  const others = Array.from({ length: 5 }, () => a.ask('system.settings', {}))
  const rest = await a.ask('system.settings', { wakeReading: s.wakeReading })
  const took = Date.now() - from
  console.log(`reszta po ${soon} ms, urządzenia po ${took} ms`)
  expect(rest).toMatchObject({ ok: true, wakeReading: null, gaps: [], wake: (await settings()).wake })
  expect(took).toBeGreaterThan(5900)
  expect(took).toBeLessThan(9000)
  for (const o of await Promise.all(others)) expect(o).toMatchObject({ ok: true, wake: null, gaps: [], wakeReading: s.wakeReading + 1 })
  await a.close()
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

  // One on top of another, and the plan both lead back to is removed meanwhile: from then on the way back leads to what there is.
  const mine = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(run('powercfg.exe', ['/duplicatescheme', BALANCED]).out)![0]
  usePlan(mine)
  const g = await set({ what: 'plan', plan: first })
  expect(run('powercfg.exe', ['/delete', mine])).toMatchObject({ code: 0 })
  const h = await set({ what: 'plan', plan: second })
  expect(plan()).toBe(second)
  expect((await told(g.id)).state).toBe('changed-elsewhere')
  await undo(h.id)
  expect(plan()).toBe(first)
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

test('druga zmiana nieudana albo przerwana: pierwsza zostaje w mocy, a „Cofnij” dalej prowadzi do stanu sprzed programu', async () => {
  const before = plan()
  const [first, second] = [BALANCED, SAVING, FAST].filter((p) => p !== before)
  const wish = { what: 'plan', plan: second }
  const c = await set({ what: 'plan', plan: first })
  no(await ask('system.set', { ...wish, break: 'refuse-part1' }), 'blad', 'Poprzednia zmiana zostaje w mocy.')
  expect(plan()).toBe(first)
  expect((await told(c.id)).state).toBe('active')

  await cut('system.set', wish, 'journal')
  expect(plan()).toBe(first)
  expect((await newest()).state).toBe('undone')
  expect((await told(c.id)).state).toBe('active')

  await cut('system.set', wish, 'part1')
  expect(plan()).toBe(second)
  const d = await newest()
  expect(d).toMatchObject({ target: 'power:plan', state: 'active' })
  expect((await told(c.id)).state).toBe('undone')
  await undo(d.id)
  expect(plan()).toBe(before)
})

test('tryb zasilania: tylko ten, który teraz działa, i z powrotem; bez planu „Zrównoważony” odmowa', async () => {
  const before = plan()
  usePlan(BALANCED)
  try {
    const was = modes()
    expect(was).toEqual([NO_MODE, NO_MODE])
    // The window saw the mode of the battery; the computer works from the mains, and that one has a mode of its own.
    no(await ask('system.set', { what: 'mode', mode: 'wydajny', source: 'bateria' }), 'zmienione', 'zasilanie z prądu')
    expect(modes()).toEqual(was)
    const c = await set({ what: 'mode', mode: 'wydajny', source: null })
    expect(c).toMatchObject({ what: 'power', target: 'power:mode:prad', summary: 'Tryb zasilania: wydajny zamiast: zrównoważony.' })
    expect(modes()).toEqual([BEST, NO_MODE])
    expect((await settings()).mode).toMatchObject({ now: 'wydajny' })
    no(await ask('system.set', { what: 'mode', mode: 'wydajny' }), 'odmowa', 'już włączony')
    no(await ask('system.set', { what: 'mode', mode: 'oszczedny', source: 'prad', break: 'refuse-part1' }), 'blad', 'Poprzednia zmiana zostaje w mocy.')
    expect(modes()).toEqual([BEST, NO_MODE])
    const d = await set({ what: 'mode', mode: 'oszczedny', source: 'prad' })
    expect(d.summary).toBe('Tryb zasilania: oszczędny zamiast: zrównoważony.')
    expect((await told(c.id)).state).toBe('undone')
    await undo(d.id)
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

test('hibernacja na maszynie, która jej nie ma: odmowa, nic się nie zmienia, a powodem nie jest brak uprawnienia', async () => {
  const before = hibernation()
  const s = (await settings()).hibernation!
  console.log(before, JSON.stringify(s))
  console.log('ta maszyna nie ma hibernacji: wyłączenie i „Cofnij” z rodzajem pliku zostają do odbioru')
  expect(s).toEqual({ on: false, possible: false, fileBytes: null, fastStart: false, file: null })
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

test('hibernacja na podstawionym stanie: włączenie bez znanego rodzaju pliku, „Cofnij” z rodzajem, a odczyt listy niczego nie dokańcza', async () => {
  try {
    // Windows does not say what file it has: „on” is all that is meant, and the way back is „off”.
    stand('0 0 0 0')
    const c = await set({ what: 'hibernation', on: true })
    expect(stood()).toBe('1 0 0 0')
    expect(await told(c.id)).not.toHaveProperty('trouble')
    no(await ask('system.set', { what: 'hibernation', on: true }), 'odmowa', 'już włączona')
    await undo(c.id)
    expect(stood()).toBe('0 0 0 0')
    // Off is another matter: such a file could not be brought back.
    stand('1 0 0 0')
    no(await ask('system.set', { what: 'hibernation', on: false }), 'odmowa', 'nie podał')
    expect(stood()).toBe('1 0 0 0')

    // „Cofnij” gets half way: hibernation is on, but Windows does not take the small file it had.
    stand('1 1 0 0')
    const d = await set({ what: 'hibernation', on: false })
    expect(stood()).toBe('0 1 0 0')
    stand('0 2 0 1')
    no(await ask('change.undo', { changeId: d.id }), 'blad', 'rodzaju')
    stand('1 2 0 0')
    expect(await told(d.id)).toMatchObject({ state: 'active', trouble: expect.stringContaining('Kliknij „Cofnij” jeszcze raz') as unknown })
    expect(stood()).toBe('1 2 0 0')
    await undo(d.id)
    expect(stood()).toBe('1 1 0 0')
    expect((await told(d.id)).state).toBe('undone')

    // Broken off before it did anything, and then somebody has switched hibernation on with the other kind of file. The start of
    // the service cannot know that „Cofnij” is still wanted.
    const e = await set({ what: 'hibernation', on: false })
    await cut('change.undo', { changeId: e.id }, 'undo-journal')
    stand('1 2 0 0')
    expect(await told(e.id)).toMatchObject({ state: 'active', trouble: expect.stringContaining('Kliknij „Cofnij” jeszcze raz') as unknown })
    expect(stood()).toBe('1 2 0 0')
    await undo(e.id)
    expect(stood()).toBe('1 1 0 0')
  } finally {
    rmSync(STAND)
  }
})

test('„Cofnij” hibernacji przerwane między włączeniem a rodzajem pliku: start usługi kończy tylko to, czego nikt po nim nie zmienił', async () => {
  try {
    stand('1 1 0 0')
    for (const [meanwhile, end, state] of [[null, '1 1 0 0', 'undone'], ['1 2 50 0', '1 2 50 0', 'active']] as const) {
      const c = await set({ what: 'hibernation', on: false })
      // Windows makes a full file when it is switched on again.
      stand('0 2 0 0')
      await cut('change.undo', { changeId: c.id }, 'undo-step')
      expect(stood()).toBe('1 2 0 0')
      if (meanwhile) stand(meanwhile)
      expect((await told(c.id)).state).toBe(state)
      expect(stood()).toBe(end)
      if (state === 'active') await undo(c.id)
      expect(stood()).toBe('1 1 0 0')
    }
  } finally {
    rmSync(STAND)
  }
})

test('obecnego planu nie ma na liście Windowsa: odmowa, bo „Cofnij” nie miałoby do czego wrócić', async () => {
  const before = plan()
  no(await ask('system.set', { what: 'plan', plan: before === BALANCED ? FAST : BALANCED, hide: before }), 'odmowa', 'nie miałoby do czego wrócić')
  expect(plan()).toBe(before)
  expect((await newest())?.state).not.toBe('active')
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

test('Windows milczy o urządzeniach: lista mówi, że jeszcze szuka, nikt inny nie czeka, a „Cofnij” się doczeka; urządzenia z dziennika już nie ma', async () => {
  const before = switches(), was = plan()
  const device = (await settings()).wake!.find((d) => d.armed)
  if (!device) {
    console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zostaje do odbioru')
    return
  }
  // The change itself waits for Windows outside the thread of the one who asked, so other questions are answered meanwhile.
  const change = ask('system.set', { what: 'wake', device: device.id, on: false, stall: 1500 })
  const from = Date.now()
  expect(await ask('hello')).toMatchObject({ ok: true })
  expect(Date.now() - from).toBeLessThan(1200)
  const c = (await change).change!
  expect(c).toMatchObject({ what: 'wake', state: 'active' })

  const second = Agent.open('helper-test')
  await second.service('hello')
  const asked = Date.now()
  const list = async (how: Record<string, unknown> = {}): Promise<Change> => ((await ask('changes.list', how)).entries as Change[]).find((x) => x.id === c.id)!
  const slow = list({ stall: 9000 })
  await sleep(300)
  const p = (await second.service('system.set', { what: 'plan', plan: was === BALANCED ? FAST : BALANCED })) as Did
  expect(p, JSON.stringify(p)).toMatchObject({ ok: true })
  expect(Date.now() - asked).toBeLessThan(3500)
  await second.close()
  const reading = { state: 'active', reading: true, trouble: expect.stringContaining('jeszcze szuka') as unknown }
  expect(await slow).toMatchObject(reading)
  expect(Date.now() - asked).toBeLessThan(3500)
  const again = Date.now()
  expect(await list()).toMatchObject(reading)
  expect(Date.now() - again).toBeLessThan(2500)
  // It comes by itself, as soon as Windows has found them.
  const known = await told(c.id)
  expect(known).not.toHaveProperty('trouble')
  expect(known).not.toHaveProperty('reading')
  expect(Date.now() - asked).toBeGreaterThan(8500)
  expect(Date.now() - asked).toBeLessThan(13_000)
  await undo(p.change!.id)
  expect(plan()).toBe(was)

  // Pulled out: the list still opens, and says it of this one alone.
  expect(await told(c.id, { away: device.id })).toMatchObject({ state: 'active', trouble: expect.stringContaining('nie ma teraz w komputerze') as unknown })
  expect(await told(p.change!.id, { away: device.id })).not.toHaveProperty('trouble')
  no(await ask('change.undo', { changeId: c.id, away: device.id }), 'zmienione', 'nie ma teraz w komputerze')
  // „Cofnij” waits for a slow Windows instead of refusing.
  await list({ stall: 6000 })
  await undo(c.id)
  expect(switches()).toEqual(before)
})

test('Windows za każdym razem szuka urządzeń dłużej, niż czeka lista zmian: lista i tak się ustala', async () => {
  const before = switches()
  const device = (await settings()).wake!.find((d) => d.armed)
  if (!device) {
    console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zostaje do odbioru')
    return
  }
  const c = await set({ what: 'wake', device: device.id, on: false })
  try {
    const from = Date.now()
    const known = await told(c.id, { stall: 2500 })
    console.log(`lista ustalona po ${Date.now() - from} ms`)
    expect(known).toMatchObject({ state: 'active' })
    expect(known).not.toHaveProperty('reading')
    expect(known).not.toHaveProperty('trouble')
    expect(Date.now() - from).toBeLessThan(10_000)
  } finally {
    await undo(c.id)
  }
  expect(switches()).toEqual(before)
})

test('osiem „Cofnij” jednego konta przy wolnym Windowsie: cztery czekają, a pytania i drugie konto mają swoje miejsce', async () => {
  const before = switches()
  const device = (await settings()).wake!.find((d) => d.armed)
  if (!device) {
    console.log('ta maszyna nie ma nawet bliźniaczego przełącznika: zostaje do odbioru')
    return
  }
  const c = await set({ what: 'wake', device: device.id, on: false })
  const from = Date.now()
  const all = Array.from({ length: 8 }, () => ask('change.undo', { changeId: c.id, stall: 8000 }))
  expect(await ask('boot.history')).toMatchObject({ ok: true })
  expect(Date.now() - from).toBeLessThan(7000)
  // Only the first question is slow.
  await ask('changes.list')
  const theirs = agentAs(owner, 'helper-test', [{ send: { cmd: 'svc', call: { cmd: 'change.undo', changeId: '0'.repeat(32) } } }]).answers[0]!
  console.log(`drugie konto odpowiedź ma po ${Date.now() - from} ms`)
  no(theirs, 'brak', 'Nie ma takiej zmiany')
  const said = await Promise.all(all)
  expect(said.filter((r) => r.ok), JSON.stringify(said)).toHaveLength(1)
  expect(said.filter((r) => r.code === 'zajete')).toHaveLength(4)
  for (const r of said.filter((x) => !x.ok && x.code !== 'zajete')) no(r, 'brak', 'już cofnięta')
  expect(switches()).toEqual(before)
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
  test.afterEach(async () => {
    const found = screen()
    // What a failed test has left is not the next one's failure too. Another desktop may be on the screen for a while yet.
    const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
    if (found.now !== start.now) await expect(() => expect(run(SCREEN, [w!, h!]).code).toBe(0)).toPass({ timeout: 25_000, intervals: [500] })
    expect(found).toEqual(start)
    // The program the trial belonged to is gone with it.
    await expect(() => expect(ps(`(Get-CimInstance Win32_Process -Filter "Name='rs-agent.exe'" | ? CommandLine -match 'display-trial' | Measure-Object).Count`)).toBe('0')).toPass({ timeout: 5000 })
  })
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
    no(await agent.ask('display.set', { display: id, hz, from: hz + 2, width: 1024, height: 768 }), 'zmienione', 'ktoś inny')
    const [, width, height] = /^(\d+)x(\d+)/.exec(start.now)!.map(Number)
    // 59.94 Hz is 59 once and 60 another time: that is no change by somebody else.
    const back = await agent.ask('display.set', { display: id, hz: hz - 1, from: hz + 1, width, height })
    expect(back, JSON.stringify(back)).toMatchObject({ ok: true, hz })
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
    // Not „the old one is back”: it is not.
    expect(await attempt(agent)).toMatchObject({ ok: true })
    const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
    expect(run(SCREEN, [w!, h!]).code).toBe(0)
    no(await agent.ask('display.drop'), 'zmienione', 'ktoś inny')
  })

  test('ekran należy do kogo innego: po 15 s poprzedni obraz i tak wraca, a gdy Windows nie pozwala, to zaraz potem', async () => {
    const r = await attempt(agent)
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
    const other = elsewhere(20_000)
    await sleep(1000)
    expect(run(SCREEN, ['1280', '720']).code).not.toBe(0)
    await sleep((r.until as number) - Date.now() + 2500)
    expect(screen()).toEqual(start)
    expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
    expect(await other).toBe(0)

    // Somebody's picture that was never saved: the end of a program does not bring that one back, and no program may until then.
    expect(run(SCREEN, ['1280', '720']).code).toBe(0)
    const before = screen()
    const again = await attempt(agent)
    expect(again, JSON.stringify(again)).toMatchObject({ ok: true })
    const longer = elsewhere(20_000)
    await sleep((again.until as number) - Date.now() + 2000)
    expect(screen().now).not.toBe(before.now)
    no(await agent.ask('display.drop'), 'blad', 'próbuje dalej')
    no(await attempt(agent), 'zajete', 'próbuje dalej')
    expect(await longer).toBe(0)
    await expect(() => expect(screen()).toEqual(before)).toPass({ timeout: 4000, intervals: [200] })
    expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
    const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
    expect(run(SCREEN, [w!, h!]).code).toBe(0)
  })

  test('odpowiedź przed czasem, a obrazu nie da się jeszcze przywrócić: wraca zaraz, gdy się da, nie dopiero po 15 s', async () => {
    const [, w, h] = /^(\d+)x(\d+)/.exec(start.now)!
    for (const answer of ['display.drop', 'display.keep']) {
      // Not saved, so the end of a program does not bring it back.
      expect(run(SCREEN, ['1280', '720']).code, answer).toBe(0)
      const before = screen()
      const r = await attempt(agent)
      expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
      const other = elsewhere(4000)
      await sleep(1000)
      no(await agent.ask(answer), 'blad', 'próbuje dalej co sekundę')
      expect(await other).toBe(0)
      await expect(() => expect(screen(), answer).toEqual(before)).toPass({ timeout: 3000, intervals: [200] })
      console.log(`${answer}: obraz wrócił ${(r.until as number) - Date.now()} ms przed końcem próby`)
      expect(Date.now()).toBeLessThan((r.until as number) - 3000)
      expect(await agent.ask('display.drop'), answer).toMatchObject({ ok: true })
      expect(run(SCREEN, [w!, h!]).code).toBe(0)
    }
  })

  // The last of all: nobody here can unlock it.
  test('zablokowany ekran: poprzedni obraz wraca po 15 s', async () => {
    const r = await attempt(agent)
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
    expect(run(SCREEN, ['lock']).code).toBe(0)
    await sleep(2000)
    expect(run(SCREEN, ['1280', '720']).code).not.toBe(0)
    expect(screen().now).toMatch(SMALL)
    await sleep((r.until as number) - Date.now() + 2500)
    expect(screen()).toEqual(start)
    expect(await agent.ask('display.drop')).toMatchObject({ ok: true })
  })
})
