# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała
- Location: tests\windows\quarantine.spec.ts:2766:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 50
Received: 29
```

# Test source

```ts
  2709 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  2710 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  2711 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  2712 |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  2713 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  2714 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  2715 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  2716 |     const rest = await list()
  2717 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  2718 |     await back(...rest.map((i) => i.id))
  2719 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  2720 |     if (code === 0) break
  2721 |     points++
  2722 |   }
  2723 |   say(`przerwania usuwania w punktach: ${points}`)
  2724 |   expect(points).toBeGreaterThanOrEqual(10)
  2725 | })
  2726 | 
  2727 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  2728 |   test.setTimeout(30 * 60_000)
  2729 |   const random = chance(SEED)
  2730 |   let cut = 0
  2731 |   let half = 0
  2732 |   let tries = 0
  2733 |   const took = { 'q.put': 0, 'q.restore': 0 }
  2734 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  2735 |     const what = n % 2 ? 'q.restore' : 'q.put'
  2736 |     const v = victims('Losowe', 40, 3, `los${n}`)
  2737 |     const items = (await measure(...v.paths)).map(exact)
  2738 |     const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
  2739 |     const { pid } = await good('hello')
  2740 |     const from = Date.now()
  2741 |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
  2742 |     // The first two only measure the time.
  2743 |     const delay = n < 2 ? -1 : moment(random, took[what])
  2744 |     if (delay >= 0) {
  2745 |       tries++
  2746 |       await sleep(delay)
  2747 |       run('taskkill.exe', ['/F', '/PID', String(pid)])
  2748 |       await pipe.gone()
  2749 |     }
  2750 |     const ms = await answer
  2751 |     if (delay < 0) took[what] = ms
  2752 |     else if (!ms) cut++
  2753 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms`)
  2754 |     await ready()
  2755 |     const kept = await list()
  2756 |     once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms, po uruchomieniu`)
  2757 |     if (kept.length && kept.length < v.paths.length) half++
  2758 |     expect(kept.map((i) => i.path).sort()).toEqual(v.paths.filter((p) => !existsSync(p)).sort())
  2759 |     if (kept.length) expect((await restore(...kept.map((i) => i.id))).filter((r) => r.error)).toEqual([])
  2760 |     expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  2761 |   }
  2762 |   say(`usługa zabita ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy między rzeczami; całość trwa ${took['q.put']} i ${took['q.restore']} ms`)
  2763 |   expect(cut).toBe(CUTS)
  2764 | })
  2765 | 
  2766 | test('rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała', async () => {
  2767 |   test.setTimeout(30 * 60_000)
  2768 |   const random = chance(SEED + 1)
  2769 |   let cut = 0
  2770 |   let half = 0
  2771 |   let tries = 0
  2772 |   let took = 0
  2773 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  2774 |     const v = victims('Losowe', 24, 12, `adm${n}`)
  2775 |     const beside = victims('Obok', 2, 2, `ob${n}`)
  2776 |     const moved = await put(...v.paths, ...beside.paths)
  2777 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  2778 |     const t = await ticket(...ids)
  2779 |     const from = Date.now()
  2780 |     const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
  2781 |     const end = new Promise<number | null>((r) => child.once('exit', (code) => r(code)))
  2782 |     // The first start of the program is slow, the second one is measured.
  2783 |     const delay = n < 2 ? -1 : Math.floor(random() * took)
  2784 |     if (delay >= 0) {
  2785 |       tries++
  2786 |       await sleep(delay)
  2787 |       child.kill()
  2788 |     }
  2789 |     const code = await end
  2790 |     if (delay < 0) took = Date.now() - from
  2791 |     else if (code !== 0) cut++
  2792 |     const why = `ziarno ${SEED}, próba ${n}, ${delay} ms`
  2793 |     expect(textsBelow(v.dir), why).toEqual([])
  2794 |     const kept = await list()
  2795 |     const texts = textsKept()
  2796 |     expect(new Set(texts).size, why).toBe(texts.length)
  2797 |     for (const x of beside.texts) expect(texts, why).toContain(x)
  2798 |     const left = kept.filter((i) => ids.includes(i.id))
  2799 |     if (texts.length > beside.texts.length && texts.length < v.texts.length + beside.texts.length) half++
  2800 |     // One time it is finished, the other time what is left comes back.
  2801 |     if (left.length && n % 2) expect(purge(await ticket(...left.map((i) => i.id))), why).toBe(0)
  2802 |     const rest = await list()
  2803 |     if (rest.length) expect((await restore(...rest.map((i) => i.id))).filter((r) => r.error), why).toEqual([])
  2804 |     expect(textsBelow(beside.dir).sort(), why).toEqual([...beside.texts].sort())
  2805 |     expect(textsBelow(v.dir).sort(), why).toEqual(n % 2 ? [] : texts.filter((x) => v.texts.includes(x)).sort())
  2806 |     expect(held(), why).toEqual([])
  2807 |   }
  2808 |   say(`rs-admin zabity ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy w połowie; całość trwa ${took} ms`)
> 2809 |   expect(cut).toBe(CUTS)
       |               ^ Error: expect(received).toBe(expected) // Object.is equality
  2810 | })
  2811 | 
  2812 | // ------------------------------------------------------------------ the journal, the system disk
  2813 | 
  2814 | test('dziennik: strony, uszkodzona ostatnia linia i cofnięcie tylko tego, co jeszcze leży', async () => {
  2815 |   const dir = fresh('Dziennik')
  2816 |   const { total } = await good('journal.list', { offset: 0, limit: 1 })
  2817 |   const [a] = await put(file(`${dir}\\a`))
  2818 |   const book = `${TEST.data}\\journal\\operations.jsonl`
  2819 |   appendFileSync(book, '{"id":"urwane","at":1,"what":"przen')
  2820 |   const [b] = await put(file(`${dir}\\b`))
  2821 |   await back(a!.id!)
  2822 |   const page = await good('journal.list', { offset: 0, limit: 2 })
  2823 |   expect(page.total).toBe(Number(total) + 3)
  2824 |   expect(page.entries).toMatchObject([{ what: 'przywrocenie', path: `${dir}\\a`, undo: null, ok: true }, { what: 'przeniesienie', path: `${dir}\\b`, summary: 'Przeniesiono do kwarantanny: b', undo: { kind: 'kwarantanna', id: b!.id } }])
  2825 |   expect((await good('journal.list', { offset: 2, limit: 1 })).entries).toMatchObject([{ what: 'przeniesienie', path: `${dir}\\a`, undo: null }])
  2826 |   for (const args of [{ offset: -1, limit: 1 }, { offset: 0, limit: 0 }, { offset: 0, limit: 501 }]) expect(await pipe.ask('journal.list', args)).toMatchObject({ ok: false, code: 'argument' })
  2827 |   await back(b!.id!)
  2828 | })
  2829 | 
  2830 | test('wersja testowa odmawia wszystkiego poza miejscem testu', async () => {
  2831 |   const [far] = await put(file(`${fresh('Daleko')}\\plik.txt`, 'daleko'))
  2832 |   await ready(PLACE)
  2833 |   mkdirSync(`${ROOT}\\obok`, { recursive: true })
  2834 |   const outside = [`${ROOT}\\obok\\plik.txt`, 'C:\\Users\\Public\\rs-test-obok.txt', 'T:\\obok.txt', `${PROGRAMS}\\agent-steps.mjs`, `${PLACE}x`]
  2835 |   for (const p of outside) if (!existsSync(p)) writeFileSync(p, 'obok')
  2836 |   const before = outside.map((p) => snap(p))
  2837 |   for (const p of [...outside, PLACE, ROOT, `${ROOT}\\obok`]) {
  2838 |     expect(await refuse(p), p).toMatchObject({ code: 'odmowa-test' })
  2839 |     expect((await measure(p))[0], p).toMatchObject({ code: 'odmowa-test' })
  2840 |   }
  2841 |   for (const p of ['C:\\Windows\\notepad.exe', 'C:\\Windows', 'C:\\Users', 'C:\\Program Files']) expect((await refuse(p)).code, p).toMatch(/^odmowa/)
  2842 |   expect(outside.map((p) => snap(p))).toEqual(before)
  2843 |   // The quarantine of the other disk does not exist for it either.
  2844 |   expect(await list()).toEqual([])
  2845 |   expect((await restore(far!.id!))[0]).toMatchObject({ code: 'brak' })
  2846 |   expect(await pipe.ask('q.ticket', { ids: [far!.id!] })).toMatchObject({ ok: false, code: 'brak' })
  2847 |   // Inside it works, on the disk Windows runs from.
  2848 |   const [near] = await put(file(`${PLACE}\\plik w miejscu.txt`, 'blisko'))
  2849 |   expect(existsSync(`${PLACE}\\$RegulatedSpace.Quarantine Test\\${near!.id}\\item`)).toBe(true)
  2850 |   const t = await ticket(near!.id!)
  2851 |   const path = `${TEST.data}\\tickets\\${t.ticketId}.json`
  2852 |   writeFileSync(path, readFileSync(path, 'utf8').replace('"letter":"C"', '"letter":"T"').replace(near!.id!, far!.id!))
  2853 |   expect(purge(t)).toBe(50)
  2854 |   expect(readFileSync(itemOf(far!.id!), 'utf8')).toBe('daleko')
  2855 |   expect(purge(await ticket(near!.id!))).toBe(0)
  2856 |   for (const p of outside.filter((p) => !p.startsWith(PROGRAMS))) rmSync(p)
  2857 |   await ready()
  2858 |   expect((await restore(far!.id!))[0]!.path).toBe('T:\\Daleko\\plik.txt')
  2859 | })
  2860 | 
  2861 | test('zwykła wersja robi to samo na całym dysku T:, a jej odinstalowania pilnuje jej własna kwarantanna', async () => {
  2862 |   const dir = fresh('Zwykla')
  2863 |   const plain = `${DRIVE}$RegulatedSpace.Quarantine`
  2864 |   const setup = (what: string): number | null => run(exe('helper', 'rs-setup'), [what]).code
  2865 |   expect(setup('install')).toBe(0)
  2866 |   const agent = Agent.open('helper')
  2867 |   try {
  2868 |     mkdirSync(`${dir}\\Folder`)
  2869 |     file(`${dir}\\Folder\\w środku`, 'w środku')
  2870 |     const paths = [`${dir}\\Folder`, file(`${dir}\\plik.txt`, 'plik')]
  2871 |     const before = snap(dir)
  2872 |     const { items } = (await agent.ask('files.measure', { paths })) as unknown as { items: Measured[] }
  2873 |     const { results } = (await agent.service('q.put', { items: items.map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  2874 |     expect(results.map((r) => r.error)).toEqual([undefined, undefined])
  2875 |     const [folder, alone] = results.map((r) => r.id!)
  2876 |     expect(readdirSync(plain).sort()).toEqual([folder, alone].sort())
  2877 |     expect(sddl(plain)).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
  2878 |     // The two versions do not see each other's things.
  2879 |     expect(await list()).toEqual([])
  2880 |     expect(await agent.service('q.list')).toMatchObject({ ok: true, total: 2, gaps: [] })
  2881 |     // With a number no file has: were the rules not there, this would still not move anything.
  2882 |     const system = ['C:\\Windows', 'C:\\Windows\\notepad.exe', 'C:\\Program Files', 'C:\\Users', 'C:\\ProgramData\\Microsoft', `${REAL.programs}\\rs-service.exe`]
  2883 |     const no = (await agent.service('q.put', { items: system.map((path) => ({ path, record: 5, seq: 9999, bytes: 0, files: 0 })), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  2884 |     expect(no.results.map((r) => r.code)).toEqual(system.map(() => 'odmowa'))
  2885 |     expect(setup('remove')).toBe(19)
  2886 |     // A copy of the whole disk, as after moving to a bigger one: the same things twice.
  2887 |     const copy = 'C:\\$RegulatedSpace.Quarantine'
  2888 |     expect(existsSync(copy)).toBe(false)
  2889 |     try {
  2890 |       const r = run('robocopy.exe', [plain, copy, '/E', '/COPYALL', '/DCOPY:DAT', '/B', '/R:0'])
  2891 |       expect(r.code, r.out).toBeLessThan(8)
  2892 |       const twice = (await agent.service('q.list')) as unknown as Page
  2893 |       expect(twice.total).toBe(2)
  2894 |       expect(twice.items.map((i) => i.path[0])).toEqual(['C', 'C'])
  2895 |       expect(twice.gaps).toEqual(['Dysk T: ma kopię kwarantanny z dysku C:. Odłącz jeden z nich.'])
  2896 |       expect((await agent.service('q.restore', { ids: [alone] })).results).toMatchObject([{ id: alone, code: 'odmowa', error: expect.stringMatching(/C:.*T:/) }])
  2897 |       expect(await agent.service('q.ticket', { ids: [alone] })).toMatchObject({ ok: false, code: 'odmowa' })
  2898 |     } finally {
  2899 |       rmSync(copy, { recursive: true, force: true })
  2900 |     }
  2901 |     expect((await agent.service('q.restore', { ids: [folder, alone] })).results).toEqual([{ id: folder, path: paths[0] }, { id: alone, path: paths[1] }])
  2902 |     expect(snap(dir).slice(1)).toEqual(before.slice(1))
  2903 |     const again = (await agent.service('q.put', { items: items.slice(0, 1).map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
  2904 |     const t = await agent.service('q.ticket', { ids: [again.results[0]!.id] })
  2905 |     expect(await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, LONG)).toMatchObject({ ok: true, exitCode: 0 })
  2906 |     expect(existsSync(plain)).toBe(false)
  2907 |     expect(readdirSync(dir)).toEqual(['plik.txt'])
  2908 |   } finally {
  2909 |     await agent.close()
```