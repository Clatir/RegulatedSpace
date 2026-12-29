# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-windows.spec.ts >> usługi Windowsa z listy: niczego poza tą jedną zmianą, a spoza listy niczego
- Location: tests\windows\system-zmiany-windows.spec.ts:80:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Object {
-   "changeable": "nie",
+   "changeable": "zgoda",
    "key": "StiSvc",
-   "only": null,
+   "only": "manual",
  }
```

# Test source

```ts
  1  | /**
  2  |  * The services of Windows from the short list (D20, D56), the real ones: the build for tests refuses everything outside its
  3  |  * place, so this is the ordinary helper. Only on a machine of CI, which nobody uses after the run.
  4  |  */
  5  | import { expect, test } from '@playwright/test'
  6  | import type { Change, ServiceEntry } from '../../src/shared/slow'
  7  | import { Agent, exe, prepare, REAL, run, service, type Line } from './tools'
  8  | 
  9  | test.skip(process.platform !== 'win32' || !process.env.CI, 'tylko maszyna CI z Windowsem')
  10 | 
  11 | const LIST = ['SysMain', 'WSearch', 'DiagTrack', 'MapsBroker', 'PcaSvc', 'TrkWks', 'stisvc', 'Spooler']
  12 | const setup = (what: string): number | null => run(exe('helper', 'rs-setup'), [what]).code
  13 | /** As Windows' service manager has it in its memory. */
  14 | const startOf = (key: string): string => /START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', key]).out)![1]!.replace(/\s+/g, ' ').trim()
  15 | /** Every value of the service in the register, without its subkeys, where a running one keeps its own notes. */
  16 | const values = (key: string): string => {
  17 |   const r = run('reg.exe', ['query', `HKLM\\SYSTEM\\CurrentControlSet\\Services\\${key}`])
  18 |   expect(r.code, r.out).toBe(0)
  19 |   return r.out.split(/\r?\n/).filter((l) => /^ {4}\S/.test(l)).join('\n')
  20 | }
  21 | const starts = (key: string, how: 'auto' | 'delayed-auto' | 'demand' | 'disabled'): void => {
  22 |   const r = run('sc.exe', ['config', key, 'start=', how])
  23 |   expect(r.code, `${key}: ${r.out}`).toBe(0)
  24 | }
  25 | const HOW: Record<string, 'auto' | 'delayed-auto' | 'demand' | 'disabled'> = { AUTO_START: 'auto', 'AUTO_START (DELAYED)': 'delayed-auto', DEMAND_START: 'demand', DISABLED: 'disabled' }
  26 | 
  27 | let agent: Agent
  28 | const was = new Map<string, string>()
  29 | 
  30 | test.beforeAll(() => {
  31 |   prepare()
  32 |   if (service(REAL).exists) setup('remove')
  33 |   expect(setup('install')).toBe(0)
  34 |   agent = Agent.open('helper')
  35 | })
  36 | test.afterAll(async () => {
  37 |   for (const [key, start] of was) if (startOf(key) !== start) starts(key, HOW[start]!)
  38 |   await agent?.close()
  39 |   expect(setup('remove')).toBe(0)
  40 | })
  41 | 
  42 | const entries = async (): Promise<ServiceEntry[]> => {
  43 |   const r = await agent.ask('services.list')
  44 |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  45 |   return r.entries as ServiceEntry[]
  46 | }
  47 | const state = async (id: unknown): Promise<string | undefined> => ((await agent.service('changes.list')).entries as Change[]).find((c) => c.id === id)?.state
  48 | /** The question of Windows; on a machine of CI it is answered by itself. */
  49 | const consent = async (cmd: string, args: Record<string, unknown>, before: () => void): Promise<Line> => {
  50 |   const t = await agent.service(cmd, args)
  51 |   expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ticketId: expect.any(String) as unknown, summary: expect.any(String) as unknown })
  52 |   before()
  53 |   expect(await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 120_000), String(t.summary)).toMatchObject({ ok: true })
  54 |   return t
  55 | }
  56 | 
  57 | test('usługi Windowsa z listy: każda zmienia się naprawdę, działa dalej i wraca co do wartości', async () => {
  58 |   test.setTimeout(10 * 60_000)
  59 |   const here = (await entries()).filter((s) => LIST.includes(s.key))
  60 |   console.log('usługi z listy na tej maszynie:', here.map((s) => `${s.key} ${s.start}${s.running ? ', działa' : ''}`).join(' · '), '| brak:', LIST.filter((k) => !here.some((s) => s.key === k)).join(', ') || 'żadnej')
  61 |   expect(here.length).toBeGreaterThanOrEqual(4)
  62 |   for (const s of here) {
  63 |     expect.soft(s, s.key).toMatchObject({ windows: true, changeable: 'zgoda', only: s.key === 'WSearch' ? 'delayed' : 'manual', protected: null })
  64 |     was.set(s.key, startOf(s.key))
  65 |     // Windows Server lets some of them rest; on the owner's computer they start by themselves.
  66 |     starts(s.key, 'auto')
  67 |     const [before, pid] = [values(s.key), service({ ...REAL, service: s.key }).pid]
  68 |     const t = await consent('service.set', { target: s.id, start: s.only }, () => expect(values(s.key), s.key).toBe(before))
  69 |     expect.soft(startOf(s.key), s.key).toBe(s.only === 'delayed' ? 'AUTO_START (DELAYED)' : 'DEMAND_START')
  70 |     expect.soft(await state(t.changeId), s.key).toBe('active')
  71 |     // Nothing is stopped: the change is about the next start.
  72 |     expect.soft(service({ ...REAL, service: s.key }).pid, s.key).toBe(pid)
  73 |     await consent('change.undo', { changeId: t.changeId }, () => undefined)
  74 |     expect.soft(await state(t.changeId), s.key).toBe('undone')
  75 |     expect.soft(values(s.key), s.key).toBe(before)
  76 |     expect.soft(startOf(s.key), s.key).toBe('AUTO_START')
  77 |   }
  78 | })
  79 | 
  80 | test('usługi Windowsa z listy: niczego poza tą jedną zmianą, a spoza listy niczego', async () => {
  81 |   const rows = await entries()
  82 |   const spooler = rows.find((s) => s.key === 'Spooler')!
  83 |   const before = values('Spooler')
  84 |   const pid = service({ ...REAL, service: 'Spooler' }).pid
  85 |   for (const [cmd, more] of [['service.stop', {}], ['service.set', { start: 'disabled' }], ['service.set', { start: 'disabled', stopNow: true }], ['service.set', { start: 'delayed' }], ['service.set', { start: 'manual', stopNow: true }]] as const) {
  86 |     expect(await agent.service(cmd, { target: spooler.id, ack: true, ...more }), JSON.stringify(more)).toMatchObject({ ok: false, code: 'odmowa', error: 'Dla tej usługi Windowsa sprawdzona jest tylko inna zmiana.' })
  87 |   }
  88 |   expect([values('Spooler'), service({ ...REAL, service: 'Spooler' }).pid]).toEqual([before, pid])
> 89 |   for (const s of rows.filter((s) => s.windows && !LIST.includes(s.key))) expect.soft({ key: s.key, changeable: s.changeable, only: s.only }).toEqual({ key: s.key, changeable: 'nie', only: null })
     |                                                                                                                                               ^ Error: expect(received).toEqual(expected) // deep equality
  90 |   for (const key of ['Dhcp', 'wuauserv', 'mpssvc', 'EventLog']) expect(await agent.service('service.set', { target: `service:${key}`, start: 'manual', ack: true }), key).toMatchObject({ ok: false, code: 'odmowa' })
  91 | })
  92 | 
```