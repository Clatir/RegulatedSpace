# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\siec.spec.ts >> sieć: serwer Windows mówi, w którym folderze leży każdy folder
- Location: tests\windows\siec.spec.ts:837:1

# Error details

```
Error: expect(received).not.toHaveProperty(path)

Expected path: not "serverLinks"

Received value: "unknown"
```

# Test source

```ts
  773 |   rmSync(`${DISK}\\#recycle`, { recursive: true })
  774 |   mkdirSync(`${DISK}\\$Recycle.Bin`)
  775 |   expect(await weigh(second)).not.toHaveProperty('note')
  776 | })
  777 | 
  778 | // ------------------------------------------------------------------ S.3
  779 | 
  780 | test('sieć: cudze i nieczytelne rzeczy to zdanie, a nie pozycja, i nic ich nie rusza', async () => {
  781 |   lay({ 'moje.txt': 'm', 'cudze.txt': 'c', 'zepsute.txt': 'z', 'bez opisu.txt': 'b', 'dowiązanie.txt': 'd' })
  782 |   const [mine, other, broken, bare, link] = (await put('N:\\moje.txt', 'N:\\cudze.txt', 'N:\\zepsute.txt', 'N:\\bez opisu.txt', 'N:\\dowiązanie.txt')) as [string, string, string, string, string]
  783 |   const metaOf = (id: string): string => `${held(id)}\\meta.json`
  784 |   writeFileSync(metaOf(other), readFileSync(metaOf(other), 'utf8').replace(me, owner.sid))
  785 |   writeFileSync(metaOf(broken), readFileSync(metaOf(broken), 'utf8').replace('"rel":"zepsute.txt"', '"rel":"..\\\\..\\\\Windows"'))
  786 |   rmSync(metaOf(bare))
  787 |   rmSync(`${held(link)}\\item`)
  788 |   symlinkSync(`${ROOT}\\cudze`, `${held(link)}\\item`, 'junction')
  789 |   mkdirSync(`${HOLD}\\nie nasze`)
  790 |   mkdirSync(`${HOLD}\\@eaDir`)
  791 |   const before = tree(HOLD)
  792 |   const p = await page()
  793 |   expect(p.items.map((i) => i.id)).toEqual([mine])
  794 |   expect(p.total).toBe(1)
  795 |   const words = p.gaps.join('\n')
  796 |   expect(p.gaps, words).toHaveLength(5)
  797 |   expect(words).toContain(`W „N:\\${FOLDER}” leży 1 rzecz z innego konta.`)
  798 |   expect(new Set(p.gapsOf.map((g) => g.share))).toEqual(new Set([SHARE]))
  799 |   // Of these two nobody has to think that something of this account may be missing.
  800 |   expect(p.gapsOf.filter((g) => g.others).map((g) => g.text)).toEqual([expect.stringContaining('z innego konta'), expect.stringContaining('leży coś, czego program tam nie położył')])
  801 |   for (const id of [broken, bare, link]) expect(words).toContain(`„N:\\${FOLDER}\\${id.slice(5)}”`)
  802 |   for (const id of [other, broken, bare, link]) {
  803 |     expect(await restore(id), id).toMatchObject([{ id, code: expect.stringMatching(/^(brak|odmowa)$/) }])
  804 |     expect(await agent.ask('net.weigh', { ids: [id] }), id).toMatchObject({ ok: false, code: expect.stringMatching(/^(brak|odmowa)$/) })
  805 |   }
  806 |   expect(tree(HOLD)).toEqual(before)
  807 |   expect(await restore(mine)).toMatchObject([{ path: 'N:\\moje.txt' }])
  808 | })
  809 | 
  810 | test('sieć: folder kwarantanny, który jest dowiązaniem, nie jest używany', async () => {
  811 |   lay({ 'plik.txt': 'x' })
  812 |   lay({ 'podstawiony\\x': 'x' }, ROOT)
  813 |   symlinkSync(`${ROOT}\\podstawiony`, HOLD, 'junction')
  814 |   const [m] = await measure('N:\\plik.txt')
  815 |   expect(await putAs([wish(m!)])).toMatchObject([{ code: 'odmowa' }])
  816 |   expect((await page()).gaps).toEqual([expect.stringContaining('dowiązanie')])
  817 |   expect(tree(`${ROOT}\\podstawiony`)).toEqual({ x: expect.any(String) })
  818 |   expect(existsSync(`${DISK}\\plik.txt`)).toBe(true)
  819 |   rmSync(HOLD)
  820 | })
  821 | 
  822 | test('sieć: Windows mówi, czy odpowiada serwer, czy kopia na tym komputerze', async () => {
  823 |   lay({ 'plik.txt': 'plik' })
  824 |   // The offline copy itself needs a server to lose; that the right field is read shows in „this very computer” (1).
  825 |   const flags = (path: string): string => ps(`[void][Reflection.Assembly]::LoadFrom('${exe('helper-test', 'rs-agent')}'); $f = [IO.File]::OpenRead('${path}'); $v = [RegulatedSpace.OfflineFiles]::Flags($f.SafeFileHandle); $f.Dispose(); if ($null -eq $v) { 'nie mówi' } else { $v -band 3 }`)
  826 |   expect([flags('N:\\plik.txt'), flags(`${DISK}\\plik.txt`)]).toEqual(['1', 'nie mówi'])
  827 | })
  828 | 
  829 | /** „id|up” of each folder with whether it lies in the one before, as the agent's own reader finds them. */
  830 | const placesOf = (fs: string, ...paths: string[]): string[] =>
  831 |   ps(`[void][Reflection.Assembly]::LoadFrom('${exe('helper-test', 'rs-agent')}'); $r = New-Object RegulatedSpace.Walk.FolderReader '${fs}'; $b = $null; foreach ($p in @(${paths.map((p) => `'${p}'`).join(', ')})) { $l = New-Object 'Collections.Generic.List[RegulatedSpace.Walk.FolderEntry]'; $n = $r.Read($p, $l); $in = if ($null -eq $b) { 'korzeń' } else { $w = $n.In($b); if ($null -eq $w) { 'nie mówi' } elseif ($w) { 'w środku' } else { 'gdzie indziej' } }; "$in|$($n.IdHigh)-$($n.Id)|$($n.UpHigh)-$($n.Up)"; $b = $n }`).split(/\r?\n/)
  832 | 
  833 | /** What the volume of a share says of itself: its flags, and the answers to the questions only a file system of Windows knows. */
  834 | const volumeOf = (root: string): string =>
  835 |   ps(`Add-Type -Namespace P -Name V -MemberDefinition '[DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool GetVolumeInformationW(string r, System.Text.StringBuilder n, int a, out uint s, out uint m, out uint f, System.Text.StringBuilder t, int b); [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr CreateFileW(string p, uint a, uint s, IntPtr x, uint d, uint f, IntPtr t); [DllImport("kernel32.dll", SetLastError=true)] public static extern bool DeviceIoControl(IntPtr h, uint c, byte[] i, int a, byte[] o, int b, out int n, IntPtr v); [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h); public static string Ask(string p, uint c) { IntPtr h = CreateFileW(p, 0x80, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero); byte[] o = new byte[65536]; int n; bool k = DeviceIoControl(h, c, null, 0, o, o.Length, out n, IntPtr.Zero); int e = Marshal.GetLastWin32Error(); CloseHandle(h); return k || n > 0 ? n + " B, rodzaj " + BitConverter.ToUInt16(o, 0) : "błąd " + e; }'; $n = New-Object Text.StringBuilder 261; $t = New-Object Text.StringBuilder 261; $s = 0; $m = 0; $f = 0; [void][P.V]::GetVolumeInformationW('${root}', $n, 261, [ref]$s, [ref]$m, [ref]$f, $t, 261); "$t 0x$($f.ToString('x')), statystyki: $([P.V]::Ask('${root}', 0x90060)), wpis dziennika: $([P.V]::Ask('${root}', 0x900eb)), dowiązanie: $([P.V]::Ask('${root}', 0x900a8))"`)
  836 | 
  837 | test('sieć: serwer Windows mówi, w którym folderze leży każdy folder', async () => {
  838 |   lay({ 'a\\b\\c\\plik.txt': 'plik' })
  839 |   const chain = (places: string[]): string[] => places.slice(1).map((p) => p.split('|')[0]!)
  840 |   for (const root of ['N:\\', `${SHARE}\\`]) {
  841 |     const places = placesOf('NTFS', root, `${root}a\\`, `${root}a\\b\\`, `${root}a\\b\\c\\`)
  842 |     say(`Numery folderów (${root}): ${places.join(' ')}`)
  843 |     expect(chain(places), places.join(' ')).toEqual(['w środku', 'w środku', 'w środku'])
  844 |   }
  845 |   // The whole disk shared, and what is no NTFS: the answer decides what may be removed for good there, so it is written down.
  846 |   const disk = placesOf('NTFS', '\\\\localhost\\C$\\', '\\\\localhost\\C$\\Windows\\', '\\\\localhost\\C$\\Windows\\System32\\')
  847 |   say(`Numery folderów (cały dysk): ${disk.join(' ')} = ${chain(disk).join(', ')}`)
  848 |   expect(chain(disk)).toEqual(['w środku', 'w środku'])
  849 |   say(`Wolumin (ntfs): ${volumeOf('N:\\')}`)
  850 |   for (const fs of ['exfat', 'fat32', 'refs']) {
  851 |     const file = `${ROOT}\\siec-${fs}.vhdx`
  852 |     const part = (...lines: string[]): string => ps(`$f = New-TemporaryFile; '${lines.join("','")}' | Out-File $f -Encoding ascii; diskpart /s $f | Out-Null; $c = $LASTEXITCODE; Remove-Item $f; if ($c) { throw "diskpart $c" }`)
  853 |     try {
  854 |       part(`create vdisk file=${file} maximum=6000 type=expandable`, `select vdisk file=${file}`, 'attach vdisk', 'create partition primary', `format fs=${fs} quick`, 'assign letter=W')
  855 |       lay({ 'a\\b\\plik.txt': 'plik' }, 'W:')
  856 |       share('rs-drugi', 'W:\\')
  857 |       const places = placesOf(fs === 'refs' ? 'ReFS' : fs, '\\\\localhost\\rs-drugi\\', '\\\\localhost\\rs-drugi\\a\\', '\\\\localhost\\rs-drugi\\a\\b\\')
  858 |       say(`Numery folderów (${fs}): ${places.join(' ')} = ${chain(places).join(', ')}`)
  859 |       say(`Wolumin (${fs}): ${volumeOf('\\\\localhost\\rs-drugi\\')}`)
  860 |       expect(chain(places)).not.toContain('gdzie indziej')
  861 |       // What such a server marks itself needs no numbers, which some of its disks do not have. On a share of this computer the
  862 |       // service refuses these disks, so the thing comes there as another computer would have put it.
  863 |       rmSync(`${DISK}\\rzecz`, { recursive: true, force: true })
  864 |       lay({ 'rzecz\\a\\b\\plik.txt': 'plik', 'rzecz\\a\\stały.txt': 'stały' })
  865 |       for (const f of ['a\\b\\plik.txt', 'a\\stały.txt']) utimesSync(`${DISK}\\rzecz\\${f}`, 1_700_000_000, 1_700_000_000)
  866 |       ps(`(Get-Item '${DISK}\\rzecz\\a\\stały.txt').IsReadOnly = $true`)
  867 |       const [id] = (await put('N:\\rzecz')) as [string]
  868 |       cpSync(HOLD, `W:\\${FOLDER}`, { recursive: true, preserveTimestamps: true })
  869 |       ps(`(Get-Item '${held(id)}\\item\\a\\stały.txt').IsReadOnly = $false`)
  870 |       rmSync(HOLD, { recursive: true })
  871 |       connect('M', '\\\\localhost\\rs-drugi')
  872 |       expect(await list()).toMatchObject([{ id, path: 'M:\\rzecz', files: 2 }])
> 873 |       expect((await scan('M:\\', `skan-${fs}`)).view.s.header).not.toHaveProperty('serverLinks')
      |                                                                    ^ Error: expect(received).not.toHaveProperty(path)
  874 |       const r = await purge(await allowed(id), id)
  875 |       expect(r, `${fs}: ${JSON.stringify(r)}`).toMatchObject({ ok: true, files: 2, results: [{ id }] })
  876 |       expect(r.results[0], fs).not.toHaveProperty('code')
  877 |       expect(readdirSync('W:\\')).not.toContain(FOLDER)
  878 |       say(`Trwałe usunięcie na udziale ${fs}: jest`)
  879 |     } catch (e) {
  880 |       if (!String(e).includes('diskpart')) throw e
  881 |       say(`Numery folderów (${fs}): ta maszyna nie robi takiego dysku`)
  882 |     } finally {
  883 |       if (existsSync('M:\\')) disconnect('M')
  884 |       unshare('rs-drugi')
  885 |       if (existsSync(file)) ps(`$f = New-TemporaryFile; 'select vdisk file=${file}','detach vdisk' | Out-File $f -Encoding ascii; diskpart /s $f | Out-Null; Remove-Item $f; Remove-Item '${file}' -Force`)
  886 |     }
  887 |   }
  888 | })
  889 | 
  890 | test('sieć: usługa nie dotyka sieci', async () => {
  891 |   lay({ 'plik.txt': 'x' })
  892 |   for (const path of ['N:\\plik.txt', `${SHARE}\\plik.txt`, `\\\\?\\UNC\\localhost\\rs-dane\\plik.txt`]) {
  893 |     expect((await pipe.ask('files.measure', { paths: [path] })).items, path).toMatchObject([{ code: expect.stringMatching(/^(odmowa|brak)$/) }])
  894 |     expect((await pipe.ask('q.put', { items: [{ path, record: 5, seq: 5, bytes: 1, files: 1 }], reason: 'Test', keep: [] })).results, path).toMatchObject([{ code: expect.stringMatching(/^(odmowa|brak)$/) }])
  895 |   }
  896 |   for (const cmd of ['net.put', 'net.list', 'net.restore', 'net.weigh', 'net.purge']) expect(await pipe.ask(cmd, {})).toMatchObject({ ok: false, code: 'nieznane' })
  897 |   expect(tree(DISK)).toEqual({ 'plik.txt': expect.any(String) })
  898 | })
  899 | 
  900 | /** A way to the server that can fall silent or break, in a program of its own: `net use` waits for an answer through it. */
  901 | class Road {
  902 |   private readonly child: ChildProcess
  903 |   constructor(port: number) {
  904 |     const code = `const net = require('net'); let frozen = false; const all = new Set();
  905 |       net.createServer((a) => { const b = net.connect(445, '127.0.0.1'); for (const [x, y] of [[a, b], [b, a]]) { all.add(x); if (frozen) x.pause(); x.on('data', (d) => y.write(d)); x.on('close', () => { all.delete(x); y.destroy() }); x.on('error', () => y.destroy()) } }).listen(${port}, () => console.log('gotowe'));
  906 |       process.stdin.on('data', (d) => { const w = String(d).trim(); if (w === 'cisza') { frozen = true; for (const s of all) s.pause() } if (w === 'dalej') { frozen = false; for (const s of all) s.resume() } if (w === 'zerwij') for (const s of all) s.destroy(); console.log(w) });
  907 |       process.stdin.on('end', () => process.exit(0))`
  908 |     this.child = spawn(join(PROGRAMS, 'node.exe'), ['-e', code], { stdio: ['pipe', 'pipe', 'inherit'] })
  909 |   }
  910 |   async say(word?: 'cisza' | 'dalej' | 'zerwij'): Promise<void> {
  911 |     const heard = new Promise((r) => this.child.stdout!.once('data', r))
  912 |     if (word) this.child.stdin!.write(`${word}\n`)
  913 |     await heard
  914 |   }
  915 |   close(): void {
  916 |     this.child.stdin!.end()
  917 |   }
  918 | }
  919 | 
  920 | test('sieć: dysk, który milknie albo znika, to zdanie, a nie zawieszone okno', async () => {
  921 |   test.setTimeout(15 * 60_000)
  922 |   const FAR = '\\\\127.0.0.1\\rs-drugi'
  923 |   const second = `${ROOT}\\siec-2`
  924 |   mkdirSync(second, { recursive: true })
  925 |   share('rs-drugi', second)
  926 |   const road = new Road(10_445)
  927 |   await road.say()
  928 |   // Under another name of this server: Windows keeps to one port for each.
  929 |   connect('F', FAR, '/tcpport:10445')
  930 |   lay({ 'plik.txt': 'x' })
  931 |   lay({ 'daleki.txt': 'd', 'drugi.txt': 'e', 'trzeci.txt': 't' }, second)
  932 |   const [near] = (await put('N:\\plik.txt')) as [string]
  933 |   const [far] = (await put('F:\\daleki.txt')) as [string]
  934 |   expect((await list()).map((i) => i.id).sort()).toEqual([near, far].sort())
  935 |   const files = await measure('F:\\drugi.txt', 'F:\\trzeci.txt')
  936 |   try {
  937 |     await road.say('cisza')
  938 |     let from = Date.now()
  939 |     const p = await page()
  940 |     say(`lista z milczącym dyskiem: ${Date.now() - from} ms`)
  941 |     expect(Date.now() - from).toBeLessThan(15_000)
  942 |     expect(p.items.map((i) => i.id)).toEqual([near])
  943 |     expect(p.gapsOf).toEqual([{ share: FAR, text: expect.stringContaining(`Dysk sieciowy F: (${FAR}) nie odpowiada`) }])
  944 |     // Only the disk the thing lies on is asked, so the silent one keeps nobody waiting.
  945 |     from = Date.now()
  946 |     expect(await restore(near)).toEqual([{ id: near, path: 'N:\\plik.txt' }])
  947 |     expect(Date.now() - from).toBeLessThan(5000)
  948 |     from = Date.now()
  949 |     const refused = await putAs(files.map(wish))
  950 |     say(`przenoszenie na milczącym dysku: ${Date.now() - from} ms`)
  951 |     expect(Date.now() - from).toBeLessThan(45_000)
  952 |     expect(refused).toMatchObject([{ code: 'blad', error: expect.stringContaining('nic się nie stało') }, { code: 'blad', error: expect.stringContaining('nic się nie stało') }])
  953 |   } finally {
  954 |     await road.say('dalej')
  955 |   }
  956 |   for (const end = Date.now() + 120_000; Date.now() < end && (await page()).gaps.length; ) await sleep(2000)
  957 |   expect((await page()).gaps).toEqual([])
  958 | 
  959 |   // The way breaks at the last moment before the change of the name, then before the return, then in the middle of a removal.
  960 |   const breaks = async (at: string, cmd: string, args: Record<string, unknown>, how: 'zerwij' | 'cisza' = 'zerwij'): Promise<Line> => {
  961 |     point({ pause: at, ms: 1500 })
  962 |     const asked = agent.ask(cmd, args, LONG)
  963 |     while (!existsSync(`${POINT}.here`)) await sleep(20)
  964 |     await road.say(how)
  965 |     const from = Date.now()
  966 |     const r = await asked
  967 |     point(null)
  968 |     say(`${how} w ${at}, ${Date.now() - from} ms: ${JSON.stringify(r)}`)
  969 |     expect(r).toMatchObject({ ok: true })
  970 |     return r
  971 |   }
  972 |   const where = async (path: string, name: string): Promise<string> => {
  973 |     const p = await page()
```