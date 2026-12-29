# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-start.spec.ts >> pomiar startu: uzbrojenie tworzy jedno zadanie tego konta, a „Anuluj” usuwa je bez śladu
- Location: tests\windows\system-start.spec.ts:62:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Array [
    "<UserId>S-1-5-21-1326781838-1725453237-3268527573-500</UserId>",
-   "<UserId>S-1-5-21-1326781838-1725453237-3268527573-500</UserId>",
+   "<UserId>runnervm8z2it\\runneradmin</UserId>",
  ]
```

# Test source

```ts
  1   | /**
  2   |  * The measurement of the next start (D51) against a real Windows. The machine cannot be started anew, so the task the helper
  3   |  * has made is started by hand: from there on everything is as after a sign-in. Windows CI only.
  4   |  */
  5   | import { expect, test } from '@playwright/test'
  6   | import { spawn } from 'node:child_process'
  7   | import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
  8   | import { cpus } from 'node:os'
  9   | import type { BootRun } from '../../src/shared/bootRun'
  10  | import { Agent, agentAs, exe, makeAccount, PLACE, prepare, ps, psAs, ROOT, run, service, sleep, startService, stopService, TEST, versionOf, type Account, type Line, type Ran } from './tools'
  11  | 
  12  | const RESULTS = `${process.env.APPDATA}\\RegulatedSpace Test\\boot-run`
  13  | const TASKS = 'C:\\Windows\\System32\\Tasks\\RegulatedSpace Test'
  14  | const PROGRAM = `${TEST.programs}\\rs-agent.exe`
  15  | const NONE = { armed: false, armedAt: null, running: false, trouble: null }
  16  | 
  17  | let agent: Agent, owner: Account, me: string
  18  | const setup = (build: string, ...args: string[]): Ran => run(exe(build, 'rs-setup'), args)
  19  | const install = (build = 'helper-test', ...more: string[]): Ran => setup(build, 'install', '--test-root', PLACE, '--test-owner', owner.sid, ...more)
  20  | const ask = (what: string, args: Record<string, unknown> = {}): Promise<Line> => agent.service(`bootrun.${what}`, args)
  21  | const results = (ending = '.json'): string[] => (existsSync(RESULTS) ? readdirSync(RESULTS).filter((f) => f.endsWith(ending)) : [])
  22  | /** The tasks of the program: name and definition. */
  23  | const tasks = (): { name: string; xml: string }[] =>
  24  |   existsSync(TASKS)
  25  |     ? (JSON.parse(ps(`$s = New-Object -ComObject Schedule.Service; $s.Connect(); $r = @($s.GetFolder('\\RegulatedSpace Test').GetTasks(1) | % { [pscustomobject]@{ name = $_.Name; xml = $_.Xml } }); ConvertTo-Json -Compress -InputObject $r`)) as { name: string; xml: string }[])
  26  |     : []
  27  | const signIn = (): void => void ps(`Start-ScheduledTask -TaskPath '\\RegulatedSpace Test\\' -TaskName '${tasks()[0]!.name}'`)
  28  | const measuring = (): number[] => ps(`(Get-Process rs-agent -ErrorAction SilentlyContinue | Where-Object Path -eq '${PROGRAM}').Id`).split(/\s+/).filter(Boolean).map(Number)
  29  | async function until<T>(what: string, look: () => T | Promise<T>, ok: (v: T) => boolean, ms = 60_000): Promise<T> {
  30  |   for (const end = Date.now() + ms; ; await sleep(250)) {
  31  |     const v = await look()
  32  |     if (ok(v)) return v
  33  |     if (Date.now() > end) throw new Error(`${what}: ${JSON.stringify(v)}`)
  34  |   }
  35  | }
  36  | /** Armed and started, with its mark on the disk already. */
  37  | async function begun(): Promise<void> {
  38  |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  39  |   signIn()
  40  |   await until('pomiar nie ruszył', () => results('.part'), (f) => f.length === 1).catch((e: unknown) => {
  41  |     throw new Error(`${String(e)}\n${ps(`Get-ScheduledTaskInfo -TaskPath '\\RegulatedSpace Test\\' -TaskName 'Pomiar startu*' | Out-String`)}\n${run('query.exe', ['session']).out}`)
  42  |   })
  43  | }
  44  | 
  45  | test.beforeAll(async () => {
  46  |   rmSync(ROOT, { recursive: true, force: true })
  47  |   prepare()
  48  |   owner = makeAccount('rs-wlasciciel')
  49  |   me = /S-1-5-21-[\d-]+/.exec(run('whoami.exe', ['/user']).out)![0]
  50  |   const r = install()
  51  |   expect(r.code, r.out).toBe(0)
  52  |   await startService(TEST)
  53  |   agent = Agent.open('helper-test')
  54  | })
  55  | test.afterAll(() => agent?.close())
  56  | test.beforeEach(async () => {
  57  |   expect(await ask('disarm')).toMatchObject({ ok: true, ...NONE })
  58  |   for (const pid of measuring()) run('taskkill.exe', ['/F', '/PID', String(pid)])
  59  |   rmSync(RESULTS, { recursive: true, force: true })
  60  | })
  61  | 
  62  | test('pomiar startu: uzbrojenie tworzy jedno zadanie tego konta, a „Anuluj” usuwa je bez śladu', async () => {
  63  |   expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  64  |   const armed = await ask('arm')
  65  |   expect(armed, JSON.stringify(armed)).toMatchObject({ ok: true, armed: true, running: false, trouble: null })
  66  |   expect(Math.abs(Date.now() - (armed.armedAt as number))).toBeLessThan(60_000)
  67  |   const [task, ...others] = tasks()
  68  |   expect(others).toEqual([])
  69  |   console.log(task!.xml)
  70  |   expect(task!.name).toMatch(/^Pomiar startu \([0-9a-f]{8}\)$/)
> 71  |   expect(task!.xml.match(/<UserId>[^<]*<\/UserId>/g)).toEqual(Array(2).fill(`<UserId>${me}</UserId>`))
      |                                                       ^ Error: expect(received).toEqual(expected) // deep equality
  72  |   expect(task!.xml).not.toContain('HighestAvailable')
  73  |   expect(task!.xml).toContain(`<Command>${PROGRAM}</Command>`)
  74  |   expect(task!.xml).toMatch(/<Arguments>boot-run [0-9a-f]{32}<\/Arguments>/)
  75  |   const last = Date.parse(/<EndBoundary>([^<]+)</.exec(task!.xml)![1]!)
  76  |   expect(last - (armed.armedAt as number)).toBeGreaterThan(29.9 * 24 * 3_600_000)
  77  |   expect(last - (armed.armedAt as number)).toBeLessThan(30.1 * 24 * 3_600_000)
  78  | 
  79  |   // Asked for twice it is one measurement, and it survives the end of the service.
  80  |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true, armedAt: armed.armedAt })
  81  |   await stopService(TEST)
  82  |   expect(await ask('state')).toMatchObject({ ok: true, armed: true, armedAt: armed.armedAt })
  83  |   expect(tasks()).toEqual([task])
  84  | 
  85  |   // Nobody without the rights of an administrator changes the program the task starts, or the task.
  86  |   expect(psAs(owner, `[IO.File]::OpenWrite('${PROGRAM}').Close(); Say 'otwarty'`)).toMatch(/BŁĄD/)
  87  |   expect(psAs(owner, `[IO.File]::WriteAllText('${TEST.programs}\\obok.dll', 'x'); Say 'zapisany'`)).toMatch(/BŁĄD/)
  88  | 
  89  |   // Another account has its own, and says nothing of this one.
  90  |   const svc = (cmd: string) => ({ send: { cmd: 'svc', call: { cmd: `bootrun.${cmd}` } } })
  91  |   const theirs = agentAs(owner, 'helper-test', [svc('state'), svc('arm')]).answers
  92  |   expect(theirs[0]).toMatchObject({ ok: true, ...NONE })
  93  |   expect(theirs[1]).toMatchObject({ ok: true, armed: true })
  94  |   expect(tasks().filter((t) => t.xml.includes(owner.sid))).toHaveLength(1)
  95  |   expect(agentAs(owner, 'helper-test', [svc('disarm')]).answers[0]).toMatchObject({ ok: true, ...NONE })
  96  |   expect(tasks()).toEqual([task])
  97  | 
  98  |   expect(await ask('disarm')).toMatchObject({ ok: true, ...NONE })
  99  |   expect(existsSync(TASKS)).toBe(false)
  100 |   expect(readdirSync(TEST.data).filter((f) => f.startsWith('pomiar-'))).toEqual([])
  101 | })
  102 | 
  103 | test('pomiar startu: na liście zadań go nie wyłączysz, a obca wiadomość niczego nie kończy', async () => {
  104 |   await ask('arm')
  105 |   const [task] = tasks()
  106 |   const r = await agent.service('task.set', { target: `task:\\RegulatedSpace Test\\${task!.name}`, enabled: false })
  107 |   expect(r).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('„Diagnoza”') as unknown })
  108 |   expect(await ask('done', { run: 'f'.repeat(32), outcome: 'zapisany' })).toMatchObject({ ok: false, code: 'brak' })
  109 |   for (const bad of [{}, { run: '..\\x', outcome: 'zapisany' }, { run: 'f'.repeat(32), outcome: 'inny' }]) expect(await ask('done', bad)).toMatchObject({ ok: false, code: 'argument' })
  110 |   expect(await ask('state')).toMatchObject({ armed: true, trouble: null })
  111 |   expect(tasks()).toEqual([task])
  112 | })
  113 | 
  114 | test('pomiar startu: uruchomione zadanie zapisuje wynik i znika', async () => {
  115 |   await begun()
  116 |   expect(await ask('state')).toMatchObject({ ok: true, armed: false, running: true, trouble: null })
  117 |   expect(await ask('arm')).toMatchObject({ ok: false, code: 'zajete' })
  118 |   // Works for a few seconds, reads a file and ends long before the measurement does.
  119 |   const busy = spawn('powershell.exe', ['-NoProfile', '-Command', `$e = (Get-Date).AddSeconds(5); while ((Get-Date) -lt $e) { [IO.File]::ReadAllBytes('${process.execPath}').Length | Out-Null }`], { stdio: 'ignore' })
  120 |   const [file] = await until('brak wyniku', () => results(), (f) => f.length === 1)
  121 |   const r = JSON.parse(readFileSync(`${RESULTS}\\${file}`, 'utf8')) as BootRun
  122 |   console.log(JSON.stringify({ ...r, points: r.points.slice(0, 5), rows: r.rows.slice(0, 12) }))
  123 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  124 |   await until('agent został', measuring, (p) => p.length === 0)
  125 |   expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  126 |   expect(results('.part')).toEqual([])
  127 |   expect(readdirSync(TEST.data).filter((f) => f.startsWith('pomiar-'))).toEqual([])
  128 | 
  129 |   expect(r).toMatchObject({ format: 1, cores: cpus().length, calmMs: null, gaps: [] })
  130 |   // The test build measures for 20 s at most.
  131 |   expect(r.lengthMs - r.firstMs).toBeGreaterThanOrEqual(20_000)
  132 |   expect(r.lengthMs - r.firstMs).toBeLessThan(25_000)
  133 |   expect(r.points.length).toBeGreaterThan(14)
  134 |   for (const p of r.points) for (const v of [p.cpu, p.disk!]) expect(v >= 0 && v <= 100, JSON.stringify(p)).toBe(true)
  135 |   // The sign-in and the start of Windows, as Windows itself has them.
  136 |   const session = Number(ps(`$u = '${me}'; $l = Get-CimInstance Win32_LogonSession | Where-Object { $_.LogonType -in 2, 10, 11 } | Sort-Object StartTime; ($l | % { [DateTimeOffset]::new($_.StartTime).ToUnixTimeMilliseconds() }) -join ' '`).split(' ')[0])
  137 |   const started = Number(ps(`[DateTimeOffset]::new((Get-CimInstance Win32_OperatingSystem).LastBootUpTime).ToUnixTimeMilliseconds()`))
  138 |   console.log(JSON.stringify({ at: r.at, session, startedAt: r.startedAt, started }))
  139 |   expect(r.at + r.firstMs).toBeGreaterThan(Date.now() - 120_000)
  140 |   expect(r.at).toBeGreaterThan(started - 5000)
  141 |   expect(Math.abs(r.startedAt! - started)).toBeLessThan(60_000)
  142 | 
  143 |   const mine = r.rows.find((x) => x.pid === busy.pid)!
  144 |   expect(mine, 'program, który skończył się przed końcem pomiaru').toMatchObject({ ended: true, program: expect.stringMatching(/powershell\.exe$/i) as unknown, services: [] })
  145 |   expect(mine.cpuMs).toBeGreaterThan(1000)
  146 |   expect(mine.readBytes).toBeGreaterThan(50e6)
  147 |   expect(mine.startedMs).toBeGreaterThan(r.firstMs)
  148 |   expect(r.rows.map((x) => x.cpuMs)).toEqual(r.rows.map((x) => x.cpuMs).sort((a, b) => b - a))
  149 |   // What the measurement itself takes: less than 2% of the processor.
  150 |   const self = r.rows.find((x) => x.program?.toLowerCase() === PROGRAM.toLowerCase())
  151 |   console.log(`sam pomiar: ${self?.cpuMs} ms procesora, ${self?.memory} B pamięci`)
  152 |   expect((self?.cpuMs ?? 0) / (r.lengthMs - r.firstMs) / r.cores).toBeLessThan(0.02)
  153 | 
  154 |   // Its number is spent: nobody measures by it a second time.
  155 |   const again = run(PROGRAM, ['boot-run', file!.replace('.json', '')])
  156 |   expect(again.code).toBe(0)
  157 |   expect(results()).toEqual([file])
  158 | })
  159 | 
  160 | test('pomiar startu: przerwany jest rozliczony przy następnym starcie usługi i nie mierzy drugi raz', async () => {
  161 |   await begun()
  162 |   for (const pid of measuring()) run('taskkill.exe', ['/F', '/PID', String(pid)])
  163 |   await stopService(TEST)
  164 |   await startService(TEST)
  165 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  166 |   const cut = await ask('state')
  167 |   expect(cut).toMatchObject({ ok: true, armed: false, armedAt: null, running: false, trouble: expect.stringContaining('urwał się przed końcem') as unknown })
  168 |   // The sentence stays until the person asks for another one or closes it.
  169 |   await stopService(TEST)
  170 |   expect(await ask('state')).toMatchObject({ trouble: cut.trouble })
  171 | 
```