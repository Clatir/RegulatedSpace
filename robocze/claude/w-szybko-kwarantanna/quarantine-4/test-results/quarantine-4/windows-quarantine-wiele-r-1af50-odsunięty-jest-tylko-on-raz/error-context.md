# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> wiele rzeczy naraz przy cudzym folderze o nazwie kwarantanny: odsunięty jest tylko on, raz
- Location: tests\windows\quarantine.spec.ts:3309:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 40
+ Received  +  1

  Array [
-   "247c813105a44012bf9de36e1f9e0001",
-   "247c813105a44012bf9de36e1f9e0002",
-   "247c813105a44012bf9de36e1f9e0003",
-   "247c813105a44012bf9de36e1f9e0004",
-   "247c813105a44012bf9de36e1f9e0005",
-   "247c813105a44012bf9de36e1f9e0006",
-   "247c813105a44012bf9de36e1f9e0007",
-   "247c813105a44012bf9de36e1f9e0008",
-   "247c813105a44012bf9de36e1f9e0009",
-   "247c813105a44012bf9de36e1f9e000a",
-   "247c813105a44012bf9de36e1f9e000b",
-   "247c813105a44012bf9de36e1f9e000c",
-   "247c813105a44012bf9de36e1f9e000d",
-   "247c813105a44012bf9de36e1f9e000e",
-   "247c813105a44012bf9de36e1f9e000f",
-   "247c813105a44012bf9de36e1f9e0010",
-   "247c813105a44012bf9de36e1f9e0011",
-   "247c813105a44012bf9de36e1f9e0012",
-   "247c813105a44012bf9de36e1f9e0013",
-   "247c813105a44012bf9de36e1f9e0014",
-   "247c813105a44012bf9de36e1f9e0015",
-   "247c813105a44012bf9de36e1f9e0016",
-   "247c813105a44012bf9de36e1f9e0017",
-   "247c813105a44012bf9de36e1f9e0018",
-   "247c813105a44012bf9de36e1f9e0019",
-   "247c813105a44012bf9de36e1f9e001a",
-   "247c813105a44012bf9de36e1f9e001b",
-   "247c813105a44012bf9de36e1f9e001c",
-   "247c813105a44012bf9de36e1f9e001d",
-   "247c813105a44012bf9de36e1f9e001e",
-   "247c813105a44012bf9de36e1f9e001f",
-   "247c813105a44012bf9de36e1f9e0020",
-   "247c813105a44012bf9de36e1f9e0021",
-   "247c813105a44012bf9de36e1f9e0022",
-   "247c813105a44012bf9de36e1f9e0023",
-   "247c813105a44012bf9de36e1f9e0024",
-   "247c813105a44012bf9de36e1f9e0025",
-   "247c813105a44012bf9de36e1f9e0026",
-   "247c813105a44012bf9de36e1f9e0027",
-   "247c813105a44012bf9de36e1f9e0028",
+   "247c813105a44012bf9de36e1f9e0000",
  ]
```

# Test source

```ts
  3220 | // ------------------------------------------------------------------ cut off
  3221 | 
  3222 | /** The things of one try: each file has a text nobody else has. */
  3223 | interface Victims {
  3224 |   dir: string
  3225 |   paths: string[]
  3226 |   texts: string[]
  3227 | }
  3228 | function victims(name: string, folders: number, files: number, mark: string): Victims {
  3229 |   const dir = fresh(name)
  3230 |   const v: Victims = { dir, paths: [], texts: [] }
  3231 |   for (let i = 0; i < folders; i++) {
  3232 |     const path = `${dir}\\f${i}`
  3233 |     v.paths.push(path)
  3234 |     // Every third one is a single file.
  3235 |     if (i % 3 === 2) {
  3236 |       v.texts.push(`${mark}-${i}`)
  3237 |       writeFileSync(path, v.texts.at(-1)!)
  3238 |       continue
  3239 |     }
  3240 |     mkdirSync(`${path}\\w`, { recursive: true })
  3241 |     for (let k = 0; k < files; k++) {
  3242 |       v.texts.push(`${mark}-${i}-${k}`)
  3243 |       writeFileSync(`${path}\\${k % 2 ? 'w\\' : ''}p${k}`, v.texts.at(-1)!)
  3244 |     }
  3245 |   }
  3246 |   return v
  3247 | }
  3248 | function textsBelow(path: string): string[] {
  3249 |   if (!existsSync(path)) return []
  3250 |   if (!statSync(path).isDirectory()) return [readFileSync(path, 'utf8')]
  3251 |   return readdirSync(path).flatMap((n) => textsBelow(join(path, n)))
  3252 | }
  3253 | const textsKept = (): string[] => held().flatMap((id) => textsBelow(itemOf(id)))
  3254 | /** Every file is there exactly once, in its place or in the quarantine. */
  3255 | function once(v: Victims, why: string): void {
  3256 |   expect([...textsBelow(v.dir), ...textsKept()].sort(), why).toEqual([...v.texts].sort())
  3257 | }
  3258 | 
  3259 | /** So long before the end the order to kill has to go out: taskkill needs a moment itself. */
  3260 | const KILL_MS = 80
  3261 | /** A random moment of something that takes so long. */
  3262 | const moment = (random: () => number, took: number): number => Math.max(0, Math.floor(random() * took) - KILL_MS)
  3263 | /** So many times it has to be cut off before its end, and so many tries are enough for that. */
  3264 | const CUTS = 50
  3265 | const MOST = 120
  3266 | 
  3267 | test('wiele rzeczy w jednym poleceniu: osobne idą naraz, a to, co od siebie zależy, w swojej kolejności', async () => {
  3268 |   test.setTimeout(10 * 60_000)
  3269 |   const dir = fresh('Naraz')
  3270 |   const single = Array.from({ length: 40 }, (_, i) => file(`${dir}\\p${i}.txt`, `treść ${i}`))
  3271 |   const names = [file(`${dir}\\pierwsza.txt`, 'dwie nazwy'), `${dir}\\druga.txt`]
  3272 |   linkSync(names[0]!, names[1]!)
  3273 |   for (const f of ['d', 'e']) mkdirSync(`${dir}\\${f}`)
  3274 |   const inside = file(`${dir}\\d\\w.txt`, 'z folderu d')
  3275 |   const hidden = file(`${dir}\\e\\w.txt`, 'z folderu e')
  3276 |   file(`${dir}\\d\\zostaje.txt`, 'zostaje')
  3277 |   const order = [...single.slice(0, 15), ...names, inside, `${dir}\\d`, ...single.slice(15), `${dir}\\e`, hidden, single[0]!]
  3278 |   const items = new Map((await measure(...new Set(order))).map((m) => [m.path, exact(m)]))
  3279 |   const results = await putAs(order.map((p) => items.get(p)!))
  3280 |   expect(results.map((r) => r.path)).toEqual(order)
  3281 |   // The file that went first is missing in its folder, the one in a folder that went is not there any more, and nothing goes twice.
  3282 |   expect(results.filter((r) => !r.id)).toMatchObject([{ path: `${dir}\\d`, code: 'zmienione' }, { path: hidden, code: 'brak' }, { path: single[0], code: 'brak' }])
  3283 |   const gone = results.filter((r) => r.id)
  3284 |   expect(gone.filter((r) => r.error)).toEqual([])
  3285 |   expect(held().sort()).toEqual(gone.map((r) => r.id!).sort())
  3286 |   expect((await list()).map((i) => i.path).sort()).toEqual(gone.map((r) => r.path).sort())
  3287 |   const lines = (await journal(100)).slice(0, gone.length)
  3288 |   expect(lines.map((e) => [e.what, e.path, (e.undo as { id: string } | null)?.id]).sort()).toEqual(gone.map((r) => ['przeniesienie', r.path, r.id]).sort())
  3289 | 
  3290 |   // The folder they came from is gone as well: the first one that goes back makes it, the others find it.
  3291 |   rmSync(dir, { recursive: true })
  3292 |   const returning = await restore(...gone.map((r) => r.id!))
  3293 |   expect(returning).toEqual(gone.map((r) => ({ id: r.id, path: r.path })))
  3294 |   for (const [i, f] of single.entries()) expect(readFileSync(f, 'utf8')).toBe(`treść ${i}`)
  3295 |   expect(statSync(names[0]!).ino).toBe(statSync(names[1]!).ino)
  3296 |   expect(readFileSync(hidden, 'utf8')).toBe('z folderu e')
  3297 |   expect(held()).toEqual([])
  3298 | 
  3299 |   // Two of the same place, among many: the first of them gets its name back, as when they go alone.
  3300 |   const twice: string[] = []
  3301 |   for (const text of ['starszy', 'nowszy']) twice.push((await put(file(`${dir}\\ten sam.txt`, text)))[0]!.id!)
  3302 |   const rest = (await put(...single)).map((r) => r.id!)
  3303 |   const both = await restore(...rest.slice(0, 20), ...twice, ...rest.slice(20))
  3304 |   expect(both.filter((r) => r.error)).toEqual([])
  3305 |   expect(both.slice(20, 22).map((r) => r.path)).toEqual([`${dir}\\ten sam.txt`, `${dir}\\ten sam (przywrócone).txt`])
  3306 |   expect(readFileSync(`${dir}\\ten sam.txt`, 'utf8')).toBe('starszy')
  3307 | })
  3308 | 
  3309 | test('wiele rzeczy naraz przy cudzym folderze o nazwie kwarantanny: odsunięty jest tylko on, raz', async () => {
  3310 |   const dir = fresh('Naraz obok obcego')
  3311 |   const paths = Array.from({ length: 40 }, (_, i) => file(`${dir}\\${i}.txt`, String(i)))
  3312 |   const items = (await measure(...paths)).map(exact)
  3313 |   expect(existsSync(HOLD)).toBe(false)
  3314 |   expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  3315 |   const before = strange()
  3316 |   const results = await moved(items)
  3317 |   const aside = strange().filter((n) => !before.includes(n))
  3318 |   expect(aside).toHaveLength(1)
  3319 |   expect(readdirSync(DRIVE + aside[0]!)).toEqual([])
> 3320 |   expect(held().sort()).toEqual(results.map((r) => r.id!).sort())
       |                         ^ Error: expect(received).toEqual(expected) // deep equality
  3321 |   await back(...results.map((r) => r.id!))
  3322 |   rmSync(DRIVE + aside[0]!, { recursive: true })
  3323 | })
  3324 | 
  3325 | test('po przerwanym rs-admin następne przenoszenie najpierw sprząta, choć przed chwilą wszystko było przejrzane', async () => {
  3326 |   const dir = fresh('Po obcym')
  3327 |   const [a] = await put(file(`${dir}\\a.txt`, 'a'))
  3328 |   const t = await ticket(a!.id!)
  3329 |   writeFileSync(POINT, JSON.stringify({ crash: 'purge.journal' }))
  3330 |   expect(purge(t)).toBe(99)
  3331 |   rmSync(POINT)
  3332 |   // The file is gone for good and its entry is not.
  3333 |   expect(held()).toEqual([a!.id])
  3334 |   const [b] = await put(file(`${dir}\\b.txt`, 'b'))
  3335 |   expect(held()).toEqual([b!.id])
  3336 |   await back(b!.id!)
  3337 | })
  3338 | 
  3339 | test('po błędzie dysku w połowie jednej rzeczy następne polecenie najpierw ją kończy, choć przed chwilą wszystko było przejrzane', async () => {
  3340 |   const dir = fresh('Po bledzie')
  3341 |   // This puts everything in order, so for the next minute there would be no reason to do it again.
  3342 |   await back((await put(file(`${dir}\\zerowy.txt`, '0')))[0]!.id!)
  3343 |   const items = (await measure(file(`${dir}\\a.txt`, 'a'))).map(exact)
  3344 |   writeFileSync(POINT, JSON.stringify({ fail: 'put.moved', passes: 0 }))
  3345 |   const [a] = await putAs(items)
  3346 |   rmSync(POINT)
  3347 |   expect(a!.error).toMatch(/odczyt przerwany przez test/)
  3348 |   expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  3349 |   const [b] = await put(file(`${dir}\\b.txt`, 'b'))
  3350 |   const lines = (await journal(50)).filter((e) => e.path?.startsWith(dir) && e.what === 'przeniesienie').map((e) => e.path)
  3351 |   expect(lines.filter((p) => p === `${dir}\\a.txt`)).toHaveLength(1)
  3352 |   const kept = await list()
  3353 |   expect(kept.map((i) => i.path).sort()).toEqual([`${dir}\\a.txt`, `${dir}\\b.txt`])
  3354 |   await back(...kept.map((i) => i.id))
  3355 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  3356 |   expect(kept.map((i) => i.id)).toContain(b!.id)
  3357 | })
  3358 | 
  3359 | test('zmyślona bardzo długa ścieżka: odmowa od razu, a usługa nie bierze na nią pamięci', async () => {
  3360 |   const dir = fresh('Dluga')
  3361 |   // With the number of a true file: that is all the service looks at before it checks the path itself.
  3362 |   const [m] = await measure(file(`${dir}\\a.txt`, 'a'))
  3363 |   const peak = (): number => Number(ps(`(Get-Process -Id ${service(TEST).pid}).PeakWorkingSet64`))
  3364 |   const before = peak()
  3365 |   // Every folder above it, one after another, would be a gigabyte of text.
  3366 |   const [r] = await putAs([{ ...exact(m!), path: `T:${'\\a'.repeat(20_000)}` }])
  3367 |   expect(r).toMatchObject({ code: 'odmowa', error: 'Ścieżka jest za długa.' })
  3368 |   expect(peak() - before).toBeLessThan(200 * 1024 * 1024)
  3369 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  3370 | })
  3371 | 
  3372 | test('wspólne czekanie na dysk: dysk odczytany w chwili, gdy ono się kończy, ma cały opis i każdą rzecz na nowym miejscu', () => {
  3373 |   test.setTimeout(5 * 60_000)
  3374 |   const disk = 'D:\\rs-zrzut.vhd', image = 'D:\\rs-zrzut-obraz.vhd', letter = 'V'
  3375 |   // The fixed kind: the disk as it is and one sector of its own at the end, so an image of the disk is a disk as well.
  3376 |   const text = (i: number): string => `opis ${i} `.padEnd(i % 3 === 0 ? 40 : i % 3 === 1 ? 700 + i * 7 : 5000 + i * 31, String.fromCharCode(97 + (i % 26)))
  3377 |   const read = (path: string): string | undefined => (existsSync(path) ? readFileSync(path, 'latin1') : undefined)
  3378 |   detach(disk)
  3379 |   detach(image)
  3380 |   try {
  3381 |     diskpart([`create vdisk file=${disk} maximum=80 type=fixed`])
  3382 |     copyFileSync(disk, image)
  3383 |     diskpart([`select vdisk file=${disk}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick', `assign letter=${letter}`])
  3384 |     const number = ps(`(Get-Partition -DriveLetter ${letter}).DiskNumber`)
  3385 |     const r = run(exe('helper-test', 'rs-service'), ['selftest-flush', `${letter}:`, `\\\\.\\PhysicalDrive${number}`, image])
  3386 |     expect(r.code, r.out).toBe(0)
  3387 |     say(`wspólne czekanie na dysk: ${r.out.trim()}`)
  3388 |     const n = JSON.parse(r.out) as Record<'things' | 'asked' | 'rounds', number>
  3389 |     // Together, or there would be nothing here to check.
  3390 |     expect(n.rounds).toBeLessThan(n.asked / 2)
  3391 |     detach(disk)
  3392 |     diskpart([`select vdisk file=${image}`, 'attach vdisk', 'select partition 1', `assign letter=${letter}`])
  3393 |     const at = (i: number, name: string): string => `${letter}:\\wpis ${i}\\${name}`
  3394 |     const bad: string[] = []
  3395 |     let loose = 0
  3396 |     for (let i = 0; i < n.things; i++) {
  3397 |       if (read(at(i, 'content.bin')) !== text(i + 1)) bad.push(`spis ${i}`)
  3398 |       if (read(at(i, 'meta.json')) !== text(i)) bad.push(`opis ${i}`)
  3399 |       if (read(at(i, 'item')) === undefined || existsSync(`${letter}:\\rzecz ${i}`)) bad.push(`rzecz ${i}`)
  3400 |       if (read(`${letter}:\\luzem ${i}`) !== text(i)) loose++
  3401 |     }
  3402 |     expect(bad).toEqual([])
  3403 |     // The proof that the image is from that moment: what nobody waited for is not there yet.
  3404 |     expect(loose).toBeGreaterThan(0)
  3405 |     const check = run('chkdsk.exe', [`${letter}:`, '/f', '/x'])
  3406 |     expect(check.code, check.out).toBe(0)
  3407 |   } finally {
  3408 |     detach(image)
  3409 |     detach(disk)
  3410 |   }
  3411 | })
  3412 | 
  3413 | test('wspólne czekanie na dysk: błąd pliku jest tylko jego, błąd dysku wszystkich i bez drugiej próby, a dwa dyski dynamiczne to nie jeden', () => {
  3414 |   const dir = fresh('Runda')
  3415 |   const r = run(exe('helper-test', 'rs-service'), ['selftest-round', dir])
  3416 |   expect(r.code, r.out).toBe(0)
  3417 |   const refused = 5, broken = 1117
  3418 |   expect(JSON.parse(r.out)).toEqual({
  3419 |     file: { errors: [0, 0, refused], waits: 1, sent: 3 },
  3420 |     disk: { errors: [broken, broken], waits: 1, sent: 2 },
```