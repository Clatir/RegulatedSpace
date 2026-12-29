# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> opóźniony start, który nie uruchamia już tego, co wpis, mówi o tym, a „Cofnij” działa
- Location: tests\windows\system-zmiany.spec.ts:385:1

# Error details

```
Error: {"re":129,"ok":false,"code":"blad","error":"Usługa pomocnika przerwała połączenie."}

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
  8   | import { copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
  9   | import { dirname } from 'node:path'
  10  | import { createInterface } from 'node:readline'
  11  | import { expect, test } from '@playwright/test'
  12  | import type { DelayRow, DiskNumbers } from '../../src/shared/diagnosis'
  13  | import type { BootRow, Change, SensorRow, ServiceEntry, StartupEntry, StartupImpactRow, TaskEntry } from '../../src/shared/slow'
  14  | import { Agent, agentAs, aside, PLACE, PROGRAMS, SHARED, TEST, exe, makeAccount, prepare, ps, run, service, sleep, psAs, startService, stopService, untilState, type Account, type Line } from './tools'
  15  | 
  16  | test.skip(process.platform !== 'win32', 'tylko Windows')
  17  | 
  18  | const HERE = `${PLACE}\\zmiany`
  19  | const PROGRAM = `${HERE}\\rs program.exe`
  20  | /** On the list of protected programs by its folder. */
  21  | const GUARDED = `${HERE}\\Tailscale\\rs.exe`
  22  | const RAW = `${PROGRAMS}\\raw.exe`
  23  | const TITLE = 'RS program testowy'
  24  | const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'
  25  | const SWITCH = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved'
  26  | const SERVICES = 'SYSTEM\\CurrentControlSet\\Services'
  27  | const MODEL = 'Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel'
  28  | const JOURNAL = `${TEST.data}\\journal\\changes`
  29  | const HELPER_KEY = 'SOFTWARE\\RegulatedSpace Test'
  30  | const TURNED_ON = '3:020000000000000000000000'
  31  | 
  32  | let agent: Agent
  33  | let me: string
  34  | let owner: Account
  35  | 
  36  | const raw = (...args: string[]): string => {
  37  |   const r = run(RAW, args)
  38  |   if (r.code !== 0) throw new Error(`raw ${args.join(' ')}: ${r.code} ${r.out}`)
  39  |   return r.out.trim()
  40  | }
  41  | const get = (hive: string, key: string, name: string): string => raw('get', hive, key, name)
  42  | const set = (hive: string, key: string, name: string, value: string): string => raw('set', hive, key, name, value)
  43  | const text = (s: string, type = 1): string => `${type}:${Buffer.from(`${s}\0`, 'utf16le').toString('hex')}`
  44  | /** raw.exe holding something until it is ended, already at it. */
  45  | async function holding(...args: string[]): Promise<ChildProcess> {
  46  |   const child = spawn(RAW, args, { stdio: ['ignore', 'pipe', 'inherit'] })
  47  |   const line = await new Promise<string>((said) => createInterface({ input: child.stdout }).once('line', said))
  48  |   expect(line).toBe('trzyma')
  49  |   return child
  50  | }
  51  | const fingerprint = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex')
  52  | 
  53  | type Told = Change & { trouble?: string }
  54  | type Did = Line & { change?: Told }
  55  | const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
  56  | async function done(cmd: string, args: Record<string, unknown>): Promise<Told> {
  57  |   const r = await ask(cmd, args)
  58  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown } })
  59  |   return r.change!
  60  | }
  61  | async function refused(cmd: string, args: Record<string, unknown>, code: string, word = ''): Promise<void> {
  62  |   const r = await ask(cmd, args)
  63  |   expect({ args, ok: r.ok, code: r.code }, String(r.error)).toEqual({ args, ok: false, code })
  64  |   expect(r.error).toContain(word)
  65  |   // What the window shows is a whole sentence.
  66  |   expect(r.error).toMatch(/^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/)
  67  | }
  68  | async function changes(): Promise<Told[]> {
  69  |   const r = await ask('changes.list')
> 70  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
      |                                ^ Error: {"re":129,"ok":false,"code":"blad","error":"Usługa pomocnika przerwała połączenie."}
  71  |   return r.entries as Told[]
  72  | }
  73  | const told = async (id: string): Promise<Told | undefined> => (await changes()).find((c) => c.id === id)
  74  | const gaps = async (): Promise<unknown> => (await ask('changes.list')).gaps
  75  | const stateOf = async (id: string): Promise<string | undefined> => (await told(id))?.state
  76  | async function list<T>(cmd: string): Promise<T[]> {
  77  |   const r = await agent.ask(cmd, {}, 180_000)
  78  |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  79  |   return r.entries as T[]
  80  | }
  81  | function install(): void {
  82  |   const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])
  83  |   if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  84  | }
  85  | async function ready(): Promise<void> {
  86  |   if (!service(TEST).exists) install()
  87  |   await startService(TEST)
  88  | }
  89  | /** An entry of the journal signed as the helper signs it, with the key only Windows and administrators can read. */
  90  | function sealed(entry: Record<string, unknown>): string {
  91  |   const body = JSON.stringify(entry).slice(0, -1), key = get('HKLM', `${HELPER_KEY}\\Signature`, 'Key')
  92  |   expect(key).toMatch(/^3:[0-9a-f]{64}$/)
  93  |   return `${body},"signature":"${createHmac('sha256', Buffer.from(key.slice(2), 'hex')).update(`changes\n${body}`).digest('hex')}"}\n`
  94  | }
  95  | 
  96  | // ------------------------------------------------------------------ what the tests make
  97  | 
  98  | interface Place {
  99  |   id: string
  100 |   hive: 'HKCU' | 'HKLM'
  101 |   /** The key of the switches. */
  102 |   switches: string
  103 |   name: string
  104 |   /** The value that starts the program, or the file of the shortcut. */
  105 |   run?: string
  106 |   file?: string
  107 | }
  108 | let PLACES: Place[] = []
  109 | const command = (args: string): string => `"${PROGRAM}" ${args}`
  110 | const switchOf = (p: Place): string => get(p.hive, p.switches, p.name)
  111 | 
  112 | function shortcut(file: string, target: string, args: string): void {
  113 |   raw('shortcut', file, target, args, HERE)
  114 | }
  115 | /** A shortcut whose target has variables: the shell would replace them already while it writes one. */
  116 | function shortcutTo(target: string): Buffer {
  117 |   const head = Buffer.alloc(76), variables = Buffer.alloc(0x314 + 4)
  118 |   head.writeUInt32LE(76, 0)
  119 |   Buffer.from('0114020000000000c000000000000046', 'hex').copy(head, 4)
  120 |   head.writeUInt32LE(0x280, 20)
  121 |   variables.writeUInt32LE(0x314, 0)
  122 |   variables.writeUInt32LE(0xa0000001, 4)
  123 |   variables.write(target, 8, 'latin1')
  124 |   variables.write(target, 8 + 260, 'utf16le')
  125 |   return Buffer.concat([head, variables])
  126 | }
  127 | function makeEntries(): void {
  128 |   for (const p of PLACES) {
  129 |     if (p.run) set(p.hive, p.run, p.name, text(command('/x "a b"')))
  130 |     else {
  131 |       rmSync(p.file!, { force: true })
  132 |       shortcut(p.file!, PROGRAM, '/x "zażółć"')
  133 |     }
  134 |     set(p.hive, p.switches, p.name, '-')
  135 |   }
  136 | }
  137 | const TASKS = '\\RS zmiany'
  138 | const taskFile = (path: string): string => `C:\\Windows\\System32\\Tasks${path}`
  139 | const taskXml = (body: string, settings: string): string => `<?xml version="1.0" encoding="UTF-16"?>
  140 | <Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers><LogonTrigger><Enabled>false</Enabled></LogonTrigger></Triggers>${settings}<Actions><Exec><Command>${body}</Command></Exec></Actions></Task>`
  141 | function makeTask(name: string, program: string, settings = '<Settings><Enabled>true</Enabled></Settings>', rights = '-'): string {
  142 |   writeFileSync(`${HERE}\\zadanie.xml`, `\ufeff${taskXml(program, settings)}`, 'utf16le')
  143 |   raw('task-make', `${TASKS}\\${name}`, `${HERE}\\zadanie.xml`, rights)
  144 |   return `${TASKS}\\${name}`
  145 | }
  146 | /** Written once by Windows itself: it puts a definition in its own words when it switches a task. */
  147 | function settled(path: string): string {
  148 |   raw('task-switch', path, 'off')
  149 |   raw('task-switch', path, 'on')
  150 |   return path
  151 | }
  152 | const dropTasks = (folder: string): string => raw('tasks-drop', folder)
  153 | const ownTasks = async (): Promise<TaskEntry[]> => (await list<TaskEntry>('tasks.list')).filter((t) => t.path.startsWith('\\RegulatedSpace Test\\'))
  154 | function makeService(name: string, program: string, start: string, delayed = '-'): string {
  155 |   run('sc.exe', ['delete', name])
  156 |   const r = run('sc.exe', ['create', name, 'binPath=', `"${program}" service`, 'start=', start, 'DisplayName=', `RS usługa ${name}`])
  157 |   if (r.code !== 0) throw new Error(r.out)
  158 |   set('HKLM', `${SERVICES}\\${name}`, 'DelayedAutostart', delayed)
  159 |   return `service:${name}`
  160 | }
  161 | const OURS = ['RsZmianyAuto', 'RsZmianyZero', 'RsZmianyPozno', 'RsZmianyReczna', 'RsZmianyStraz']
  162 | /** As Windows' service manager has it in its memory. */
  163 | const startOf = (name: string): string => /START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', name]).out)![1]!.replace(/\s+/g, ' ').trim()
  164 | 
  165 | function clean(): void {
  166 |   for (const p of PLACES) {
  167 |     if (p.run) set(p.hive, p.run, p.name, '-')
  168 |     else rmSync(p.file!, { force: true })
  169 |     set(p.hive, p.switches, p.name, '-')
  170 |   }
```