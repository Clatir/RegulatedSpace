# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> zadanie, którego Windows nie umie odczytać: inne zmiany działają, a stan tej nie jest zapisywany
- Location: tests\windows\system-zmiany.spec.ts:543:1

# Error details

```
Error: {"re":203,"ok":false,"code":"blad","error":"Pomocnik nie wykonał polecenia: The task image is corrupt or has been tampered with."}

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
  1   | /**
  2   |  * The changes of „Co zamula” on real Windows (docs/kontrakty.md 5): every one of them undone to the byte, met by somebody
  3   |  * else's change, refused, and broken off between the journal and the system. The machine gets only entries this file makes
  4   |  * and takes away again. The programs of all of them lie in the place of the test: the test helper touches nothing else.
  5   |  */
  6   | import { spawn, type ChildProcess } from 'node:child_process'
  7   | import { createHash, createHmac } from 'node:crypto'
  8   | import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
  9   | import { dirname } from 'node:path'
  10  | import { createInterface } from 'node:readline'
  11  | import { expect, test } from '@playwright/test'
  12  | import type { BootRow, Change, SensorRow, ServiceEntry, StartupEntry, StartupImpactRow, TaskEntry } from '../../src/shared/slow'
  13  | import { Agent, agentAs, aside, PLACE, PROGRAMS, SHARED, TEST, exe, makeAccount, prepare, ps, run, service, sleep, psAs, startService, stopService, untilState, type Account, type Line } from './tools'
  14  | 
  15  | test.skip(process.platform !== 'win32', 'tylko Windows')
  16  | 
  17  | const HERE = `${PLACE}\\zmiany`
  18  | const PROGRAM = `${HERE}\\rs program.exe`
  19  | /** On the list of protected programs by its folder. */
  20  | const GUARDED = `${HERE}\\Tailscale\\rs.exe`
  21  | const RAW = `${PROGRAMS}\\raw.exe`
  22  | const TITLE = 'RS program testowy'
  23  | const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'
  24  | const SWITCH = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved'
  25  | const SERVICES = 'SYSTEM\\CurrentControlSet\\Services'
  26  | const MODEL = 'Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel'
  27  | const JOURNAL = `${TEST.data}\\journal\\changes`
  28  | const HELPER_KEY = 'SOFTWARE\\RegulatedSpace Test'
  29  | const TURNED_ON = '3:020000000000000000000000'
  30  | 
  31  | let agent: Agent
  32  | let me: string
  33  | let owner: Account
  34  | 
  35  | const raw = (...args: string[]): string => {
  36  |   const r = run(RAW, args)
  37  |   if (r.code !== 0) throw new Error(`raw ${args.join(' ')}: ${r.code} ${r.out}`)
  38  |   return r.out.trim()
  39  | }
  40  | const get = (hive: string, key: string, name: string): string => raw('get', hive, key, name)
  41  | const set = (hive: string, key: string, name: string, value: string): string => raw('set', hive, key, name, value)
  42  | const text = (s: string, type = 1): string => `${type}:${Buffer.from(`${s}\0`, 'utf16le').toString('hex')}`
  43  | /** raw.exe holding something until it is ended, already at it. */
  44  | async function holding(...args: string[]): Promise<ChildProcess> {
  45  |   const child = spawn(RAW, args, { stdio: ['ignore', 'pipe', 'inherit'] })
  46  |   const line = await new Promise<string>((said) => createInterface({ input: child.stdout }).once('line', said))
  47  |   expect(line).toBe('trzyma')
  48  |   return child
  49  | }
  50  | const fingerprint = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex')
  51  | 
  52  | type Told = Change & { trouble?: string }
  53  | type Did = Line & { change?: Told }
  54  | const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
  55  | async function done(cmd: string, args: Record<string, unknown>): Promise<Told> {
  56  |   const r = await ask(cmd, args)
  57  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown } })
  58  |   return r.change!
  59  | }
  60  | async function refused(cmd: string, args: Record<string, unknown>, code: string, word = ''): Promise<void> {
  61  |   const r = await ask(cmd, args)
  62  |   expect({ args, ok: r.ok, code: r.code }, String(r.error)).toEqual({ args, ok: false, code })
  63  |   expect(r.error).toContain(word)
  64  |   // What the window shows is a whole sentence.
  65  |   expect(r.error).toMatch(/^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/)
  66  | }
  67  | async function changes(): Promise<Told[]> {
  68  |   const r = await ask('changes.list')
> 69  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
      |                                ^ Error: {"re":203,"ok":false,"code":"blad","error":"Pomocnik nie wykonał polecenia: The task image is corrupt or has been tampered with."}
  70  |   return r.entries as Told[]
  71  | }
  72  | const told = async (id: string): Promise<Told | undefined> => (await changes()).find((c) => c.id === id)
  73  | const gaps = async (): Promise<unknown> => (await ask('changes.list')).gaps
  74  | const stateOf = async (id: string): Promise<string | undefined> => (await told(id))?.state
  75  | async function list<T>(cmd: string): Promise<T[]> {
  76  |   const r = await agent.ask(cmd, {}, 180_000)
  77  |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  78  |   return r.entries as T[]
  79  | }
  80  | function install(): void {
  81  |   const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])
  82  |   if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  83  | }
  84  | async function ready(): Promise<void> {
  85  |   if (!service(TEST).exists) install()
  86  |   await startService(TEST)
  87  | }
  88  | /** An entry of the journal signed as the helper signs it, with the key only Windows and administrators can read. */
  89  | function sealed(entry: Record<string, unknown>): string {
  90  |   const body = JSON.stringify(entry).slice(0, -1), key = get('HKLM', `${HELPER_KEY}\\Signature`, 'Key')
  91  |   expect(key).toMatch(/^3:[0-9a-f]{64}$/)
  92  |   return `${body},"signature":"${createHmac('sha256', Buffer.from(key.slice(2), 'hex')).update(`changes\n${body}`).digest('hex')}"}\n`
  93  | }
  94  | 
  95  | // ------------------------------------------------------------------ what the tests make
  96  | 
  97  | interface Place {
  98  |   id: string
  99  |   hive: 'HKCU' | 'HKLM'
  100 |   /** The key of the switches. */
  101 |   switches: string
  102 |   name: string
  103 |   /** The value that starts the program, or the file of the shortcut. */
  104 |   run?: string
  105 |   file?: string
  106 | }
  107 | let PLACES: Place[] = []
  108 | const command = (args: string): string => `"${PROGRAM}" ${args}`
  109 | const switchOf = (p: Place): string => get(p.hive, p.switches, p.name)
  110 | 
  111 | function shortcut(file: string, target: string, args: string): void {
  112 |   raw('shortcut', file, target, args, HERE)
  113 | }
  114 | /** A shortcut whose target has variables: the shell would replace them already while it writes one. */
  115 | function shortcutTo(target: string): Buffer {
  116 |   const head = Buffer.alloc(76), variables = Buffer.alloc(0x314 + 4)
  117 |   head.writeUInt32LE(76, 0)
  118 |   Buffer.from('0114020000000000c000000000000046', 'hex').copy(head, 4)
  119 |   head.writeUInt32LE(0x280, 20)
  120 |   variables.writeUInt32LE(0x314, 0)
  121 |   variables.writeUInt32LE(0xa0000001, 4)
  122 |   variables.write(target, 8, 'latin1')
  123 |   variables.write(target, 8 + 260, 'utf16le')
  124 |   return Buffer.concat([head, variables])
  125 | }
  126 | function makeEntries(): void {
  127 |   for (const p of PLACES) {
  128 |     if (p.run) set(p.hive, p.run, p.name, text(command('/x "a b"')))
  129 |     else {
  130 |       rmSync(p.file!, { force: true })
  131 |       shortcut(p.file!, PROGRAM, '/x "zażółć"')
  132 |     }
  133 |     set(p.hive, p.switches, p.name, '-')
  134 |   }
  135 | }
  136 | const TASKS = '\\RS zmiany'
  137 | const taskFile = (path: string): string => `C:\\Windows\\System32\\Tasks${path}`
  138 | const taskXml = (body: string, settings: string): string => `<?xml version="1.0" encoding="UTF-16"?>
  139 | <Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers><LogonTrigger><Enabled>false</Enabled></LogonTrigger></Triggers>${settings}<Actions><Exec><Command>${body}</Command></Exec></Actions></Task>`
  140 | function makeTask(name: string, program: string, settings = '<Settings><Enabled>true</Enabled></Settings>', rights = '-'): string {
  141 |   writeFileSync(`${HERE}\\zadanie.xml`, `\ufeff${taskXml(program, settings)}`, 'utf16le')
  142 |   raw('task-make', `${TASKS}\\${name}`, `${HERE}\\zadanie.xml`, rights)
  143 |   return `${TASKS}\\${name}`
  144 | }
  145 | /** Written once by Windows itself: it puts a definition in its own words when it switches a task. */
  146 | function settled(path: string): string {
  147 |   raw('task-switch', path, 'off')
  148 |   raw('task-switch', path, 'on')
  149 |   return path
  150 | }
  151 | const dropTasks = (folder: string): string => raw('tasks-drop', folder)
  152 | const ownTasks = async (): Promise<TaskEntry[]> => (await list<TaskEntry>('tasks.list')).filter((t) => t.path.startsWith('\\RegulatedSpace Test\\'))
  153 | function makeService(name: string, program: string, start: string, delayed = '-'): string {
  154 |   run('sc.exe', ['delete', name])
  155 |   const r = run('sc.exe', ['create', name, 'binPath=', `"${program}" service`, 'start=', start, 'DisplayName=', `RS usługa ${name}`])
  156 |   if (r.code !== 0) throw new Error(r.out)
  157 |   set('HKLM', `${SERVICES}\\${name}`, 'DelayedAutostart', delayed)
  158 |   return `service:${name}`
  159 | }
  160 | const OURS = ['RsZmianyAuto', 'RsZmianyZero', 'RsZmianyPozno', 'RsZmianyReczna', 'RsZmianyStraz']
  161 | /** As Windows' service manager has it in its memory. */
  162 | const startOf = (name: string): string => /START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', name]).out)![1]!.replace(/\s+/g, ' ').trim()
  163 | 
  164 | function clean(): void {
  165 |   for (const p of PLACES) {
  166 |     if (p.run) set(p.hive, p.run, p.name, '-')
  167 |     else rmSync(p.file!, { force: true })
  168 |     set(p.hive, p.switches, p.name, '-')
  169 |   }
```