# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> odpowiedź o tysiącach rzeczy, które nie mogą zniknąć, mieści się w jednej linii protokołu i nazywa każdą
- Location: tests\windows\quarantine.spec.ts:2777:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 256
+ Received  +   0

@@ -221,26 +221,10 @@
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeedb",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeedc",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeedd",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeede",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeedf",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee0",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee1",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee2",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee3",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee4",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee5",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee6",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee7",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee8",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee9",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeea",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeec",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeed",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeef",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef0",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef1",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef2",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef3",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef4",
@@ -3597,250 +3581,10 @@
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee0b",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee0c",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee0d",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee0e",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee0f",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee10",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee11",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee12",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee13",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee14",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee15",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee16",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee17",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee18",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee19",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee1a",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee1b",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee1c",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee1d",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee1e",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee1f",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee20",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee21",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee22",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee23",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee24",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee25",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee26",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee27",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee28",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee29",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee2a",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee2b",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee2c",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee2d",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee2e",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee2f",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee30",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee31",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee32",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee33",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee34",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee35",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee36",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee37",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee38",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee39",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee3a",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee3b",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee3c",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee3d",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee3e",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee3f",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee40",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee41",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee42",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee43",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee44",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee45",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee46",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee47",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee48",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee49",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee4a",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee4b",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee4c",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee4d",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee4e",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee4f",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee50",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee51",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee52",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee53",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee54",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee55",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee56",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee57",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee58",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee59",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee5a",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee5b",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee5c",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee5d",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee5e",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee5f",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee60",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee61",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee62",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee63",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee64",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee65",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee66",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee67",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee68",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee69",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee6a",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee6b",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee6c",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee6d",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee6e",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee6f",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee70",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee71",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee72",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee73",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee74",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee75",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee76",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee77",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee78",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee79",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee7a",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee7b",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee7c",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee7d",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee7e",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee7f",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee80",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee81",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee82",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee83",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee84",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee85",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee86",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee87",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee88",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee89",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee8a",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee8b",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee8c",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee8d",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee8e",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee8f",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee90",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee91",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee92",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee93",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee94",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee95",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee96",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee97",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee98",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee99",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee9a",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee9b",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee9c",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee9d",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee9e",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeee9f",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeea0",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeea1",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeea2",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeea3",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeea4",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeea5",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeea6",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeea7",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeea8",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeea9",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeaa",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeab",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeac",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeead",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeae",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeaf",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb0",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb1",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb2",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb3",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb4",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb5",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb6",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb7",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb8",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb9",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeba",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeebb",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeebc",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeebd",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeebe",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeebf",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeec0",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeec1",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeec2",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeec3",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeec4",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeec5",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeec6",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeec7",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeec8",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeec9",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeca",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeecb",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeecc",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeecd",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeece",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeecf",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeed0",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeed1",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeed2",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeed3",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeed4",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeed5",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeed6",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeed7",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeed8",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeed9",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeda",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeedb",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeedc",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeedd",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeede",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeedf",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee0",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee1",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee2",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee3",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee4",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee5",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee6",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee7",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee8",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee9",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeea",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeb",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeec",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeed",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeef",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef0",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef1",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef2",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef3",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef4",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef5",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef6",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef7",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef8",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeef9",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeefa",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeefb",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeefc",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeefd",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeefe",
-   "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeff",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeef00",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeef01",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeef02",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeef03",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeef04",
```

# Test source

```ts
  2682 |   const end = await purging(t)
  2683 |   expect(end).toMatchObject({ state: 'koniec', gone: 2, files: 2, left: [{ id: late!.id, path: `${dir}\\późny`, error: 'przybyło tu plików, których nie było przy przeniesieniu' }] })
  2684 |   expect(end.bytes).toBeGreaterThanOrEqual(18_000)
  2685 |   expect(held().sort()).toEqual([bad!.id!, late!.id!].sort())
  2686 |   expect(readdirSync(itemOf(late!.id!)).sort()).toEqual(['a', 'nowy'])
  2687 |   rmSync(`${itemOf(bad!.id!)}\\dodany`)
  2688 |   rmSync(`${itemOf(late!.id!)}\\nowy`)
  2689 |   expect(purge(await ticket(bad!.id!, late!.id!))).toBe(0)
  2690 |   expect(await list()).toEqual([])
  2691 | })
  2692 | 
  2693 | test('puste foldery usuwają się tak samo jak pełne, także jeden w drugim', async () => {
  2694 |   const dir = fresh('Puste')
  2695 |   mkdirSync(`${dir}\\pusty`)
  2696 |   mkdirSync(`${dir}\\pełen pustych\\a\\b`, { recursive: true })
  2697 |   mkdirSync(`${dir}\\pełen pustych\\c`)
  2698 |   const [one, many] = await put(`${dir}\\pusty`, `${dir}\\pełen pustych`)
  2699 |   // A removal that waits for a file that is not there would wait for ever.
  2700 |   const from = Date.now()
  2701 |   expect(purge(await ticket(one!.id!))).toBe(0)
  2702 |   expect(purge(await ticket(many!.id!))).toBe(0)
  2703 |   expect(Date.now() - from).toBeLessThan(20_000)
  2704 |   expect(await list()).toEqual([])
  2705 |   expect(held()).toEqual([])
  2706 | })
  2707 | 
  2708 | test('usuwanie mówi, ile już zniknęło, i daje się przerwać: reszta leży dalej i da się dokończyć', async () => {
  2709 |   const dir = fresh('Postęp')
  2710 |   const big = `${dir}\\Duży`
  2711 |   mkdirSync(big)
  2712 |   for (let i = 0; i < 3000; i++) file(`${big}\\${i}`, 10)
  2713 |   const [a, b] = await put(big, file(`${dir}\\mały.txt`))
  2714 |   // The big one goes first; rs-admin stands before the small one.
  2715 |   const t = await ticket(a!.id!, b!.id!)
  2716 |   writeFileSync(POINT, JSON.stringify({ pause: 'purge.journal', ms: 4000 }))
  2717 |   const end = purgeBeside(t)
  2718 |   await waitFor(`${POINT}.here`)
  2719 |   await sleep(700)
  2720 |   expect(await purging(t)).toMatchObject({ state: 'usuwanie', ofThings: 2, files: 3000, ofFiles: 3001 })
  2721 |   // Another number is not this one.
  2722 |   expect(await purging({ ticketId: 'b'.repeat(32) })).toMatchObject({ state: 'zgoda', files: 0 })
  2723 |   expect(await good('q.purgeStop', { ticketId: t.ticketId })).toMatchObject({ stopping: true })
  2724 |   expect(await end).toBe(54)
  2725 |   rmSync(POINT)
  2726 |   rmSync(`${POINT}.here`)
  2727 |   expect(await purging(t)).toMatchObject({ state: 'koniec', gone: 1, files: 3000, left: [{ id: b!.id, path: `${dir}\\mały.txt`, error: 'usuwanie zostało przerwane' }] })
  2728 |   expect(existsSync(`${TEST.data}\\tickets\\${t.ticketId}.progress`)).toBe(false)
  2729 |   expect(existsSync(`${TEST.data}\\tickets\\${t.ticketId}.stop`)).toBe(false)
  2730 |   // What nobody has begun has no mark of a removal, so it comes back like anything else.
  2731 |   const [left] = await list()
  2732 |   expect(left).toMatchObject({ id: b!.id })
  2733 |   expect(left!.partial).toBeUndefined()
  2734 |   await back(b!.id!)
  2735 | })
  2736 | 
  2737 | test('przerwany w środku folder leży dalej w części, której nie zdążył usunąć', async () => {
  2738 |   const dir = fresh('Połowa')
  2739 |   const big = `${dir}\\Duży`
  2740 |   mkdirSync(big)
  2741 |   for (let i = 0; i < 6000; i++) file(`${big}\\${i}`, 10)
  2742 |   const [a] = await put(big)
  2743 |   const t = await ticket(a!.id!)
  2744 |   writeFileSync(POINT, JSON.stringify({ pause: 'purge.marked', ms: 2500 }))
  2745 |   const end = purgeBeside(t)
  2746 |   await waitFor(`${POINT}.here`)
  2747 |   expect(await good('q.purgeStop', { ticketId: t.ticketId })).toMatchObject({ stopping: true })
  2748 |   expect(await end).toBe(54)
  2749 |   rmSync(POINT)
  2750 |   rmSync(`${POINT}.here`)
  2751 |   expect(readdirSync(itemOf(a!.id!))).toHaveLength(6000)
  2752 |   expect(await list()).toMatchObject([{ id: a!.id, files: 6000, partial: true }])
  2753 |   expect(purge(await ticket(a!.id!))).toBe(0)
  2754 |   expect(await list()).toEqual([])
  2755 | })
  2756 | 
  2757 | test('„Przerwij” przy ostatnim pliku folderu: folder zniknął cały, więc nic nie zostało', async () => {
  2758 |   const dir = fresh('Ostatni')
  2759 |   const big = `${dir}\\Duży`
  2760 |   mkdirSync(big)
  2761 |   for (let i = 0; i < 2200; i++) file(`${big}\\${i}`, 10)
  2762 |   const [a] = await put(big)
  2763 |   const t = await ticket(a!.id!)
  2764 |   // The last file is gone and its folder is still open: the other threads have nothing to take and wait for the end.
  2765 |   writeFileSync(POINT, JSON.stringify({ pause: 'purge.deleted', after: 2199, ms: 3000 }))
  2766 |   const end = purgeBeside(t)
  2767 |   await waitFor(`${POINT}.here`)
  2768 |   expect(await good('q.purgeStop', { ticketId: t.ticketId })).toMatchObject({ stopping: true })
  2769 |   expect(await end).toBe(0)
  2770 |   rmSync(POINT)
  2771 |   rmSync(`${POINT}.here`)
  2772 |   expect(await purging(t)).toMatchObject({ state: 'koniec', gone: 1, files: 2200, left: [] })
  2773 |   expect(await list()).toEqual([])
  2774 |   expect((await journal(1))[0]).toMatchObject({ what: 'usuniecie', path: big, ok: true })
  2775 | })
  2776 | 
  2777 | test('odpowiedź o tysiącach rzeczy, które nie mogą zniknąć, mieści się w jednej linii protokołu i nazywa każdą', async () => {
  2778 |   const ids = Array.from({ length: 20_000 }, (_, i) => i.toString(16).padStart(32, 'e'))
  2779 |   const r = await good('q.ticket', { ids, more: true })
  2780 |   expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThan(1000 * 1024)
  2781 |   const left = r.left as { id: string; error?: string }[]
> 2782 |   expect(left.map((l) => l.id)).toEqual(ids)
       |                                 ^ Error: expect(received).toEqual(expected) // deep equality
  2783 |   expect(left[0]).toMatchObject({ code: 'brak', error: 'Nie ma tej rzeczy w kwarantannie.' })
  2784 | })
  2785 | 
  2786 | test('jedna zgoda na rzeczy podane w częściach: suma jest wspólna, a cudzy albo stary szkic nic nie znaczy', async () => {
  2787 |   const dir = fresh('Części')
  2788 |   const paths = Array.from({ length: 30 }, (_, i) => file(`${dir}\\plik ${i}`, 9000))
  2789 |   const ids = (await put(...paths)).map((r) => r.id!)
  2790 |   const first = await good('q.ticket', { ids: ids.slice(0, 12), more: true })
  2791 |   expect(first).toMatchObject({ files: 12, left: [] })
  2792 |   expect(first.ticketId).toBeUndefined()
  2793 |   // The same thing twice counts once.
  2794 |   const second = await good('q.ticket', { ids: ids.slice(10, 20), more: true, draft: first.draft })
  2795 |   expect(second).toMatchObject({ files: 20, draft: first.draft })
  2796 |   const whole = (await good('q.ticket', { ids: ids.slice(20), draft: first.draft })) as unknown as TicketLine
  2797 |   expect(whole).toMatchObject({ files: 30, paths })
  2798 |   for (const draft of [first.draft, 'c'.repeat(32)]) expect(await pipe.ask('q.ticket', { ids: ids.slice(0, 1), draft })).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringMatching(/od nowa/) })
  2799 |   expect(purge(whole)).toBe(0)
  2800 |   expect(await purging(whole)).toMatchObject({ state: 'koniec', gone: 30, left: [] })
  2801 |   expect(await list()).toEqual([])
  2802 | })
  2803 | 
  2804 | test('długa operacja na kwarantannie nie zatrzymuje reszty rozmowy z usługą', async () => {
  2805 |   const dir = fresh('Obok siebie')
  2806 |   const what = file(`${dir}\\plik.txt`)
  2807 |   const items = (await measure(what)).map(exact)
  2808 |   const agent = Agent.open('helper-test')
  2809 |   try {
  2810 |     writeFileSync(POINT, JSON.stringify({ pause: 'put.checked', ms: 6000 }))
  2811 |     let done = false
  2812 |     const move = agent.service('q.put', { items, reason: 'Test', keep: [] }).then((r) => {
  2813 |       done = true
  2814 |       return r
  2815 |     })
  2816 |     await waitFor(`${POINT}.here`)
  2817 |     expect(await agent.service('hello')).toMatchObject({ ok: true })
  2818 |     expect(await agent.service('q.purging', { ticketId: 'd'.repeat(32) })).toMatchObject({ ok: true, state: 'zgoda' })
  2819 |     expect(done).toBe(false)
  2820 |     const results = (await move).results as PutResult[]
  2821 |     expect(results).toMatchObject([{ path: what, id: expect.any(String) }])
  2822 |     rmSync(POINT)
  2823 |     rmSync(`${POINT}.here`)
  2824 |     await back(results[0]!.id!)
  2825 |   } finally {
  2826 |     await agent.close()
  2827 |   }
  2828 | })
  2829 | 
  2830 | // ------------------------------------------------------------------ the whole list, and what is missing from it
  2831 | 
  2832 | test('lista dłuższa niż strona: stała kolejność, a zmiana między stronami zmienia znacznik listy', async () => {
  2833 |   const dir = fresh('Strony')
  2834 |   const paths = Array.from({ length: 450 }, (_, i) => file(`${dir}\\plik ${i}`, `${i}`))
  2835 |   const measured: Measured[] = []
  2836 |   for (let i = 0; i < paths.length; i += 200) measured.push(...(await measure(...paths.slice(i, i + 200))))
  2837 |   const from = Date.now()
  2838 |   // A long reason, so that a page is short.
  2839 |   const moved = (await good('q.put', { items: measured.map(wish), reason: 'x'.repeat(1000), keep: [] })).results as PutResult[]
  2840 |   expect(moved.filter((r) => !r.id)).toEqual([])
  2841 |   const between = Date.now()
  2842 |   const pages: Page[] = []
  2843 |   for (let got = 0; got < paths.length; got += pages.at(-1)!.items.length) {
  2844 |     pages.push(await page(got))
  2845 |     expect(pages.at(-1)!.items.length).toBeGreaterThan(0)
  2846 |   }
  2847 |   expect(pages.length).toBeGreaterThan(1)
  2848 |   say(`${paths.length} plików: przeniesienie ${between - from} ms, lista na ${pages.length} stronach ${Date.now() - between} ms`)
  2849 |   for (const p of pages) expect(p).toMatchObject({ total: paths.length, version: pages[0]!.version, gaps: [] })
  2850 |   const all = pages.flatMap((p) => p.items)
  2851 |   expect(all.map((i) => i.path).sort()).toEqual([...paths].sort())
  2852 |   expect(all).toEqual([...all].sort((a, b) => b.movedAt - a.movedAt || (a.id < b.id ? -1 : 1)))
  2853 |   expect(await page(paths.length)).toMatchObject({ items: [], total: paths.length, version: pages[0]!.version })
  2854 | 
  2855 |   // One went and one came: the same number of things, and the second page would leave one out.
  2856 |   await back(all[0]!.id)
  2857 |   await put(file(`${dir}\\nowy`, 'nowy'))
  2858 |   const after = await page(pages[0]!.items.length)
  2859 |   expect(after.total).toBe(paths.length)
  2860 |   expect(after.version).not.toBe(pages[0]!.version)
  2861 |   expect(await pipe.ask('q.list', { offset: -1 })).toMatchObject({ ok: false, code: 'argument' })
  2862 |   for (let i = 0; i < 10; i++) {
  2863 |     const { items } = await page()
  2864 |     if (!items.length) break
  2865 |     expect((await restore(...items.map((x) => x.id))).filter((x) => x.error)).toEqual([])
  2866 |   }
  2867 |   expect((await page()).total).toBe(0)
  2868 | })
  2869 | 
  2870 | test('czego nie da się odczytać, o tym lista mówi, a zmienione uprawnienia folderu kwarantanny wracają', async () => {
  2871 |   const dir = fresh('Braki')
  2872 |   const [whole, noText, opened] = await put(file(`${dir}\\cały`, 'cały'), file(`${dir}\\bez opisu`, 'bez opisu'), file(`${dir}\\otwarty`, 'otwarty'))
  2873 |   expect((await page()).gaps).toEqual([])
  2874 |   // Taken over by somebody: rights alone come back, but not what has another owner.
  2875 |   const change = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${path}' /setowner '*${owner.sid}' | Out-Null`)
  2876 |   const rights = sddl(HOLD)
  2877 |   change(HOLD)
  2878 |   expect(sddl(HOLD)).not.toBe(rights)
  2879 |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  2880 |   expect(sddl(HOLD)).toBe(rights)
  2881 | 
  2882 |   const meta = `${HOLD}\\${noText!.id}\\meta.json`
```