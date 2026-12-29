# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-ustawienia.spec.ts >> „Cofnij” hibernacji przerwane między włączeniem a rodzajem pliku: start usługi kończy tylko to, czego nikt po nim nie zmienił
- Location: tests\windows\system-ustawienia.spec.ts:298:1

# Error details

```
Error: {"re":2,"ok":true,"change":{"id":"eefc9d2ab854448ea0da21a3dce7211d","at":1798524728781,"what":"hibernation","target":"hibernation","name":"Hibernacja","summary":"Hibernacja jest wyłączona, a plik hiberfil.sys zniknął z dysku. Szybkie uruchamianie Windowsa też nie działa.","delayMinutes":null,"state":"undone"}}

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
    "at": "undo-step",
-   "ok": false,
+   "ok": true,
  }
```

# Test source

```ts
  1   | /**
  2   |  * Windows' own settings and their „Cofnij” on real Windows (docs/kontrakty.md 10, D54). Every state is read past the helper:
  3   |  * powercfg, the registry, WMI and user32. What a virtual machine has not (hibernation, a second refresh rate, devices that wake
  4   |  * it) is said in the log; there the refusal is checked, and a stand-in of the test build takes its place where there is one.
  5   |  */
  6   | import { spawn } from 'node:child_process'
  7   | import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
  8   | import { expect, test } from '@playwright/test'
  9   | import type { Change } from '../../src/shared/slow'
  10  | import type { SystemSettings } from '../../src/shared/system'
  11  | import { Agent, agentAs, exe, makeAccount, PLACE, prepare, PROGRAMS, ps, run, service, sleep, startService, TEST, untilState, type Account, type Line } from './tools'
  12  | 
  13  | test.skip(process.platform !== 'win32', 'tylko Windows')
  14  | 
  15  | const SCREEN = `${PROGRAMS}\\screen.exe`
  16  | const BALANCED = '381b4222-f694-41f0-9685-ff5bb260df2e', FAST = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', SAVING = 'a1841308-3541-4fab-bc81-f71556f20b4a'
  17  | const NO_MODE = '00000000-0000-0000-0000-000000000000', BEST = 'ded574b5-45a0-4f42-8737-46345c09c238'
  18  | const sentence = /^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/
  19  | 
  20  | let agent: Agent
  21  | let owner: Account
  22  | 
  23  | type Did = Line & { change?: Change }
  24  | const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
  25  | async function set(wish: Record<string, unknown>): Promise<Change> {
  26  |   const r = await ask('system.set', wish)
  27  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown, summary: expect.stringMatching(sentence) as unknown } })
  28  |   return r.change!
  29  | }
  30  | function no(r: Line, code: string, word: string): void {
  31  |   expect({ ok: r.ok, code: r.code }, JSON.stringify(r)).toEqual({ ok: false, code })
  32  |   expect(r.error).toContain(word)
  33  |   expect(r.error).toMatch(sentence)
  34  | }
  35  | const undo = async (id: string): Promise<void> => expect(await ask('change.undo', { changeId: id })).toMatchObject({ ok: true })
  36  | async function told(id: string, how: Record<string, unknown> = {}): Promise<Change> {
  37  |   const r = await ask('changes.list', how)
  38  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  39  |   return (r.entries as Change[]).find((c) => c.id === id)!
  40  | }
  41  | const newest = async (): Promise<Change> => ((await ask('changes.list')).entries as Change[]).sort((a, b) => b.at - a.at)[0]!
  42  | /** The service ends at this place as if the power went out; the next question starts it again. */
  43  | async function cut(cmd: string, args: Record<string, unknown>, at: string): Promise<void> {
  44  |   const r = await ask(cmd, { ...args, break: at })
> 45  |   expect({ at, ok: r.ok }, JSON.stringify(r)).toEqual({ at, ok: false })
      |                                               ^ Error: {"re":2,"ok":true,"change":{"id":"eefc9d2ab854448ea0da21a3dce7211d","at":1798524728781,"what":"hibernation","target":"hibernation","name":"Hibernacja","summary":"Hibernacja jest wyłączona, a plik hiberfil.sys zniknął z dysku. Szybkie uruchamianie Windowsa też nie działa.","delayMinutes":null,"state":"undone"}}
  46  |   expect((await untilState(TEST, 1)).state).toBe(1)
  47  | }
  48  | async function settings(of = agent): Promise<SystemSettings> {
  49  |   const r = await of.ask('system.settings')
  50  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  51  |   return r as unknown as SystemSettings
  52  | }
  53  | 
  54  | const plan = (): string => /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(run('powercfg.exe', ['/getactivescheme']).out)![0]
  55  | const usePlan = (id: string): void => expect(run('powercfg.exe', ['/setactive', id])).toMatchObject({ code: 0 })
  56  | /** The mode for the mains and for the battery, as Windows' own calls give them. */
  57  | const modes = (): string[] =>
  58  |   ps(`Add-Type -Namespace R -Name S -MemberDefinition '[DllImport("powrprof.dll")] public static extern uint PowerGetUserConfiguredACPowerMode(out Guid g); [DllImport("powrprof.dll")] public static extern uint PowerGetUserConfiguredDCPowerMode(out Guid g);'
  59  |     $g = [Guid]::Empty; [void][R.S]::PowerGetUserConfiguredACPowerMode([ref]$g); "$g"; [void][R.S]::PowerGetUserConfiguredDCPowerMode([ref]$g); "$g"`).split(/\s+/)
  60  | const hibernation = (): string => ps(`$k = Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power'; "on=$([int]$k.HibernateEnabled) type=$($k.HiberFileType) percent=$($k.HiberFileSizePercent) file=$((Get-ChildItem C:\\ -Force -Filter hiberfil.sys).Length)"`)
  61  | /** What the test build takes for hibernation instead: whether it is on, the kind of its file (0 = Windows does not say, 1 = small, 2 = full), its percent, 1 = no other kind is taken. */
  62  | const STAND = `${TEST.data}\\hibernacja.txt`
  63  | const stand = (numbers: string): void => writeFileSync(STAND, numbers)
  64  | const stood = (): string => readFileSync(STAND, 'utf8').trim()
  65  | /** The switches the test build uses in place of „may wake the computer”. */
  66  | const switches = (): Record<string, boolean> =>
  67  |   Object.fromEntries(ps(`Get-CimInstance -Namespace root/wmi MSPower_DeviceEnable -ErrorAction SilentlyContinue | % { "$($_.InstanceName)|$($_.Enable)" }`).split(/\r?\n/).filter(Boolean).map((l) => [l.split('|')[0]!.replace(/_\d+$/, '').toUpperCase(), l.endsWith('True')]))
  68  | 
  69  | /** The picture now and as saved for the next start. */
  70  | const screen = (): { now: string; saved: string } => {
  71  |   const [now, saved] = run(SCREEN, []).out.trim().split(/\r?\n/)
  72  |   return { now: now!, saved: saved! }
  73  | }
  74  | /** For so long the screen shows another desktop, as under a consent window; then nobody on this one may change the picture. */
  75  | const elsewhere = (ms: number): Promise<number | null> => new Promise((done) => spawn(SCREEN, ['desktop', String(ms)]).on('exit', done))
  76  | 
  77  | test.beforeAll(async () => {
  78  |   prepare()
  79  |   if (!existsSync(SCREEN)) expect(run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', `/out:${SCREEN}`, 'helper\\tests\\slow-windows\\Screen.cs'])).toMatchObject({ code: 0 })
  80  |   owner = makeAccount('rs-wlasciciel')
  81  |   if (!service(TEST).exists) expect(run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])).toMatchObject({ code: 0 })
  82  |   await startService(TEST)
  83  |   agent = Agent.open('helper-test')
  84  | })
  85  | 
  86  | test.afterEach(({}, info) => {
  87  |   if (info.status === info.expectedStatus) return
  88  |   const file = `${TEST.data}\\log\\service.log`
  89  |   console.log(`--- service.log\n${existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).slice(-40).join('\n') : 'brak'}`)
  90  | })
  91  | 
  92  | test.afterAll(async () => {
  93  |   await agent?.close()
  94  |   run(exe('helper-test', 'rs-setup'), ['remove'])
  95  | })
  96  | 
  97  | test('odczyt: to samo, co powercfg i Windows, także na zwykłym koncie', async () => {
  98  |   const s = await settings()
  99  |   console.log(JSON.stringify(s))
  100 |   expect(s.gaps).toEqual([])
  101 |   const listed = [...run('powercfg.exe', ['/l']).out.matchAll(/([0-9a-f-]{36})\s+\((.+)\)( \*)?/g)].map(([, id, name, active]) => ({ id, name, active: !!active }))
  102 |   expect(listed.length).toBeGreaterThan(0)
  103 |   expect(s.plans).toEqual(listed)
  104 |   // A virtual machine has no battery, so there is one mode; it counts only with the balanced plan.
  105 |   expect(s.mode).toEqual(plan() === BALANCED ? { now: expect.any(String) as unknown, choices: ['oszczedny', 'zrownowazony', 'wydajny'], source: null, other: null } : { now: null, choices: [], source: null, other: null })
  106 |   const { now } = screen()
  107 |   const [, w, h, hz] = /^(\d+)x(\d+)x\d+@(\d+)/.exec(now)!.map(Number)
  108 |   expect(s.displays![0]).toMatchObject({ width: w, height: h, hz, dynamic: false })
  109 |   expect(s.displays![0]!.choices).toContain(hz)
  110 |   if (s.displays![0]!.choices.length === 1) console.log(`ten monitor ma tylko ${hz} Hz: próbę sprawdza zmiana wielkości obrazu, a samo odświeżanie zostaje do odbioru`)
  111 |   const ordinary = agentAs(owner, 'helper-test', [{ send: { cmd: 'system.settings' } }]).answers[0]!
  112 |   expect(ordinary).toMatchObject({ ok: true, plans: s.plans, mode: s.mode, hibernation: s.hibernation, wake: s.wake, gaps: [] })
  113 |   // The real build: what may wake this computer.
  114 |   const real = Agent.open('helper')
  115 |   const waking = (await settings(real)).wake!
  116 |   await real.close()
  117 |   const names = run('powercfg.exe', ['/devicequery', 'wake_programmable']).out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l !== 'NONE')
  118 |   if (!names.length) console.log('żadne urządzenie tej maszyny nie może jej obudzić: zmianę sprawdza bliźniaczy przełącznik, a prawdziwe urządzenie zostaje do odbioru')
  119 |   expect(waking.length).toBe(names.length)
  120 | })
  121 | 
  122 | test('plan zasilania: zmiana i „Cofnij”, druga zmiana, zmiana gdzie indziej i nieznany plan', async () => {
  123 |   const before = plan()
  124 |   const [first, second] = [BALANCED, SAVING, FAST].filter((p) => p !== before)
  125 |   const c = await set({ what: 'plan', plan: first })
  126 |   expect(c).toMatchObject({ what: 'power', target: 'power:plan', name: 'Plan zasilania', state: 'active' })
  127 |   expect(plan()).toBe(first)
  128 |   no(await ask('system.set', { what: 'plan', plan: first }), 'odmowa', 'już włączony')
  129 |   // Another one on top: the first is taken back by itself, and „Cofnij” still leads to what was there before this program.
  130 |   const d = await set({ what: 'plan', plan: second })
  131 |   expect(plan()).toBe(second)
  132 |   expect((await told(c.id)).state).toBe('undone')
  133 |   await undo(d.id)
  134 |   expect(plan()).toBe(before)
  135 |   expect((await told(d.id)).state).toBe('undone')
  136 |   // Choosing the old one by hand is „Cofnij” too.
  137 |   const e = await set({ what: 'plan', plan: first })
  138 |   expect(await set({ what: 'plan', plan: before })).toMatchObject({ id: e.id, state: 'undone' })
  139 |   expect(plan()).toBe(before)
  140 | 
  141 |   const f = await set({ what: 'plan', plan: first })
  142 |   usePlan(second!)
  143 |   no(await ask('change.undo', { changeId: f.id }), 'zmienione', 'ktoś inny')
  144 |   expect(plan()).toBe(second)
  145 |   expect((await told(f.id)).state).toBe('changed-elsewhere')
```