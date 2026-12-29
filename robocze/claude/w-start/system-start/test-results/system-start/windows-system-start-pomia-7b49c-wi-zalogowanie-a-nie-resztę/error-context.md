# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-start.spec.ts >> pomiar startu: zegar przestawiony w trakcie odbiera wynikowi zalogowanie, a nie resztę
- Location: tests\windows\system-start.spec.ts:386:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 7
+ Received  + 5

  Object {
-   "at": null,
-   "firstMs": null,
-   "gaps": Array [
-     StringContaining "przestawiono zegar",
-   ],
-   "startKind": null,
-   "startedAt": null,
+   "at": 1798529763482,
+   "firstMs": 316552,
+   "gaps": Array [],
+   "startKind": "pelny",
+   "startedAt": 1798529721635,
  }
```

# Test source

```ts
  308 | 
  309 | test('pomiar startu: zamówiony przed aktualizacją pomocnika mierzy już nowa wersja', async () => {
  310 |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  311 |   const updated = install('helper-test-next')
  312 |   expect(updated.code, updated.out).toBe(0)
  313 |   const next = Agent.open('helper-test-next')
  314 |   try {
  315 |     expect(versionOf(PROGRAM)).toBe('9.9.9')
  316 |     expect(await next.service('bootrun.state')).toMatchObject({ ok: true, armed: true })
  317 |     signIn()
  318 |     const [file] = await until('brak wyniku', () => results(), (f) => f.length === 1)
  319 |     expect(resultOf(file!)).toMatchObject({ format: 1, gaps: [] })
  320 |     await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  321 |     expect(await next.service('bootrun.state')).toMatchObject({ ok: true, ...NONE })
  322 |   } finally {
  323 |     await next.close()
  324 |     setup('helper-test-next', 'remove')
  325 |     expect(install().code).toBe(0)
  326 |   }
  327 | })
  328 | 
  329 | test('pomiar startu: aktualizacja pomocnika go nie przerywa, a odinstalowanie zabiera zadanie', async () => {
  330 |   await begun()
  331 |   const updated = install()
  332 |   expect(updated.code, updated.out).toBe(0)
  333 |   await until('brak wyniku', () => results(), (f) => f.length === 1)
  334 |   await until('zadanie zostało', () => existsSync(TASKS), (there) => !there)
  335 |   await until('agent został', measuring, (p) => p.length === 0)
  336 | 
  337 |   // A helper from before the measurement has no such program: it says so, and an update that fails leaves it as it was.
  338 |   await stopService(TEST)
  339 |   ps(`Get-ChildItem '${TEST.programs}' -Filter 'rs-agent.exe*' | Remove-Item -Force`)
  340 |   expect(await ask('arm')).toMatchObject({ ok: false, code: 'blad', error: expect.stringContaining('Zainstaluj pomocnika jeszcze raz') as unknown })
  341 |   const old = versionOf(`${TEST.programs}\\rs-service.exe`)
  342 |   const failed = install('helper-test-next', '--test-fail', 'trial')
  343 |   expect(failed.code, failed.out).toBe(18)
  344 |   expect(programs()).toEqual(['rs-admin.exe', 'rs-service.exe'])
  345 |   expect(versionOf(`${TEST.programs}\\rs-service.exe`)).toBe(old)
  346 |   expect(install().code).toBe(0)
  347 |   expect(programs()).toEqual(['rs-admin.exe', 'rs-agent.exe', 'rs-service.exe'])
  348 | 
  349 |   // Removed while it waits, and while it measures.
  350 |   expect(await ask('arm')).toMatchObject({ ok: true, armed: true })
  351 |   let removed = setup('helper-test', 'remove')
  352 |   expect(removed.code, removed.out).toBe(0)
  353 |   expect(existsSync(TASKS)).toBe(false)
  354 |   expect(existsSync(TEST.data)).toBe(false)
  355 |   expect(install().code).toBe(0)
  356 |   rmSync(RESULTS, { recursive: true, force: true })
  357 |   await begun()
  358 |   removed = setup('helper-test', 'remove')
  359 |   expect(removed.code, removed.out).toBe(0)
  360 |   expect(existsSync(TASKS)).toBe(false)
  361 |   expect(existsSync(TEST.programs)).toBe(false)
  362 |   expect(service(TEST).exists).toBe(false)
  363 |   expect(install().code).toBe(0)
  364 | })
  365 | 
  366 | /** What Windows itself keeps about its clock: the sum of all its settings, and the birth of processes by a clock nobody can set. */
  367 | const PROBE = `Add-Type -TypeDefinition @'
  368 | using System; using System.Collections.Generic; using System.Diagnostics; using System.Runtime.InteropServices;
  369 | public static class P {
  370 |   [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int c, byte[] b, int n, out int got);
  371 |   [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int c, byte[] b, int n, out int got);
  372 |   [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int a, bool i, int pid);
  373 |   [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  374 |   [DllImport("kernelbase.dll")] static extern void QueryInterruptTimePrecise(out ulong t);
  375 |   static long L(byte[] b, int at) { return BitConverter.ToInt64(b, at); }
  376 |   public static long Sw() { return Stopwatch.GetTimestamp() * 1000 / Stopwatch.Frequency; }
  377 |   public static string Bias() { byte[] b = new byte[48]; int n; int s = NtQuerySystemInformation(3, b, 48, out n); return "bias status=" + s + " dl=" + n + " boot=" + DateTime.FromFileTimeUtc(L(b, 0)).ToString("o") + " bias=" + L(b, 32) / 10000 + " ms sen=" + L(b, 40) / 10000 + " ms stoper=" + Sw(); }
  378 |   public static string Born() { ulong now; QueryInterruptTimePrecise(out now); long off = (DateTime.UtcNow.ToFileTimeUtc() - (long)now) / 10000; List<string> all = new List<string>(); int no = 0;
  379 |     foreach (Process p in Process.GetProcesses()) { IntPtr h = OpenProcess(0x1000, false, p.Id); if (h == IntPtr.Zero) { no++; continue; } byte[] b = new byte[2048]; int n; int s = NtQueryInformationProcess(h, 64, b, b.Length, out n); CloseHandle(h);
  380 |       if (s != 0) { all.Add("~ " + p.ProcessName + " status=" + s.ToString("x")); continue; } all.Add(DateTime.FromFileTimeUtc(L(b, 16)).ToString("o") + " " + p.ProcessName + " s" + BitConverter.ToInt32(b, 56) + " " + ((L(b, 16) - L(b, 24)) / 10000 - off)); }
  381 |     all.Sort(StringComparer.Ordinal); return "nieotwartych=" + no + "\\n" + string.Join("\\n", all.GetRange(0, Math.Min(all.Count, 60)).ToArray()); }
  382 | }
  383 | '@
  384 | `
  385 | // The last two: Windows writes down every change of its clock, and until the next start no measurement here knows its sign-in.
  386 | test('pomiar startu: zegar przestawiony w trakcie odbiera wynikowi zalogowanie, a nie resztę', async () => {
  387 |   await begun()
  388 |   // Windows' clock against its stopwatch, ms. Asked in PowerShell: Date.now() here looks at the clock once a minute.
  389 |   const clock = (): number => Number(ps(`[Math]::Round(([DateTime]::UtcNow.Ticks / 1e4) - ([Diagnostics.Stopwatch]::GetTimestamp() * 1e3 / [Diagnostics.Stopwatch]::Frequency))`))
  390 |   const before = clock()
  391 |   console.log(
  392 |     ps(`${PROBE}
  393 |       [P]::Bias(); $was = [P]::Sw(); Set-Date -Adjust ([TimeSpan]::FromSeconds(10)) | Out-Null; "zmiana $was"; [P]::Bias(); $s = [Diagnostics.Stopwatch]::StartNew(); $n = 0
  394 |       do { $n++; $x = Get-WinEvent -LogName System -MaxEvents 4 -FilterXPath "*[System[Provider[@Name='Microsoft-Windows-Kernel-General'] and EventID=1]]" -ErrorAction SilentlyContinue | ? { $d = @{}; ([xml]$_.ToXml()).Event.EventData.Data | % { $d[$_.Name] = $_.'#text' }; [Math]::Abs((([DateTime]$d.NewTime) - ([DateTime]$d.OldTime)).TotalSeconds - 10) -lt 1 }; if (-not $x) { Start-Sleep -Milliseconds 200 } } while (-not $x -and $s.Elapsed.TotalSeconds -lt 60)
  395 |       "zdarzenie w dzienniku po $($s.ElapsedMilliseconds) ms, pytan $n"; [P]::Born()`)
  396 |   )
  397 |   let moved = 0
  398 |   try {
  399 |     await until('brak wyniku', () => results(), (f) => f.length === 1)
  400 |     moved = clock() - before
  401 |     console.log(`zegar przestawiony o ${moved} ms\n${readFileSync(`${RESULTS}\\slad.txt`, 'utf8')}`)
  402 |   } finally {
  403 |     const off = clock() - before
  404 |     if (Math.abs(off) > 1000) ps(`Set-Date -Adjust ([TimeSpan]::FromMilliseconds(${-off})) | Out-Null`)
  405 |   }
  406 |   expect(moved, 'Windows sam cofnął zegar, więc ten test niczego nie sprawdził').toBeGreaterThan(5000)
  407 |   const r = JSON.parse(readFileSync(`${RESULTS}\\${results()[0]!}`, 'utf8')) as BootRun
> 408 |   expect(r).toMatchObject({ at: null, startedAt: null, startKind: null, firstMs: null, gaps: [expect.stringContaining('przestawiono zegar')] })
      |             ^ Error: expect(received).toMatchObject(expected)
  409 |   expect(r.points[0]!.t).toBeLessThan(5000)
  410 |   expect(r.lengthMs).toBeGreaterThanOrEqual(20_000)
  411 |   expect(r.rows.length).toBeGreaterThan(5)
  412 |   for (const x of r.rows) expect(x.startedMs === null || (x.startedMs > 0 && x.startedMs <= r.lengthMs), JSON.stringify(x)).toBe(true)
  413 | })
  414 | 
  415 | test('pomiar startu: zegar przestawiony po zalogowaniu, ale przed pomiarem, też odbiera mu zalogowanie', async () => {
  416 |   // The test before this one has moved the clock there and back; an ordinary account reads it in the log.
  417 |   // Windows writes to its log a moment after the change: once the way back was still missing a second later. A measurement asks at its end.
  418 |   const moves = (): string => psAs(owner, `$x = Get-WinEvent -LogName System -MaxEvents 5 -FilterXPath "*[System[Provider[@Name='Microsoft-Windows-Kernel-General'] and EventID=1]]"; foreach ($e in $x) { $d = @{}; ([xml]$e.ToXml()).Event.EventData.Data | % { $d[$_.Name] = $_.'#text' }; Say "$($d.OldTime) $($d.NewTime)" }`)
  419 |   const by = (seen: string): number[] => seen.split(/\r?\n/).map((l) => l.split(' ').map((t) => Date.parse(t))).map(([from, to]) => to! - from!)
  420 |   const plainly = performance.now()
  421 |   psAs(owner, `Say 'x'`)
  422 |   console.log(`samo psAs ${Math.round(performance.now() - plainly)} ms`)
  423 |   console.log(psAs(owner, `${PROBE}\nSay ([P]::Bias()); Say ([P]::Born())`))
  424 |   const asked = performance.now()
  425 |   const seen = await until('w dzienniku nie ma obu zmian zegara', moves, (s) => by(s).some((ms) => ms > 9000 && ms < 11_000) && by(s).some((ms) => ms < -9000 && ms > -11_000), 30_000)
  426 |   console.log(`obie zmiany zegara w dzienniku po ${Math.round(performance.now() - asked)} ms\n${seen}`)
  427 | 
  428 |   await begun()
  429 |   await until('brak wyniku', () => results(), (f) => f.length === 1)
  430 |   const r = JSON.parse(readFileSync(`${RESULTS}\\${results()[0]!}`, 'utf8')) as BootRun
  431 |   expect(r).toMatchObject({ at: null, startedAt: null, startKind: null, firstMs: null, gaps: [expect.stringContaining('Od startu Windowsa przestawiono zegar')] })
  432 |   expect(r.points[0]!.t).toBeLessThan(5000)
  433 | })
  434 | 
```