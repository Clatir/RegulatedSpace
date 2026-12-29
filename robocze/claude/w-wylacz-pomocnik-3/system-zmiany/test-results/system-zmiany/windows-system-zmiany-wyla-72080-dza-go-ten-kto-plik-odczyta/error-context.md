# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> program, którego pliku to konto nie odczyta: Windows zapyta o zgodę, a osądza go ten, kto plik odczyta
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:609:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 0

  Object {
    "endable": "nie",
    "protected": null,
-   "unread": false,
    "why": StringContaining "działa w tle",
  }
```

```
Error: C:\rs-test\miejsce\wylaczanie\cudze\rs program.exe

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 0

  Object {
    "endable": "zgoda",
    "protected": null,
    "publisher": null,
-   "unread": true,
    "why": StringContaining "zgod",
  }
```

```
Error: C:\rs-test\miejsce\wylaczanie\cudze\rs wydawca.exe

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 0

  Object {
    "endable": "zgoda",
    "protected": null,
    "publisher": null,
-   "unread": true,
    "why": StringContaining "zgod",
  }
```

```
Error: C:\rs-test\miejsce\wylaczanie\cudze\rs skladnik.exe

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 0

  Object {
    "endable": "zgoda",
    "protected": null,
    "publisher": null,
-   "unread": true,
    "why": StringContaining "zgod",
  }
```

```
Error: {"re":2,"ok":false,"code":"uprawnienia","error":"Ten program działa na innym koncie i Windows nie pozwala go stąd zamknąć. Zamknij jego okno samodzielnie."}

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "zajete",
+   "code": "uprawnienia",
    "ok": false,
  }
```

# Test source

```ts
  1   | /**
  2   |  * Switching off and getting rid of things of „Co zamula” on real Windows (docs/kontrakty.md 5, D48): services stopped and
  3   |  * started again, processes ended with and without Windows' consent, add-ons of Explorer. Only services, programs and entries
  4   |  * this file makes, all in the place of the test.
  5   |  */
  6   | import { spawn } from 'node:child_process'
  7   | import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
  8   | import { expect, test } from '@playwright/test'
  9   | import type { AddonEntry, Change, ProcessRow, ServiceEntry, StartupEntry, TaskEntry } from '../../src/shared/slow'
  10  | import { Agent, agentAs, exe, makeAccount, PLACE, prepare, PROGRAMS, ps, psAs, run, service, startService, TEST, untilState, type Account, type Line, type Step } from './tools'
  11  | 
  12  | test.skip(process.platform !== 'win32', 'tylko Windows')
  13  | 
  14  | const HERE = `${PLACE}\\wylaczanie`
  15  | const PROGRAM = `${HERE}\\rs program.exe`
  16  | /** On the list of protected programs, and on the one of security, by its folder. */
  17  | const GUARDED = `${HERE}\\Tailscale\\rs.exe`
  18  | const SECURITY = `${HERE}\\ESET\\rs.exe`
  19  | /** Security that only the name of its maker gives away · a part of Windows that only its version gives away. */
  20  | const HEIMDAL = `${HERE}\\rs wydawca.exe`
  21  | const BUILT = `${HERE}\\rs skladnik.exe`
  22  | /** A program with two windows; with „nie” they do not close. It starts a second process without one. */
  23  | const WINDOWS = `${HERE}\\RS okna.exe`
  24  | const GUARDED_WINDOWS = `${HERE}\\Tailscale\\RS okna.exe`
  25  | const RAW = `${PROGRAMS}\\raw.exe`
  26  | const CSC = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
  27  | const SERVICES = 'SYSTEM\\CurrentControlSet\\Services'
  28  | const OURS = ['RsWylB', 'RsWylA', 'RsWylUparta', 'RsWylStraz']
  29  | const TASKS = '\\RS wylaczanie'
  30  | 
  31  | let agent: Agent
  32  | let owner: Account
  33  | 
  34  | const raw = (...args: string[]): string => {
  35  |   const r = run(RAW, args)
  36  |   if (r.code !== 0) throw new Error(`raw ${args.join(' ')}: ${r.code} ${r.out}`)
  37  |   return r.out.trim()
  38  | }
  39  | function compile(file: string, ...args: string[]): void {
  40  |   if (existsSync(file)) return
  41  |   const r = run(CSC, ['/nologo', '/codepage:65001', `/out:${file}`, ...args])
  42  |   if (r.code !== 0) throw new Error(`csc ${file}: ${r.code} ${r.out}`)
  43  | }
  44  | type Did = Line & { change?: Change }
  45  | const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
  46  | async function done(cmd: string, args: Record<string, unknown>): Promise<Change> {
  47  |   const r = await ask(cmd, args)
  48  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown } })
  49  |   return r.change!
  50  | }
  51  | const sentence = /^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/
  52  | function no(r: Line, code: string, word = ''): void {
> 53  |   expect({ ok: r.ok, code: r.code }, JSON.stringify(r)).toEqual({ ok: false, code })
      |                                                         ^ Error: {"re":2,"ok":false,"code":"uprawnienia","error":"Ten program działa na innym koncie i Windows nie pozwala go stąd zamknąć. Zamknij jego okno samodzielnie."}
  54  |   expect(r.error).toContain(word)
  55  |   expect(r.error).toMatch(sentence)
  56  | }
  57  | const refused = async (cmd: string, args: Record<string, unknown>, code: string, word = ''): Promise<void> => no(await ask(cmd, args), code, word)
  58  | const told = async (id: string): Promise<Change | undefined> => {
  59  |   const r = await ask('changes.list')
  60  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  61  |   return (r.entries as Change[]).find((c) => c.id === id)
  62  | }
  63  | const consent = (t: Line): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 120_000)
  64  | async function ticket(cmd: string, args: Record<string, unknown>, words: string): Promise<Line> {
  65  |   const r = await ask(cmd, args)
  66  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown, summary: expect.stringContaining(words) as unknown })
  67  |   expect(r).not.toHaveProperty('change')
  68  |   return r
  69  | }
  70  | 
  71  | /** As long as `then` runs, nobody else can open the file; „pisze”: another program has it open for writing, and it can be read. */
  72  | async function held(file: string, then: () => Promise<void>, how: 'sam' | 'pisze' = 'sam'): Promise<void> {
  73  |   const holder = spawn(RAW, ['hold', file, '600000', how], { stdio: ['ignore', 'pipe', 'inherit'] })
  74  |   const gone = new Promise<void>((ok) => holder.once('exit', () => ok()))
  75  |   try {
  76  |     await Promise.race([new Promise((ok) => holder.stdout.once('data', ok)), gone.then(() => Promise.reject(new Error(`nie trzyma ${file}`)))])
  77  |     await then()
  78  |   } finally {
  79  |     holder.kill()
  80  |     await gone
  81  |   }
  82  | }
  83  | const UNKNOWN = 'nie wiadomo, czy to zabezpieczenia'
  84  | /** The same file by the names Windows keeps for old programs: „…\\TAILSC~1\\rs.exe”. */
  85  | function shortOf(file: string): string {
  86  |   const short = ps(`(New-Object -ComObject Scripting.FileSystemObject).GetFile('${file}').ShortPath`).trim()
  87  |   expect(short).toMatch(/\\TAILSC~\d\\/i)
  88  |   return short
  89  | }
  90  | 
  91  | // ------------------------------------------------------------------ services
  92  | 
  93  | function makeService(name: string, program: string, start: string, mode = 'service', needs = ''): string {
  94  |   const r = run('sc.exe', ['create', name, 'binPath=', `"${program}" ${mode}`, 'start=', start, 'DisplayName=', `RS usługa ${name}`, ...(needs ? ['depend=', needs] : [])])
  95  |   if (r.code !== 0) throw new Error(r.out)
  96  |   return `service:${name}`
  97  | }
  98  | const startOf = (name: string): string => /START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', name]).out)![1]!.replace(/\s+/g, ' ').trim()
  99  | const named = (name: string): typeof TEST => ({ ...TEST, service: name })
  100 | const runs = (name: string): boolean => service(named(name)).state === 4
  101 | async function begin(name: string): Promise<void> {
  102 |   expect((await startService(named(name))).state, name).toBe(4)
  103 | }
  104 | const dump = (name: string): string => raw('dump', 'HKLM', `${SERVICES}\\${name}`)
  105 | const listed = async (id: string): Promise<ServiceEntry | undefined> => ((await agent.ask('services.list')).entries as ServiceEntry[]).find((s) => s.id === id)
  106 | 
  107 | async function dropServices(): Promise<void> {
  108 |   for (const n of OURS) {
  109 |     const s = service(named(n))
  110 |     if (!s.exists) continue
  111 |     if (s.state !== 1) {
  112 |       run('sc.exe', ['stop', n])
  113 |       if ((await untilState(named(n), 1, 3000)).state !== 1) run('taskkill.exe', ['/f', '/pid', String(s.pid)])
  114 |       await untilState(named(n), 1)
  115 |     }
  116 |     run('sc.exe', ['delete', n])
  117 |   }
  118 | }
  119 | const dropPrograms = (): void => void run('taskkill.exe', ['/f', ...['rs program.exe', 'rs wydawca.exe', 'rs.exe', 'RS okna.exe'].flatMap((n) => ['/im', n])])
  120 | 
  121 | test.beforeAll(async () => {
  122 |   prepare()
  123 |   for (const d of ['Tailscale', 'ESET']) mkdirSync(`${HERE}\\${d}`, { recursive: true })
  124 |   compile(RAW, 'helper\\tests\\slow-windows\\Raw.cs')
  125 |   for (const f of [PROGRAM, GUARDED, SECURITY]) if (!existsSync(f)) copyFileSync(RAW, f)
  126 |   writeFileSync(`${HERE}\\wydawca.cs`, readFileSync('helper\\tests\\slow-windows\\Raw.cs', 'utf8').replace('AssemblyCompany("RS test")', 'AssemblyCompany("Heimdal Security A/S")'))
  127 |   compile(HEIMDAL, `${HERE}\\wydawca.cs`)
  128 |   copyFileSync('C:\\Windows\\System32\\where.exe', BUILT)
  129 |   if (!existsSync(WINDOWS))
  130 |     ps(`Add-Type -OutputAssembly '${WINDOWS}' -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition '
  131 |       using System; using System.Diagnostics; using System.Threading; using System.Windows.Forms;
  132 |       static class P { [STAThread] static void Main(string[] a) {
  133 |         if (a.Length > 0 && a[0] == "pod") { Thread.Sleep(600000); return; }
  134 |         Process.Start(new ProcessStartInfo(Application.ExecutablePath, "pod") { UseShellExecute = false });
  135 |         foreach (string t in new[] { "RS okno 1", "RS okno 2" }) {
  136 |           Form f = new Form { Text = t };
  137 |           if (a.Length > 0 && a[0] == "nie") f.FormClosing += delegate(object s, FormClosingEventArgs e) { e.Cancel = true; };
  138 |           f.FormClosed += delegate { if (Application.OpenForms.Count == 0) Application.Exit(); };
  139 |           f.Show(); }
  140 |         Application.Run(); } }'
  141 |       Copy-Item '${WINDOWS}' '${GUARDED_WINDOWS}'`)
  142 |   owner = makeAccount('rs-wlasciciel')
  143 |   await dropServices()
  144 |   if (!service(TEST).exists) expect(run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])).toMatchObject({ code: 0 })
  145 |   await startService(TEST)
  146 |   agent = Agent.open('helper-test')
  147 | })
  148 | 
  149 | test.afterEach(({}, info) => {
  150 |   if (info.status === info.expectedStatus) return
  151 |   for (const log of ['service.log', 'admin.log']) {
  152 |     const file = `${TEST.data}\\log\\${log}`
  153 |     console.log(`--- ${log}\n${existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).slice(-40).join('\n') : 'brak'}`)
```