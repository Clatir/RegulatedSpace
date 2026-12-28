# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików
- Location: tests\windows\quarantine.spec.ts:722:1

# Error details

```
Error: ENOENT: no such file or directory, open 'T:\Podmiany\a\plik.txt'
```

# Test source

```ts
  651 | test('znacznik nie zmienia się sam: Windows zapisuje daty folderów w tablicy plików dopiero po chwili', async () => {
  652 |   const dir = fresh('Znacznik sam')
  653 |   const paths = Array.from({ length: 100 }, (_, i) => `${dir}\\f${i}`)
  654 |   for (const p of paths) {
  655 |     mkdirSync(`${p}\\w`, { recursive: true })
  656 |     for (const n of ['p0', 'w\\p1', 'p2']) writeFileSync(`${p}\\${n}`, n)
  657 |   }
  658 |   const first = (await measure(...paths)).map((m) => m.stamp)
  659 |   for (const ms of [0, 500, 6000]) {
  660 |     await sleep(ms)
  661 |     expect((await measure(...paths)).filter((m, i) => m.stamp !== first[i]).map((m) => m.path), `po ${ms} ms`).toEqual([])
  662 |   }
  663 |   // Something was there and is gone: the folder itself says so.
  664 |   writeFileSync(`${paths[0]}\\w\\nowy`, 'x')
  665 |   rmSync(`${paths[0]}\\w\\nowy`)
  666 |   expect((await measure(paths[0]!))[0]!.stamp).not.toBe(first[0])
  667 | })
  668 | 
  669 | test('zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią', async () => {
  670 |   const dir = fresh('Ostatnia chwila')
  671 |   const folder = `${dir}\\Folder`
  672 |   mkdirSync(folder)
  673 |   const inside = file(`${folder}\\plik.txt`, 'treść 0')
  674 |   const paused = async (point: string, work: () => void): Promise<PutResult> => {
  675 |     const [m] = await measure(folder)
  676 |     writeFileSync(POINT, JSON.stringify({ pause: point, ms: 3000 }))
  677 |     const answer = putAs([exact(m!)])
  678 |     answer.catch(() => null)
  679 |     await waitFor(`${POINT}.here`)
  680 |     work()
  681 |     const [r] = await answer
  682 |     await ready()
  683 |     return r!
  684 |   }
  685 |   const r = await paused('put.checked', () => writeFileSync(inside, 'treść 1'))
  686 |   expect(r).toMatchObject({ code: 'zmienione', error: expect.stringContaining(folder) })
  687 |   expect(r.id).toBeUndefined()
  688 |   expect(readFileSync(inside, 'utf8')).toBe('treść 1')
  689 |   expect(await list()).toEqual([])
  690 |   expect(held()).toEqual([])
  691 |   expect((await journal(2)).map((e) => e.what)).toEqual(['przywrocenie', 'przeniesienie'])
  692 | 
  693 |   // It cannot go back, because its place is a link now: the answer says where it is.
  694 |   const target = fresh('Cel')
  695 |   const stays = await paused('put.compare', () => {
  696 |     writeFileSync(`${itemOf(held()[0]!)}\\plik.txt`, 'treść 2')
  697 |     renameSync(dir, `${dir} inna`)
  698 |     symlinkSync(target, dir, 'junction')
  699 |   })
  700 |   expect(stays).toMatchObject({ code: 'zmienione', error: expect.stringContaining('leży w kwarantannie') })
  701 |   expect(await list()).toMatchObject([{ id: stays.id, path: folder }])
  702 |   expect(readdirSync(target)).toEqual([])
  703 |   rmSync(dir)
  704 |   renameSync(`${dir} inna`, dir)
  705 |   await back(stays.id!)
  706 |   expect(readFileSync(inside, 'utf8')).toBe('treść 2')
  707 | })
  708 | 
  709 | // ------------------------------------------------------------------ chance: one seed for every random number
  710 | 
  711 | const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
  712 | function chance(seed: number): () => number {
  713 |   let a = seed >>> 0
  714 |   return () => {
  715 |     a = (a + 0x6d2b79f5) >>> 0
  716 |     let t = Math.imul(a ^ (a >>> 15), 1 | a)
  717 |     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  718 |     return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  719 |   }
  720 | }
  721 | 
  722 | test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  723 |   test.setTimeout(15 * 60_000)
  724 |   const dir = fresh('Podmiany')
  725 |   const target = fresh('Cel')
  726 |   mkdirSync(`${dir}\\real`)
  727 |   file(`${dir}\\real\\plik.txt`, 'mój')
  728 |   file(`${target}\\plik.txt`, 'cenny')
  729 |   symlinkSync(target, `${dir}\\link`, 'junction')
  730 |   const swap = `
  731 |     const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
  732 |     const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
  733 |     const wait = () => { for (const end = Date.now() + Math.random() * 30; Date.now() < end; ); }
  734 |     while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); wait(); move('a', 'real'); move('link', 'a'); wait(); move('a', 'link'); n++ }
  735 |     fs.writeFileSync(d + '\\\\ile', String(n))`
  736 |   const [real] = await measure(`${dir}\\real`)
  737 |   const [cenny] = await measure(target)
  738 |   const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  739 |   const codes: Record<string, number> = {}
  740 |   try {
  741 |     for (let i = 0; i < 150; i++) {
  742 |       // Even what the foreign program would like: the numbers of the target itself.
  743 |       const w = i % 3 === 0 ? cenny! : real!
  744 |       const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
  745 |       codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
  746 |       expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  747 |       if (!r!.id) continue
  748 |       expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
  749 |       expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
  750 |       // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
> 751 |       for (const n of readdirSync(dir)) if (n.startsWith('a') && existsSync(`${dir}\\${n}\\plik.txt`) && readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') try { renameSync(`${dir}\\${n}`, `${dir}\\real`) } catch { /* the worker was faster */ }
      |                                                                                                          ^ Error: ENOENT: no such file or directory, open 'T:\Podmiany\a\plik.txt'
  752 |     }
  753 |   } finally {
  754 |     file(`${dir}\\stop`)
  755 |     await new Promise((r) => worker.on('exit', r))
  756 |   }
  757 |   say(`podmiany w kółko: 150 prób, wyniki ${JSON.stringify(codes)}`)
  758 |   // Both sides of the race were seen.
  759 |   expect(codes.ok).toBeGreaterThan(0)
  760 |   expect(codes.odmowa).toBeGreaterThan(0)
  761 |   expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  762 |   expect(await list()).toEqual([])
  763 | })
  764 | 
  765 | // ------------------------------------------------------------------ foreign things in the quarantine
  766 | 
  767 | // ------------------------------------------------------------------ who else may change what lies there
  768 | 
  769 | const uninstall = (): number | null => run(exe('helper-test', 'rs-setup'), ['remove']).code
  770 | const strange = (): string[] => readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
  771 | 
  772 | test('zmienione prawa do kwarantanny wracają i nic nie znika z listy, a opis, który ktoś mógł poprawić, nie wstawia pliku tam, gdzie właściciel nie może', async () => {
  773 |   const dir = fresh('Kontynuuj')
  774 |   // A folder of the account, as Documents.
  775 |   ps(`icacls '${dir}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  776 |   const results = await put(file(`${dir}\\a.txt`, 'a'), file(`${dir}\\b.txt`, 'b'), file(`${dir}\\c.txt`, 'c'))
  777 |   const [a, b, c] = results.map((r) => r.id!)
  778 |   const rights = sddl(HOLD), entry = sddl(`${HOLD}\\${a}`)
  779 |   // „Kontynuuj” in Explorer: the account gets rights and Windows stays the owner.
  780 |   const open = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  781 |   open(HOLD)
  782 |   for (const id of [a, b]) open(`${HOLD}\\${id}`)
  783 |   expect(psAs(owner, `Say ([IO.File]::ReadAllText('${itemOf(b!)}'))`)).toBe('b')
  784 |   expect(await page()).toMatchObject({ total: 3, gaps: [] })
  785 |   expect(sddl(HOLD)).toBe(rights)
  786 |   for (const id of [a, b]) expect(sddl(`${HOLD}\\${id}`)).toBe(entry)
  787 |   expect(sddl(`${HOLD}\\${b}\\meta.json`)).not.toContain(owner.sid)
  788 |   expect(psAs(owner, `Say ([IO.File]::ReadAllText('${HOLD}\\${b}\\meta.json'))`)).toMatch(/BŁĄD UnauthorizedAccess/)
  789 |   await back(a!)
  790 |   expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  791 | 
  792 |   // While it was open, a program of the account wrote another way back into it, with the very rights that place has.
  793 |   const target = fresh('Cudze programy')
  794 |   ps(`icacls '${target}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null`)
  795 |   const meta = `${HOLD}\\${b}\\meta.json`
  796 |   const probe = file(`${target}\\wzor.txt`, 'x')
  797 |   const [sample] = await put(probe)
  798 |   const theirs = JSON.parse(readFileSync(`${HOLD}\\${sample!.id}\\meta.json`, 'utf8')) as { parents: unknown }
  799 |   await back(sample!.id!)
  800 |   open(`${HOLD}\\${b}`)
  801 |   // The file takes no rights from its folder, so it needs its own.
  802 |   ps(`icacls '${meta}' /grant '*${owner.sid}:F' | Out-Null`)
  803 |   expect(sddl(meta)).toContain(owner.sid)
  804 |   const forged = { ...(JSON.parse(readFileSync(meta, 'utf8')) as object), path: '\\Cudze programy\\b.txt', parents: theirs.parents }
  805 |   writeFileSync(`${dir}\\podmiana.json`, JSON.stringify(forged))
  806 |   expect(psAs(owner, `[IO.File]::WriteAllBytes('${meta}', [IO.File]::ReadAllBytes('${dir}\\podmiana.json')); Say 'zapisane'`)).toBe('zapisane')
  807 |   expect((await page()).total).toBe(2)
  808 |   const [no] = await restore(b!)
  809 |   expect(no).toMatchObject({ code: 'odmowa' })
  810 |   expect(no!.error).toContain(itemOf(b!))
  811 |   expect(readdirSync(target)).toEqual(['wzor.txt'])
  812 |   // The rights are whole again and the description is still not believed.
  813 |   expect(sddl(`${HOLD}\\${b}`)).toBe(entry)
  814 |   expect((await restore(b!))[0]).toMatchObject({ code: 'odmowa' })
  815 |   // Where the account itself may write, it comes back; a folder that is gone gets the rights of the one above.
  816 |   ps(`icacls '${target}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  817 |   await back(b!)
  818 |   expect(readFileSync(`${target}\\b.txt`, 'utf8')).toBe('b')
  819 |   open(`${HOLD}\\${c}`)
  820 |   rmSync(dir, { recursive: true })
  821 |   ps(`icacls 'T:\\' /grant '*${owner.sid}:M' | Out-Null`)
  822 |   try {
  823 |     await back(c!)
  824 |     expect(readFileSync(`${dir}\\c.txt`, 'utf8')).toBe('c')
  825 |     expect(sddl(dir)).toMatch(new RegExp(`^O:${owner.sid}`))
  826 |     expect(sddl(dir)).not.toMatch(/D:P/)
  827 |   } finally {
  828 |     ps(`icacls 'T:\\' /remove '*${owner.sid}' | Out-Null`)
  829 |   }
  830 | })
  831 | 
  832 | test('kwarantanna, którą ktoś przejął na własność: nic nie znika z oczu, nic nowego do niej nie trafia, a pomocnik zostaje', async () => {
  833 |   const dir = fresh('Przejeta')
  834 |   const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  835 |   const id = r!.id!
  836 |   const other = file(`${dir}\\inny.txt`, 'inny')
  837 |   const [items] = [(await measure(other)).map(wish)]
  838 |   const take = (sid: string, path = HOLD): void => void ps(`icacls '${path}' /setowner '*${sid}' /T /C | Out-Null`)
  839 |   const told = async (where: string): Promise<void> => {
  840 |     const p = await page()
  841 |     expect(p.total).toBe(0)
  842 |     const about = p.gaps.filter((g) => g.includes(id))
  843 |     expect(about).toHaveLength(1)
  844 |     expect(about[0]).toContain(`${where}\\${id}\\item`)
  845 |     expect(about[0]).toContain(`${dir}\\umowa.docx`)
  846 |   }
  847 |   take(owner.sid)
  848 |   await told(HOLD)
  849 |   const [no] = await putAs(items)
  850 |   expect(no).toMatchObject({ code: 'odmowa' })
  851 |   expect(no!.error).toContain(HOLD)
```