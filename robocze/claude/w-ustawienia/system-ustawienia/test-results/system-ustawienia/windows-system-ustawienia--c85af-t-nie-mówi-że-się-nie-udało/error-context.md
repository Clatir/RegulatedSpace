# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-ustawienia.spec.ts >> Windows długo szuka urządzeń: reszta przychodzi od razu, a one dochodzą, i nikt nie mówi, że się nie udało
- Location: tests\windows\system-ustawienia.spec.ts:148:1

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 3

@@ -1,7 +1,9 @@
  Object {
-   "gaps": Array [],
+   "gaps": Array [
+     "Nie udało się odczytać, które urządzenia mogą obudzić komputer.",
+   ],
    "ok": true,
    "plans": ArrayContaining [
      Anything,
    ],
    "wake": null,
```

# Test source

```ts
  54  | const plan = (): string => /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(run('powercfg.exe', ['/getactivescheme']).out)![0]
  55  | const usePlan = (id: string): void => expect(run('powercfg.exe', ['/setactive', id])).toMatchObject({ code: 0 })
  56  | /** The mode for the mains and for the battery, as Windows' own calls give them. */
  57  | const modes = (): string[] =>
  58  |   ps(`Add-Type -Namespace R -Name S -MemberDefinition '[DllImport("powrprof.dll")] public static extern uint PowerGetUserConfiguredACPowerMode(out Guid g); [DllImport("powrprof.dll")] public static extern uint PowerGetUserConfiguredDCPowerMode(out Guid g);'
  59  |     $g = [Guid]::Empty; [void][R.S]::PowerGetUserConfiguredACPowerMode([ref]$g); "$g"; [void][R.S]::PowerGetUserConfiguredDCPowerMode([ref]$g); "$g"`).split(/\s+/)
  60  | const hibernation = (): string => ps(`$k = Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power'; "on=$([int]$k.HibernateEnabled) type=$($k.HiberFileType) percent=$($k.HiberFileSizePercent) file=$((Get-ChildItem C:\\ -Force -Filter hiberfil.sys).Length)"`)
  61  | /** What the test build takes for hibernation instead: whether it is on, the kind of its file (0 = Windows does not say, 1 = small, 2 = full), its percent, 1 = no other kind is taken. */
  62  | const STAND = `${TEST.data}\\hibernacja.txt`
  63  | const stand = (numbers: string): void => writeFileSync(STAND, numbers)
  64  | const stood = (): string => readFileSync(STAND, 'utf8').trim()
  65  | /** The switches the test build uses in place of „may wake the computer”. */
  66  | const switches = (): Record<string, boolean> =>
  67  |   Object.fromEntries(ps(`Get-CimInstance -Namespace root/wmi MSPower_DeviceEnable -ErrorAction SilentlyContinue | % { "$($_.InstanceName)|$($_.Enable)" }`).split(/\r?\n/).filter(Boolean).map((l) => [l.split('|')[0]!.replace(/_\d+$/, '').toUpperCase(), l.endsWith('True')]))
  68  | 
  69  | /** The picture now and as saved for the next start. */
  70  | const screen = (): { now: string; saved: string } => {
  71  |   const [now, saved] = run(SCREEN, []).out.trim().split(/\r?\n/)
  72  |   return { now: now!, saved: saved! }
  73  | }
  74  | /** For so long the screen shows another desktop, as under a consent window; then nobody on this one may change the picture. */
  75  | const elsewhere = (ms: number): Promise<number | null> => new Promise((done) => spawn(SCREEN, ['desktop', String(ms)]).on('exit', done))
  76  | 
  77  | test.beforeAll(async () => {
  78  |   prepare()
  79  |   if (!existsSync(SCREEN)) expect(run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', `/out:${SCREEN}`, 'helper\\tests\\slow-windows\\Screen.cs'])).toMatchObject({ code: 0 })
  80  |   owner = makeAccount('rs-wlasciciel')
  81  |   if (!service(TEST).exists) expect(run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])).toMatchObject({ code: 0 })
  82  |   await startService(TEST)
  83  |   agent = Agent.open('helper-test')
  84  | })
  85  | 
  86  | test.afterEach(({}, info) => {
  87  |   if (info.status === info.expectedStatus) return
  88  |   const file = `${TEST.data}\\log\\service.log`
  89  |   console.log(`--- service.log\n${existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).slice(-40).join('\n') : 'brak'}`)
  90  | })
  91  | 
  92  | test.afterAll(async () => {
  93  |   await agent?.close()
  94  |   run(exe('helper-test', 'rs-setup'), ['remove'])
  95  | })
  96  | 
  97  | test('pomiar: ile trwa pytanie o urządzenia budzące', async () => {
  98  |   const ask = async (a: Agent, when: string): Promise<void> => {
  99  |     const from = Date.now()
  100 |     const r = await a.ask('system.settings', { measure: true })
  101 |     console.log(`POMIAR ${when}: ${Date.now() - from} ms ${JSON.stringify(r)}`)
  102 |   }
  103 |   const cold = Agent.open('helper-test')
  104 |   await ask(cold, 'pierwsze na maszynie')
  105 |   await ask(cold, 'drugie w tym samym procesie')
  106 |   await cold.close()
  107 |   for (let i = 0; i < 3; i++) {
  108 |     const a = Agent.open('helper-test')
  109 |     await ask(a, 'nowy proces')
  110 |     await a.close()
  111 |   }
  112 |   for (let i = 0; i < 3; i++) {
  113 |     const from = Date.now()
  114 |     ps('Restart-Service winmgmt -Force; (Get-Service winmgmt).Status')
  115 |     console.log(`POMIAR ponowny start winmgmt: ${Date.now() - from} ms`)
  116 |     const a = Agent.open('helper-test')
  117 |     await ask(a, 'pierwsze po starcie WMI')
  118 |     await ask(a, 'drugie po starcie WMI')
  119 |     await a.close()
  120 |   }
  121 | })
  122 | 
  123 | test('odczyt: to samo, co powercfg i Windows, także na zwykłym koncie', async () => {
  124 |   const s = await settings()
  125 |   console.log(JSON.stringify(s))
  126 |   expect(s.gaps).toEqual([])
  127 |   const listed = [...run('powercfg.exe', ['/l']).out.matchAll(/([0-9a-f-]{36})\s+\((.+)\)( \*)?/g)].map(([, id, name, active]) => ({ id, name, active: !!active }))
  128 |   expect(listed.length).toBeGreaterThan(0)
  129 |   expect(s.plans).toEqual(listed)
  130 |   // A virtual machine has no battery, so there is one mode; it counts only with the balanced plan.
  131 |   expect(s.mode).toEqual(plan() === BALANCED ? { now: expect.any(String) as unknown, choices: ['oszczedny', 'zrownowazony', 'wydajny'], source: null, other: null } : { now: null, choices: [], source: null, other: null })
  132 |   const { now } = screen()
  133 |   const [, w, h, hz] = /^(\d+)x(\d+)x\d+@(\d+)/.exec(now)!.map(Number)
  134 |   expect(s.displays![0]).toMatchObject({ width: w, height: h, hz, dynamic: false })
  135 |   expect(s.displays![0]!.choices).toContain(hz)
  136 |   if (s.displays![0]!.choices.length === 1) console.log(`ten monitor ma tylko ${hz} Hz: próbę sprawdza zmiana wielkości obrazu, a samo odświeżanie zostaje do odbioru`)
  137 |   const ordinary = agentAs(owner, 'helper-test', [{ send: { cmd: 'system.settings' } }]).answers[0]!
  138 |   expect(ordinary).toMatchObject({ ok: true, plans: s.plans, mode: s.mode, hibernation: s.hibernation, wake: s.wake, gaps: [] })
  139 |   // The real build: what may wake this computer.
  140 |   const real = Agent.open('helper')
  141 |   const waking = (await settings(real)).wake!
  142 |   await real.close()
  143 |   const names = run('powercfg.exe', ['/devicequery', 'wake_programmable']).out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l !== 'NONE')
  144 |   if (!names.length) console.log('żadne urządzenie tej maszyny nie może jej obudzić: zmianę sprawdza bliźniaczy przełącznik, a prawdziwe urządzenie zostaje do odbioru')
  145 |   expect(waking.length).toBe(names.length)
  146 | })
  147 | 
  148 | test('Windows długo szuka urządzeń: reszta przychodzi od razu, a one dochodzą, i nikt nie mówi, że się nie udało', async () => {
  149 |   const a = Agent.open('helper-test')
  150 |   await a.ask('volumes')
  151 |   const from = Date.now()
  152 |   const s = (await a.ask('system.settings', { stall: 6000 })) as unknown as SystemSettings & { wakeReading: number }
  153 |   const soon = Date.now() - from
> 154 |   expect(s).toMatchObject({ ok: true, wake: null, gaps: [], plans: expect.arrayContaining([expect.anything()]) as unknown })
      |             ^ Error: expect(received).toMatchObject(expected)
  155 |   expect(s.wakeReading).toBeGreaterThan(0)
  156 |   expect(soon).toBeLessThan(3000)
  157 |   // Whoever asks in the meantime starts no question of their own beside it: all of them end soon after the first.
  158 |   const others = Array.from({ length: 5 }, () => a.ask('system.settings', {}))
  159 |   const rest = await a.ask('system.settings', { wakeReading: s.wakeReading })
  160 |   const took = Date.now() - from
  161 |   console.log(`reszta po ${soon} ms, urządzenia po ${took} ms`)
  162 |   expect(rest).toMatchObject({ ok: true, wakeReading: null, gaps: [], wake: (await settings()).wake })
  163 |   expect(took).toBeGreaterThan(5900)
  164 |   expect(took).toBeLessThan(9000)
  165 |   for (const o of await Promise.all(others)) expect(o).toMatchObject({ ok: true, wake: null, gaps: [], wakeReading: s.wakeReading + 1 })
  166 |   await a.close()
  167 | })
  168 | 
  169 | test('plan zasilania: zmiana i „Cofnij”, druga zmiana, zmiana gdzie indziej i nieznany plan', async () => {
  170 |   const before = plan()
  171 |   const [first, second] = [BALANCED, SAVING, FAST].filter((p) => p !== before)
  172 |   const c = await set({ what: 'plan', plan: first })
  173 |   expect(c).toMatchObject({ what: 'power', target: 'power:plan', name: 'Plan zasilania', state: 'active' })
  174 |   expect(plan()).toBe(first)
  175 |   no(await ask('system.set', { what: 'plan', plan: first }), 'odmowa', 'już włączony')
  176 |   // Another one on top: the first is taken back by itself, and „Cofnij” still leads to what was there before this program.
  177 |   const d = await set({ what: 'plan', plan: second })
  178 |   expect(plan()).toBe(second)
  179 |   expect((await told(c.id)).state).toBe('undone')
  180 |   await undo(d.id)
  181 |   expect(plan()).toBe(before)
  182 |   expect((await told(d.id)).state).toBe('undone')
  183 |   // Choosing the old one by hand is „Cofnij” too.
  184 |   const e = await set({ what: 'plan', plan: first })
  185 |   expect(await set({ what: 'plan', plan: before })).toMatchObject({ id: e.id, state: 'undone' })
  186 |   expect(plan()).toBe(before)
  187 | 
  188 |   const f = await set({ what: 'plan', plan: first })
  189 |   usePlan(second!)
  190 |   no(await ask('change.undo', { changeId: f.id }), 'zmienione', 'ktoś inny')
  191 |   expect(plan()).toBe(second)
  192 |   expect((await told(f.id)).state).toBe('changed-elsewhere')
  193 |   usePlan(before)
  194 | 
  195 |   // One on top of another, and the plan both lead back to is removed meanwhile: from then on the way back leads to what there is.
  196 |   const mine = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(run('powercfg.exe', ['/duplicatescheme', BALANCED]).out)![0]
  197 |   usePlan(mine)
  198 |   const g = await set({ what: 'plan', plan: first })
  199 |   expect(run('powercfg.exe', ['/delete', mine])).toMatchObject({ code: 0 })
  200 |   const h = await set({ what: 'plan', plan: second })
  201 |   expect(plan()).toBe(second)
  202 |   expect((await told(g.id)).state).toBe('changed-elsewhere')
  203 |   await undo(h.id)
  204 |   expect(plan()).toBe(first)
  205 |   usePlan(before)
  206 | 
  207 |   no(await ask('system.set', { what: 'plan', plan: '11111111-f694-41f0-9685-ff5bb260df2e' }), 'brak', 'Nie ma takiego planu')
  208 |   no(await ask('system.set', { what: 'plan' }), 'brak', 'Nie ma takiego planu')
  209 |   no(await ask('system.set', { what: 'rejestr' }), 'argument', 'nie zmienia')
  210 |   expect(plan()).toBe(before)
  211 | })
  212 | 
  213 | test('przerwana zmiana i przerwane „Cofnij”: następny start usługi mówi prawdę i kończy', async () => {
  214 |   const before = plan(), other = before === BALANCED ? FAST : BALANCED
  215 |   const wish = { what: 'plan', plan: other }
  216 |   await cut('system.set', wish, 'journal')
  217 |   expect(plan()).toBe(before)
  218 |   expect(await newest()).toMatchObject({ target: 'power:plan', state: 'undone' })
  219 |   await cut('system.set', wish, 'part1')
  220 |   expect(plan()).toBe(other)
  221 |   const c = await newest()
  222 |   expect(c).toMatchObject({ target: 'power:plan', state: 'active' })
  223 |   await cut('change.undo', { changeId: c.id }, 'undo-journal')
  224 |   expect(plan()).toBe(other)
  225 |   expect((await told(c.id)).state).toBe('active')
  226 |   await cut('change.undo', { changeId: c.id }, 'undo-part1')
  227 |   expect(plan()).toBe(before)
  228 |   expect((await told(c.id)).state).toBe('undone')
  229 | })
  230 | 
  231 | test('druga zmiana nieudana albo przerwana: pierwsza zostaje w mocy, a „Cofnij” dalej prowadzi do stanu sprzed programu', async () => {
  232 |   const before = plan()
  233 |   const [first, second] = [BALANCED, SAVING, FAST].filter((p) => p !== before)
  234 |   const wish = { what: 'plan', plan: second }
  235 |   const c = await set({ what: 'plan', plan: first })
  236 |   no(await ask('system.set', { ...wish, break: 'refuse-part1' }), 'blad', 'Poprzednia zmiana zostaje w mocy.')
  237 |   expect(plan()).toBe(first)
  238 |   expect((await told(c.id)).state).toBe('active')
  239 | 
  240 |   await cut('system.set', wish, 'journal')
  241 |   expect(plan()).toBe(first)
  242 |   expect((await newest()).state).toBe('undone')
  243 |   expect((await told(c.id)).state).toBe('active')
  244 | 
  245 |   await cut('system.set', wish, 'part1')
  246 |   expect(plan()).toBe(second)
  247 |   const d = await newest()
  248 |   expect(d).toMatchObject({ target: 'power:plan', state: 'active' })
  249 |   expect((await told(c.id)).state).toBe('undone')
  250 |   await undo(d.id)
  251 |   expect(plan()).toBe(before)
  252 | })
  253 | 
  254 | test('tryb zasilania: tylko ten, który teraz działa, i z powrotem; bez planu „Zrównoważony” odmowa', async () => {
```