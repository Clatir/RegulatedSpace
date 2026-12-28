# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany.spec.ts >> dziennik: pełna wartość przed zmianą, uszkodzony wpis nie zasłania innych
- Location: tests\windows\system-zmiany.spec.ts:692:1

# Error details

```
Error: expect(received).toMatch(expected)

Expected pattern: /^3:[0-9a-f]{64}$/
Received string:  "-"
```

# Test source

```ts
  1   | /**
  2   |  * The changes of „Co zamula” on real Windows (docs/kontrakty.md 5): every one of them undone to the byte, met by somebody
  3   |  * else's change, refused, and broken off between the journal and the system. The machine gets only entries this file makes
  4   |  * and takes away again. The programs of all of them lie in the place of the test: the test helper touches nothing else.
  5   |  */
  6   | import { spawn } from 'node:child_process'
  7   | import { createHash, createHmac } from 'node:crypto'
  8   | import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
  9   | import { dirname } from 'node:path'
  10  | import { createInterface } from 'node:readline'
  11  | import { expect, test } from '@playwright/test'
  12  | import type { BootRow, Change, SensorRow, ServiceEntry, StartupEntry, StartupImpactRow, TaskEntry } from '../../src/shared/slow'
  13  | import { Agent, agentAs, aside, PLACE, PROGRAMS, SHARED, TEST, exe, makeAccount, prepare, ps, run, service, sleep, startService, stopService, untilState, type Account, type Line } from './tools'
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
  43  | const fingerprint = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex')
  44  | 
  45  | type Told = Change & { trouble?: string }
  46  | type Did = Line & { change?: Told }
  47  | const ask = (cmd: string, args: Record<string, unknown> = {}): Promise<Did> => agent.service(cmd, args) as Promise<Did>
  48  | async function done(cmd: string, args: Record<string, unknown>): Promise<Told> {
  49  |   const r = await ask(cmd, args)
  50  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true, change: { id: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown } })
  51  |   return r.change!
  52  | }
  53  | async function refused(cmd: string, args: Record<string, unknown>, code: string, word = ''): Promise<void> {
  54  |   const r = await ask(cmd, args)
  55  |   expect({ args, ok: r.ok, code: r.code }, String(r.error)).toEqual({ args, ok: false, code })
  56  |   expect(r.error).toContain(word)
  57  |   // What the window shows is a whole sentence.
  58  |   expect(r.error).toMatch(/^[A-ZĄĆĘŁŃÓŚŹŻ„][\s\S]*[.!]$/)
  59  | }
  60  | async function changes(): Promise<Told[]> {
  61  |   const r = await ask('changes.list')
  62  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  63  |   return r.entries as Told[]
  64  | }
  65  | const told = async (id: string): Promise<Told | undefined> => (await changes()).find((c) => c.id === id)
  66  | const gaps = async (): Promise<unknown> => (await ask('changes.list')).gaps
  67  | const stateOf = async (id: string): Promise<string | undefined> => (await told(id))?.state
  68  | async function list<T>(cmd: string): Promise<T[]> {
  69  |   const r = await agent.ask(cmd, {}, 180_000)
  70  |   expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  71  |   return r.entries as T[]
  72  | }
  73  | function install(): void {
  74  |   const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', PLACE, '--test-owner', owner.sid])
  75  |   if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  76  | }
  77  | async function ready(): Promise<void> {
  78  |   if (!service(TEST).exists) install()
  79  |   await startService(TEST)
  80  | }
  81  | /** An entry of the journal signed as the helper signs it, with the key only Windows and administrators can read. */
  82  | function sealed(entry: Record<string, unknown>): string {
  83  |   const body = JSON.stringify(entry).slice(0, -1), key = get('HKLM', `${HELPER_KEY}\\Signature`, 'Key')
> 84  |   expect(key).toMatch(/^3:[0-9a-f]{64}$/)
      |               ^ Error: expect(received).toMatch(expected)
  85  |   return `${body},"signature":"${createHmac('sha256', Buffer.from(key.slice(2), 'hex')).update(`changes\n${body}`).digest('hex')}"}\n`
  86  | }
  87  | 
  88  | // ------------------------------------------------------------------ what the tests make
  89  | 
  90  | interface Place {
  91  |   id: string
  92  |   hive: 'HKCU' | 'HKLM'
  93  |   /** The key of the switches. */
  94  |   switches: string
  95  |   name: string
  96  |   /** The value that starts the program, or the file of the shortcut. */
  97  |   run?: string
  98  |   file?: string
  99  | }
  100 | let PLACES: Place[] = []
  101 | const command = (args: string): string => `"${PROGRAM}" ${args}`
  102 | const switchOf = (p: Place): string => get(p.hive, p.switches, p.name)
  103 | 
  104 | function shortcut(file: string, target: string, args: string): void {
  105 |   raw('shortcut', file, target, args, HERE)
  106 | }
  107 | function makeEntries(): void {
  108 |   for (const p of PLACES) {
  109 |     if (p.run) set(p.hive, p.run, p.name, text(command('/x "a b"')))
  110 |     else {
  111 |       rmSync(p.file!, { force: true })
  112 |       shortcut(p.file!, PROGRAM, '/x "zażółć"')
  113 |     }
  114 |     set(p.hive, p.switches, p.name, '-')
  115 |   }
  116 | }
  117 | const TASKS = '\\RS zmiany'
  118 | const taskFile = (path: string): string => `C:\\Windows\\System32\\Tasks${path}`
  119 | const taskXml = (body: string, settings: string): string => `<?xml version="1.0" encoding="UTF-16"?>
  120 | <Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers><LogonTrigger><Enabled>false</Enabled></LogonTrigger></Triggers>${settings}<Actions><Exec><Command>${body}</Command></Exec></Actions></Task>`
  121 | function makeTask(name: string, program: string, settings = '<Settings><Enabled>true</Enabled></Settings>', rights = '-'): string {
  122 |   writeFileSync(`${HERE}\\zadanie.xml`, `\ufeff${taskXml(program, settings)}`, 'utf16le')
  123 |   raw('task-make', `${TASKS}\\${name}`, `${HERE}\\zadanie.xml`, rights)
  124 |   return `${TASKS}\\${name}`
  125 | }
  126 | /** Written once by Windows itself: it puts a definition in its own words when it switches a task. */
  127 | function settled(path: string): string {
  128 |   raw('task-switch', path, 'off')
  129 |   raw('task-switch', path, 'on')
  130 |   return path
  131 | }
  132 | const dropTasks = (folder: string): string => raw('tasks-drop', folder)
  133 | const ownTasks = async (): Promise<TaskEntry[]> => (await list<TaskEntry>('tasks.list')).filter((t) => t.path.startsWith('\\RegulatedSpace Test\\'))
  134 | function makeService(name: string, program: string, start: string, delayed = '-'): string {
  135 |   run('sc.exe', ['delete', name])
  136 |   const r = run('sc.exe', ['create', name, 'binPath=', `"${program}" service`, 'start=', start, 'DisplayName=', `RS usługa ${name}`])
  137 |   if (r.code !== 0) throw new Error(r.out)
  138 |   set('HKLM', `${SERVICES}\\${name}`, 'DelayedAutostart', delayed)
  139 |   return `service:${name}`
  140 | }
  141 | const OURS = ['RsZmianyAuto', 'RsZmianyZero', 'RsZmianyPozno', 'RsZmianyReczna', 'RsZmianyStraz']
  142 | /** As Windows' service manager has it in its memory. */
  143 | const startOf = (name: string): string => /START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', name]).out)![1]!.replace(/\s+/g, ' ').trim()
  144 | 
  145 | function clean(): void {
  146 |   for (const p of PLACES) {
  147 |     if (p.run) set(p.hive, p.run, p.name, '-')
  148 |     else rmSync(p.file!, { force: true })
  149 |     set(p.hive, p.switches, p.name, '-')
  150 |   }
  151 |   for (const n of OURS) run('sc.exe', ['delete', n])
  152 |   dropTasks(TASKS)
  153 |   dropTasks('\\RegulatedSpace Test')
  154 |   raw('remove', 'HKCU', `${MODEL}\\SystemAppData\\Rs.Test_abcdefghjkmnp`)
  155 |   raw('remove', 'HKCU', `${MODEL}\\Repository\\Packages\\Rs.Test_1.0.0.0_x64__abcdefghjkmnp`)
  156 |   raw('remove', 'HKCU', 'Software\\RS zmiany')
  157 | }
  158 | 
  159 | test.beforeAll(async () => {
  160 |   prepare()
  161 |   mkdirSync(dirname(GUARDED), { recursive: true })
  162 |   if (!existsSync(RAW)) {
  163 |     const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', `/out:${RAW}`, 'helper\\tests\\slow-windows\\Raw.cs'])
  164 |     if (r.code !== 0) throw new Error(r.out)
  165 |   }
  166 |   for (const f of [PROGRAM, GUARDED]) if (!existsSync(f)) copyFileSync(RAW, f)
  167 |   owner = makeAccount('rs-wlasciciel')
  168 |   me = /S-1-5-21-[\d-]+/.exec(run('whoami.exe', ['/user']).out)![0]
  169 |   const [mine, common] = [process.env.APPDATA, process.env.ProgramData].map((d) => `${d}\\Microsoft\\Windows\\Start Menu\\Programs\\Startup`) as [string, string]
  170 |   const link = 'RS skrót.lnk'
  171 |   PLACES = [
  172 |     { id: 'run-user:RS wpis', hive: 'HKCU', run: RUN, switches: `${SWITCH}\\Run`, name: 'RS wpis' },
  173 |     { id: 'run-machine:RS wpis', hive: 'HKLM', run: RUN, switches: `${SWITCH}\\Run`, name: 'RS wpis' },
  174 |     { id: 'run-machine-32:RS wpis', hive: 'HKLM', run: RUN.replace('Software', 'Software\\WOW6432Node'), switches: `${SWITCH}\\Run32`, name: 'RS wpis' },
  175 |     { id: `folder-user:${link}`, hive: 'HKCU', file: `${mine}\\${link}`, switches: `${SWITCH}\\StartupFolder`, name: link },
  176 |     { id: `folder-common:${link}`, hive: 'HKLM', file: `${common}\\${link}`, switches: `${SWITCH}\\StartupFolder`, name: link }
  177 |   ]
  178 |   for (const p of PLACES) if (p.file) mkdirSync(dirname(p.file), { recursive: true })
  179 |   clean()
  180 |   makeEntries()
  181 |   await ready()
  182 |   agent = Agent.open('helper-test')
  183 | })
  184 | 
```