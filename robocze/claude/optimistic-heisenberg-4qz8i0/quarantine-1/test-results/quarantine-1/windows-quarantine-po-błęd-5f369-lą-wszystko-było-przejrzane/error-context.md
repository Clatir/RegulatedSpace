# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> po błędzie dysku w połowie jednej rzeczy następne polecenie najpierw ją kończy, choć przed chwilą wszystko było przejrzane
- Location: tests\windows\quarantine.spec.ts:2856:1

# Error details

```
Error: expect(received).toHaveLength(expected)

Expected length: 1
Received length: 0
Received array:  []
```

# Test source

```ts
  2768 |   return readdirSync(path).flatMap((n) => textsBelow(join(path, n)))
  2769 | }
  2770 | const textsKept = (): string[] => held().flatMap((id) => textsBelow(itemOf(id)))
  2771 | /** Every file is there exactly once, in its place or in the quarantine. */
  2772 | function once(v: Victims, why: string): void {
  2773 |   expect([...textsBelow(v.dir), ...textsKept()].sort(), why).toEqual([...v.texts].sort())
  2774 | }
  2775 | 
  2776 | /** So long before the end the order to kill has to go out: taskkill needs a moment itself. */
  2777 | const KILL_MS = 80
  2778 | /** A random moment of something that takes so long. */
  2779 | const moment = (random: () => number, took: number): number => Math.max(0, Math.floor(random() * took) - KILL_MS)
  2780 | /** So many times it has to be cut off before its end, and so many tries are enough for that. */
  2781 | const CUTS = 50
  2782 | const MOST = 120
  2783 | 
  2784 | test('wiele rzeczy w jednym poleceniu: osobne idą naraz, a to, co od siebie zależy, w swojej kolejności', async () => {
  2785 |   test.setTimeout(10 * 60_000)
  2786 |   const dir = fresh('Naraz')
  2787 |   const single = Array.from({ length: 40 }, (_, i) => file(`${dir}\\p${i}.txt`, `treść ${i}`))
  2788 |   const names = [file(`${dir}\\pierwsza.txt`, 'dwie nazwy'), `${dir}\\druga.txt`]
  2789 |   linkSync(names[0]!, names[1]!)
  2790 |   for (const f of ['d', 'e']) mkdirSync(`${dir}\\${f}`)
  2791 |   const inside = file(`${dir}\\d\\w.txt`, 'z folderu d')
  2792 |   const hidden = file(`${dir}\\e\\w.txt`, 'z folderu e')
  2793 |   file(`${dir}\\d\\zostaje.txt`, 'zostaje')
  2794 |   const order = [...single.slice(0, 15), ...names, inside, `${dir}\\d`, ...single.slice(15), `${dir}\\e`, hidden, single[0]!]
  2795 |   const items = new Map((await measure(...new Set(order))).map((m) => [m.path, exact(m)]))
  2796 |   const results = await putAs(order.map((p) => items.get(p)!))
  2797 |   expect(results.map((r) => r.path)).toEqual(order)
  2798 |   // The file that went first is missing in its folder, the one in a folder that went is not there any more, and nothing goes twice.
  2799 |   expect(results.filter((r) => !r.id)).toMatchObject([{ path: `${dir}\\d`, code: 'zmienione' }, { path: hidden, code: 'brak' }, { path: single[0], code: 'brak' }])
  2800 |   const gone = results.filter((r) => r.id)
  2801 |   expect(gone.filter((r) => r.error)).toEqual([])
  2802 |   expect(held().sort()).toEqual(gone.map((r) => r.id!).sort())
  2803 |   expect((await list()).map((i) => i.path).sort()).toEqual(gone.map((r) => r.path).sort())
  2804 |   const lines = (await journal(100)).slice(0, gone.length)
  2805 |   expect(lines.map((e) => [e.what, e.path, (e.undo as { id: string } | null)?.id]).sort()).toEqual(gone.map((r) => ['przeniesienie', r.path, r.id]).sort())
  2806 | 
  2807 |   // The folder they came from is gone as well: the first one that goes back makes it, the others find it.
  2808 |   rmSync(dir, { recursive: true })
  2809 |   const returning = await restore(...gone.map((r) => r.id!))
  2810 |   expect(returning).toEqual(gone.map((r) => ({ id: r.id, path: r.path })))
  2811 |   for (const [i, f] of single.entries()) expect(readFileSync(f, 'utf8')).toBe(`treść ${i}`)
  2812 |   expect(statSync(names[0]!).ino).toBe(statSync(names[1]!).ino)
  2813 |   expect(readFileSync(hidden, 'utf8')).toBe('z folderu e')
  2814 |   expect(held()).toEqual([])
  2815 | 
  2816 |   // Two of the same place, among many: the first of them gets its name back, as when they go alone.
  2817 |   const twice: string[] = []
  2818 |   for (const text of ['starszy', 'nowszy']) twice.push((await put(file(`${dir}\\ten sam.txt`, text)))[0]!.id!)
  2819 |   const rest = (await put(...single)).map((r) => r.id!)
  2820 |   const both = await restore(...rest.slice(0, 20), ...twice, ...rest.slice(20))
  2821 |   expect(both.filter((r) => r.error)).toEqual([])
  2822 |   expect(both.slice(20, 22).map((r) => r.path)).toEqual([`${dir}\\ten sam.txt`, `${dir}\\ten sam (przywrócone).txt`])
  2823 |   expect(readFileSync(`${dir}\\ten sam.txt`, 'utf8')).toBe('starszy')
  2824 | })
  2825 | 
  2826 | test('wiele rzeczy naraz przy cudzym folderze o nazwie kwarantanny: odsunięty jest tylko on, raz', async () => {
  2827 |   const dir = fresh('Naraz obok obcego')
  2828 |   const paths = Array.from({ length: 40 }, (_, i) => file(`${dir}\\${i}.txt`, String(i)))
  2829 |   const items = (await measure(...paths)).map(exact)
  2830 |   expect(existsSync(HOLD)).toBe(false)
  2831 |   expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  2832 |   const before = strange()
  2833 |   const results = await moved(items)
  2834 |   const aside = strange().filter((n) => !before.includes(n))
  2835 |   expect(aside).toHaveLength(1)
  2836 |   expect(readdirSync(DRIVE + aside[0]!)).toEqual([])
  2837 |   expect(held().sort()).toEqual(results.map((r) => r.id!).sort())
  2838 |   await back(...results.map((r) => r.id!))
  2839 |   rmSync(DRIVE + aside[0]!, { recursive: true })
  2840 | })
  2841 | 
  2842 | test('po przerwanym rs-admin następne przenoszenie najpierw sprząta, choć przed chwilą wszystko było przejrzane', async () => {
  2843 |   const dir = fresh('Po obcym')
  2844 |   const [a] = await put(file(`${dir}\\a.txt`, 'a'))
  2845 |   const t = await ticket(a!.id!)
  2846 |   writeFileSync(POINT, JSON.stringify({ crash: 'purge.journal' }))
  2847 |   expect(purge(t)).toBe(99)
  2848 |   rmSync(POINT)
  2849 |   // The file is gone for good and its entry is not.
  2850 |   expect(held()).toEqual([a!.id])
  2851 |   const [b] = await put(file(`${dir}\\b.txt`, 'b'))
  2852 |   expect(held()).toEqual([b!.id])
  2853 |   await back(b!.id!)
  2854 | })
  2855 | 
  2856 | test('po błędzie dysku w połowie jednej rzeczy następne polecenie najpierw ją kończy, choć przed chwilą wszystko było przejrzane', async () => {
  2857 |   const dir = fresh('Po bledzie')
  2858 |   // This puts everything in order, so for the next minute there would be no reason to do it again.
  2859 |   await back((await put(file(`${dir}\\zerowy.txt`, '0')))[0]!.id!)
  2860 |   const items = (await measure(file(`${dir}\\a.txt`, 'a'))).map(exact)
  2861 |   writeFileSync(POINT, JSON.stringify({ fail: 'put.moved', passes: 0 }))
  2862 |   const [a] = await putAs(items)
  2863 |   rmSync(POINT)
  2864 |   expect(a!.error).toMatch(/odczyt przerwany przez test/)
  2865 |   expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  2866 |   const [b] = await put(file(`${dir}\\b.txt`, 'b'))
  2867 |   const lines = (await journal(50)).filter((e) => e.path?.startsWith(dir) && e.what === 'przeniesienie').map((e) => e.path)
> 2868 |   expect(lines.filter((p) => p === `${dir}\\a.txt`)).toHaveLength(1)
       |                                                      ^ Error: expect(received).toHaveLength(expected)
  2869 |   const kept = await list()
  2870 |   expect(kept.map((i) => i.path).sort()).toEqual([`${dir}\\a.txt`, `${dir}\\b.txt`])
  2871 |   await back(...kept.map((i) => i.id))
  2872 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  2873 |   expect(kept.map((i) => i.id)).toContain(b!.id)
  2874 | })
  2875 | 
  2876 | test('zmyślona bardzo długa ścieżka: odmowa od razu, a usługa nie bierze na nią pamięci', async () => {
  2877 |   const dir = fresh('Dluga')
  2878 |   // With the number of a true file: that is all the service looks at before it checks the path itself.
  2879 |   const [m] = await measure(file(`${dir}\\a.txt`, 'a'))
  2880 |   const peak = (): number => Number(ps(`(Get-Process -Id ${service(TEST).pid}).PeakWorkingSet64`))
  2881 |   const before = peak()
  2882 |   // Every folder above it, one after another, would be a gigabyte of text.
  2883 |   const [r] = await putAs([{ ...exact(m!), path: `T:${'\\a'.repeat(20_000)}` }])
  2884 |   expect(r).toMatchObject({ code: 'odmowa', error: 'Ścieżka jest za długa.' })
  2885 |   expect(peak() - before).toBeLessThan(200 * 1024 * 1024)
  2886 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  2887 | })
  2888 | 
  2889 | test('usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz', async () => {
  2890 |   test.setTimeout(20 * 60_000)
  2891 |   let points = 0
  2892 |   for (const what of ['q.put', 'q.restore'] as const) {
  2893 |     for (let n = 1; ; n++) {
  2894 |       const v = victims('Punkty', 1, 3, `${what}${n}`)
  2895 |       const items = (await measure(...v.paths)).map(exact)
  2896 |       const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
  2897 |       if (what === 'q.restore') rmSync(v.dir, { recursive: true })
  2898 |       writeFileSync(POINT, JSON.stringify({ crash: n }))
  2899 |       const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
  2900 |       once(v, `${what}, punkt ${n}, zaraz po przerwaniu`)
  2901 |       await ready()
  2902 |       const kept = await list()
  2903 |       once(v, `${what}, punkt ${n}, po uruchomieniu`)
  2904 |       // Whatever is not in its place is on the list, with a description, and the journal knows it.
  2905 |       expect(kept.map((i) => i.path), `${what} ${n}`).toEqual(existsSync(v.paths[0]!) ? [] : v.paths)
  2906 |       expect(held(), `${what} ${n}`).toEqual(kept.map((i) => i.id))
  2907 |       const last = (await journal(5)).filter((e) => e.path === v.paths[0])
  2908 |       if (kept.length) expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przeniesienie', undo: { id: kept[0]!.id } })
  2909 |       else if (what === 'q.restore') expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przywrocenie' })
  2910 |       if (kept.length) expect((await restore(kept[0]!.id)).map((x) => x.path)).toEqual(v.paths)
  2911 |       expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  2912 |       if (r) break
  2913 |       points++
  2914 |     }
  2915 |   }
  2916 |   say(`przerwania w punktach: ${points}`)
  2917 |   expect(points).toBeGreaterThanOrEqual(12)
  2918 | })
  2919 | 
  2920 | test('rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć', async () => {
  2921 |   test.setTimeout(20 * 60_000)
  2922 |   let points = 0
  2923 |   for (let n = 1; ; n++) {
  2924 |     const v = victims('Punkty', 2, 3, `purge${n}`)
  2925 |     const beside = victims('Obok', 3, 2, `obok${n}`)
  2926 |     const moved = await put(...v.paths, ...beside.paths)
  2927 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  2928 |     const t = await ticket(...ids)
  2929 |     writeFileSync(POINT, JSON.stringify({ crash: n }))
  2930 |     const code = purge(t)
  2931 |     rmSync(POINT)
  2932 |     const kept = await list()
  2933 |     const texts = textsKept()
  2934 |     // Nothing twice, nothing foreign, and everything that was not in the ticket.
  2935 |     expect(new Set(texts).size, `punkt ${n}`).toBe(texts.length)
  2936 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  2937 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  2938 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  2939 |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  2940 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  2941 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  2942 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  2943 |     const rest = await list()
  2944 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  2945 |     await back(...rest.map((i) => i.id))
  2946 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  2947 |     if (code === 0) break
  2948 |     points++
  2949 |   }
  2950 |   say(`przerwania usuwania w punktach: ${points}`)
  2951 |   expect(points).toBeGreaterThanOrEqual(10)
  2952 | })
  2953 | 
  2954 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  2955 |   test.setTimeout(30 * 60_000)
  2956 |   const random = chance(SEED)
  2957 |   let cut = 0
  2958 |   let half = 0
  2959 |   let tries = 0
  2960 |   const took = { 'q.put': 0, 'q.restore': 0 }
  2961 |   for (let n = 0; cut < CUTS && n < MOST; n++) {
  2962 |     const what = n % 2 ? 'q.restore' : 'q.put'
  2963 |     const v = victims('Losowe', 40, 3, `los${n}`)
  2964 |     const items = (await measure(...v.paths)).map(exact)
  2965 |     const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
  2966 |     const { pid } = await good('hello')
  2967 |     const from = Date.now()
  2968 |     const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
```