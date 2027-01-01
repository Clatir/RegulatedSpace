# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> wiele rzeczy w jednym poleceniu: osobne idą naraz, a to, co od siebie zależy, w swojej kolejności
- Location: tests\windows\quarantine.spec.ts:3267:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 40
+ Received  +  1

  Array [
-   "2211759dcf8146038811f2a90f8d0001",
-   "2211759dcf8146038811f2a90f8d0002",
-   "2211759dcf8146038811f2a90f8d0003",
-   "2211759dcf8146038811f2a90f8d0004",
-   "2211759dcf8146038811f2a90f8d0005",
-   "2211759dcf8146038811f2a90f8d0006",
-   "2211759dcf8146038811f2a90f8d0007",
-   "2211759dcf8146038811f2a90f8d0008",
-   "2211759dcf8146038811f2a90f8d0009",
-   "2211759dcf8146038811f2a90f8d000a",
-   "2211759dcf8146038811f2a90f8d000b",
-   "2211759dcf8146038811f2a90f8d000c",
-   "2211759dcf8146038811f2a90f8d000d",
-   "2211759dcf8146038811f2a90f8d000e",
-   "2211759dcf8146038811f2a90f8d000f",
-   "2211759dcf8146038811f2a90f8d0010",
-   "2211759dcf8146038811f2a90f8d0011",
-   "2211759dcf8146038811f2a90f8d0012",
-   "2211759dcf8146038811f2a90f8d0013",
-   "2211759dcf8146038811f2a90f8d0014",
-   "2211759dcf8146038811f2a90f8d0015",
-   "2211759dcf8146038811f2a90f8d0016",
-   "2211759dcf8146038811f2a90f8d0017",
-   "2211759dcf8146038811f2a90f8d0018",
-   "2211759dcf8146038811f2a90f8d0019",
-   "2211759dcf8146038811f2a90f8d001a",
-   "2211759dcf8146038811f2a90f8d001b",
-   "2211759dcf8146038811f2a90f8d001c",
-   "2211759dcf8146038811f2a90f8d001d",
-   "2211759dcf8146038811f2a90f8d001e",
-   "2211759dcf8146038811f2a90f8d001f",
-   "2211759dcf8146038811f2a90f8d0020",
-   "2211759dcf8146038811f2a90f8d0021",
-   "2211759dcf8146038811f2a90f8d0022",
-   "2211759dcf8146038811f2a90f8d0023",
-   "2211759dcf8146038811f2a90f8d0024",
-   "2211759dcf8146038811f2a90f8d0025",
-   "2211759dcf8146038811f2a90f8d0026",
-   "2211759dcf8146038811f2a90f8d0027",
-   "2211759dcf8146038811f2a90f8d0028",
+   "2211759dcf8146038811f2a90f8d0000",
    "6ff3af9e5fd4451da9dd1ac0cd7caa3b",
    "d3618a118404418b8f0d812b2db292bb",
    "fcfb64c568e94fe89de2b68de8c96fb5",
    "fd7bab968eb14cb8ae03a79429038664",
  ]
```

# Test source

```ts
  3185 |   ps(`icacls '${HOLD}\\${r!.id}' /remove '*${owner.sid}' | Out-Null`)
  3186 |   // Nothing was touched: the service is there and gives the file back.
  3187 |   expect(service(TEST).exists).toBe(true)
  3188 |   expect(await list()).toMatchObject([{ id: r!.id }])
  3189 |   expect((await restore(r!.id!))[0]!.path).toBe(`${dir}\\plik`)
  3190 |   expect(readFileSync(`${dir}\\plik`, 'utf8')).toBe('mój')
  3191 |   // Moved between the first look of rs-setup and the end of the service: the second look sees it.
  3192 |   const late = (await measure(`${dir}\\plik`)).map(wish)
  3193 |   writeFileSync(POINT, JSON.stringify({ pause: 'kept.none', ms: 5000 }))
  3194 |   const removing = spawn(exe('helper-test', 'rs-setup'), ['remove'], { stdio: 'ignore' })
  3195 |   const ended = new Promise((go) => removing.once('exit', go))
  3196 |   await waitFor(`${POINT}.here`)
  3197 |   rmSync(POINT)
  3198 |   const [slow] = await putAs(late)
  3199 |   expect(slow!.error).toBeUndefined()
  3200 |   expect(await ended).toBe(19)
  3201 |   await ready()
  3202 |   expect((await restore(slow!.id!))[0]!.path).toBe(`${dir}\\plik`)
  3203 |   // What stays of the helper must not have the names of files in it. A file somebody has open makes its folder stay.
  3204 |   const busy = openSync(`${TEST.data}\\journal\\a.txt`, 'w')
  3205 |   const lines = `${TEST.data}\\journal\\operations.jsonl`
  3206 |   expect(readFileSync(lines, 'utf8')).toContain('Odinstalowanie')
  3207 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${TEST.data}\\journal\\a.txt', 'Open', 'Read', 'ReadWrite'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  3208 |   await new Promise((go) => hold.stdout!.once('data', go))
  3209 |   closeSync(busy)
  3210 |   expect(remove()).toBe(20)
  3211 |   expect(existsSync(`${TEST.data}\\journal\\a.txt`)).toBe(true)
  3212 |   expect(existsSync(lines)).toBe(false)
  3213 |   hold.kill()
  3214 |   await new Promise((go) => hold.once('exit', go))
  3215 |   expect(remove()).toBe(0)
  3216 |   expect(service(TEST).exists).toBe(false)
  3217 |   expect(existsSync(TEST.data)).toBe(false)
  3218 | })
  3219 | 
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
> 3285 |   expect(held().sort()).toEqual(gone.map((r) => r.id!).sort())
       |                         ^ Error: expect(received).toEqual(expected) // deep equality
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
  3320 |   expect(held().sort()).toEqual(results.map((r) => r.id!).sort())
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
```