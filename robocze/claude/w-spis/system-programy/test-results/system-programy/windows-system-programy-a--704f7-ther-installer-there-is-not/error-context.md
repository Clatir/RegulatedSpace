# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-programy.spec.ts >> a copy in the temporary folder is waited for also when the process that opened it came and went unseen, and another installer there is not
- Location: tests\windows\system-programy.spec.ts:306:1

# Error details

```
Error: łańcuch 1

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "gone": true,
+   "gone": false,
    "launcher": false,
    "ok": true,
    "waited": true,
  }
```

# Test source

```ts
  246 | test('an uninstaller that works longer than the waiting is said to be still working', async () => {
  247 |   const dir = `${APPS}\\Powolny`
  248 |   mkdirSync(dir, { recursive: true })
  249 |   ps(`
  250 |     Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\unins000.exe' -TypeDefinition '
  251 |       using System.Threading; using Microsoft.Win32;
  252 |       static class P { static void Main() {
  253 |         Thread.Sleep(12000);
  254 |         Registry.CurrentUser.DeleteSubKeyTree("Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\RsPowolny", false);
  255 |       } }'
  256 |     New-Item '${UNINSTALL}\\RsPowolny' -Force | Out-Null
  257 |     Set-ItemProperty '${UNINSTALL}\\RsPowolny' DisplayName 'RsPowolny'
  258 |     Set-ItemProperty '${UNINSTALL}\\RsPowolny' UninstallString '"${dir}\\unins000.exe"'`)
  259 |   const from = Date.now()
  260 |   expect(await agent.ask('programs.uninstall', { program: 'hkcu:RsPowolny', waitMs: 2000 })).toMatchObject({ ok: true, gone: false, launcher: false, waited: false })
  261 |   expect(Date.now() - from).toBeLessThan(10_000)
  262 |   // The same when the person does not want to wait: only the waiting ends, and the next uninstaller may be opened.
  263 |   const waiting = agent.ask('programs.uninstall', { program: 'hkcu:RsPowolny' })
  264 |   await expect.poll(() => agent.lines.filter((l) => l.type === 'uninstall.started' && l.program === 'hkcu:RsPowolny').length, { timeout: 10_000 }).toBe(2)
  265 |   const stopped = Date.now()
  266 |   expect(await agent.ask('programs.uninstall.stop', { program: 'hkcu:RsInny' })).toMatchObject({ ok: true })
  267 |   expect(await agent.ask('programs.uninstall.stop', { program: 'hkcu:RsPowolny' })).toMatchObject({ ok: true })
  268 |   expect(await waiting).toMatchObject({ ok: true, launcher: false, waited: false })
  269 |   expect(Date.now() - stopped).toBeLessThan(5_000)
  270 |   // It was left alone: it finishes by itself.
  271 |   await expect.poll(async () => ((await agent.ask('programs.list')).entries as { id: string }[]).some((e) => e.id === 'hkcu:RsPowolny'), { timeout: 30_000 }).toBe(false)
  272 | })
  273 | 
  274 | test('a browser the uninstaller has opened is not waited for once the program is gone', async () => {
  275 |   const dir = `${APPS}\\Pozegnanie`
  276 |   const other = `${APPS}\\Przegladarka`
  277 |   for (const d of [dir, other]) mkdirSync(d, { recursive: true })
  278 |   ps(`
  279 |     Add-Type -OutputType WindowsApplication -OutputAssembly '${other}\\przegladarka.exe' -TypeDefinition 'static class B { static void Main() { System.Threading.Thread.Sleep(90000); } }'
  280 |     Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\unins000.exe' -TypeDefinition '
  281 |       using System.Diagnostics; using System.Threading; using Microsoft.Win32;
  282 |       static class P { static void Main() {
  283 |         Process.Start(new ProcessStartInfo("${other.replace(/\\/g, '\\\\')}\\\\przegladarka.exe") { UseShellExecute = false });
  284 |         Thread.Sleep(5000);
  285 |         Registry.CurrentUser.DeleteSubKeyTree("Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\RsPozegnanie");
  286 |         Thread.Sleep(3000);
  287 |       } }'
  288 |     New-Item '${UNINSTALL}\\RsPozegnanie' -Force | Out-Null
  289 |     Set-ItemProperty '${UNINSTALL}\\RsPozegnanie' DisplayName 'RsPozegnanie'
  290 |     Set-ItemProperty '${UNINSTALL}\\RsPozegnanie' InstallLocation '${dir}'
  291 |     Set-ItemProperty '${UNINSTALL}\\RsPozegnanie' UninstallString '"${dir}\\unins000.exe"'`)
  292 |   const opened = (): boolean => ps(`@(Get-Process przegladarka -ErrorAction SilentlyContinue).Count`).trim() !== '0'
  293 |   expect(await agent.ask('programs.there', { program: 'hkcu:RsPozegnanie' })).toMatchObject({ ok: true, there: true })
  294 |   const from = Date.now()
  295 |   try {
  296 |     expect(await agent.ask('programs.uninstall', { program: 'hkcu:RsPozegnanie' })).toMatchObject({ ok: true, gone: true, launcher: false, waited: true })
  297 |     // Its own process is waited for after the entry is gone, the browser is not: and it is left open.
  298 |     expect(Date.now() - from).toBeGreaterThan(8_000)
  299 |     expect(Date.now() - from).toBeLessThan(40_000)
  300 |     expect(opened()).toBe(true)
  301 |   } finally {
  302 |     ps(`Get-Process przegladarka -ErrorAction SilentlyContinue | Stop-Process -Force`)
  303 |   }
  304 | })
  305 | 
  306 | test('a copy in the temporary folder is waited for also when the process that opened it came and went unseen, and another installer there is not', async () => {
  307 |   const dir = `${APPS}\\Lancuch`
  308 |   const other = `${APPS}\\Inny instalator`
  309 |   for (const d of [dir, other]) mkdirSync(d, { recursive: true })
  310 |   // As Firefox does it: helper.exe waits for uninstaller.exe, which lives for a moment and leaves Un_A.exe in the temporary folder.
  311 |   ps(`
  312 |     Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\pierwszy.exe' -TypeDefinition '
  313 |       using System; using System.Diagnostics; using System.IO; using System.Threading; using Microsoft.Win32;
  314 |       static class P {
  315 |         static void Open(string file, string rest) { Process.Start(new ProcessStartInfo(file, rest) { UseShellExecute = false }); }
  316 |         static void Main(string[] a) {
  317 |           string me = Process.GetCurrentProcess().MainModule.FileName, here = Path.GetDirectoryName(me);
  318 |           // Just after a look and long before the next one, whatever the time of the first look was.
  319 |           if (a[0] == "/x") { Thread.Sleep(1500); Open(Path.Combine(here, "srodkowy.exe"), a[1]); Thread.Sleep(600); return; }
  320 |           Thread.Sleep(6000);
  321 |           if (a[0] == "/kopia") Registry.CurrentUser.DeleteSubKeyTree("Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\" + a[1]);
  322 |           else Thread.Sleep(60000);
  323 |         } }'
  324 |     Copy-Item '${dir}\\pierwszy.exe' "$env:TEMP\\rs-lancuch-kopia.exe" -Force
  325 |     Copy-Item '${dir}\\pierwszy.exe' "$env:TEMP\\rs-inny-instalator.exe" -Force
  326 |     Add-Type -OutputType WindowsApplication -OutputAssembly '${dir}\\srodkowy.exe' -TypeDefinition '
  327 |       using System.Diagnostics; using System.IO;
  328 |       static class S { static void Main(string[] a) { Process.Start(new ProcessStartInfo(Path.Combine(Path.GetTempPath(), "rs-lancuch-kopia.exe"), "/kopia " + a[0] + " _?=${dir.replace(/\\/g, '\\\\')}") { UseShellExecute = false }); } }'
  329 |     Add-Type -OutputType WindowsApplication -OutputAssembly '${other}\\setup.exe' -TypeDefinition '
  330 |       using System.Diagnostics; using System.IO;
  331 |       static class S { static void Main() { Process.Start(new ProcessStartInfo(Path.Combine(Path.GetTempPath(), "rs-inny-instalator.exe"), "/inny \\"_?=${other.replace(/\\/g, '\\\\')}\\"") { UseShellExecute = false }); } }'
  332 |     foreach ($n in 1..5) {
  333 |       New-Item "${UNINSTALL}\\RsLancuch$n" -Force | Out-Null
  334 |       Set-ItemProperty "${UNINSTALL}\\RsLancuch$n" DisplayName "RsLancuch$n"
  335 |       Set-ItemProperty "${UNINSTALL}\\RsLancuch$n" InstallLocation '${dir}'
  336 |       Set-ItemProperty "${UNINSTALL}\\RsLancuch$n" UninstallString "\`"${dir}\\pierwszy.exe\`" /x RsLancuch$n"
  337 |     }`)
  338 |   const running = (name: string): number => Number(ps(`@(Get-Process '${name}' -ErrorAction SilentlyContinue).Count`).trim())
  339 |   try {
  340 |     // Whether the middle one is seen depends on the moment of the look, so once is not enough.
  341 |     for (let n = 1; n <= 5; n++) {
  342 |       const from = Date.now()
  343 |       const asked = agent.ask('programs.uninstall', { program: `hkcu:RsLancuch${n}` })
  344 |       await expect.poll(() => agent.lines.filter((l) => l.type === 'uninstall.started' && l.program === `hkcu:RsLancuch${n}`).length, { timeout: 10_000 }).toBe(1)
  345 |       spawn(`${other}\\setup.exe`, [], { stdio: 'ignore' })
> 346 |       expect(await asked, `łańcuch ${n}`).toMatchObject({ ok: true, gone: true, launcher: false, waited: true })
      |                                           ^ Error: łańcuch 1
  347 |       console.log(`łańcuch ${n}: ${Date.now() - from} ms`)
  348 |       expect(Date.now() - from).toBeLessThan(40_000)
  349 |       expect(running('rs-lancuch-kopia')).toBe(0)
  350 |       expect(running('rs-inny-instalator')).toBeGreaterThan(0)
  351 |     }
  352 |   } finally {
  353 |     ps(`Get-Process rs-inny-instalator, rs-lancuch-kopia -ErrorAction SilentlyContinue | Stop-Process -Force`)
  354 |   }
  355 | })
  356 | 
  357 | test('one program is asked about by its own entry, with the rules of the list', async () => {
  358 |   ps(`
  359 |     foreach ($x in @('RsJest', 0), @('RsUkryty', 1)) {
  360 |       New-Item "${UNINSTALL}\\$($x[0])" -Force | Out-Null
  361 |       Set-ItemProperty "${UNINSTALL}\\$($x[0])" DisplayName $x[0]
  362 |       Set-ItemProperty "${UNINSTALL}\\$($x[0])" SystemComponent $x[1]
  363 |     }`)
  364 |   const { entries } = await programs()
  365 |   const there = async (program: string): Promise<unknown> => (await agent.ask('programs.there', { program })).there
  366 |   const store = entries.find((e) => e.id.startsWith('store:'))
  367 |   const machine = entries.find((e) => e.id.startsWith('hklm'))!
  368 |   for (const id of ['hkcu:RsJest', machine.id, ...(store ? [store.id] : []), ...entries.filter((e) => /^(steam|epic):/.test(e.id)).map((e) => e.id)]) expect(await there(id), id).toBe(true)
  369 |   // Another letter case, a hidden part, a deeper key and a program nobody has.
  370 |   for (const id of ['hkcu:rsjest', 'hkcu:RsUkryty', 'hkcu:RsJest\\x', 'hkcu:', 'store:Nie.Ma_0000000000000', 'steam:999', '']) expect(await there(id), id).toBe(false)
  371 | })
  372 | 
  373 | test('the service reads the starts Windows wrote down, and says how far they reach', async () => {
  374 |   // A server keeps no Prefetch by itself, so a file of it is made here, packed the way Windows packs them.
  375 |   const made = Date.parse('2025-05-06T07:08:09Z')
  376 |   const name = 'RS-SLAD.EXE'
  377 |   ps(`
  378 |     Add-Type -Namespace Rs -Name Pack -MemberDefinition '
  379 |       [DllImport("ntdll.dll")] public static extern uint RtlGetCompressionWorkSpaceSize(ushort f, out uint a, out uint b);
  380 |       [DllImport("ntdll.dll")] public static extern uint RtlCompressBuffer(ushort f, byte[] i, int il, byte[] o, int ol, int chunk, out int n, byte[] w);'
  381 |     $serial = '{0:x8}' -f [Convert]::ToUInt32((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").VolumeSerialNumber, 16)
  382 |     $path = "\\VOLUME{01d5a1b2c3d4e5f6-$serial}\\RS-TEST\\${name}"
  383 |     $list = [Text.Encoding]::Unicode.GetBytes("$path\`0")
  384 |     $b = New-Object byte[] (0x130 + $list.Length)
  385 |     [BitConverter]::GetBytes(31).CopyTo($b, 0); [Text.Encoding]::ASCII.GetBytes('SCCA').CopyTo($b, 4); [Text.Encoding]::Unicode.GetBytes('${name}').CopyTo($b, 16)
  386 |     [BitConverter]::GetBytes(0x130).CopyTo($b, 0x64); [BitConverter]::GetBytes($list.Length).CopyTo($b, 0x68)
  387 |     [BitConverter]::GetBytes(([DateTime]'2025-05-06T07:08:09Z').ToFileTimeUtc()).CopyTo($b, 0x80); $list.CopyTo($b, 0x130)
  388 |     $a = [uint32]0; $f = [uint32]0; [Rs.Pack]::RtlGetCompressionWorkSpaceSize(4, [ref]$a, [ref]$f) | Out-Null
  389 |     $o = New-Object byte[] ($b.Length * 2 + 1024); $n = 0
  390 |     $s = [Rs.Pack]::RtlCompressBuffer(4, $b, $b.Length, $o, $o.Length, 4096, [ref]$n, (New-Object byte[] $a)); if ($s -ne 0) { throw "pakowanie: $s" }
  391 |     New-Item 'C:\\Windows\\Prefetch' -ItemType Directory -Force | Out-Null
  392 |     $w = [IO.File]::Create('C:\\Windows\\Prefetch\\${name}-0BADF00D.pf'); $w.Write([Text.Encoding]::ASCII.GetBytes('MAM'), 0, 3); $w.WriteByte(4); $w.Write([BitConverter]::GetBytes($b.Length), 0, 4); $w.Write($o, 0, $n); $w.Close()`)
  393 |   const first = (await agent.service('usage.system')) as unknown as Usage
  394 |   console.log(JSON.stringify({ coverage: first.coverage, gaps: first.gaps, n: first.traces.length, przyklad: first.traces.slice(0, 5) }))
  395 |   expect(first).toMatchObject({ ok: true, gaps: [] })
  396 |   expect(first.traces).toContainEqual({ source: 'prefetch', program: `C:\\RS-TEST\\${name}`, at: made })
  397 |   const prefetch = first.coverage.find((c) => c.source === 'prefetch')!
  398 |   expect(prefetch.since === null || prefetch.since <= Date.now()).toBe(true)
  399 | 
  400 |   // One file nobody can read may be about any program: nothing is said about what is missing.
  401 |   writeFileSync('C:\\Windows\\Prefetch\\RS-ZLY.EXE-00000001.pf', Buffer.from('4d414d0410000000ffff', 'hex'))
  402 |   const second = (await agent.service('usage.system')) as unknown as Usage
  403 |   expect(second.coverage.find((c) => c.source === 'prefetch')).toEqual({ source: 'prefetch', since: null })
  404 |   expect(second.gaps.join(' ')).toContain('Prefetch')
  405 |   rmSync('C:\\Windows\\Prefetch\\RS-ZLY.EXE-00000001.pf')
  406 |   rmSync(`C:\\Windows\\Prefetch\\${name}-0BADF00D.pf`)
  407 | })
  408 | 
```