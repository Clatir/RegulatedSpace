# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> liczenie przed usunięciem nie bierze tylu wątków, co czekanie na zapis
- Location: tests\windows\quarantine.spec.ts:3753:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "32"
Received: "8"
```

# Test source

```ts
  3660 |     })
  3661 |     expect(journalLines().filter((l) => l.item === id).map((l) => l.what)).toContain('przywrocenie')
  3662 |     diskpart([`select vdisk file=${image}`, 'attach vdisk', 'select partition 1', 'assign letter=V'])
  3663 |     expect({ there: existsSync(path), held: existsSync(`V:\\$RegulatedSpace.Quarantine Test\\${id}\\item`) }).toEqual({ there: true, held: false })
  3664 |   } finally {
  3665 |     detach(image)
  3666 |   }
  3667 | })
  3668 | 
  3669 | test('dysk, który nie potwierdza zapisu, zostawia wpis o usunięciu na później: raz na dysk, a nie na rzecz', async () => {
  3670 |   const [one, two, other] = [await sized('Pierwsza', 3), await sized('Druga', 2), (await put(file('T:\\obok.txt')))[0]!]
  3671 |   const gone = (): number[] => [one.id, two.id].map((id) => told(id).filter((l) => l.what === 'usuniecie').length)
  3672 |   // One refusal is enough for both things: nobody asks this disk again for the second one.
  3673 |   writeFileSync(POINT, JSON.stringify({ fail: 'journal.settle', passes: 0, times: 1 }))
  3674 |   const t = await ticket(one.id, two.id)
  3675 |   try {
  3676 |     expect(purge(t)).toBe(0)
  3677 |     expect(gone()).toEqual([0, 0])
  3678 |     // The service asks once as well.
  3679 |     await back(other.id!)
  3680 |     expect(gone()).toEqual([0, 0])
  3681 |   } finally { await pointless() }
  3682 |   expect(gone()).toEqual([1, 1])
  3683 |   expect(held()).not.toEqual(expect.arrayContaining([one.id]))
  3684 |   expect(await purging(t)).toMatchObject({ state: 'koniec', gone: 2 })
  3685 |   adds([one.id, two.id])
  3686 | })
  3687 | 
  3688 | test('zanik prądu zaraz po wpisie o trwałym usunięciu: na innym dysku niż dziennik jest tak, jak mówi wpis', async () => {
  3689 |   test.setTimeout(6 * 60_000)
  3690 |   const image = 'D:\\rs-usuniecie-obraz.vhd', disk = 'D:\\rs-usuniecie.vhd', quarantine = 'V:\\$RegulatedSpace.Quarantine Test'
  3691 |   /** The disk as the cut of power would leave it at this moment of the work. */
  3692 |   const cutAt = async (point: string, work: () => Promise<unknown>): Promise<void> => {
  3693 |     const number = ps('(Get-Partition -DriveLetter V).DiskNumber')
  3694 |     await sleep(3000)
  3695 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 8000 }))
  3696 |     rmSync(`${POINT}.here`, { force: true })
  3697 |     const end = work()
  3698 |     while (!existsSync(`${POINT}.here`)) await sleep(5)
  3699 |     const r = run(exe('helper-test', 'rs-service'), ['selftest-image', `\\\\.\\PhysicalDrive${number}`, image])
  3700 |     expect(r.code, r.out).toBe(0)
  3701 |     await end
  3702 |     rmSync(POINT)
  3703 |     rmSync(`${POINT}.here`)
  3704 |   }
  3705 |   for (const how of ['całe', 'część', 'po zabiciu']) {
  3706 |     let id = '', said: ReturnType<typeof told> = []
  3707 |     detach(image)
  3708 |     try {
  3709 |       diskpart([`create vdisk file=${image} maximum=80 type=fixed`])
  3710 |       await smallDisk(disk, 'V', true, async () => {
  3711 |         mkdirSync('V:\\Folder')
  3712 |         for (let i = 0; i < 40; i++) file(`V:\\Folder\\${i}`, 9000)
  3713 |         const [thing, other] = await put('V:\\Folder', file('V:\\obok.txt'))
  3714 |         id = thing!.id!
  3715 |         if (how === 'po zabiciu') {
  3716 |           // The line comes from the service, which finds the entry without its thing.
  3717 |           const t = await ticket(id)
  3718 |           await cutAt('reconcile.journal', async () => {
  3719 |             const pause = readFileSync(POINT, 'utf8')
  3720 |             writeFileSync(POINT, JSON.stringify({ crash: 'purge.gone' }))
  3721 |             expect(purge(t)).toBe(99)
  3722 |             writeFileSync(POINT, pause)
  3723 |             await back(other!.id!)
  3724 |           })
  3725 |         } else {
  3726 |           const t = await ticket(id)
  3727 |           const hold = how === 'część' ? spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${quarantine}\\${id}\\item\\7', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] }) : null
  3728 |           if (hold) await new Promise((go) => hold.stdout!.once('data', go))
  3729 |           try { await cutAt('purge.journal', async () => expect(await purgeBeside(t)).toBe(hold ? 51 : 0)) } finally {
  3730 |             hold?.kill()
  3731 |             if (hold) await new Promise((go) => hold.once('exit', go))
  3732 |           }
  3733 |         }
  3734 |         said = told(id).filter((l) => l.what === 'usuniecie')
  3735 |       })
  3736 |       expect(said, how).toMatchObject([{ ok: how !== 'część', files: how === 'część' ? 39 : 40 }])
  3737 |       diskpart([`select vdisk file=${image}`, 'attach vdisk', 'select partition 1', 'assign letter=V'])
  3738 |       const item = `${quarantine}\\${id}\\item`
  3739 |       expect(existsSync(item) ? readdirSync(item) : [], how).toEqual(how === 'część' ? ['7'] : [])
  3740 |     } finally {
  3741 |       detach(image)
  3742 |     }
  3743 |   }
  3744 | })
  3745 | 
  3746 | test('wątki, które czekają na swoją kolej przy zapisie, śpią, a nie zajmują procesora', () => {
  3747 |   const r = run(exe('helper-test', 'rs-service'), ['selftest-lock'])
  3748 |   // In hundredths of one processor: 0 to 3 here, and with a plain `lock` 24 to 50.
  3749 |   expect(r.code, r.out).toBeGreaterThanOrEqual(0)
  3750 |   expect(r.code, r.out).toBeLessThan(12)
  3751 | })
  3752 | 
  3753 | test('liczenie przed usunięciem nie bierze tylu wątków, co czekanie na zapis', async () => {
  3754 |   const dir = fresh('Watki')
  3755 |   const paths = Array.from({ length: 12 }, (_, i) => file(`${dir}\\${i}.txt`, 100))
  3756 |   const said = (): string[] => readFileSync(`${TEST.data}\\log\\service.log`, 'utf8').split('\n').flatMap((l) => /naraz: (\d+)/.exec(l)?.[1] ?? [])
  3757 |   await measure(...paths)
  3758 |   expect(said().at(-1)).toBe('8')
  3759 |   await back(...(await put(...paths)).map((r) => r.id!))
> 3760 |   expect(said().at(-1)).toBe('32')
       |                         ^ Error: expect(received).toBe(expected) // Object.is equality
  3761 | })
  3762 | 
  3763 | test('usługa przerwana w środku wielu rzeczy: w połowie jest najwyżej osiem, każda cała', async () => {
  3764 |   const most = 8
  3765 |   for (const [what, n] of [['q.put', 200], ['q.put', 330], ['q.restore', 150], ['q.restore', 260]] as const) {
  3766 |     const v = victims('Wiele w polowie', 80, 1, `${what}${n}`)
  3767 |     const items = (await measure(...v.paths)).map(exact)
  3768 |     const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
  3769 |     writeFileSync(POINT, JSON.stringify({ crash: n }))
  3770 |     await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
  3771 |     const inside = held().filter((id) => existsSync(`${HOLD}\\${id}\\item`))
  3772 |     const there = v.paths.filter((p) => existsSync(p))
  3773 |     expect(inside.length + there.length, `${what} ${n}`).toBe(v.paths.length)
  3774 |     expect(inside.length, `${what} ${n}: przerwane w środku`).toBeGreaterThan(0)
  3775 |     expect(there.length, `${what} ${n}: przerwane w środku`).toBeGreaterThan(0)
  3776 |     const told = journalLines().filter((l) => l.what === 'przywrocenie').map((l) => l.item)
  3777 |     const half = what === 'q.put'
  3778 |       ? inside.filter((id) => !/"stamp"/.test(readFileSync(`${TEST.data}\\seals\\${id}.json`, 'utf8')))
  3779 |       : held().filter((id) => !inside.includes(id) && !told.includes(id))
  3780 |     say(`${what}, punkt ${n}: w kwarantannie ${inside.length}, na miejscu ${there.length}, w połowie ${half.length}`)
  3781 |     expect(half.length, `${what} ${n}`).toBeLessThanOrEqual(most)
  3782 |     await ready()
  3783 |     const kept = await list()
  3784 |     expect([...kept.map((i) => i.path), ...v.paths.filter((p) => existsSync(p))].sort(), `${what} ${n}`).toEqual([...v.paths].sort())
  3785 |     await back(...kept.map((i) => i.id))
  3786 |     expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  3787 |   }
  3788 | })
  3789 | 
  3790 | test('usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz', async () => {
  3791 |   test.setTimeout(20 * 60_000)
  3792 |   let points = 0
  3793 |   for (const what of ['q.put', 'q.restore'] as const) {
  3794 |     for (let n = 1; ; n++) {
  3795 |       const v = victims('Punkty', 1, 3, `${what}${n}`)
  3796 |       const items = (await measure(...v.paths)).map(exact)
  3797 |       const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
  3798 |       if (what === 'q.restore') rmSync(v.dir, { recursive: true })
  3799 |       writeFileSync(POINT, JSON.stringify({ crash: n }))
  3800 |       const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
  3801 |       once(v, `${what}, punkt ${n}, zaraz po przerwaniu`)
  3802 |       await ready()
  3803 |       const kept = await list()
  3804 |       once(v, `${what}, punkt ${n}, po uruchomieniu`)
  3805 |       // Whatever is not in its place is on the list, with a description, and the journal knows it.
  3806 |       expect(kept.map((i) => i.path), `${what} ${n}`).toEqual(existsSync(v.paths[0]!) ? [] : v.paths)
  3807 |       expect(held(), `${what} ${n}`).toEqual(kept.map((i) => i.id))
  3808 |       const last = (await journal(5)).filter((e) => e.path === v.paths[0])
  3809 |       if (kept.length) expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przeniesienie', undo: { id: kept[0]!.id } })
  3810 |       else if (what === 'q.restore') expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przywrocenie' })
  3811 |       if (kept.length) expect((await restore(kept[0]!.id)).map((x) => x.path)).toEqual(v.paths)
  3812 |       expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  3813 |       if (r) break
  3814 |       points++
  3815 |     }
  3816 |   }
  3817 |   say(`przerwania w punktach: ${points}`)
  3818 |   expect(points).toBeGreaterThanOrEqual(12)
  3819 | })
  3820 | 
  3821 | test('rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć', async () => {
  3822 |   test.setTimeout(20 * 60_000)
  3823 |   let points = 0
  3824 |   for (let n = 1; ; n++) {
  3825 |     const v = victims('Punkty', 2, 3, `purge${n}`)
  3826 |     const beside = victims('Obok', 3, 2, `obok${n}`)
  3827 |     const moved = await put(...v.paths, ...beside.paths)
  3828 |     const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
  3829 |     const t = await ticket(...ids)
  3830 |     writeFileSync(POINT, JSON.stringify({ crash: n }))
  3831 |     const code = purge(t)
  3832 |     rmSync(POINT)
  3833 |     const kept = await list()
  3834 |     const texts = textsKept()
  3835 |     // Nothing twice, nothing foreign, and everything that was not in the ticket.
  3836 |     expect(new Set(texts).size, `punkt ${n}`).toBe(texts.length)
  3837 |     for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
  3838 |     for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
  3839 |     const left = ids.filter((id) => kept.some((i) => i.id === id))
  3840 |     expect(held().length, `punkt ${n}`).toBe(kept.length)
  3841 |     const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
  3842 |     expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
  3843 |     if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
  3844 |     const rest = await list()
  3845 |     adds(ids, `punkt ${n}`)
  3846 |     expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
  3847 |     await back(...rest.map((i) => i.id))
  3848 |     expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
  3849 |     if (code === 0) break
  3850 |     points++
  3851 |   }
  3852 |   say(`przerwania usuwania w punktach: ${points}`)
  3853 |   expect(points).toBeGreaterThanOrEqual(10)
  3854 | })
  3855 | 
  3856 | test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  3857 |   test.setTimeout(30 * 60_000)
  3858 |   const random = chance(SEED)
  3859 |   let cut = 0
  3860 |   let half = 0
```