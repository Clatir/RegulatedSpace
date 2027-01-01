# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> jedna zgoda na rzeczy podane w częściach: suma jest wspólna, a cudzy albo stary szkic nic nie znaczy
- Location: tests\windows\quarantine.spec.ts:3060:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 50
```

# Test source

```ts
  2973 |   writeFileSync(waits, line)
  2974 |   writeFileSync(POINT, JSON.stringify({ fail: 'journal.clean', passes: 0, times: 1000 }))
  2975 |   try {
  2976 |     for (const name of ['b', 'c']) await put(file(`${dir}\\${name}.txt`))
  2977 |     expect(times()).toBe(0)
  2978 |     expect(existsSync(waits)).toBe(true)
  2979 |     // While only this service works there, once a minute is enough.
  2980 |     expect(sddl(entry)).toBe(loose)
  2981 |   } finally { await pointless() }
  2982 |   await list()
  2983 |   expect(times()).toBe(1)
  2984 |   expect(existsSync(waits)).toBe(false)
  2985 |   expect(sddl(entry)).toBe(strict)
  2986 |   // The program ended after the line was written and before the file was gone.
  2987 |   writeFileSync(waits, line)
  2988 |   await list()
  2989 |   expect(times()).toBe(1)
  2990 |   expect(existsSync(waits)).toBe(false)
  2991 |   await back(...(await list()).map((i) => i.id))
  2992 | })
  2993 | 
  2994 | test('przywrócenie reszty przerwane zaraz po zmianie nazwy: dziennik ma liczby tej reszty', async () => {
  2995 |   const { id, path } = await sized('Reszta wraca', 6)
  2996 |   await cut(id, 3)
  2997 |   const stayed = await left(id)
  2998 |   writeFileSync(POINT, JSON.stringify({ crash: 'restore.moved' }))
  2999 |   await pipe.ask('q.restore', { ids: [id] }, LONG).catch(() => null)
  3000 |   expect(readdirSync(path)).toHaveLength(stayed.files)
  3001 |   await ready()
  3002 |   expect(await list()).toEqual([])
  3003 |   expect(told(id).at(-1)).toEqual({ what: 'przywrocenie', ok: true, ...stayed })
  3004 |   adds([id])
  3005 | })
  3006 | 
  3007 | test('reszty nie da się policzyć: dziennik mówi „nie wiadomo” i nie zgaduje, a całych rzeczy nikt nie liczy od nowa', async () => {
  3008 |   const some = await sized('Nieznane', 4), whole = await sized('Całe', 2), comes = await sized('Wraca', 2)
  3009 |   const [t, all] = [await ticket(some.id), await ticket(whole.id)]
  3010 |   writeFileSync(POINT, JSON.stringify({ fail: 'sum', passes: 0, times: 1000 }))
  3011 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${itemOf(some.id)}\\1', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  3012 |   try {
  3013 |     await new Promise((go) => hold.stdout!.once('data', go))
  3014 |     expect(purge(t)).toBe(51)
  3015 |     expect(purge(all)).toBe(0)
  3016 |     await back(comes.id)
  3017 |   } finally {
  3018 |     rmSync(POINT, { force: true })
  3019 |     hold.kill()
  3020 |     await new Promise((go) => hold.once('exit', go))
  3021 |   }
  3022 |   const unknown = { what: 'usuniecie', ok: false, files: 0, bytes: 0, stayed: null }
  3023 |   expect(told(some.id).slice(1)).toEqual([unknown])
  3024 |   expect((await journal(5)).find((e) => e.what === 'usuniecie' && e.path === some.path)).toMatchObject({ stayed: null, summary: 'Usuwanie przerwane i nie wiadomo, ile zniknęło, reszta została w kwarantannie: Folder' })
  3025 |   adds([whole.id, comes.id])
  3026 |   const stayed = await left(some.id)
  3027 |   await back(some.id)
  3028 |   expect(told(some.id).slice(1)).toEqual([unknown, { what: 'przywrocenie', ok: true, ...stayed }])
  3029 | })
  3030 | 
  3031 | test('„Przerwij” przy ostatnim pliku folderu: folder zniknął cały, więc nic nie zostało', async () => {
  3032 |   const dir = fresh('Ostatni')
  3033 |   const big = `${dir}\\Duży`
  3034 |   mkdirSync(big)
  3035 |   for (let i = 0; i < 2200; i++) file(`${big}\\${i}`, 10)
  3036 |   const [a] = await put(big)
  3037 |   const t = await ticket(a!.id!)
  3038 |   // The last file is gone and its folder is still open: the other threads have nothing to take and wait for the end.
  3039 |   writeFileSync(POINT, JSON.stringify({ pause: 'purge.deleted', after: 2199, ms: 3000 }))
  3040 |   const end = purgeBeside(t)
  3041 |   await waitFor(`${POINT}.here`)
  3042 |   expect(await good('q.purgeStop', { ticketId: t.ticketId })).toMatchObject({ stopping: true })
  3043 |   expect(await end).toBe(0)
  3044 |   rmSync(POINT)
  3045 |   rmSync(`${POINT}.here`)
  3046 |   expect(await purging(t)).toMatchObject({ state: 'koniec', gone: 1, files: 2200, left: [] })
  3047 |   expect(await list()).toEqual([])
  3048 |   expect((await journal(1))[0]).toMatchObject({ what: 'usuniecie', path: big, ok: true })
  3049 | })
  3050 | 
  3051 | test('odpowiedź o tysiącach rzeczy, które nie mogą zniknąć, mieści się w jednej linii protokołu i nazywa każdą', async () => {
  3052 |   const ids = Array.from({ length: 20_000 }, (_, i) => i.toString(16).padStart(32, '0'))
  3053 |   const r = await good('q.ticket', { ids, more: true })
  3054 |   expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThan(1000 * 1024)
  3055 |   const left = r.left as { id: string; error?: string }[]
  3056 |   expect(left.map((l) => l.id)).toEqual(ids)
  3057 |   expect(left[0]).toMatchObject({ code: 'nie-wiadomo', error: expect.stringMatching(/^Nie wiadomo, gdzie jest ta rzecz/) })
  3058 | })
  3059 | 
  3060 | test('jedna zgoda na rzeczy podane w częściach: suma jest wspólna, a cudzy albo stary szkic nic nie znaczy', async () => {
  3061 |   const dir = fresh('Części')
  3062 |   const paths = Array.from({ length: 30 }, (_, i) => file(`${dir}\\plik ${i}`, 9000))
  3063 |   const ids = (await put(...paths)).map((r) => r.id!)
  3064 |   const first = await good('q.ticket', { ids: ids.slice(0, 12), more: true })
  3065 |   expect(first).toMatchObject({ files: 12, left: [] })
  3066 |   expect(first.ticketId).toBeUndefined()
  3067 |   // The same thing twice counts once.
  3068 |   const second = await good('q.ticket', { ids: ids.slice(10, 20), more: true, draft: first.draft })
  3069 |   expect(second).toMatchObject({ files: 20, draft: first.draft })
  3070 |   const whole = (await good('q.ticket', { ids: ids.slice(20), draft: first.draft })) as unknown as TicketLine
  3071 |   expect(whole).toMatchObject({ files: 30, paths })
  3072 |   for (const draft of [first.draft, 'c'.repeat(32)]) expect(await pipe.ask('q.ticket', { ids: ids.slice(0, 1), draft })).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringMatching(/od nowa/) })
> 3073 |   expect(purge(whole)).toBe(0)
       |                        ^ Error: expect(received).toBe(expected) // Object.is equality
  3074 |   expect(await purging(whole)).toMatchObject({ state: 'koniec', gone: 30, left: [] })
  3075 |   expect(await list()).toEqual([])
  3076 | })
  3077 | 
  3078 | test('długa operacja na kwarantannie nie zatrzymuje reszty rozmowy z usługą', async () => {
  3079 |   const dir = fresh('Obok siebie')
  3080 |   const what = file(`${dir}\\plik.txt`)
  3081 |   const items = (await measure(what)).map(exact)
  3082 |   const agent = Agent.open('helper-test')
  3083 |   try {
  3084 |     writeFileSync(POINT, JSON.stringify({ pause: 'put.checked', ms: 6000 }))
  3085 |     let done = false
  3086 |     const move = agent.service('q.put', { items, reason: 'Test', keep: [] }).then((r) => {
  3087 |       done = true
  3088 |       return r
  3089 |     })
  3090 |     await waitFor(`${POINT}.here`)
  3091 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  3092 |     expect(await agent.service('q.purging', { ticketId: 'd'.repeat(32) })).toMatchObject({ ok: true, state: 'zgoda' })
  3093 |     expect(done).toBe(false)
  3094 |     const results = (await move).results as PutResult[]
  3095 |     expect(results).toMatchObject([{ path: what, id: expect.any(String) }])
  3096 |     rmSync(POINT)
  3097 |     rmSync(`${POINT}.here`)
  3098 |     await back(results[0]!.id!)
  3099 |   } finally {
  3100 |     await agent.close()
  3101 |   }
  3102 | })
  3103 | 
  3104 | // ------------------------------------------------------------------ the whole list, and what is missing from it
  3105 | 
  3106 | test('lista dłuższa niż strona: stała kolejność, a zmiana między stronami zmienia znacznik listy', async () => {
  3107 |   const dir = fresh('Strony')
  3108 |   const paths = Array.from({ length: 450 }, (_, i) => file(`${dir}\\plik ${i}`, `${i}`))
  3109 |   const measured: Measured[] = []
  3110 |   for (let i = 0; i < paths.length; i += 200) measured.push(...(await measure(...paths.slice(i, i + 200))))
  3111 |   const from = Date.now()
  3112 |   // A long reason, so that a page is short.
  3113 |   const moved = (await good('q.put', { items: measured.map(wish), reason: 'x'.repeat(1000), keep: [] })).results as PutResult[]
  3114 |   expect(moved.filter((r) => !r.id)).toEqual([])
  3115 |   const between = Date.now()
  3116 |   const pages: Page[] = []
  3117 |   for (let got = 0; got < paths.length; got += pages.at(-1)!.items.length) {
  3118 |     pages.push(await page(got))
  3119 |     expect(pages.at(-1)!.items.length).toBeGreaterThan(0)
  3120 |   }
  3121 |   expect(pages.length).toBeGreaterThan(1)
  3122 |   say(`${paths.length} plików: przeniesienie ${between - from} ms, lista na ${pages.length} stronach ${Date.now() - between} ms`)
  3123 |   for (const p of pages) expect(p).toMatchObject({ total: paths.length, version: pages[0]!.version, gaps: [] })
  3124 |   const all = pages.flatMap((p) => p.items)
  3125 |   expect(all.map((i) => i.path).sort()).toEqual([...paths].sort())
  3126 |   expect(all).toEqual([...all].sort((a, b) => b.movedAt - a.movedAt || (a.id < b.id ? -1 : 1)))
  3127 |   expect(await page(paths.length)).toMatchObject({ items: [], total: paths.length, version: pages[0]!.version })
  3128 | 
  3129 |   // One went and one came: the same number of things, and the second page would leave one out.
  3130 |   await back(all[0]!.id)
  3131 |   await put(file(`${dir}\\nowy`, 'nowy'))
  3132 |   const after = await page(pages[0]!.items.length)
  3133 |   expect(after.total).toBe(paths.length)
  3134 |   expect(after.version).not.toBe(pages[0]!.version)
  3135 |   expect(await pipe.ask('q.list', { offset: -1 })).toMatchObject({ ok: false, code: 'argument' })
  3136 |   for (let i = 0; i < 10; i++) {
  3137 |     const { items } = await page()
  3138 |     if (!items.length) break
  3139 |     expect((await restore(...items.map((x) => x.id))).filter((x) => x.error)).toEqual([])
  3140 |   }
  3141 |   expect((await page()).total).toBe(0)
  3142 | })
  3143 | 
  3144 | test('czego nie da się odczytać, o tym lista mówi, a zmienione uprawnienia folderu kwarantanny wracają', async () => {
  3145 |   const dir = fresh('Braki')
  3146 |   const [whole, noText, opened] = await put(file(`${dir}\\cały`, 'cały'), file(`${dir}\\bez opisu`, 'bez opisu'), file(`${dir}\\otwarty`, 'otwarty'))
  3147 |   expect((await page()).gaps).toEqual([])
  3148 |   // Taken over by somebody: rights alone come back, but not what has another owner.
  3149 |   const change = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${path}' /setowner '*${owner.sid}' | Out-Null`)
  3150 |   const rights = sddl(HOLD)
  3151 |   change(HOLD)
  3152 |   expect(sddl(HOLD)).not.toBe(rights)
  3153 |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  3154 |   expect(sddl(HOLD)).toBe(rights)
  3155 | 
  3156 |   const meta = `${HOLD}\\${noText!.id}\\meta.json`
  3157 |   const text = readFileSync(meta, 'utf8')
  3158 |   writeFileSync(meta, '{')
  3159 |   change(`${HOLD}\\${opened!.id}`)
  3160 |   const p = await page()
  3161 |   expect(p.items.map((i) => i.id)).toEqual([whole!.id])
  3162 |   expect(p.total).toBe(1)
  3163 |   expect(p.gaps).toHaveLength(2)
  3164 |   for (const id of [noText!.id!, opened!.id!]) expect(p.gaps.find((g) => g.includes(id)), id).toMatch(/^Program nie przywróci ani nie usunie rzeczy z „T:.*Nadal tam leży/)
  3165 |   for (const r of [noText!, opened!]) expect(readFileSync(itemOf(r.id!), 'utf8')).toBe(r.path.slice(dir.length + 1))
  3166 |   // Put right by hand: over the old text, so that Windows is still its owner.
  3167 |   writeFileSync(meta, text)
  3168 |   ps(`icacls '${HOLD}\\${opened!.id}' /setowner '*S-1-5-32-544' | Out-Null; icacls '${HOLD}\\${opened!.id}' /remove '*${owner.sid}' | Out-Null`)
  3169 |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  3170 |   expect((await restore(whole!.id!, noText!.id!, opened!.id!)).filter((r) => r.error)).toEqual([])
  3171 | })
  3172 | 
  3173 | test('pomocnika nie da się odinstalować, dopóki coś leży w kwarantannie albo nie da się tego sprawdzić', async () => {
```