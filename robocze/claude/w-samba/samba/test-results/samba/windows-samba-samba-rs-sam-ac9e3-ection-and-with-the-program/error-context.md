# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\samba.spec.ts >> samba: rs-samba-stara: the folder of the trial goes with the connection and with the program
- Location: tests\windows\samba.spec.ts:382:3

# Error details

```
Error: move.start: {"re":4,"ok":false,"code":"odmowa","error":"W folderze docelowym jest już coś o nazwie „do próby.txt”. Program niczego nie nadpisuje."}

expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "ok": true,
+   "ok": false,
  }
```

# Test source

```ts
  87  | `
  88  | 
  89  | const running = new Map<string, ChildProcess>()
  90  | async function start(s: Server): Promise<void> {
  91  |   const from = Date.now()
  92  |   // In front, so that Windows does not put this Linux to sleep; it ends with its standard input, so also with this test.
  93  |   const p = spawn('wsl.exe', ['-d', s.name, '-u', 'root', '--exec', 'sh', '-c', 'mkdir -p /run/samba && exec smbd -F --no-process-group'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  94  |   let said = ''
  95  |   for (const o of [p.stdout, p.stderr]) o.on('data', (d: Buffer) => (said += d.toString('utf8')))
  96  |   running.set(s.name, p)
  97  |   while (!linux(s, `netstat -ltn | grep -c ':${s.port} ' || true`).match(/[1-9]/)) {
  98  |     if (Date.now() - from > MINUTE || p.exitCode !== null) throw new Error(`smbd (${s.name}): ${said}`)
  99  |     await sleep(250)
  100 |   }
  101 | }
  102 | async function install(s: Server): Promise<void> {
  103 |   const from = Date.now()
  104 |   const image = `${BASE}\\${s.name}.tar.gz`
  105 |   // Left by a run that was broken off.
  106 |   spawnSync('wsl.exe', ['--unregister', s.name], { windowsHide: true })
  107 |   if (!existsSync(image)) {
  108 |     const r = run('curl.exe', ['-sSfL', '--retry', '5', '--retry-all-errors', '-o', image, `https://dl-cdn.alpinelinux.org/alpine/${s.image}`])
  109 |     if (r.code !== 0) throw new Error(`${s.image}: ${r.out}`)
  110 |   }
  111 |   expect(createHash('sha256').update(readFileSync(image)).digest('hex'), s.image).toBe(s.sha256)
  112 |   wsl(['--import', s.name, `${BASE}\\${s.name}`, image, '--version', '2'])
  113 |   // The packages are signed, and the keys came with the image.
  114 |   linux(s, 'for i in 1 2 3 4 5; do apk add --no-cache samba-server samba-common-tools >/tmp/apk 2>&1 && exit 0; sleep 3; done; cat /tmp/apk; exit 1')
  115 |   const version = linux(s, 'smbd --version')
  116 |   console.log(`${s.name}: ${version}, ${Date.now() - from} ms`)
  117 |   expect(version).toContain(`Version ${s.version}`)
  118 |   linux(s, `mkdir -p /dane/zwykly /dane/pelny /dane/maly /dane/prawa /var/lib/samba/private /run/samba
  119 | mount -t tmpfs -o size=${SMALL},nr_inodes=200 tmpfs /dane/maly
  120 | adduser -D -H nas
  121 | chown -R nas /dane
  122 | cat > /etc/samba/smb.conf <<'E'
  123 | ${settings(s)}E
  124 | printf 'nas12345\\nnas12345\\n' | smbpasswd -s -a nas`)
  125 |   await start(s)
  126 | }
  127 | /** The quarantine's folder on a server, as the test build names it. */
  128 | const KEPT = '$RegulatedSpace.Quarantine.siec Test'
  129 | /** Nobody answers and nobody hangs up. */
  130 | const silence = (s: Server): string => linux(s, 'killall -STOP smbd')
  131 | const speak = (s: Server): string => linux(s, 'killall -CONT smbd')
  132 | 
  133 | // net.exe and not PowerShell, whose commands for it take twenty seconds each on the machine of the tests.
  134 | const away = (): void => void run('net.exe', ['use', LETTER, '/delete', '/y'])
  135 | function connect(s: Server, share: string): void {
  136 |   away()
  137 |   const r = run('net.exe', ['use', LETTER, `\\\\${s.host}\\rs-${share}`, 'nas12345', '/user:nas', `/tcpport:${s.port}`, '/persistent:no'])
  138 |   if (r.code !== 0) throw new Error(`net use ${s.name} ${share}: ${r.out}`)
  139 | }
  140 | 
  141 | let pipe: Pipe | null = null
  142 | test.describe.configure({ timeout: 4 * MINUTE })
  143 | test.beforeAll(async () => {
  144 |   test.setTimeout(8 * MINUTE)
  145 |   prepare()
  146 |   // Only it can ask for the consent of Windows, without which nothing goes for good.
  147 |   const me = ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value')
  148 |   const set = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', LOCAL, '--test-owner', me])
  149 |   if (set.code !== 0) throw new Error(`instalacja: ${set.code} ${set.out}`)
  150 |   pipe = await holdService(TEST)
  151 |   if (!existsSync(PROBA)) {
  152 |     const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/out:${PROBA}`, resolve('helper/tests/move-windows/Proba.cs')])
  153 |     if (csc.code !== 0) throw new Error(csc.out)
  154 |   }
  155 |   for (const d of [HERE, BACK]) mkdirSync(d, { recursive: true })
  156 |   for (const s of SERVERS) await install(s)
  157 | })
  158 | test.afterAll(async () => {
  159 |   away()
  160 |   for (const s of SERVERS) {
  161 |     running.get(s.name)?.stdin?.end()
  162 |     spawnSync('wsl.exe', ['--unregister', s.name], { windowsHide: true })
  163 |   }
  164 |   pipe?.close()
  165 |   await stopService(TEST)
  166 |   if (service(TEST).exists) run(exe('helper-test', 'rs-setup'), ['remove'])
  167 | })
  168 | 
  169 | // ------------------------------------------------------------------ the agent
  170 | 
  171 | let agent: Agent
  172 | test.beforeEach(async () => {
  173 |   agent = Agent.open('helper-test')
  174 |   expect(await agent.ask('init')).toMatchObject({ ok: true })
  175 | })
  176 | test.afterEach(async () => {
  177 |   const said = agent.lines.filter((l) => l.type === 'log')
  178 |   if (said.length) console.log(said.map((l) => String(l.message).slice(0, 600)).join('\n'))
  179 |   await agent.close()
  180 | })
  181 | 
  182 | const rootOf = (path: string): string => (path.startsWith('C:') ? BASE : path.slice(0, 3))
  183 | const limits = (path: string, to: string, pause?: string): object => ({ from: rootOf(path), to: rootOf(to), pause, patience: PATIENCE })
  184 | const ended = (l: Line): boolean => ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type))
  185 | async function good(cmd: string, args: Record<string, unknown>): Promise<Line> {
  186 |   const r = await agent.ask(cmd, args, MINUTE)
> 187 |   expect(r, `${cmd}: ${JSON.stringify(r)}`).toMatchObject({ ok: true })
      |                                             ^ Error: move.start: {"re":4,"ok":false,"code":"odmowa","error":"W folderze docelowym jest już coś o nazwie „do próby.txt”. Program niczego nie nadpisuje."}
  188 |   return r
  189 | }
  190 | /** Into the quarantine on the server; the id of each. */
  191 | async function put(paths: string[]): Promise<string[]> {
  192 |   const items = ((await good('files.measure', { paths })).items as PutItem[]).map(({ path, bytes, files, stamp }) => ({ path, record: 0, seq: 0, bytes, files, stamp }))
  193 |   const results = (await good('net.put', { items, reason: 'Test', keep: [] })).results as PutResult[]
  194 |   expect(results, JSON.stringify(results)).toEqual(paths.map((path) => ({ path, id: expect.any(String) })))
  195 |   return results.map((r) => r.id!)
  196 | }
  197 | const check = (path: string, to: string): Promise<Line> => agent.ask('move.check', { path, to, test: limits(path, to) })
  198 | async function move(path: string, to: string, at?: string, then?: (moveId: string) => unknown): Promise<Line> {
  199 |   const started = await agent.ask('move.start', { path, to, test: limits(path, to, at) }, 3 * MINUTE)
  200 |   if (!started.ok) return started
  201 |   const mine = (l: Line): boolean => l.moveId === started.moveId
  202 |   if (at) {
  203 |     const stop = await agent.until((l) => mine(l) && (l.type === 'move.test' || ended(l)), 2.5 * MINUTE)
  204 |     if (ended(stop)) return stop
  205 |     await then?.(String(started.moveId))
  206 |     await agent.ask('move.test.go')
  207 |   }
  208 |   return agent.until((l) => mine(l) && ended(l), 2.5 * MINUTE)
  209 | }
  210 | const done = async (path: string, to: string): Promise<void> => {
  211 |   const from = Date.now()
  212 |   const r = await move(path, to)
  213 |   console.log(`${path} → ${to}: ${Date.now() - from} ms`)
  214 |   expect(r, `${path} → ${to}: ${JSON.stringify(r)}`).toMatchObject({ type: 'move.done', path, to })
  215 | }
  216 | 
  217 | // ------------------------------------------------------------------ what lies there
  218 | 
  219 | const proba = (...args: string[]): string => {
  220 |   const r = run(PROBA, args, {}, 5 * MINUTE)
  221 |   if (r.code !== 0) throw new Error(`proba ${args.join(' ')}: ${r.out}`)
  222 |   return r.out
  223 | }
  224 | /** What is in a folder of the server and is not an ordinary file of somebody, as Linux sees it. */
  225 | const leftovers = (s: Server, share: string): string[] =>
  226 |   linux(s, `cd /dane/${share}; find . -name '~RegulatedSpace*'`)
  227 |     .split('\n')
  228 |     .filter(Boolean)
  229 | /** „path | contents | seconds of the change” of every file and „path | folder” of every folder; the same words for both sides. */
  230 | const behind = (s: Server, share: string, name: string): string[] =>
  231 |   linux(s, `cd "/dane/${share}/${name}"; find . -type f -exec sh -c 'for f; do echo "$f | $(sha256sum < "$f" | cut -c 1-64) | $(stat -c %Y "$f")"; done' sh {} +; find . -type d -mindepth 1 -exec sh -c 'for f; do echo "$f | folder | $(stat -c %Y "$f")"; done' sh {} +`)
  232 |     .split('\n')
  233 |     .sort()
  234 | const seconds = (path: string): number => Math.floor(statSync(path).mtimeMs / 1000)
  235 | const here = (top: string): string[] => {
  236 |   const all: string[] = []
  237 |   const walk = (folder: string): void => {
  238 |     for (const e of readdirSync(`${top}${folder}`, { withFileTypes: true })) {
  239 |       const [path, full] = [`${folder}/${e.name}`, `${top}${folder}/${e.name}`]
  240 |       if (e.isDirectory()) walk(path)
  241 |       all.push(`.${path} | ${e.isDirectory() ? 'folder' : createHash('sha256').update(readFileSync(full)).digest('hex')} | ${seconds(full)}`)
  242 |     }
  243 |   }
  244 |   walk('')
  245 |   return all.sort()
  246 | }
  247 | /** A folder as people have them, with dates of long ago, given anew with every call: reading a file here may be its last opening. */
  248 | function album(name: string, bytes = 3_000_001): string {
  249 |   const top = `${HERE}\\${name}`
  250 |   const laid = existsSync(top)
  251 |   const files: [string, number][] = [
  252 |     ['zdjęcie ąęśżźćńół.jpg', bytes],
  253 |     ['pusty.txt', 0],
  254 |     ['.ukryty jak w Linuksie', 11],
  255 |     ['Bardzo długa nazwa pliku, jakie nadają przeglądarki stronom zapisywanym na dysk – część pierwsza i ostatnia.html', 4097],
  256 |     ['2019\\Wakacje nad morzem\\raport [kopia] & reszta (1).docx', 70_000],
  257 |     ['2019\\Wakacje nad morzem\\emoji \u{1f600}.txt', 5],
  258 |     ['2019\\PUSTY i nie\\x.bin', 65_536],
  259 |     ...Array.from({ length: 40 }, (_, i): [string, number] => [`drobne\\plik ${i}.txt`, 100 + i])
  260 |   ]
  261 |   if (!laid) mkdirSync(`${top}\\2019\\całkiem pusty`, { recursive: true })
  262 |   for (const [f, size] of laid ? [] : files) {
  263 |     mkdirSync(join(top, f, '..'), { recursive: true })
  264 |     writeFileSync(`${top}\\${f}`, Buffer.alloc(size, f))
  265 |   }
  266 |   const date = (path: string, i: number): void => utimesSync(path, 1_400_000_000 + i * 86_400, 1_300_000_000 + i * 86_400)
  267 |   files.forEach(([f], i) => date(`${top}\\${f}`, i))
  268 |   ;['2019\\Wakacje nad morzem', '2019\\PUSTY i nie', '2019\\całkiem pusty', '2019', 'drobne', ''].forEach((f, i) => date(`${top}\\${f}`, 1000 + i))
  269 |   return top
  270 | }
  271 | 
  272 | // ------------------------------------------------------------------ the tests
  273 | 
  274 | for (const s of SERVERS)
  275 |   for (const share of SHARES)
  276 |     test(`samba: ${s.name}, udział ${share}: a folder and a file go there and back, and nothing else stays`, async () => {
  277 |       connect(s, share)
  278 |       const listed = here(album('Album'))
  279 |       const [folder, file] = [album('Album'), `${HERE}\\jeden plik.bin`]
  280 |       writeFileSync(file, Buffer.alloc(1_000_003, 'x'))
  281 |       utimesSync(file, 1_200_000_000, 1_234_567_890)
  282 |       const before = proba('picture', folder, 'exact')
  283 |       const opened = [file, `${folder}\\pusty.txt`, `${folder}\\drobne\\plik 7.txt`].map((f) => Math.floor(statSync(f).atimeMs / 1000))
  284 |       await test.step('pytanie przed przeniesieniem', async () => {
  285 |         for (const [path, to] of [[folder, `${LETTER}\\Album`], [file, `${LETTER}\\jeden plik.bin`]] as const) {
  286 |           const from = Date.now()
  287 |           const r = await check(path, to)
```