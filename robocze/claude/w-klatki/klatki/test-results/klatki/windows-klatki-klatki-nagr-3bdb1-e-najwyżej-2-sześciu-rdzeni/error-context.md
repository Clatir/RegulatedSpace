# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\klatki.spec.ts >> klatki: nagranie ma klatki okna na wierzchu na swojej osi czasu, a całość kosztuje najwyżej 2% sześciu rdzeni
- Location: tests\windows\klatki.spec.ts:278:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 0
+ Received  + 1

  Set {
    6544,
+   7496,
  }
```

# Test source

```ts
  203 |   await nothingLeft(12_000)
  204 |   expect(await pipe.ask('frames.take', { from: 0 })).toMatchObject({ ok: false, code: 'brak' })
  205 | 
  206 |   // PresentMon itself ends: said with the last frames, and the service goes on.
  207 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  208 |   expect(run('taskkill.exe', ['/f', '/pid', String(running()[0]!.id)]).code).toBe(0)
  209 |   const { last } = await frames(pipe, 10_000, () => false)
  210 |   expect(last).toMatchObject({ ended: true, why: expect.stringContaining('przerwał pracę') as unknown })
  211 |   await nothingLeft(5000)
  212 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  213 |   expect(await pipe.ask('frames.stop')).toMatchObject({ ok: true })
  214 | 
  215 |   // The service is killed: Windows ends the job with it, and starts the service once more to close the session.
  216 |   expect(await pipe.ask('frames.start')).toMatchObject({ ok: true })
  217 |   expect(running()).toHaveLength(1)
  218 |   run('taskkill.exe', ['/f', '/pid', String(service(TEST).pid)])
  219 |   await nothingLeft(30_000)
  220 |   expect(await pipe.gone()).toBe(true)
  221 |   // Killed when nobody measures, it is not brought back.
  222 |   pipe = await holdService(TEST)
  223 |   expect(await pipe.ask('hello')).toMatchObject({ ok: true })
  224 |   run('taskkill.exe', ['/f', '/pid', String(service(TEST).pid)])
  225 |   await sleep(6000)
  226 |   expect(service(TEST).state).toBe(1)
  227 | })
  228 | 
  229 | test('klatki: podmieniony albo brakujący PresentMon nie rusza, a naprawa pomocnika go przywraca', async () => {
  230 |   const pipe = await holdService(TEST)
  231 |   const refused = { ok: false, code: 'odmowa', error: expect.stringContaining('PresentMon') as unknown }
  232 |   const good = readFileSync(INSTALLED)
  233 |   const other = Buffer.from(good)
  234 |   other[other.length - 1]! ^= 1
  235 |   writeFileSync(INSTALLED, other)
  236 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  237 |   copyFileSync(`${PROGRAMS}\\node.exe`, INSTALLED)
  238 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  239 |   ps(`Remove-Item '${INSTALLED}' -Force`)
  240 |   expect(await pipe.ask('frames.start')).toMatchObject(refused)
  241 |   expect(running()).toEqual([])
  242 |   expect(sessions()).not.toContain(SESSION)
  243 |   pipe.close()
  244 |   const r = install()
  245 |   expect(r.code, r.out).toBe(0)
  246 |   expect(readFileSync(INSTALLED).equals(good)).toBe(true)
  247 |   const again = await holdService(TEST)
  248 |   expect(await again.ask('frames.start')).toMatchObject({ ok: true })
  249 |   expect(await again.ask('frames.stop')).toMatchObject({ ok: true })
  250 |   again.close()
  251 | })
  252 | 
  253 | test('klatki: aktualizacja pomocnika, który nie miał PresentMona, jej cofnięcie i usunięcie', async () => {
  254 |   // The lock of an installation that failed stays; it holds nothing.
  255 |   const files = (): string[] => readdirSync(TEST.programs).filter((f) => f !== 'setup.lock').sort()
  256 |   const old = versionOf(exe('helper-test', 'rs-service'))
  257 |   await stopService(TEST)
  258 |   // As in 1.0.0; and a file of another version, as after a later update.
  259 |   ps(`Remove-Item '${INSTALLED}' -Force`)
  260 |   const failed = install('helper-test-next', '--test-fail', 'trial')
  261 |   expect(failed.code, failed.out).toBe(18)
  262 |   expect(files()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  263 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  264 |   writeFileSync(`${TEST.programs}\\PresentMon-0.0.1-x64.exe`, 'x')
  265 |   const r = install('helper-test-next')
  266 |   expect(r.code, r.out).toBe(0)
  267 |   expect(files()).toEqual([PM, 'rs-admin.exe', 'rs-service.exe'])
  268 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(NEXT)
  269 |   await startService(TEST)
  270 |   await untilState(TEST, 4)
  271 |   const removed = setup('helper-test-next', 'remove')
  272 |   expect(removed.code, removed.out).toBe(0)
  273 |   expect(existsSync(TEST.programs)).toBe(false)
  274 |   const back = install()
  275 |   expect(back.code, back.out).toBe(0)
  276 | })
  277 | 
  278 | test('klatki: nagranie ma klatki okna na wierzchu na swojej osi czasu, a całość kosztuje najwyżej 2% sześciu rdzeni', async () => {
  279 |   const agent = Agent.open('helper-test')
  280 |   const pid = await game(60, 80, 45_000, 300)
  281 |   expect(await agent.ask('rec.start', { frames: true })).toMatchObject({ ok: true })
  282 |   await agent.until((l) => l.type === 'rec.frames' && l.on === true, 40_000)
  283 |   // Until it is known how frames can be read on this machine.
  284 |   await sleep(16_000)
  285 |   const names = `Get-Process rs-service, PresentMon* -ErrorAction SilentlyContinue; Get-Process -Id ${agent.child.pid}`
  286 |   const used = (): Record<string, number> => JSON.parse(ps(`$r = @{}; @(${names}) | % { $r["$($_.Name)"] += [math]::Round($_.TotalProcessorTime.TotalMilliseconds) }; ConvertTo-Json -Compress $r`)) as Record<string, number>
  287 |   const [from, before] = [Date.now(), used()]
  288 |   await sleep(15_000)
  289 |   const [took, after] = [Date.now() - from, used()]
  290 |   const spent = Object.fromEntries(Object.entries(after).map(([k, v]) => [k, v - (before[k] ?? 0)]))
  291 |   const share = Object.values(spent).reduce((a, b) => a + b, 0) / took / 6
  292 |   console.log(`nagrywanie z klatkami: ${JSON.stringify(spent)} ms procesora na ${took} ms, czyli ${(100 * share).toFixed(2)}% z sześciu rdzeni`)
  293 |   expect(Object.keys(spent)).toHaveLength(3)
  294 |   expect(share).toBeLessThan(0.02)
  295 | 
  296 |   await sleep(12_000)
  297 |   const out = join(ROOT, 'klatki.json')
  298 |   expect(await agent.ask('rec.mark', { out })).toMatchObject({ ok: true })
  299 |   const rec = JSON.parse(readFileSync(out, 'utf8')) as Recording
  300 |   const rows = rec.frames!.rows
  301 |   console.log(`${rows.length} klatek, ${rec.samples.length} próbek, ${rec.samples[0]!.t}–${rec.samples.at(-1)!.t} ms, klatki ${rows[0]?.[0]}–${rows.at(-1)?.[0]} ms, why: ${String(rec.frames!.why)}`)
  302 |   expect(rec.frames!.why).toBe(null)
> 303 |   expect(new Set(rows.map((r) => r[1]))).toEqual(new Set([pid]))
      |                                          ^ Error: expect(received).toEqual(expected) // deep equality
  304 |   expect(rec.processes[pid]).toMatch(/okno/i)
  305 |   // The last frames before the shortcut are there too.
  306 |   expect(rec.samples.at(-1)!.t - rows.at(-1)![0]).toBeLessThan(1200)
  307 |   const still = rows.filter((r) => r[2] > 250)
  308 |   expect(still).toHaveLength(1)
  309 |   expect(await agent.ask('rec.stop')).toMatchObject({ ok: true })
  310 |   await nothingLeft(5000)
  311 | 
  312 |   // Without them it is the recording it always was.
  313 |   expect(await agent.ask('rec.start')).toMatchObject({ ok: true })
  314 |   await sleep(3000)
  315 |   expect(running()).toEqual([])
  316 |   const plain = join(ROOT, 'bez-klatek.json')
  317 |   expect(await agent.ask('rec.mark', { out: plain })).toMatchObject({ ok: true })
  318 |   expect(JSON.parse(readFileSync(plain, 'utf8'))).not.toHaveProperty('frames')
  319 |   await agent.close()
  320 | })
  321 | 
```