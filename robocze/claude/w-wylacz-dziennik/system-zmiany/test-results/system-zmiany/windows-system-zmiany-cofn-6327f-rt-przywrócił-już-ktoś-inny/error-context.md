# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-cofnij.spec.ts >> usługa, która wymaga zgody: bez niej „Cofnij” nie uruchomi jej także wtedy, gdy start przywrócił już ktoś inny
- Location: tests\windows\system-zmiany-cofnij.spec.ts:298:1

# Error details

```
Error: {"re":3,"ok":true,"ticketId":"ce1af81d1048443b9b32e4509537e1e2","summary":"Cofnij zmianę usługi RS usługa RsCofStraz (RsCofStraz)","changeId":"553f09a235b840c8bac46534fe8b1dbf"}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "changeId": Any<String>,
    "ok": true,
-   "summary": "Cofnij zmianę usługi RS usługa RsCofStraz (RsCofStraz): start automatyczny i uruchomienie teraz",
+   "summary": "Cofnij zmianę usługi RS usługa RsCofStraz (RsCofStraz)",
    "ticketId": StringMatching /^[0-9a-f]{32}$/,
  }
```

# Test source

```ts
  1   | /**
  2   |  * A change of a service and its „Cofnij” when something goes wrong in between, on real Windows (docs/kontrakty.md 5, D48):
  3   |  * refused, broken off, or both at once. What changes.list says has to be true every time. Only services this file makes.
  4   |  */
  5   | import { createHmac } from 'node:crypto'
  6   | import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
  7   | import { expect, test } from '@playwright/test'
  8   | import type { Change } from '../../src/shared/slow'
  9   | import { Agent, exe, makeAccount, PLACE, prepare, PROGRAMS, run, service, sleep, startService, stopService, TEST, untilState, type Line } from './tools'
  10  | 
  11  | test.skip(process.platform !== 'win32', 'tylko Windows')
  12  | 
  13  | const HERE = `${PLACE}\\cofnij`
  14  | const PROGRAM = `${HERE}\\rs program.exe`
  15  | /** On the list of protected programs by its folder, so every change of it needs Windows' consent. */
  16  | const GUARDED = `${HERE}\\Tailscale\\rs.exe`
  17  | const RAW = `${PROGRAMS}\\raw.exe`
  18  | const SERVICES = 'SYSTEM\\CurrentControlSet\\Services'
  19  | const HELPER_KEY = 'SOFTWARE\\RegulatedSpace Test'
  20  | const [PLAIN, SLOW, HANGS, GUARD] = ['RsCofZwykla', 'RsCofWolna', 'RsCofWisi', 'RsCofStraz'] as const
  21  | const NOT_YET = 'jeszcze nie działa', STILL = 'nadal działa', OVER = 'nie ma czego cofać'
  22  | const OFF = { start: 'disabled', stopNow: true }
  23  | const WORDS = `RS usługa ${GUARD} (${GUARD})`
  24  | const CONSENT_OFF = `Zmień usługę ${WORDS}: wyłączenie i zatrzymanie teraz`
  25  | 
  26  | let agent: Agent
  27  | 
  28  | const raw = (...args: string[]): string => {
  29  |   const r = run(RAW, args)
  30  |   if (r.code !== 0) throw new Error(`raw ${args.join(' ')}: ${r.code} ${r.out}`)
  31  |   return r.out.trim()
  32  | }
  33  | type Did = Line & { change?: Change | null }
  34  | const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
  35  | async function done(cmd: string, args: Record<string, unknown>): Promise<Change> {
  36  |   const r = await ask(cmd, args)
  37  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown } })
  38  |   return r.change!
  39  | }
  40  | const sentence = /^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/
  41  | async function refused(cmd: string, args: Record<string, unknown>, code: string, word: string): Promise<void> {
  42  |   const r = await ask(cmd, args)
  43  |   expect({ ok: r.ok, code: r.code }, JSON.stringify(r)).toEqual({ ok: false, code })
  44  |   expect(r.error).toContain(word)
  45  |   expect(r.error).toMatch(sentence)
  46  | }
  47  | async function changes(): Promise<Change[]> {
  48  |   const r = await ask('changes.list')
  49  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  50  |   return r.entries as Change[]
  51  | }
  52  | const told = async (id: string): Promise<Change | undefined> => (await changes()).find((c) => c.id === id)
  53  | const newest = async (): Promise<Change> => (await changes())[0]!
  54  | /** `trouble`: a part of the sentence; null = there must be none. */
  55  | function says(c: Change | null | undefined, state: Change['state'], trouble: string | null): void {
  56  |   expect(c, JSON.stringify(c)).toMatchObject({ state })
  57  |   if (trouble === null) return expect(c, JSON.stringify(c)).not.toHaveProperty('trouble')
  58  |   expect(c!.trouble).toContain(trouble)
  59  |   expect(c!.trouble).toMatch(sentence)
  60  | }
  61  | const consent = (t: Line): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 120_000)
  62  | async function ticket(cmd: string, args: Record<string, unknown>, summary: string): Promise<Line & { changeId: string }> {
  63  |   const r = await ask(cmd, args)
> 64  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown, summary, changeId: expect.any(String) as unknown })
      |                                ^ Error: {"re":3,"ok":true,"ticketId":"ce1af81d1048443b9b32e4509537e1e2","summary":"Cofnij zmianę usługi RS usługa RsCofStraz (RsCofStraz)","changeId":"553f09a235b840c8bac46534fe8b1dbf"}
  65  |   expect(r).not.toHaveProperty('change')
  66  |   return r as Line & { changeId: string }
  67  | }
  68  | /** The service of the helper ends at this place as if the power went out; the next question starts it again. */
  69  | async function cut(cmd: string, args: Record<string, unknown>, at: string): Promise<void> {
  70  |   const r = await ask(cmd, { ...args, break: at })
  71  |   expect({ at, ok: r.ok }, JSON.stringify(r)).toEqual({ at, ok: false })
  72  |   expect((await untilState(TEST, 1)).state).toBe(1)
  73  | }
  74  | 
  75  | const named = (name: string): typeof TEST => ({ ...TEST, service: name })
  76  | async function drop(name: string): Promise<void> {
  77  |   const s = service(named(name))
  78  |   if (!s.exists) return
  79  |   if (s.state !== 1) {
  80  |     run('sc.exe', ['stop', name])
  81  |     if ((await untilState(named(name), 1, 3000)).state !== 1) run('taskkill.exe', ['/f', '/pid', String(s.pid)])
  82  |     await untilState(named(name), 1)
  83  |   }
  84  |   run('sc.exe', ['delete', name])
  85  | }
  86  | async function make(name: string, mode = 'service'): Promise<string> {
  87  |   await drop(name)
  88  |   const r = run('sc.exe', ['create', name, 'binPath=', `"${name === GUARD ? GUARDED : PROGRAM}" ${mode}`, 'start=', 'auto', 'DisplayName=', `RS usługa ${name}`])
  89  |   if (r.code !== 0) throw new Error(r.out)
  90  |   return `service:${name}`
  91  | }
  92  | const begin = async (name: string): Promise<void> => expect((await startService(named(name))).state, name).toBe(4)
  93  | const halt = (name: string): Promise<void> => stopService(named(name))
  94  | /** Its start as Windows has it, and whether it runs. */
  95  | const now = (name: string): [string, boolean] => [/START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', name]).out)![1]!.replace(/\s+/g, ' ').trim(), service(named(name)).state === 4]
  96  | const ON: [string, boolean] = ['AUTO_START', true], STANDS: [string, boolean] = ['AUTO_START', false], GONE: [string, boolean] = ['DISABLED', false]
  97  | const dump = (name: string): string => raw('dump', 'HKLM', `${SERVICES}\\${name}`)
  98  | /** Somebody puts the start back to the byte, past the program. */
  99  | function giveBack(name: string): void {
  100 |   expect(run('sc.exe', ['config', name, 'start=', 'auto'])).toMatchObject({ code: 0 })
  101 |   raw('set', 'HKLM', `${SERVICES}\\${name}`, 'DelayedAutostart', '-')
  102 | }
  103 | /** One that is just starting: it takes no order to stop yet. The answer is its process. */
  104 | function starting(name: string): number {
  105 |   run('sc.exe', ['start', name])
  106 |   const s = service(named(name))
  107 |   expect(s).toMatchObject({ state: 2, pid: expect.any(Number) as unknown })
  108 |   return s.pid
  109 | }
  110 | const inForce = async (id: string): Promise<Change> => {
  111 |   let c: Change | undefined
  112 |   await expect(async () => expect((c = await newest())).toMatchObject({ target: id, state: 'active' })).toPass({ timeout: 10_000, intervals: [200] })
  113 |   return c!
  114 | }
  115 | 
  116 | const install = (sid: string): void => expect(run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', sid])).toMatchObject({ code: 0 })
  117 | 
  118 | test.beforeAll(async () => {
  119 |   prepare()
  120 |   mkdirSync(`${HERE}\\Tailscale`, { recursive: true })
  121 |   if (!existsSync(RAW)) expect(run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', `/out:${RAW}`, 'helper\\tests\\slow-windows\\Raw.cs'])).toMatchObject({ code: 0 })
  122 |   for (const f of [PROGRAM, GUARDED]) if (!existsSync(f)) copyFileSync(RAW, f)
  123 |   if (!service(TEST).exists) install(makeAccount('rs-wlasciciel').sid)
  124 |   await startService(TEST)
  125 |   agent = Agent.open('helper-test')
  126 | })
  127 | 
  128 | test.afterEach(({}, info) => {
  129 |   if (info.status === info.expectedStatus) return
  130 |   for (const log of ['service.log', 'admin.log']) {
  131 |     const file = `${TEST.data}\\log\\${log}`
  132 |     console.log(`--- ${log}\n${existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).slice(-40).join('\n') : 'brak'}`)
  133 |   }
  134 | })
  135 | 
  136 | test.afterAll(async () => {
  137 |   await agent?.close()
  138 |   for (const n of [PLAIN, SLOW, HANGS, GUARD]) await drop(n)
  139 |   run(exe('helper-test', 'rs-setup'), ['remove'])
  140 | })
  141 | 
  142 | /** As programs that guard themselves do it: nobody may change its settings, not even Windows itself. */
  143 | function lock(name: string): void {
  144 |   const rights = run('sc.exe', ['sdshow', name]).out.trim()
  145 |   expect(run('sc.exe', ['sdset', name, rights.replace('D:', 'D:(D;;DC;;;BA)')])).toMatchObject({ code: 0 })
  146 | }
  147 | 
  148 | test('zmiana usługi, której nie ma: ani odmowa Windowsa, ani przerwanie nie zostawia zdania, że usługa nadal działa', async () => {
  149 |   const id = await make(PLAIN)
  150 |   await begin(PLAIN)
  151 |   await cut('service.set', { target: id, ...OFF }, 'journal')
  152 |   const broken = await newest()
  153 |   expect(broken.target).toBe(id)
  154 |   says(broken, 'undone', null)
  155 |   expect(now(PLAIN)).toEqual(ON)
  156 | 
  157 |   // Its start got through, the stopping did not: here the sentence is true, and only as long as it runs.
  158 |   await cut('service.set', { target: id, ...OFF }, 'part1')
  159 |   const half = await newest()
  160 |   says(half, 'active', STILL)
  161 |   expect(now(PLAIN)).toEqual(['DISABLED', true])
  162 |   await halt(PLAIN)
  163 |   says(await told(half.id), 'active', null)
  164 |   says(await done('change.undo', { changeId: half.id }), 'undone', null)
```