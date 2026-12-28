# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> autostart: wyłączony jak w Menedżerze zadań, a „Cofnij” oddaje każdy bajt
- Location: tests\windows\system-zmiany.spec.ts:181:1

# Error details

```
TypeError: Cannot read properties of null (reading '0')
```

# Test source

```ts
  56  | }
  57  | async function changes(): Promise<Change[]> {
  58  |   const r = await ask('changes.list')
  59  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  60  |   return r.entries as Change[]
  61  | }
  62  | const gaps = async (): Promise<unknown> => (await ask('changes.list')).gaps
  63  | const stateOf = async (id: string): Promise<string | undefined> => (await changes()).find((c) => c.id === id)?.state
  64  | async function list<T>(cmd: string): Promise<T[]> {
  65  |   const r = await agent.ask(cmd, {}, 180_000)
  66  |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  67  |   return r.entries as T[]
  68  | }
  69  | async function ready(): Promise<void> {
  70  |   if (!service(TEST).exists) {
  71  |     const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])
  72  |     if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  73  |   }
  74  |   await startService(TEST)
  75  | }
  76  | 
  77  | // ------------------------------------------------------------------ what the tests make
  78  | 
  79  | interface Place {
  80  |   id: string
  81  |   hive: 'HKCU' | 'HKLM'
  82  |   /** The key of the switches. */
  83  |   switches: string
  84  |   name: string
  85  |   /** The value that starts the program, or the file of the shortcut. */
  86  |   run?: string
  87  |   file?: string
  88  | }
  89  | let PLACES: Place[] = []
  90  | const command = (args: string): string => `"${PROGRAM}" ${args}`
  91  | const switchOf = (p: Place): string => get(p.hive, p.switches, p.name)
  92  | 
  93  | function shortcut(file: string, target: string, args: string): void {
  94  |   raw('shortcut', file, target, args, HERE)
  95  | }
  96  | function makeEntries(): void {
  97  |   for (const p of PLACES) {
  98  |     if (p.run) set(p.hive, p.run, p.name, text(command('/x "a b"')))
  99  |     else {
  100 |       rmSync(p.file!, { force: true })
  101 |       shortcut(p.file!, PROGRAM, '/x "zażółć"')
  102 |     }
  103 |     set(p.hive, p.switches, p.name, '-')
  104 |   }
  105 | }
  106 | const TASKS = '\\RS zmiany'
  107 | const taskFile = (path: string): string => `C:\\Windows\\System32\\Tasks${path}`
  108 | const taskXml = (body: string, settings: string): string => `<?xml version="1.0" encoding="UTF-16"?>
  109 | <Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers><LogonTrigger><Enabled>false</Enabled></LogonTrigger></Triggers>${settings}<Actions><Exec><Command>${body}</Command></Exec></Actions></Task>`
  110 | function makeTask(name: string, program: string, settings = '<Settings><Enabled>true</Enabled></Settings>', rights = '-'): string {
  111 |   writeFileSync(`${HERE}\\zadanie.xml`, `\ufeff${taskXml(program, settings)}`, 'utf16le')
  112 |   raw('task-make', `${TASKS}\\${name}`, `${HERE}\\zadanie.xml`, rights)
  113 |   return `${TASKS}\\${name}`
  114 | }
  115 | /** Written once by Windows itself: it puts a definition in its own words when it switches a task. */
  116 | function settled(path: string): string {
  117 |   raw('task-switch', path, 'off')
  118 |   raw('task-switch', path, 'on')
  119 |   return path
  120 | }
  121 | const dropTasks = (folder: string): string => raw('tasks-drop', folder)
  122 | function makeService(name: string, program: string, start: string, delayed = '-'): string {
  123 |   run('sc.exe', ['delete', name])
  124 |   const r = run('sc.exe', ['create', name, 'binPath=', `"${program}" service`, 'start=', start, 'DisplayName=', `RS usługa ${name}`])
  125 |   if (r.code !== 0) throw new Error(r.out)
  126 |   set('HKLM', `${SERVICES}\\${name}`, 'DelayedAutostart', delayed)
  127 |   return `service:${name}`
  128 | }
  129 | const OURS = ['RsZmianyAuto', 'RsZmianyZero', 'RsZmianyPozno', 'RsZmianyReczna', 'RsZmianyStraz']
  130 | /** As Windows' service manager has it in its memory. */
  131 | const startOf = (name: string): string => /START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', name]).out)![1]!.replace(/\s+/g, ' ').trim()
  132 | 
  133 | function clean(): void {
  134 |   for (const p of PLACES) {
  135 |     if (p.run) set(p.hive, p.run, p.name, '-')
  136 |     else rmSync(p.file!, { force: true })
  137 |     set(p.hive, p.switches, p.name, '-')
  138 |   }
  139 |   for (const n of OURS) run('sc.exe', ['delete', n])
  140 |   dropTasks(TASKS)
  141 |   dropTasks('\\RegulatedSpace Test')
  142 |   raw('remove', 'HKCU', `${MODEL}\\SystemAppData\\Rs.Test_abcdefghjkmnp`)
  143 |   raw('remove', 'HKCU', `${MODEL}\\Repository\\Packages\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`)
  144 |   raw('remove', 'HKCU', 'Software\\RS zmiany')
  145 | }
  146 | 
  147 | test.beforeAll(async () => {
  148 |   prepare()
  149 |   mkdirSync(dirname(GUARDED), { recursive: true })
  150 |   if (!existsSync(RAW)) {
  151 |     const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', `/out:${RAW}`, 'helper\\tests\\slow-windows\\Raw.cs'])
  152 |     if (r.code !== 0) throw new Error(r.out)
  153 |   }
  154 |   for (const f of [PROGRAM, GUARDED]) if (!existsSync(f)) copyFileSync(RAW, f)
  155 |   owner = makeAccount('rs-wlasciciel')
> 156 |   me = /S-1-5-21-[\d-]+/.exec(run('whoami.exe', ['/user']).out)![0]
      |                                                                ^ TypeError: Cannot read properties of null (reading '0')
  157 |   const [mine, common] = [process.env.APPDATA, process.env.ProgramData].map((d) => `${d}\\Microsoft\\Windows\\Start Menu\\Programs\\Startup`) as [string, string]
  158 |   const link = 'RS skrót.lnk'
  159 |   PLACES = [
  160 |     { id: 'run-user:RS wpis', hive: 'HKCU', run: RUN, switches: `${SWITCH}\\Run`, name: 'RS wpis' },
  161 |     { id: 'run-machine:RS wpis', hive: 'HKLM', run: RUN, switches: `${SWITCH}\\Run`, name: 'RS wpis' },
  162 |     { id: 'run-machine-32:RS wpis', hive: 'HKLM', run: RUN.replace('Software', 'Software\\WOW6432Node'), switches: `${SWITCH}\\Run32`, name: 'RS wpis' },
  163 |     { id: `folder-user:${link}`, hive: 'HKCU', file: `${mine}\\${link}`, switches: `${SWITCH}\\StartupFolder`, name: link },
  164 |     { id: `folder-common:${link}`, hive: 'HKLM', file: `${common}\\${link}`, switches: `${SWITCH}\\StartupFolder`, name: link }
  165 |   ]
  166 |   for (const p of PLACES) if (p.file) mkdirSync(dirname(p.file), { recursive: true })
  167 |   clean()
  168 |   makeEntries()
  169 |   await ready()
  170 |   agent = Agent.open('helper-test')
  171 | })
  172 | 
  173 | test.afterAll(async () => {
  174 |   await agent?.close()
  175 |   if (PLACES.length) clean()
  176 |   run(exe('helper-test', 'rs-setup'), ['remove'])
  177 | })
  178 | 
  179 | // ------------------------------------------------------------------ to the byte and back
  180 | 
  181 | test('autostart: wyłączony jak w Menedżerze zadań, a „Cofnij” oddaje każdy bajt', async () => {
  182 |   const wereOn = ['-', '3:020000000000000000000000', '3:0600aabbcc', '3:']
  183 |   for (const [i, p] of PLACES.entries()) {
  184 |     const before = wereOn[i % wereOn.length]!
  185 |     set(p.hive, p.switches, p.name, before)
  186 |     const starts = p.run ? get(p.hive, p.run, p.name) : fingerprint(p.file!)
  187 |     const shown = (await list<StartupEntry>('startup.list')).find((e) => e.id === p.id)
  188 |     expect(shown, p.id).toMatchObject({ enabled: true, name: TITLE })
  189 | 
  190 |     const c = await done('startup.set', { target: p.id, state: 'off' })
  191 |     expect(c).toMatchObject({ what: 'startup', target: p.id, name: TITLE, state: 'active', delayMinutes: null })
  192 |     expect(Math.abs(Date.now() - c.at)).toBeLessThan(60_000)
  193 |     const off = switchOf(p)
  194 |     expect(off, p.id).toMatch(/^3:03000000[0-9a-f]{16}$/)
  195 |     const at = Number(Buffer.from(off.slice(10), 'hex').readBigUInt64LE() / 10_000n) - 11_644_473_600_000
  196 |     expect(Math.abs(Date.now() - at)).toBeLessThan(60_000)
  197 |     expect((await list<StartupEntry>('startup.list')).find((e) => e.id === p.id)).toMatchObject({ enabled: false })
  198 |     expect(await changes()).toContainEqual(c)
  199 |     await refused('startup.set', { target: p.id, state: 'off' }, 'odmowa', 'cofnij poprzednią')
  200 | 
  201 |     expect(await done('change.undo', { changeId: c.id })).toEqual({ ...c, state: 'undone' })
  202 |     expect(switchOf(p), p.id).toBe(before)
  203 |     expect(p.run ? get(p.hive, p.run, p.name) : fingerprint(p.file!)).toBe(starts)
  204 |     expect(await stateOf(c.id)).toBe('undone')
  205 |     await refused('change.undo', { changeId: c.id }, 'brak', 'już cofnięta')
  206 |   }
  207 | })
  208 | 
  209 | test('aplikacja ze Sklepu: wyłączona przez swój stan i przywrócona', async () => {
  210 |   const family = 'Rs.Test_abcdefghjkmnp', id = `store:${family}\\Start`, key = `${MODEL}\\SystemAppData\\${family}\\Start`
  211 |   set('HKCU', `${MODEL}\\Repository\\Packages\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`, 'DisplayName', text('RS ze Sklepu'))
  212 |   set('HKCU', key, 'State', '4:02000000')
  213 |   set('HKCU', key, 'UserEnabledStartupOnce', '4:01000000')
  214 |   const before = raw('dump', 'HKCU', key)
  215 |   expect((await list<StartupEntry>('startup.list')).find((e) => e.id === id)).toMatchObject({ name: 'RS ze Sklepu', enabled: true })
  216 |   await refused('startup.set', { target: id, state: 'delay', minutes: 3 }, 'odmowa', 'Sklepu')
  217 |   const c = await done('startup.set', { target: id, state: 'off' })
  218 |   expect(c).toMatchObject({ name: 'RS ze Sklepu', target: id })
  219 |   expect(get('HKCU', key, 'State')).toBe('4:01000000')
  220 |   await done('change.undo', { changeId: c.id })
  221 |   expect(raw('dump', 'HKCU', key)).toBe(before)
  222 |   for (const [state, word] of [['00000000', 'już wyłączona'], ['01000000', 'już wyłączona'], ['03000000', 'zasady'], ['04000000', 'zasady']] as const) {
  223 |     set('HKCU', key, 'State', `4:${state}`)
  224 |     await refused('startup.set', { target: id, state: 'off' }, 'odmowa', word)
  225 |   }
  226 |   await refused('startup.set', { target: 'store:Rs.Test_abcdefghjkmnp\\Inny', state: 'off' }, 'brak')
  227 | })
  228 | 
  229 | test('opóźniony start: zadanie na koncie użytkownika naprawdę uruchamia program, „Cofnij” nie zostawia śladu', async () => {
  230 |   const wpis = PLACES[0]!, skrot = PLACES[3]!
  231 |   const file = `${HERE}\\slad.txt`, script = `${HERE}\\skrypt a.bat`
  232 |   writeFileSync(script, `@"${PROGRAM}" touch "${file}" %1 ze-skryptu\r\n`)
  233 |   set('HKCU', 'Environment', 'RS_ZMIANY', text(HERE))
  234 |   // What starts, how the task names it, and what the program then had: its words and its folder.
  235 |   const starts: [Place, () => unknown, string, string][] = [
  236 |     [wpis, () => set(wpis.hive, wpis.run!, wpis.name, text(`"${PROGRAM}" touch "${file}" "a & b" <ż>`)), `${PROGRAM} touch "${file}" "a & b" <ż>`, 'a & b|<ż>|C:\\Windows\\system32'],
  237 |     [skrot, () => shortcut(skrot.file!, PROGRAM, `touch "${file}" "ze skrótu"`), `${PROGRAM} touch "${file}" "ze skrótu"`, `ze skrótu|${HERE}`],
  238 |     [skrot, () => shortcut(skrot.file!, script, 'x'), `${script} x`, `x|ze-skryptu|${HERE}`]
  239 |   ]
  240 |   try {
  241 |     for (const [p, make, shown, had] of starts) {
  242 |       if (p.file) rmSync(p.file)
  243 |       make()
  244 |       rmSync(file, { force: true })
  245 |       const before = switchOf(p)
  246 |       const c = await done('startup.set', { target: p.id, state: 'delay', minutes: 3 })
  247 |       expect(c).toMatchObject({ what: 'startup', target: p.id, delayMinutes: 3, state: 'active' })
  248 |       expect(c.summary).toContain('3 min')
  249 |       expect(switchOf(p)).toMatch(/^3:03000000/)
  250 |       const made = (await list<TaskEntry>('tasks.list')).filter((t) => t.path.startsWith('\\RegulatedSpace Test\\'))
  251 |       expect(made).toHaveLength(1)
  252 |       expect(made[0]).toMatchObject({ enabled: true, atStart: true, command: shown })
  253 |       const xml = readFileSync(taskFile(made[0]!.path), 'utf16le')
  254 |       expect(xml).toContain('<Delay>PT3M</Delay>')
  255 |       expect(xml.match(/<UserId>[^<]*<\/UserId>/g)).toEqual([`<UserId>${me}</UserId>`, `<UserId>${me}</UserId>`])
  256 |       expect(xml).toContain('<LogonType>InteractiveToken</LogonType>')
```