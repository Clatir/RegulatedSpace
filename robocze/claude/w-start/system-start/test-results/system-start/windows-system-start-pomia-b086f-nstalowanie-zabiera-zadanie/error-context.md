# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-start.spec.ts >> pomiar startu: aktualizacja pomocnika go nie przerywa, a odinstalowanie zabiera zadanie
- Location: tests\windows\system-start.spec.ts:211:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 0
+ Received  + 1

  Array [
    "rs-admin.exe",
    "rs-service.exe",
+   "setup.lock",
  ]
```

# Test source

```ts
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
  172 |   // The next sign-in comes before anybody opens the program.
  173 |   rmSync(RESULTS, { recursive: true, force: true })
  174 |   await begun()
  175 |   await stopService(TEST)
  176 |   for (const pid of measuring()) run('taskkill.exe', ['/F', '/PID', String(pid)])
  177 |   await until('zadanie dalej działa', () => ps(`(Get-ScheduledTask -TaskPath '\\RegulatedSpace Test\\').State`), (s) => s === 'Ready')
  178 |   signIn()
  179 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  180 |   expect(await ask('state')).toMatchObject({ armed: false, running: false, trouble: expect.stringContaining('urwał się przed końcem') as unknown })
  181 |   expect(results()).toEqual([])
  182 |   expect(await ask('disarm')).toMatchObject({ ok: true, ...NONE })
  183 | })
  184 | 
  185 | test('pomiar startu: gdy usługi nie było przy końcu, zadanie znika przy jej starcie, a wynik zostaje', async () => {
  186 |   await begun()
  187 |   await stopService(TEST)
  188 |   run('sc.exe', ['config', TEST.service, 'start=', 'disabled'])
  189 |   try {
  190 |     await until('brak wyniku', () => results(), (f) => f.length === 1)
  191 |     await until('agent został', measuring, (p) => p.length === 0, 90_000)
  192 |     expect(tasks()).toHaveLength(1)
  193 |   } finally {
  194 |     run('sc.exe', ['config', TEST.service, 'start=', 'demand'])
  195 |   }
  196 |   await startService(TEST)
  197 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  198 |   expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  199 |   expect(results()).toHaveLength(1)
  200 | })
  201 | 
  202 | test('pomiar startu: „Anuluj” w trakcie kończy pomiar i usuwa zadanie', async () => {
  203 |   await begun()
  204 |   expect(await ask('disarm')).toMatchObject({ ok: true, ...NONE })
  205 |   expect(existsSync(TASKS)).toBe(false)
  206 |   await until('agent został', measuring, (p) => p.length === 0)
  207 |   expect(results()).toEqual([])
  208 |   expect(await ask('state')).toMatchObject({ ok: true, ...NONE })
  209 | })
  210 | 
  211 | test('pomiar startu: aktualizacja pomocnika go nie przerywa, a odinstalowanie zabiera zadanie', async () => {
  212 |   await begun()
  213 |   const updated = install()
  214 |   expect(updated.code, updated.out).toBe(0)
  215 |   await until('brak wyniku', () => results(), (f) => f.length === 1)
  216 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  217 |   await until('agent został', measuring, (p) => p.length === 0)
  218 | 
  219 |   // A helper from before the measurement has no such program: it says so, and an update that fails leaves it as it was.
  220 |   await stopService(TEST)
  221 |   ps(`Get-ChildItem '${TEST.programs}' -Filter 'rs-agent.exe*' | Remove-Item -Force`)
  222 |   expect(await ask('arm')).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('Zainstaluj pomocnika jeszcze raz') as unknown })
  223 |   const old = versionOf(`${TEST.programs}\\rs-service.exe`)
  224 |   const failed = install('helper-test-next', '--test-fail', 'trial')
  225 |   expect(failed.code, failed.out).toBe(18)
> 226 |   expect(readdirSync(TEST.programs).sort()).toEqual(['rs-admin.exe', 'rs-service.exe'])
      |                                             ^ Error: expect(received).toEqual(expected) // deep equality
  227 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  228 |   expect(install().code).toBe(0)
  229 |   expect(readdirSync(TEST.programs).sort()).toEqual(['rs-admin.exe', 'rs-agent.exe', 'rs-service.exe'])
  230 | 
  231 |   // Removed while it waits, and while it measures.
  232 |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  233 |   let removed = setup('helper-test', 'remove')
  234 |   expect(removed.code, removed.out).toBe(0)
  235 |   expect(existsSync(TASKS)).toBe(false)
  236 |   expect(existsSync(TEST.data)).toBe(false)
  237 |   expect(install().code).toBe(0)
  238 |   rmSync(RESULTS, { recursive: true, force: true })
  239 |   await begun()
  240 |   removed = setup('helper-test', 'remove')
  241 |   expect(removed.code, removed.out).toBe(0)
  242 |   expect(existsSync(TASKS)).toBe(false)
  243 |   expect(existsSync(TEST.programs)).toBe(false)
  244 |   expect(service(TEST).exists).toBe(false)
  245 |   expect(install().code).toBe(0)
  246 | })
  247 | 
```