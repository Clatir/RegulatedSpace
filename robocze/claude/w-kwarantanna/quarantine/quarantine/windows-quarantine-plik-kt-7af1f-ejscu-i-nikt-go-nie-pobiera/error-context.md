# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> plik, który jest tylko w chmurze, i jego folder zostają na miejscu i nikt go nie pobiera
- Location: tests\windows\quarantine.spec.ts:1016:1

# Error details

```
Error: C:\rs-test\miejsce\Kopie\chmura

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "code": "odmowa",
+   "code": "zmienione",
  }
```

# Test source

```ts
  931  |     const v = victims('Losowe', 15, 6, `adm${n}`)
  932  |     const beside = victims('Obok', 2, 2, `ob${n}`)
  933  |     const moved = await put(...v.paths, ...beside.paths)
  934  |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  935  |     const t = await ticket(...ids)
  936  |     const from = Date.now()
  937  |     const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
  938  |     const end = new Promise<number | null>((r) => child.once('exit', (code) => r(code)))
  939  |     const delay = n < 1 ? -1 : Math.floor(random() * took * 1.05)
  940  |     if (delay >= 0) {
  941  |       await sleep(delay)
  942  |       child.kill()
  943  |     }
  944  |     const code = await end
  945  |     if (delay < 0) took = Date.now() - from
  946  |     else if (code !== 0) cut++
  947  |     const why = `ziarno ${SEED}, próba ${n}, ${delay} ms`
  948  |     expect(textsBelow(v.dir), why).toEqual([])
  949  |     const kept = await list()
  950  |     const texts = textsKept()
  951  |     expect(new Set(texts).size, why).toBe(texts.length)
  952  |     for (const x of beside.texts) expect(texts, why).toContain(x)
  953  |     const left = kept.filter((i) => ids.includes(i.id))
  954  |     if (texts.length > beside.texts.length && texts.length < v.texts.length + beside.texts.length) half++
  955  |     // One time it is finished, the other time what is left comes back.
  956  |     if (left.length && n % 2) expect(purge(await ticket(...left.map((i) => i.id))), why).toBe(0)
  957  |     const rest = await list()
  958  |     if (rest.length) expect((await restore(...rest.map((i) => i.id))).filter((r) => r.error), why).toEqual([])
  959  |     expect(textsBelow(beside.dir).sort(), why).toEqual([...beside.texts].sort())
  960  |     expect(textsBelow(v.dir).sort(), why).toEqual(n % 2 ? [] : texts.filter((x) => v.texts.includes(x)).sort())
  961  |     expect(readdirSync(HOLD), why).toEqual([])
  962  |   }
  963  |   say(`rs-admin zabity ${cut} razy (ziarno ${SEED}), w tym ${half} razy w połowie; całość trwa ${took} ms`)
  964  |   expect(cut).toBeGreaterThanOrEqual(45)
  965  | })
  966  | 
  967  | // ------------------------------------------------------------------ the journal, the system disk
  968  | 
  969  | test('dziennik: strony, uszkodzona ostatnia linia i cofnięcie tylko tego, co jeszcze leży', async () => {
  970  |   const dir = fresh('Dziennik')
  971  |   const { total } = await good('journal.list', { offset: 0, limit: 1 })
  972  |   const [a] = await put(file(`${dir}\\a`))
  973  |   const book = `${TEST.data}\\journal\\operations.jsonl`
  974  |   appendFileSync(book, '{"id":"urwane","at":1,"what":"przen')
  975  |   const [b] = await put(file(`${dir}\\b`))
  976  |   await restore(a!.id!)
  977  |   const page = await good('journal.list', { offset: 0, limit: 2 })
  978  |   expect(page.total).toBe(Number(total) + 3)
  979  |   expect(page.entries).toMatchObject([{ what: 'przywrocenie', path: `${dir}\\a`, undo: null, ok: true }, { what: 'przeniesienie', path: `${dir}\\b`, summary: 'Przeniesiono do kwarantanny: b', undo: { kind: 'kwarantanna', id: b!.id } }])
  980  |   expect((await good('journal.list', { offset: 2, limit: 1 })).entries).toMatchObject([{ what: 'przeniesienie', path: `${dir}\\a`, undo: null }])
  981  |   for (const args of [{ offset: -1, limit: 1 }, { offset: 0, limit: 0 }, { offset: 0, limit: 501 }]) expect(await pipe.ask('journal.list', args)).toMatchObject({ ok: false, code: 'argument' })
  982  |   await restore(b!.id!)
  983  | })
  984  | 
  985  | test('wersja testowa odmawia wszystkiego poza miejscem testu', async () => {
  986  |   const [far] = await put(file(`${fresh('Daleko')}\\plik.txt`, 'daleko'))
  987  |   await ready(PLACE)
  988  |   mkdirSync(`${ROOT}\\obok`, { recursive: true })
  989  |   const outside = [`${ROOT}\\obok\\plik.txt`, 'C:\\Users\\Public\\rs-test-obok.txt', 'T:\\obok.txt', `${PROGRAMS}\\agent-steps.mjs`, `${PLACE}x`]
  990  |   for (const p of outside) if (!existsSync(p)) writeFileSync(p, 'obok')
  991  |   const before = outside.map((p) => snap(p))
  992  |   for (const p of [...outside, PLACE, ROOT, `${ROOT}\\obok`]) {
  993  |     expect(await refuse(p), p).toMatchObject({ code: 'odmowa-test' })
  994  |     expect((await measure(p))[0], p).toMatchObject({ code: 'odmowa-test' })
  995  |   }
  996  |   for (const p of ['C:\\Windows\\notepad.exe', 'C:\\Windows', 'C:\\Users', 'C:\\Program Files']) expect((await refuse(p)).code, p).toMatch(/^odmowa/)
  997  |   expect(outside.map((p) => snap(p))).toEqual(before)
  998  |   // The quarantine of the other disk does not exist for it either.
  999  |   expect(await list()).toEqual([])
  1000 |   expect((await restore(far!.id!))[0]).toMatchObject({ code: 'brak' })
  1001 |   expect(await pipe.ask('q.ticket', { ids: [far!.id!] })).toMatchObject({ ok: false, code: 'brak' })
  1002 |   // Inside it works, on the disk Windows runs from.
  1003 |   const [near] = await put(file(`${PLACE}\\plik w miejscu.txt`, 'blisko'))
  1004 |   expect(existsSync(`${PLACE}\\$RegulatedSpace.Quarantine Test\\${near!.id}\\item`)).toBe(true)
  1005 |   const t = await ticket(near!.id!)
  1006 |   const path = `${TEST.data}\\tickets\\${t.ticketId}.json`
  1007 |   writeFileSync(path, readFileSync(path, 'utf8').replace('"letter":"C"', '"letter":"T"').replace(near!.id!, far!.id!))
  1008 |   expect(purge(t)).toBe(50)
  1009 |   expect(readFileSync(itemOf(far!.id!), 'utf8')).toBe('daleko')
  1010 |   expect(purge(await ticket(near!.id!))).toBe(0)
  1011 |   for (const p of outside.filter((p) => !p.startsWith(PROGRAMS))) rmSync(p)
  1012 |   await ready()
  1013 |   expect((await restore(far!.id!))[0]!.path).toBe('T:\\Daleko\\plik.txt')
  1014 | })
  1015 | 
  1016 | test('plik, który jest tylko w chmurze, i jego folder zostają na miejscu i nikt go nie pobiera', async () => {
  1017 |   await ready(PLACE)
  1018 |   const cloud = `${PLACE}\\Kopie\\chmura`
  1019 |   const script = (...args: string[]): void => {
  1020 |     const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', cloud])
  1021 |     if (r.code !== 0) throw new Error(r.out)
  1022 |   }
  1023 |   script('-Zbuduj')
  1024 |   try {
  1025 |     const only = `${cloud}\\tylko w chmurze.bin`
  1026 |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${only}')`))
  1027 |     const before = attributes()
  1028 |     expect(before & 0x400000).toBeTruthy()
  1029 |     for (const p of [only, cloud, `${PLACE}\\Kopie`]) {
  1030 |       const r = await attempt(p)
> 1031 |       expect(r, p).toMatchObject({ code: 'odmowa' })
       |                    ^ Error: C:\rs-test\miejsce\Kopie\chmura
  1032 |       say(`chmura: ${p.slice(PLACE.length)}: ${r.error}`)
  1033 |     }
  1034 |     expect(attributes()).toBe(before)
  1035 |     expect(await list()).toEqual([])
  1036 |   } finally {
  1037 |     script('-Sprzatnij')
  1038 |   }
  1039 | })
  1040 | 
```