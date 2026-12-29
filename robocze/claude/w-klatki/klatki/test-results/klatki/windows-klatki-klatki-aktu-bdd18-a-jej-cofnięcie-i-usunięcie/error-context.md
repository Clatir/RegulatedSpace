# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\klatki.spec.ts >> klatki: aktualizacja pomocnika, który nie miał PresentMona, jej cofnięcie i usunięcie
- Location: tests\windows\klatki.spec.ts:229:1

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
  137 |   // The place is free again, also when the one who measured simply goes away.
  138 |   expect(await other.ask('frames.start')).toMatchObject({ ok: true })
  139 |   expect(running()).toHaveLength(1)
  140 |   other.close()
  141 |   await nothingLeft(10_000)
  142 |   pipe.close()
  143 | })
  144 | 
  145 | test('klatki: program z innej sesji Windowsa nie dostaje klatek tej', async () => {
  146 |   const pid = await game(60, 60)
  147 |   const out = `${ROOT}\\sesja0.json`
  148 |   writeFileSync(`${ROOT}\\sesja0.cjs`, `
  149 |     const { connect } = require('node:net'), lines = require('node:readline'), fs = require('node:fs')
  150 |     const s = connect('\\\\\\\\.\\\\pipe\\\\${TEST.pipe}'); let id = 0; const wait = {}, rows = []
  151 |     lines.createInterface({ input: s }).on('line', (l) => { const r = JSON.parse(l); wait[r.re]?.(r) })
  152 |     const ask = (cmd, a) => new Promise((r) => { wait[++id] = r; s.write(JSON.stringify({ ...a, cmd, id }) + '\\n') })
  153 |     s.on('connect', async () => {
  154 |       const start = await ask('frames.start'); let from = 0
  155 |       for (let i = 0; i < 40; i++) { const r = await ask('frames.take', { from }); from = r.next; rows.push(...(r.rows ?? [])); await new Promise((d) => setTimeout(d, 500)) }
  156 |       fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ start, rows })); s.end()
  157 |     })
  158 |     s.on('error', (e) => fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ error: String(e) })))`)
  159 |   const hold = await holdService(TEST)
  160 |   ps(`Register-ScheduledTask -TaskName RsSesja0 -Action (New-ScheduledTaskAction -Execute '${PROGRAMS}\\node.exe' -Argument '${ROOT}\\sesja0.cjs') -Principal (New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType S4U) -Force | Out-Null; Start-ScheduledTask RsSesja0`)
  161 |   for (const end = Date.now() + 60_000; !existsSync(out) && Date.now() < end; ) await sleep(500)
  162 |   ps('Unregister-ScheduledTask RsSesja0 -Confirm:$false')
  163 |   const r = JSON.parse(readFileSync(out, 'utf8')) as { start: Line; rows: Row[]; error?: string }
  164 |   expect(r).toMatchObject({ start: { ok: true } })
  165 |   expect(r.rows.filter((x) => x[1] === pid)).toEqual([])
  166 |   await nothingLeft(10_000)
  167 |   // The same question from this session has them.
  168 |   expect(await hold.ask('frames.start')).toMatchObject({ ok: true })
  169 |   expect((await frames(hold, 25_000, (rows) => rows.some((x) => x[1] === pid))).rows.map((x) => x[1])).toContain(pid)
  170 |   await hold.ask('frames.stop')
  171 |   hold.close()
  172 | })
  173 | 
  174 | test('klatki: po ciszy, po zabiciu usługi i po zabiciu PresentMona nic nie zostaje', async () => {
  175 |   let pipe = await holdService(TEST)
  176 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  177 |   await sleep(6000)
  178 |   expect(running()).toHaveLength(1)
  179 |   await nothingLeft(12_000)
  180 |   expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  181 | 
  182 |   // PresentMon itself ends: said with the last frames, and the service goes on.
  183 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  184 |   ps(`Stop-Process -Id ${running()[0]!.id} -Force`)
  185 |   const { last } = await frames(pipe, 10_000, () => false)
  186 |   expect(last).toMatchObject({ ended: true, why: expect.stringContaining('przerwał pracę') as unknown })
  187 |   await nothingLeft(5000)
  188 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  189 |   expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })
  190 | 
  191 |   // The service is killed: Windows ends the job with it, and starts the service once more to close the session.
  192 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  193 |   expect(running()).toHaveLength(1)
  194 |   ps(`Stop-Process -Id ${service(TEST).pid} -Force`)
  195 |   await nothingLeft(30_000)
  196 |   expect(await pipe.gone()).toBe(true)
  197 |   // Killed when nobody measures, it is not brought back.
  198 |   pipe = await holdService(TEST)
  199 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  200 |   ps(`Stop-Process -Id ${service(TEST).pid} -Force`)
  201 |   await sleep(6000)
  202 |   expect(service(TEST).state).toBe(1)
  203 | })
  204 | 
  205 | test('klatki: podmieniony albo brakujący PresentMon nie rusza, a naprawa pomocnika go przywraca', async () => {
  206 |   const pipe = await holdService(TEST)
  207 |   const refused = { ok: false, code: 'odmowa', error: expect.stringContaining('PresentMon') as unknown }
  208 |   const good = readFileSync(INSTALLED)
  209 |   const other = Buffer.from(good)
  210 |   other[other.length - 1]! ^= 1
  211 |   writeFileSync(INSTALLED, other)
  212 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  213 |   copyFileSync(`${PROGRAMS}\\node.exe`, INSTALLED)
  214 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  215 |   ps(`Remove-Item '${INSTALLED}' -Force`)
  216 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  217 |   expect(running()).toEqual([])
  218 |   expect(sessions()).not.toContain(SESSION)
  219 |   pipe.close()
  220 |   const r = install()
  221 |   expect(r.code, r.out).toBe(0)
  222 |   expect(readFileSync(INSTALLED).equals(good)).toBe(true)
  223 |   const again = await holdService(TEST)
  224 |   expect(await again.ask('frames.start')).toMatchObject({ ok: true })
  225 |   expect(await again.ask('frames.stop')).toMatchObject({ ok: true })
  226 |   again.close()
  227 | })
  228 | 
  229 | test('klatki: aktualizacja pomocnika, który nie miał PresentMona, jej cofnięcie i usunięcie', async () => {
  230 |   const files = (): string[] => readdirSync(TEST.programs).sort()
  231 |   const old = versionOf(exe('helper-test', 'rs-service'))
  232 |   await stopService(TEST)
  233 |   // As in 1.0.0; and a file of another version, as after a later update.
  234 |   ps(`Remove-Item '${INSTALLED}' -Force`)
  235 |   const failed = install('helper-test-next', '--test-fail', 'trial')
  236 |   expect(failed.code, failed.out).toBe(18)
> 237 |   expect(files()).toEqual(['rs-admin.exe', 'rs-service.exe'])
      |                   ^ Error: expect(received).toEqual(expected) // deep equality
  238 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  239 |   writeFileSync(`${TEST.programs}\\PresentMon-0.0.1-x64.exe`, 'x')
  240 |   const r = install('helper-test-next')
  241 |   expect(r.code, r.out).toBe(0)
  242 |   expect(files()).toEqual([PM, 'rs-admin.exe', 'rs-service.exe'])
  243 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(NEXT)
  244 |   await startService(TEST)
  245 |   await untilState(TEST, 4)
  246 |   const removed = setup('helper-test-next', 'remove')
  247 |   expect(removed.code, removed.out).toBe(0)
  248 |   expect(existsSync(TEST.programs)).toBe(false)
  249 |   const back = install()
  250 |   expect(back.code, back.out).toBe(0)
  251 | })
  252 | 
  253 | test('klatki: nagranie ma klatki okna na wierzchu na swojej osi czasu, a całość kosztuje najwyżej 2% sześciu rdzeni', async () => {
  254 |   const agent = Agent.open('helper-test')
  255 |   const pid = await game(60, 80, 45_000, 300)
  256 |   expect(await agent.ask('rec.start', { frames: true })).toMatchObject({ ok: true })
  257 |   await agent.until((l) => l.type === 'rec.frames' && l.on === true, 40_000)
  258 |   // Until it is known how frames can be read on this machine.
  259 |   await sleep(16_000)
  260 |   const names = `Get-Process rs-service, PresentMon* -ErrorAction SilentlyContinue; Get-Process -Id ${agent.child.pid}`
  261 |   const used = (): Record<string, number> => JSON.parse(ps(`$r = @{}; @(${names}) | % { $r["$($_.Name)"] += [math]::Round($_.TotalProcessorTime.TotalMilliseconds) }; ConvertTo-Json -Compress $r`)) as Record<string, number>
  262 |   const [from, before] = [Date.now(), used()]
  263 |   await sleep(15_000)
  264 |   const [took, after] = [Date.now() - from, used()]
  265 |   const spent = Object.fromEntries(Object.entries(after).map(([k, v]) => [k, v - (before[k] ?? 0)]))
  266 |   const share = Object.values(spent).reduce((a, b) => a + b, 0) / took / 6
  267 |   console.log(`nagrywanie z klatkami: ${JSON.stringify(spent)} ms procesora na ${took} ms, czyli ${(100 * share).toFixed(2)}% z sześciu rdzeni`)
  268 |   expect(Object.keys(spent)).toHaveLength(3)
  269 |   expect(share).toBeLessThan(0.02)
  270 | 
  271 |   await sleep(12_000)
  272 |   const out = join(ROOT, 'klatki.json')
  273 |   expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: true })
  274 |   const rec = JSON.parse(readFileSync(out, 'utf8')) as Recording
  275 |   const rows = rec.frames!.rows
  276 |   console.log(`${rows.length} klatek, ${rec.samples.length} próbek, ${rec.samples[0]!.t}–${rec.samples.at(-1)!.t} ms, klatki ${rows[0]?.[0]}–${rows.at(-1)?.[0]} ms, why: ${String(rec.frames!.why)}`)
  277 |   expect(rec.frames!.why).toBe(null)
  278 |   expect(new Set(rows.map((r) => r[1]))).toEqual(new Set([pid]))
  279 |   expect(rec.processes[pid]).toMatch(/okno/i)
  280 |   // The last frames before the shortcut are there too.
  281 |   expect(rec.samples.at(-1)!.t - rows.at(-1)![0]).toBeLessThan(1200)
  282 |   const still = rows.filter((r) => r[2] > 250)
  283 |   expect(still).toHaveLength(1)
  284 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  285 |   await nothingLeft(5000)
  286 | 
  287 |   // Without them it is the recording it always was.
  288 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  289 |   await sleep(3000)
  290 |   expect(running()).toEqual([])
  291 |   const plain = join(ROOT, 'bez-klatek.json')
  292 |   expect(await agent.ask('rec.mark', { out: plain })).toMatchObject({ ok: true })
  293 |   expect(JSON.parse(readFileSync(plain, 'utf8'))).not.toHaveProperty('frames')
  294 |   await agent.close()
  295 | })
  296 | 
```