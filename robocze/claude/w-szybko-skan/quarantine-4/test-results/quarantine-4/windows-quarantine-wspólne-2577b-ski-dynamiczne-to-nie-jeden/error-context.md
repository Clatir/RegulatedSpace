# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> wspólne czekanie na dysk: błąd pliku jest tylko jego, błąd dysku wszystkich i bez drugiej próby, a dwa dyski dynamiczne to nie jeden
- Location: tests\windows\quarantine.spec.ts:3211:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  -  0
+ Received  + 24

@@ -1,26 +1,50 @@
  Object {
+   "alone": Object {
+     "errors": Array [
+       0,
+     ],
+     "sent": 0,
+     "waits": 1,
+   },
+   "aloneDisk": Object {
+     "errors": Array [
+       1117,
+     ],
+     "sent": 0,
+     "waits": 1,
+   },
+   "aloneFile": Object {
+     "errors": Array [
+       5,
+     ],
+     "sent": 0,
+     "waits": 1,
+   },
    "disk": Object {
      "errors": Array [
        1117,
        1117,
      ],
+     "sent": 2,
      "waits": 1,
    },
    "file": Object {
      "errors": Array [
        0,
        0,
        5,
      ],
+     "sent": 3,
      "waits": 1,
    },
    "handle": Object {
      "errors": Array [
        0,
        0,
      ],
+     "sent": 2,
      "waits": 2,
    },
    "volumes": Array [
      "\\Device\\HarddiskVolume3",
      "\\Device\\HarddiskDmVolumes\\PcDg0\\Volume1",
```

# Test source

```ts
  3116 |   expect(aside).toHaveLength(1)
  3117 |   expect(readdirSync(DRIVE + aside[0]!)).toEqual([])
  3118 |   expect(held().sort()).toEqual(results.map((r) => r.id!).sort())
  3119 |   await back(...results.map((r) => r.id!))
  3120 |   rmSync(DRIVE + aside[0]!, { recursive: true })
  3121 | })
  3122 | 
  3123 | test('po przerwanym rs-admin następne przenoszenie najpierw sprząta, choć przed chwilą wszystko było przejrzane', async () => {
  3124 |   const dir = fresh('Po obcym')
  3125 |   const [a] = await put(file(`${dir}\\a.txt`, 'a'))
  3126 |   const t = await ticket(a!.id!)
  3127 |   writeFileSync(POINT, JSON.stringify({ crash: 'purge.journal' }))
  3128 |   expect(purge(t)).toBe(99)
  3129 |   rmSync(POINT)
  3130 |   // The file is gone for good and its entry is not.
  3131 |   expect(held()).toEqual([a!.id])
  3132 |   const [b] = await put(file(`${dir}\\b.txt`, 'b'))
  3133 |   expect(held()).toEqual([b!.id])
  3134 |   await back(b!.id!)
  3135 | })
  3136 | 
  3137 | test('po błędzie dysku w połowie jednej rzeczy następne polecenie najpierw ją kończy, choć przed chwilą wszystko było przejrzane', async () => {
  3138 |   const dir = fresh('Po bledzie')
  3139 |   // This puts everything in order, so for the next minute there would be no reason to do it again.
  3140 |   await back((await put(file(`${dir}\\zerowy.txt`, '0')))[0]!.id!)
  3141 |   const items = (await measure(file(`${dir}\\a.txt`, 'a'))).map(exact)
  3142 |   writeFileSync(POINT, JSON.stringify({ fail: 'put.moved', passes: 0 }))
  3143 |   const [a] = await putAs(items)
  3144 |   rmSync(POINT)
  3145 |   expect(a!.error).toMatch(/odczyt przerwany przez test/)
  3146 |   expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  3147 |   const [b] = await put(file(`${dir}\\b.txt`, 'b'))
  3148 |   const lines = (await journal(50)).filter((e) => e.path?.startsWith(dir) && e.what === 'przeniesienie').map((e) => e.path)
  3149 |   expect(lines.filter((p) => p === `${dir}\\a.txt`)).toHaveLength(1)
  3150 |   const kept = await list()
  3151 |   expect(kept.map((i) => i.path).sort()).toEqual([`${dir}\\a.txt`, `${dir}\\b.txt`])
  3152 |   await back(...kept.map((i) => i.id))
  3153 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  3154 |   expect(kept.map((i) => i.id)).toContain(b!.id)
  3155 | })
  3156 | 
  3157 | test('zmyślona bardzo długa ścieżka: odmowa od razu, a usługa nie bierze na nią pamięci', async () => {
  3158 |   const dir = fresh('Dluga')
  3159 |   // With the number of a true file: that is all the service looks at before it checks the path itself.
  3160 |   const [m] = await measure(file(`${dir}\\a.txt`, 'a'))
  3161 |   const peak = (): number => Number(ps(`(Get-Process -Id ${service(TEST).pid}).PeakWorkingSet64`))
  3162 |   const before = peak()
  3163 |   // Every folder above it, one after another, would be a gigabyte of text.
  3164 |   const [r] = await putAs([{ ...exact(m!), path: `T:${'\\a'.repeat(20_000)}` }])
  3165 |   expect(r).toMatchObject({ code: 'odmowa', error: 'Ścieżka jest za długa.' })
  3166 |   expect(peak() - before).toBeLessThan(200 * 1024 * 1024)
  3167 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  3168 | })
  3169 | 
  3170 | test('wspólne czekanie na dysk: dysk odczytany w chwili, gdy ono się kończy, ma cały opis i każdą rzecz na nowym miejscu', () => {
  3171 |   test.setTimeout(5 * 60_000)
  3172 |   const disk = 'D:\\rs-zrzut.vhd', image = 'D:\\rs-zrzut-obraz.vhd', letter = 'V'
  3173 |   // The fixed kind: the disk as it is and one sector of its own at the end, so an image of the disk is a disk as well.
  3174 |   const text = (i: number): string => `opis ${i} `.padEnd(i % 3 === 0 ? 40 : i % 3 === 1 ? 700 + i * 7 : 5000 + i * 31, String.fromCharCode(97 + (i % 26)))
  3175 |   const read = (path: string): string | undefined => (existsSync(path) ? readFileSync(path, 'latin1') : undefined)
  3176 |   detach(disk)
  3177 |   detach(image)
  3178 |   try {
  3179 |     diskpart([`create vdisk file=${disk} maximum=80 type=fixed`])
  3180 |     copyFileSync(disk, image)
  3181 |     diskpart([`select vdisk file=${disk}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick', `assign letter=${letter}`])
  3182 |     const number = ps(`(Get-Partition -DriveLetter ${letter}).DiskNumber`)
  3183 |     const r = run(exe('helper-test', 'rs-service'), ['selftest-flush', `${letter}:`, `\\\\.\\PhysicalDrive${number}`, image])
  3184 |     expect(r.code, r.out).toBe(0)
  3185 |     say(`wspólne czekanie na dysk: ${r.out.trim()}`)
  3186 |     const n = JSON.parse(r.out) as Record<'things' | 'asked' | 'rounds', number>
  3187 |     // Together, or there would be nothing here to check.
  3188 |     expect(n.rounds).toBeLessThan(n.asked / 2)
  3189 |     detach(disk)
  3190 |     diskpart([`select vdisk file=${image}`, 'attach vdisk', 'select partition 1', `assign letter=${letter}`])
  3191 |     const at = (i: number, name: string): string => `${letter}:\\wpis ${i}\\${name}`
  3192 |     const bad: string[] = []
  3193 |     let loose = 0
  3194 |     for (let i = 0; i < n.things; i++) {
  3195 |       if (read(at(i, 'content.bin')) !== text(i + 1)) bad.push(`spis ${i}`)
  3196 |       if (read(at(i, 'meta.json')) !== text(i)) bad.push(`opis ${i}`)
  3197 |       if (read(at(i, 'item')) === undefined || existsSync(`${letter}:\\rzecz ${i}`)) bad.push(`rzecz ${i}`)
  3198 |       if (read(`${letter}:\\luzem ${i}`) !== text(i)) loose++
  3199 |     }
  3200 |     expect(bad).toEqual([])
  3201 |     // The proof that the image is from that moment: what nobody waited for is not there yet.
  3202 |     expect(loose).toBeGreaterThan(0)
  3203 |     const check = run('chkdsk.exe', [`${letter}:`, '/f', '/x'])
  3204 |     expect(check.code, check.out).toBe(0)
  3205 |   } finally {
  3206 |     detach(image)
  3207 |     detach(disk)
  3208 |   }
  3209 | })
  3210 | 
  3211 | test('wspólne czekanie na dysk: błąd pliku jest tylko jego, błąd dysku wszystkich i bez drugiej próby, a dwa dyski dynamiczne to nie jeden', () => {
  3212 |   const dir = fresh('Runda')
  3213 |   const r = run(exe('helper-test', 'rs-service'), ['selftest-round', dir])
  3214 |   expect(r.code, r.out).toBe(0)
  3215 |   const refused = 5, broken = 1117
> 3216 |   expect(JSON.parse(r.out)).toEqual({
       |                             ^ Error: expect(received).toEqual(expected) // deep equality
  3217 |     file: { errors: [0, 0, refused], waits: 1 },
  3218 |     disk: { errors: [broken, broken], waits: 1 },
  3219 |     handle: { errors: [0, 0], waits: 2 },
  3220 |     volumes: ['\\Device\\HarddiskVolume3', '\\Device\\HarddiskDmVolumes\\PcDg0\\Volume1', '\\Device\\HarddiskDmVolumes\\PcDg0\\Volume2', null, null, null, null, null]
  3221 |   })
  3222 | })
  3223 | 
  3224 | test('gdy po powrocie nie da się sprawdzić, na którym dysku jest dziennik, rzecz i tak jest przywrócona', async () => {
  3225 |   const path = file(`${fresh('Dysk dziennika')}\\a.txt`)
  3226 |   const id = (await put(path))[0]!.id!
  3227 |   writeFileSync(POINT, JSON.stringify({ fail: 'journal.disk', passes: 0 }))
  3228 |   try { expect(await restore(id)).toEqual([{ id, path }]) } finally { rmSync(POINT, { force: true }) }
  3229 |   expect(readFileSync(path)).toHaveLength(5000)
  3230 |   expect(journalLines().filter((l) => l.item === id).map((l) => l.what)).toContain('przywrocenie')
  3231 |   expect((await page()).items.map((i) => i.id)).not.toContain(id)
  3232 | })
  3233 | 
  3234 | const journalLines = (): { what: string; item: string }[] => readFileSync(`${TEST.data}\\journal\\operations.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { what: string; item: string })
  3235 | 
  3236 | /** A small disk of its own, for a test that fills it or looks at it past Windows. `shortNames`: as the disk with Windows has them; others as a rule do not. */
  3237 | async function smallDisk(file: string, letter: string, shortNames: boolean, body: () => Promise<void>, megabytes = 80): Promise<void> {
  3238 |   detach(file)
  3239 |   try {
  3240 |     diskpart([`create vdisk file=${file} maximum=${megabytes} type=fixed`, `select vdisk file=${file}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick', `assign letter=${letter}`])
  3241 |     run('fsutil.exe', ['8dot3name', 'set', `${letter}:`, shortNames ? '0' : '1'])
  3242 |     await ready(`${letter}:\\`)
  3243 |     await body()
  3244 |   } finally {
  3245 |     rmSync(POINT, { force: true })
  3246 |     await stopService(TEST)
  3247 |     detach(file)
  3248 |   }
  3249 | }
  3250 | 
  3251 | /** Writes until nothing more fits. */
  3252 | function fillDisk(letter: string): void {
  3253 |   const h = openSync(`${letter}:\\zapychacz.bin`, 'a')
  3254 |   for (let size = 16 << 20; size >= 512; ) try { writeSync(h, Buffer.alloc(size)) } catch { size /= 2 }
  3255 |   fsyncSync(h)
  3256 |   closeSync(h)
  3257 |   expect(statfsSync(`${letter}:\\`).bfree).toBe(0)
  3258 | }
  3259 | 
  3260 | for (const shortNames of [false, true]) test(`dysk zapełniony do ostatniego bajtu, ${shortNames ? 'z krótkimi nazwami' : 'bez krótkich nazw'}: przywracanie i trwałe usuwanie działają, plik i folder`, async () => {
  3261 |   test.setTimeout(3 * 60_000)
  3262 |   await smallDisk('D:\\rs-pelny.vhd', 'V', shortNames, async () => {
  3263 |     const dir = 'V:\\Pelny'
  3264 |     mkdirSync(`${dir}\\folder`, { recursive: true })
  3265 |     const paths = [file(`${dir}\\wraca.txt`, 5000), file(`${dir}\\znika.txt`, 5000), `${dir}\\folder`]
  3266 |     for (const n of ['a', 'b']) file(`${dir}\\folder\\${n}.txt`, 5000)
  3267 |     // Free places in the file table, as on every disk that has been used.
  3268 |     for (let i = 0; i < 100; i++) file(`${dir}\\chwila ${i}`, 10)
  3269 |     for (let i = 0; i < 100; i++) rmSync(`${dir}\\chwila ${i}`)
  3270 |     const ids = (await put(...paths)).map((r) => r.id!)
  3271 |     fillDisk('V')
  3272 |     await back(ids[0]!)
  3273 |     expect(readFileSync(paths[0]!)).toHaveLength(5000)
  3274 |     // Its entry has left some room.
  3275 |     fillDisk('V')
  3276 |     const t = await ticket(ids[1]!, ids[2]!)
  3277 |     expect(purge(t)).toBe(0)
  3278 |     expect(await page()).toMatchObject({ total: 0 })
  3279 |   })
  3280 | })
  3281 | 
  3282 | test('ostatni wolny klaster zostaje dla folderu, do którego rzecz wraca: znak powrotu go nie zabiera', async () => {
  3283 |   test.setTimeout(3 * 60_000)
  3284 |   await smallDisk('D:\\rs-ostatni.vhd', 'V', false, async () => {
  3285 |     const dir = 'V:\\Ostatni', path = `${dir}\\${'w'.repeat(200)}`
  3286 |     mkdirSync(dir)
  3287 |     const id = (await put(file(path, 5000)))[0]!.id!
  3288 |     // One such name still lies in the folder's own record, two do not: then the folder needs a cluster.
  3289 |     file(`${dir}\\${'z'.repeat(200)}`, 0)
  3290 |     file('V:\\jeden.bin', 4096)
  3291 |     fillDisk('V')
  3292 |     rmSync('V:\\jeden.bin')
  3293 |     expect(statfsSync('V:\\').bfree).toBe(1)
  3294 |     await back(id)
  3295 |     expect(readFileSync(path)).toHaveLength(5000)
  3296 |     expect(statfsSync('V:\\').bfree).toBeGreaterThan(0)
  3297 |   })
  3298 | })
  3299 | 
  3300 | test('dysk zapełnia się w trakcie przywracania: znak powrotu pyta o miejsce teraz, a nie na początku polecenia', async () => {
  3301 |   test.setTimeout(3 * 60_000)
  3302 |   await smallDisk('D:\\rs-zapelnia.vhd', 'V', false, async () => {
  3303 |     const dir = 'V:\\Ostatni', path = `${dir}\\${'w'.repeat(200)}`
  3304 |     mkdirSync(dir)
  3305 |     const id = (await put(file(path, 5000)))[0]!.id!
  3306 |     file(`${dir}\\${'z'.repeat(200)}`, 0)
  3307 |     file('V:\\jeden.bin', 4096)
  3308 |     expect(statfsSync('V:\\').bfree * 4096).toBeGreaterThan(64 << 20)
  3309 |     rmSync(`${POINT}.here`, { force: true })
  3310 |     writeFileSync(POINT, JSON.stringify({ pause: 'restore.mark', ms: 12_000 }))
  3311 |     let over = false
  3312 |     const asked = pipe.ask('q.restore', { ids: [id] }, LONG).finally(() => { over = true })
  3313 |     while (!existsSync(`${POINT}.here`)) await sleep(5)
  3314 |     fillDisk('V')
  3315 |     rmSync('V:\\jeden.bin')
  3316 |     expect({ free: statfsSync('V:\\').bfree, over }).toEqual({ free: 1, over: false })
```