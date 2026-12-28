# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-wylaczanie.spec.ts >> usługa, którą zdradza tylko wydawca, to zabezpieczenia; nieodczytany wydawca nie znaczy „nie chroniona”
- Location: tests\windows\system-zmiany-wylaczanie.spec.ts:302:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": 0,
+   "code": 1,
  }
```

# Test source

```ts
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
  39  | type Did = Line & { change?: Change }
  40  | const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
  41  | async function done(cmd: string, args: Record<string, unknown>): Promise<Change> {
  42  |   const r = await ask(cmd, args)
  43  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown } })
  44  |   return r.change!
  45  | }
  46  | const sentence = /^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/
  47  | function no(r: Line, code: string, word = ''): void {
  48  |   expect({ ok: r.ok, code: r.code }, JSON.stringify(r)).toEqual({ ok: false, code })
  49  |   expect(r.error).toContain(word)
  50  |   expect(r.error).toMatch(sentence)
  51  | }
  52  | const refused = async (cmd: string, args: Record<string, unknown>, code: string, word = ''): Promise<void> => no(await ask(cmd, args), code, word)
  53  | const told = async (id: string): Promise<Change | undefined> => {
  54  |   const r = await ask('changes.list')
  55  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  56  |   return (r.entries as Change[]).find((c) => c.id === id)
  57  | }
  58  | const consent = (t: Line): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 120_000)
  59  | async function ticket(cmd: string, args: Record<string, unknown>, words: string): Promise<Line> {
  60  |   const r = await ask(cmd, args)
  61  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown, summary: expect.stringContaining(words) as unknown })
  62  |   expect(r).not.toHaveProperty('change')
  63  |   return r
  64  | }
  65  | 
  66  | /** As long as `then` runs, nobody else can open the file. */
  67  | async function held(file: string, then: () => Promise<void>): Promise<void> {
  68  |   const holder = spawn(RAW, ['hold', file, '600000', 'sam'], { stdio: ['ignore', 'pipe', 'inherit'] })
  69  |   const gone = new Promise<void>((ok) => holder.once('exit', () => ok()))
  70  |   try {
  71  |     await Promise.race([new Promise((ok) => holder.stdout.once('data', ok)), gone.then(() => Promise.reject(new Error(`nie trzyma ${file}`)))])
  72  |     await then()
  73  |   } finally {
  74  |     holder.kill()
  75  |     await gone
  76  |   }
  77  | }
  78  | const UNKNOWN = 'nie wiadomo, czy to zabezpieczenia'
  79  | 
  80  | // ------------------------------------------------------------------ services
  81  | 
  82  | function makeService(name: string, program: string, start: string, mode = 'service', needs = ''): string {
  83  |   const r = run('sc.exe', ['create', name, 'binPath=', `"${program}" ${mode}`, 'start=', start, 'DisplayName=', `RS usługa ${name}`, ...(needs ? ['depend=', needs] : [])])
  84  |   if (r.code !== 0) throw new Error(r.out)
  85  |   return `service:${name}`
  86  | }
  87  | const startOf = (name: string): string => /START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', name]).out)![1]!.replace(/\s+/g, ' ').trim()
  88  | const named = (name: string): typeof TEST => ({ ...TEST, service: name })
  89  | const runs = (name: string): boolean => service(named(name)).state === 4
  90  | async function begin(name: string): Promise<void> {
  91  |   expect((await startService(named(name))).state, name).toBe(4)
  92  | }
  93  | const dump = (name: string): string => raw('dump', 'HKLM', `${SERVICES}\\${name}`)
  94  | const listed = async (id: string): Promise<ServiceEntry | undefined> => ((await agent.ask('services.list')).entries as ServiceEntry[]).find((s) => s.id === id)
  95  | 
  96  | async function dropServices(): Promise<void> {
  97  |   for (const n of OURS) {
  98  |     const s = service(named(n))
  99  |     if (!s.exists) continue
  100 |     if (s.state !== 1) {
  101 |       run('sc.exe', ['stop', n])
  102 |       if ((await untilState(named(n), 1, 3000)).state !== 1) run('taskkill.exe', ['/f', '/pid', String(s.pid)])
  103 |       await untilState(named(n), 1)
  104 |     }
  105 |     run('sc.exe', ['delete', n])
  106 |   }
  107 | }
  108 | const dropPrograms = (): void => void run('taskkill.exe', ['/f', ...['rs program.exe', 'rs wydawca.exe', 'rs.exe', 'RS okna.exe'].flatMap((n) => ['/im', n])])
  109 | 
  110 | test.beforeAll(async () => {
  111 |   prepare()
  112 |   for (const d of ['Tailscale', 'ESET']) mkdirSync(`${HERE}\\${d}`, { recursive: true })
  113 |   if (!existsSync(RAW)) expect(run(CSC, ['/nologo', '/codepage:65001', `/out:${RAW}`, 'helper\\tests\\slow-windows\\Raw.cs'])).toMatchObject({ code: 0 })
  114 |   for (const f of [PROGRAM, GUARDED, SECURITY]) if (!existsSync(f)) copyFileSync(RAW, f)
  115 |   for (const [file, says] of [[HEIMDAL, 'AssemblyCompany("Heimdal Security A/S")'], [BUILT, 'AssemblyFileVersion("10.0.1.1 (WinBuild.160101.0800)")']] as const) {
  116 |     if (existsSync(file)) continue
  117 |     writeFileSync(`${HERE}\\opis.cs`, `[assembly: System.Reflection.${says}]`)
> 118 |     expect(run(CSC, ['/nologo', '/codepage:65001', `/out:${file}`, 'helper\\tests\\slow-windows\\Raw.cs', `${HERE}\\opis.cs`])).toMatchObject({ code: 0 })
      |                                                                                                                                 ^ Error: expect(received).toMatchObject(expected)
  119 |   }
  120 |   if (!existsSync(WINDOWS))
  121 |     ps(`Add-Type -OutputAssembly '${WINDOWS}' -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition '
  122 |       using System; using System.Diagnostics; using System.Threading; using System.Windows.Forms;
  123 |       static class P { [STAThread] static void Main(string[] a) {
  124 |         if (a.Length > 0 && a[0] == "pod") { Thread.Sleep(600000); return; }
  125 |         Process.Start(new ProcessStartInfo(Application.ExecutablePath, "pod") { UseShellExecute = false });
  126 |         foreach (string t in new[] { "RS okno 1", "RS okno 2" }) {
  127 |           Form f = new Form { Text = t };
  128 |           if (a.Length > 0 && a[0] == "nie") f.FormClosing += delegate(object s, FormClosingEventArgs e) { e.Cancel = true; };
  129 |           f.FormClosed += delegate { if (Application.OpenForms.Count == 0) Application.Exit(); };
  130 |           f.Show(); }
  131 |         Application.Run(); } }'
  132 |       Copy-Item '${WINDOWS}' '${GUARDED_WINDOWS}'`)
  133 |   owner = makeAccount('rs-wlasciciel')
  134 |   await dropServices()
  135 |   if (!service(TEST).exists) expect(run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])).toMatchObject({ code: 0 })
  136 |   await startService(TEST)
  137 |   agent = Agent.open('helper-test')
  138 | })
  139 | 
  140 | test.afterEach(({}, info) => {
  141 |   if (info.status === info.expectedStatus) return
  142 |   for (const log of ['service.log', 'admin.log']) {
  143 |     const file = `${TEST.data}\\log\\${log}`
  144 |     console.log(`--- ${log}\n${existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).slice(-40).join('\n') : 'brak'}`)
  145 |   }
  146 | })
  147 | 
  148 | test.afterAll(async () => {
  149 |   await agent?.close()
  150 |   await dropServices()
  151 |   dropPrograms()
  152 |   if (existsSync(RAW)) raw('tasks-drop', TASKS)
  153 |   run(exe('helper-test', 'rs-setup'), ['remove'])
  154 | })
  155 | 
  156 | test('usługa wyłączona i zatrzymana: „Cofnij” oddaje jej start i uruchamia ją znowu', async () => {
  157 |   await dropServices()
  158 |   const id = makeService('RsWylA', PROGRAM, 'auto')
  159 |   await begin('RsWylA')
  160 |   const before = dump('RsWylA')
  161 | 
  162 |   const c = await done('service.set', { target: id, start: 'disabled', stopNow: true })
  163 |   expect(c).toMatchObject({ what: 'service', target: id, state: 'active', summary: expect.stringContaining('wyłączona') as unknown })
  164 |   expect(c).not.toHaveProperty('trouble')
  165 |   expect(startOf('RsWylA')).toBe('DISABLED')
  166 |   expect(runs('RsWylA')).toBe(false)
  167 |   expect(await listed(id)).toMatchObject({ start: 'disabled', running: false })
  168 |   await refused('service.set', { target: id, start: 'manual' }, 'odmowa', 'cofnij poprzednią')
  169 |   const back = await done('change.undo', { changeId: c.id })
  170 |   expect(back).toMatchObject({ state: 'undone' })
  171 |   expect(back).not.toHaveProperty('trouble')
  172 |   expect(dump('RsWylA')).toBe(before)
  173 |   expect(startOf('RsWylA')).toBe('AUTO_START')
  174 |   expect(runs('RsWylA')).toBe(true)
  175 | 
  176 |   // Without „stopNow” it goes on until the computer is switched off; by then it may stand, and it still comes back.
  177 |   const later = await done('service.set', { target: id, start: 'disabled' })
  178 |   expect(later).not.toHaveProperty('trouble')
  179 |   expect(runs('RsWylA')).toBe(true)
  180 |   expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null })
  181 |   await done('change.undo', { changeId: later.id })
  182 |   expect(runs('RsWylA')).toBe(true)
  183 | 
  184 |   // One that did not run before the change does not run after it either.
  185 |   expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null })
  186 |   expect(dump('RsWylA')).toBe(before)
  187 |   const idle = await done('service.set', { target: id, start: 'manual', stopNow: true })
  188 |   await done('change.undo', { changeId: idle.id })
  189 |   expect(runs('RsWylA')).toBe(false)
  190 |   expect(await ask('service.stop', { target: id })).toMatchObject({ ok: true, running: false, trouble: null })
  191 | 
  192 |   // Also one that starts only when something needs it; a second time there is nothing to do.
  193 |   run('sc.exe', ['config', 'RsWylA', 'start=', 'demand'])
  194 |   const manual = await done('service.set', { target: id, start: 'disabled', stopNow: true })
  195 |   expect(startOf('RsWylA')).toBe('DISABLED')
  196 |   await done('change.undo', { changeId: manual.id })
  197 |   expect(startOf('RsWylA')).toBe('DEMAND_START')
  198 |   run('sc.exe', ['config', 'RsWylA', 'start=', 'disabled'])
  199 |   await refused('service.set', { target: id, start: 'disabled', stopNow: true }, 'odmowa', 'już wyłączona')
  200 | })
  201 | 
  202 | test('usługa potrzebna innej: zmiana zostaje, zdanie nazywa tamtą, a nic innego nie staje', async () => {
  203 |   await dropServices()
  204 |   const a = makeService('RsWylA', PROGRAM, 'auto'), b = makeService('RsWylB', PROGRAM, 'demand', 'service', 'RsWylA')
  205 |   await begin('RsWylB')
  206 |   expect(runs('RsWylA')).toBe(true)
  207 | 
  208 |   const c = await done('service.set', { target: a, start: 'disabled', stopNow: true })
  209 |   expect(c).toMatchObject({ state: 'active', trouble: expect.stringContaining('„RS usługa RsWylB”') as unknown })
  210 |   expect(c.trouble).toMatch(sentence)
  211 |   expect([runs('RsWylA'), runs('RsWylB'), startOf('RsWylA')]).toEqual([true, true, 'DISABLED'])
  212 |   expect(await told(c.id)).toMatchObject({ state: 'active', trouble: c.trouble })
  213 |   expect(await ask('service.stop', { target: a })).toMatchObject({ ok: true, running: true, trouble: expect.stringContaining('„RS usługa RsWylB”') as unknown })
  214 | 
  215 |   expect(await ask('service.stop', { target: b })).toMatchObject({ ok: true, running: false, trouble: null })
  216 |   expect(await ask('service.stop', { target: a })).toMatchObject({ ok: true, running: false, trouble: null })
  217 |   // What the sentence said is over.
  218 |   expect(await told(c.id)).not.toHaveProperty('trouble')
```