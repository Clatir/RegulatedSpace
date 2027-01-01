# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> jedna zgoda na rzeczy podane w częściach: suma jest wspólna, a cudzy albo stary szkic nic nie znaczy
- Location: tests\windows\quarantine.spec.ts:3066:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 50
```

# Test source

```ts
  2979 |   writeFileSync(waits, line)
  2980 |   writeFileSync(POINT, JSON.stringify({ fail: 'journal.clean', passes: 0, times: 1000 }))
  2981 |   try {
  2982 |     for (const name of ['b', 'c']) await put(file(`${dir}\\${name}.txt`))
  2983 |     expect(times()).toBe(0)
  2984 |     expect(existsSync(waits)).toBe(true)
  2985 |     // While only this service works there, once a minute is enough.
  2986 |     expect(sddl(entry)).toBe(loose)
  2987 |   } finally { await pointless() }
  2988 |   await list()
  2989 |   expect(times()).toBe(1)
  2990 |   expect(existsSync(waits)).toBe(false)
  2991 |   expect(sddl(entry)).toBe(strict)
  2992 |   // The program ended after the line was written and before the file was gone.
  2993 |   writeFileSync(waits, line)
  2994 |   await list()
  2995 |   expect(times()).toBe(1)
  2996 |   expect(existsSync(waits)).toBe(false)
  2997 |   await back(...(await list()).map((i) => i.id))
  2998 | })
  2999 | 
  3000 | test('przywrócenie reszty przerwane zaraz po zmianie nazwy: dziennik ma liczby tej reszty', async () => {
  3001 |   const { id, path } = await sized('Reszta wraca', 6)
  3002 |   await cut(id, 3)
  3003 |   const stayed = await left(id)
  3004 |   writeFileSync(POINT, JSON.stringify({ crash: 'restore.moved' }))
  3005 |   await pipe.ask('q.restore', { ids: [id] }, LONG).catch(() => null)
  3006 |   expect(readdirSync(path)).toHaveLength(stayed.files)
  3007 |   await ready()
  3008 |   expect(await list()).toEqual([])
  3009 |   expect(told(id).at(-1)).toEqual({ what: 'przywrocenie', ok: true, ...stayed })
  3010 |   adds([id])
  3011 | })
  3012 | 
  3013 | test('reszty nie da się policzyć: dziennik mówi „nie wiadomo” i nie zgaduje, a całych rzeczy nikt nie liczy od nowa', async () => {
  3014 |   const some = await sized('Nieznane', 4), whole = await sized('Całe', 2), comes = await sized('Wraca', 2)
  3015 |   const [t, all] = [await ticket(some.id), await ticket(whole.id)]
  3016 |   writeFileSync(POINT, JSON.stringify({ fail: 'sum', passes: 0, times: 1000 }))
  3017 |   const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${itemOf(some.id)}\\1', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  3018 |   try {
  3019 |     await new Promise((go) => hold.stdout!.once('data', go))
  3020 |     expect(purge(t)).toBe(51)
  3021 |     expect(purge(all)).toBe(0)
  3022 |     await back(comes.id)
  3023 |   } finally {
  3024 |     rmSync(POINT, { force: true })
  3025 |     hold.kill()
  3026 |     await new Promise((go) => hold.once('exit', go))
  3027 |   }
  3028 |   const unknown = { what: 'usuniecie', ok: false, files: 0, bytes: 0, stayed: null }
  3029 |   expect(told(some.id).slice(1)).toEqual([unknown])
  3030 |   expect((await journal(5)).find((e) => e.what === 'usuniecie' && e.path === some.path)).toMatchObject({ stayed: null, summary: 'Usuwanie przerwane i nie wiadomo, ile zniknęło, reszta została w kwarantannie: Folder' })
  3031 |   adds([whole.id, comes.id])
  3032 |   const stayed = await left(some.id)
  3033 |   await back(some.id)
  3034 |   expect(told(some.id).slice(1)).toEqual([unknown, { what: 'przywrocenie', ok: true, ...stayed }])
  3035 | })
  3036 | 
  3037 | test('„Przerwij” przy ostatnim pliku folderu: folder zniknął cały, więc nic nie zostało', async () => {
  3038 |   const dir = fresh('Ostatni')
  3039 |   const big = `${dir}\\Duży`
  3040 |   mkdirSync(big)
  3041 |   for (let i = 0; i < 2200; i++) file(`${big}\\${i}`, 10)
  3042 |   const [a] = await put(big)
  3043 |   const t = await ticket(a!.id!)
  3044 |   // The last file is gone and its folder is still open: the other threads have nothing to take and wait for the end.
  3045 |   writeFileSync(POINT, JSON.stringify({ pause: 'purge.deleted', after: 2199, ms: 3000 }))
  3046 |   const end = purgeBeside(t)
  3047 |   await waitFor(`${POINT}.here`)
  3048 |   expect(await good('q.purgeStop', { ticketId: t.ticketId })).toMatchObject({ stopping: true })
  3049 |   expect(await end).toBe(0)
  3050 |   rmSync(POINT)
  3051 |   rmSync(`${POINT}.here`)
  3052 |   expect(await purging(t)).toMatchObject({ state: 'koniec', gone: 1, files: 2200, left: [] })
  3053 |   expect(await list()).toEqual([])
  3054 |   expect((await journal(1))[0]).toMatchObject({ what: 'usuniecie', path: big, ok: true })
  3055 | })
  3056 | 
  3057 | test('odpowiedź o tysiącach rzeczy, które nie mogą zniknąć, mieści się w jednej linii protokołu i nazywa każdą', async () => {
  3058 |   const ids = Array.from({ length: 20_000 }, (_, i) => i.toString(16).padStart(32, '0'))
  3059 |   const r = await good('q.ticket', { ids, more: true })
  3060 |   expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThan(1000 * 1024)
  3061 |   const left = r.left as { id: string; error?: string }[]
  3062 |   expect(left.map((l) => l.id)).toEqual(ids)
  3063 |   expect(left[0]).toMatchObject({ code: 'nie-wiadomo', error: expect.stringMatching(/^Nie wiadomo, gdzie jest ta rzecz/) })
  3064 | })
  3065 | 
  3066 | test('jedna zgoda na rzeczy podane w częściach: suma jest wspólna, a cudzy albo stary szkic nic nie znaczy', async () => {
  3067 |   const dir = fresh('Części')
  3068 |   const paths = Array.from({ length: 30 }, (_, i) => file(`${dir}\\plik ${i}`, 9000))
  3069 |   const ids = (await put(...paths)).map((r) => r.id!)
  3070 |   const first = await good('q.ticket', { ids: ids.slice(0, 12), more: true })
  3071 |   expect(first).toMatchObject({ files: 12, left: [] })
  3072 |   expect(first.ticketId).toBeUndefined()
  3073 |   // The same thing twice counts once.
  3074 |   const second = await good('q.ticket', { ids: ids.slice(10, 20), more: true, draft: first.draft })
  3075 |   expect(second).toMatchObject({ files: 20, draft: first.draft })
  3076 |   const whole = (await good('q.ticket', { ids: ids.slice(20), draft: first.draft })) as unknown as TicketLine
  3077 |   expect(whole).toMatchObject({ files: 30, paths })
  3078 |   for (const draft of [first.draft, 'c'.repeat(32)]) expect(await pipe.ask('q.ticket', { ids: ids.slice(0, 1), draft })).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringMatching(/od nowa/) })
> 3079 |   expect(purge(whole)).toBe(0)
       |                        ^ Error: expect(received).toBe(expected) // Object.is equality
  3080 |   expect(await purging(whole)).toMatchObject({ state: 'koniec', gone: 30, left: [] })
  3081 |   expect(await list()).toEqual([])
  3082 | })
  3083 | 
  3084 | test('długa operacja na kwarantannie nie zatrzymuje reszty rozmowy z usługą', async () => {
  3085 |   const dir = fresh('Obok siebie')
  3086 |   const what = file(`${dir}\\plik.txt`)
  3087 |   const items = (await measure(what)).map(exact)
  3088 |   const agent = Agent.open('helper-test')
  3089 |   try {
  3090 |     writeFileSync(POINT, JSON.stringify({ pause: 'put.checked', ms: 6000 }))
  3091 |     let done = false
  3092 |     const move = agent.service('q.put', { items, reason: 'Test', keep: [] }).then((r) => {
  3093 |       done = true
  3094 |       return r
  3095 |     })
  3096 |     await waitFor(`${POINT}.here`)
  3097 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  3098 |     expect(await agent.service('q.purging', { ticketId: 'd'.repeat(32) })).toMatchObject({ ok: true, state: 'zgoda' })
  3099 |     expect(done).toBe(false)
  3100 |     const results = (await move).results as PutResult[]
  3101 |     expect(results).toMatchObject([{ path: what, id: expect.any(String) }])
  3102 |     rmSync(POINT)
  3103 |     rmSync(`${POINT}.here`)
  3104 |     await back(results[0]!.id!)
  3105 |   } finally {
  3106 |     await agent.close()
  3107 |   }
  3108 | })
  3109 | 
  3110 | // ------------------------------------------------------------------ the whole list, and what is missing from it
  3111 | 
  3112 | test('lista dłuższa niż strona: stała kolejność, a zmiana między stronami zmienia znacznik listy', async () => {
  3113 |   const dir = fresh('Strony')
  3114 |   const paths = Array.from({ length: 450 }, (_, i) => file(`${dir}\\plik ${i}`, `${i}`))
  3115 |   const measured: Measured[] = []
  3116 |   for (let i = 0; i < paths.length; i += 200) measured.push(...(await measure(...paths.slice(i, i + 200))))
  3117 |   const from = Date.now()
  3118 |   // A long reason, so that a page is short.
  3119 |   const moved = (await good('q.put', { items: measured.map(wish), reason: 'x'.repeat(1000), keep: [] })).results as PutResult[]
  3120 |   expect(moved.filter((r) => !r.id)).toEqual([])
  3121 |   const between = Date.now()
  3122 |   const pages: Page[] = []
  3123 |   for (let got = 0; got < paths.length; got += pages.at(-1)!.items.length) {
  3124 |     pages.push(await page(got))
  3125 |     expect(pages.at(-1)!.items.length).toBeGreaterThan(0)
  3126 |   }
  3127 |   expect(pages.length).toBeGreaterThan(1)
  3128 |   say(`${paths.length} plików: przeniesienie ${between - from} ms, lista na ${pages.length} stronach ${Date.now() - between} ms`)
  3129 |   for (const p of pages) expect(p).toMatchObject({ total: paths.length, version: pages[0]!.version, gaps: [] })
  3130 |   const all = pages.flatMap((p) => p.items)
  3131 |   expect(all.map((i) => i.path).sort()).toEqual([...paths].sort())
  3132 |   expect(all).toEqual([...all].sort((a, b) => b.movedAt - a.movedAt || (a.id < b.id ? -1 : 1)))
  3133 |   expect(await page(paths.length)).toMatchObject({ items: [], total: paths.length, version: pages[0]!.version })
  3134 | 
  3135 |   // One went and one came: the same number of things, and the second page would leave one out.
  3136 |   await back(all[0]!.id)
  3137 |   await put(file(`${dir}\\nowy`, 'nowy'))
  3138 |   const after = await page(pages[0]!.items.length)
  3139 |   expect(after.total).toBe(paths.length)
  3140 |   expect(after.version).not.toBe(pages[0]!.version)
  3141 |   expect(await pipe.ask('q.list', { offset: -1 })).toMatchObject({ ok: false, code: 'argument' })
  3142 |   for (let i = 0; i < 10; i++) {
  3143 |     const { items } = await page()
  3144 |     if (!items.length) break
  3145 |     expect((await restore(...items.map((x) => x.id))).filter((x) => x.error)).toEqual([])
  3146 |   }
  3147 |   expect((await page()).total).toBe(0)
  3148 | })
  3149 | 
  3150 | test('czego nie da się odczytać, o tym lista mówi, a zmienione uprawnienia folderu kwarantanny wracają', async () => {
  3151 |   const dir = fresh('Braki')
  3152 |   const [whole, noText, opened] = await put(file(`${dir}\\cały`, 'cały'), file(`${dir}\\bez opisu`, 'bez opisu'), file(`${dir}\\otwarty`, 'otwarty'))
  3153 |   expect((await page()).gaps).toEqual([])
  3154 |   // Taken over by somebody: rights alone come back, but not what has another owner.
  3155 |   const change = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${path}' /setowner '*${owner.sid}' | Out-Null`)
  3156 |   const rights = sddl(HOLD)
  3157 |   change(HOLD)
  3158 |   expect(sddl(HOLD)).not.toBe(rights)
  3159 |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  3160 |   expect(sddl(HOLD)).toBe(rights)
  3161 | 
  3162 |   const meta = `${HOLD}\\${noText!.id}\\meta.json`
  3163 |   const text = readFileSync(meta, 'utf8')
  3164 |   writeFileSync(meta, '{')
  3165 |   change(`${HOLD}\\${opened!.id}`)
  3166 |   const p = await page()
  3167 |   expect(p.items.map((i) => i.id)).toEqual([whole!.id])
  3168 |   expect(p.total).toBe(1)
  3169 |   expect(p.gaps).toHaveLength(2)
  3170 |   for (const id of [noText!.id!, opened!.id!]) expect(p.gaps.find((g) => g.includes(id)), id).toMatch(/^Program nie przywróci ani nie usunie rzeczy z „T:.*Nadal tam leży/)
  3171 |   for (const r of [noText!, opened!]) expect(readFileSync(itemOf(r.id!), 'utf8')).toBe(r.path.slice(dir.length + 1))
  3172 |   // Put right by hand: over the old text, so that Windows is still its owner.
  3173 |   writeFileSync(meta, text)
  3174 |   ps(`icacls '${HOLD}\\${opened!.id}' /setowner '*S-1-5-32-544' | Out-Null; icacls '${HOLD}\\${opened!.id}' /remove '*${owner.sid}' | Out-Null`)
  3175 |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  3176 |   expect((await restore(whole!.id!, noText!.id!, opened!.id!)).filter((r) => r.error)).toEqual([])
  3177 | })
  3178 | 
  3179 | test('pomocnika nie da się odinstalować, dopóki coś leży w kwarantannie albo nie da się tego sprawdzić', async () => {
```