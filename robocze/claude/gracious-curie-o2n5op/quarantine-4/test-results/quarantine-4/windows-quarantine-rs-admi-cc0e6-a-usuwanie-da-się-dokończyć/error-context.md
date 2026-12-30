# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć
- Location: tests\windows\quarantine.spec.ts:3061:1

# Error details

```
Error: punkt 5: dokończenie

expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: null
```

# Test source

```ts
  2983 | test('po przerwanym rs-admin następne przenoszenie najpierw sprząta, choć przed chwilą wszystko było przejrzane', async () => {
  2984 |   const dir = fresh('Po obcym')
  2985 |   const [a] = await put(file(`${dir}\\a.txt`, 'a'))
  2986 |   const t = await ticket(a!.id!)
  2987 |   writeFileSync(POINT, JSON.stringify({ crash: 'purge.journal' }))
  2988 |   expect(purge(t)).toBe(99)
  2989 |   rmSync(POINT)
  2990 |   // The file is gone for good and its entry is not.
  2991 |   expect(held()).toEqual([a!.id])
  2992 |   const [b] = await put(file(`${dir}\\b.txt`, 'b'))
  2993 |   expect(held()).toEqual([b!.id])
  2994 |   await back(b!.id!)
  2995 | })
  2996 | 
  2997 | test('po błędzie dysku w połowie jednej rzeczy następne polecenie najpierw ją kończy, choć przed chwilą wszystko było przejrzane', async () => {
  2998 |   const dir = fresh('Po bledzie')
  2999 |   // This puts everything in order, so for the next minute there would be no reason to do it again.
  3000 |   await back((await put(file(`${dir}\\zerowy.txt`, '0')))[0]!.id!)
  3001 |   const items = (await measure(file(`${dir}\\a.txt`, 'a'))).map(exact)
  3002 |   writeFileSync(POINT, JSON.stringify({ fail: 'put.moved', passes: 0 }))
  3003 |   const [a] = await putAs(items)
  3004 |   rmSync(POINT)
  3005 |   expect(a!.error).toMatch(/odczyt przerwany przez test/)
  3006 |   expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  3007 |   const [b] = await put(file(`${dir}\\b.txt`, 'b'))
  3008 |   const lines = (await journal(50)).filter((e) => e.path?.startsWith(dir) && e.what === 'przeniesienie').map((e) => e.path)
  3009 |   expect(lines.filter((p) => p === `${dir}\\a.txt`)).toHaveLength(1)
  3010 |   const kept = await list()
  3011 |   expect(kept.map((i) => i.path).sort()).toEqual([`${dir}\\a.txt`, `${dir}\\b.txt`])
  3012 |   await back(...kept.map((i) => i.id))
  3013 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  3014 |   expect(kept.map((i) => i.id)).toContain(b!.id)
  3015 | })
  3016 | 
  3017 | test('zmyślona bardzo długa ścieżka: odmowa od razu, a usługa nie bierze na nią pamięci', async () => {
  3018 |   const dir = fresh('Dluga')
  3019 |   // With the number of a true file: that is all the service looks at before it checks the path itself.
  3020 |   const [m] = await measure(file(`${dir}\\a.txt`, 'a'))
  3021 |   const peak = (): number => Number(ps(`(Get-Process -Id ${service(TEST).pid}).PeakWorkingSet64`))
  3022 |   const before = peak()
  3023 |   // Every folder above it, one after another, would be a gigabyte of text.
  3024 |   const [r] = await putAs([{ ...exact(m!), path: `T:${'\\a'.repeat(20_000)}` }])
  3025 |   expect(r).toMatchObject({ code: 'odmowa', error: 'Ścieżka jest za długa.' })
  3026 |   expect(peak() - before).toBeLessThan(200 * 1024 * 1024)
  3027 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  3028 | })
  3029 | 
  3030 | test('usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz', async () => {
  3031 |   test.setTimeout(20 * 60_000)
  3032 |   let points = 0
  3033 |   for (const what of ['q.put', 'q.restore'] as const) {
  3034 |     for (let n = 1; ; n++) {
  3035 |       const v = victims('Punkty', 1, 3, `${what}${n}`)
  3036 |       const items = (await measure(...v.paths)).map(exact)
  3037 |       const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
  3038 |       if (what === 'q.restore') rmSync(v.dir, { recursive: true })
  3039 |       writeFileSync(POINT, JSON.stringify({ crash: n }))
  3040 |       const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
  3041 |       once(v, `${what}, punkt ${n}, zaraz po przerwaniu`)
  3042 |       await ready()
  3043 |       const kept = await list()
  3044 |       once(v, `${what}, punkt ${n}, po uruchomieniu`)
  3045 |       // Whatever is not in its place is on the list, with a description, and the journal knows it.
  3046 |       expect(kept.map((i) => i.path), `${what} ${n}`).toEqual(existsSync(v.paths[0]!) ? [] : v.paths)
  3047 |       expect(held(), `${what} ${n}`).toEqual(kept.map((i) => i.id))
  3048 |       const last = (await journal(5)).filter((e) => e.path === v.paths[0])
  3049 |       if (kept.length) expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przeniesienie', undo: { id: kept[0]!.id } })
  3050 |       else if (what === 'q.restore') expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przywrocenie' })
  3051 |       if (kept.length) expect((await restore(kept[0]!.id)).map((x) => x.path)).toEqual(v.paths)
  3052 |       expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  3053 |       if (r) break
  3054 |       points++
  3055 |     }
  3056 |   }
  3057 |   say(`przerwania w punktach: ${points}`)
  3058 |   expect(points).toBeGreaterThanOrEqual(12)
  3059 | })
  3060 | 
  3061 | test('rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć', async () => {
  3062 |   test.setTimeout(20 * 60_000)
  3063 |   let points = 0
  3064 |   for (let n = 1; ; n++) {
  3065 |     const v = victims('Punkty', 2, 3, `purge${n}`)
  3066 |     const beside = victims('Obok', 3, 2, `obok${n}`)
  3067 |     const moved = await put(...v.paths, ...beside.paths)
  3068 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  3069 |     const t = await ticket(...ids)
  3070 |     writeFileSync(POINT, JSON.stringify({ crash: n }))
  3071 |     const code = purge(t)
  3072 |     rmSync(POINT)
  3073 |     const kept = await list()
  3074 |     const texts = textsKept()
  3075 |     // Nothing twice, nothing foreign, and everything that was not in the ticket.
  3076 |     expect(new Set(texts).size, `punkt ${n}`).toBe(texts.length)
  3077 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  3078 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  3079 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  3080 |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  3081 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  3082 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
> 3083 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
       |                                                                                      ^ Error: punkt 5: dokończenie
  3084 |     const rest = await list()
  3085 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  3086 |     await back(...rest.map((i) => i.id))
  3087 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  3088 |     if (code === 0) break
  3089 |     points++
  3090 |   }
  3091 |   say(`przerwania usuwania w punktach: ${points}`)
  3092 |   expect(points).toBeGreaterThanOrEqual(10)
  3093 | })
  3094 | 
  3095 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  3096 |   test.setTimeout(30 * 60_000)
  3097 |   const random = chance(SEED)
  3098 |   let cut = 0
  3099 |   let half = 0
  3100 |   let tries = 0
  3101 |   const took = { 'q.put': 0, 'q.restore': 0 }
  3102 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  3103 |     const what = n % 2 ? 'q.restore' : 'q.put'
  3104 |     const v = victims('Losowe', 40, 3, `los${n}`)
  3105 |     const items = (await measure(...v.paths)).map(exact)
  3106 |     const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
  3107 |     const { pid } = await good('hello')
  3108 |     const from = Date.now()
  3109 |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
  3110 |     // The first two only measure the time.
  3111 |     const delay = n < 2 ? -1 : moment(random, took[what])
  3112 |     if (delay >= 0) {
  3113 |       tries++
  3114 |       await sleep(delay)
  3115 |       run('taskkill.exe', ['/F', '/PID', String(pid)])
  3116 |       await pipe.gone()
  3117 |     }
  3118 |     const ms = await answer
  3119 |     if (delay < 0) took[what] = ms
  3120 |     else if (!ms) cut++
  3121 |     // The machine has become faster: the next moments are drawn from what the work takes now.
  3122 |     else took[what] = Math.min(took[what], ms)
  3123 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms`)
  3124 |     await ready()
  3125 |     const kept = await list()
  3126 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms, po uruchomieniu`)
  3127 |     if (kept.length && kept.length < v.paths.length) half++
  3128 |     expect(kept.map((i) => i.path).sort()).toEqual(v.paths.filter((p) => !existsSync(p)).sort())
  3129 |     if (kept.length) expect((await restore(...kept.map((i) => i.id))).filter((r) => r.error)).toEqual([])
  3130 |     expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  3131 |   }
  3132 |   say(`usługa zabita ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy między rzeczami; całość trwa ${took['q.put']} i ${took['q.restore']} ms`)
  3133 |   expect(cut).toBe(CUTS)
  3134 | })
  3135 | 
  3136 | test('rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała', async () => {
  3137 |   test.setTimeout(30 * 60_000)
  3138 |   const random = chance(SEED + 1)
  3139 |   let cut = 0
  3140 |   let half = 0
  3141 |   let tries = 0
  3142 |   let took = Infinity
  3143 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  3144 |     const v = victims('Losowe', 24, 12, `adm${n}`)
  3145 |     const beside = victims('Obok', 2, 2, `ob${n}`)
  3146 |     const moved = await put(...v.paths, ...beside.paths)
  3147 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  3148 |     const t = await ticket(...ids)
  3149 |     const from = Date.now()
  3150 |     const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
  3151 |     const end = new Promise<number | null>((r) =>
  3152 |       child.once('exit', (code) => {
  3153 |         // The shortest whole run counts: one that the machine held up would send most of the kills after the end.
  3154 |         if (code === 0) took = Math.min(took, Date.now() - from)
  3155 |         r(code)
  3156 |       })
  3157 |     )
  3158 |     const delay = n < 2 ? -1 : Math.floor(random() * took)
  3159 |     if (delay >= 0) {
  3160 |       tries++
  3161 |       await sleep(delay)
  3162 |       child.kill()
  3163 |     }
  3164 |     const code = await end
  3165 |     if (delay < 0) expect(code, `próba ${n}`).toBe(0)
  3166 |     else if (code !== 0) cut++
  3167 |     const why = `ziarno ${SEED}, próba ${n}, ${delay} ms`
  3168 |     expect(textsBelow(v.dir), why).toEqual([])
  3169 |     const kept = await list()
  3170 |     const texts = textsKept()
  3171 |     expect(new Set(texts).size, why).toBe(texts.length)
  3172 |     for (const x of beside.texts) expect(texts, why).toContain(x)
  3173 |     const left = kept.filter((i) => ids.includes(i.id))
  3174 |     if (texts.length > beside.texts.length && texts.length < v.texts.length + beside.texts.length) half++
  3175 |     // One time it is finished, the other time what is left comes back.
  3176 |     if (left.length && n % 2) expect(purge(await ticket(...left.map((i) => i.id))), why).toBe(0)
  3177 |     const rest = await list()
  3178 |     if (rest.length) expect((await restore(...rest.map((i) => i.id))).filter((r) => r.error), why).toEqual([])
  3179 |     expect(textsBelow(beside.dir).sort(), why).toEqual([...beside.texts].sort())
  3180 |     expect(textsBelow(v.dir).sort(), why).toEqual(n % 2 ? [] : texts.filter((x) => v.texts.includes(x)).sort())
  3181 |     expect(held(), why).toEqual([])
  3182 |   }
  3183 |   say(`rs-admin zabity ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy w połowie; całość trwa ${took} ms`)
```