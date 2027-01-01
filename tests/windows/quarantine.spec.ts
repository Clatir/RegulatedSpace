/**
 * The quarantine on a real Windows (docs/kontrakty.md 6): moved, brought back, attacked, cut off at every moment and removed
 * for good. Everything happens on a disk of its own (T:, a VHDX) and in C:\rs-test; the test helper refuses all the rest.
 * Windows CI only.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash, createHmac } from 'node:crypto'
import { appendFileSync, copyFileSync, cpSync, existsSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, closeSync, readFileSync, readdirSync, renameSync, rmSync, statSync, statfsSync, symlinkSync, utimesSync, writeFileSync, writeSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { F } from '../../src/shared/scanFormat'
import type { JournalEntry, PutResult, QuarantineItem, RestoreResult } from '../../src/shared/quarantine'
import { findPath } from '../../src/scan/tree'
import { ScanView } from '../../src/scan/view'
import { PLACE, PROGRAMS, Pipe, agentAs, REAL, ROOT, SHARED, TEST, Agent, exe, makeAccount, prepare, ps, psAs, run, sddl, service, sleep, startService, stopService, type Account, type Line } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

const DRIVE = 'T:\\'
const DISK = 'D:\\rs-kwarantanna.vhdx'
const HOLD = `${DRIVE}$RegulatedSpace.Quarantine Test`
const TOOL = `${ROOT}\\migawka.exe`
const POINT = `${TEST.data}\\test-point.json`

let owner: Account
let pipe: Pipe

const say = (text: string): void => {
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`)
}
/** A path Win32 leaves alone: longer than 260 characters, a name that ends with a dot or a space. */
const raw = (path: string): string => `\\\\?\\${path}`

// ------------------------------------------------------------------ the machine

function diskpart(lines: string[]): void {
  writeFileSync(`${ROOT}\\diskpart.txt`, lines.join('\r\n'))
  const r = run('diskpart.exe', ['/s', `${ROOT}\\diskpart.txt`])
  if (r.code !== 0) throw new Error(r.out)
}
function detach(file: string): void {
  if (!existsSync(file)) return
  try { diskpart([`select vdisk file=${file}`, 'detach vdisk']) } catch { /* it was not attached */ }
  rmSync(file, { force: true })
}
function attach(file: string, letter: string, fs: string): void {
  detach(file)
  diskpart([`create vdisk file=${file} maximum=900 type=expandable`, `select vdisk file=${file}`, 'attach vdisk', 'create partition primary', `format fs=${fs} quick label=RSTEST`, `assign letter=${letter}`])
  // As on the disk with Windows: without it nobody could tell a change from dates that were put back.
  if (fs !== 'ntfs') return
  const r = run('fsutil.exe', ['usn', 'createjournal', 'm=8388608', 'a=1048576', `${letter}:`])
  if (r.code !== 0) throw new Error(r.out)
}

/** Everything Windows knows about each thing of a folder except the time of the last look, one line per thing. */
const SOURCE = String.raw`
using System; using System.Collections.Generic; using System.Globalization; using System.IO; using System.Runtime.InteropServices; using System.Security.AccessControl; using System.Text; using Microsoft.Win32.SafeHandles;
static class Tool {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size);
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetKernelObjectSecurity(SafeFileHandle h, uint what, byte[] b, int size, out int needed);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Found { public uint Attributes; public long A, B, C; public uint High, Low, R0, R1; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)] public string Short; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr FindFirstFileW(string path, byte[] data);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool FindNextFileW(IntPtr h, byte[] data);
  [DllImport("kernel32.dll")] static extern bool FindClose(IntPtr h);
  [DllImport("ntdll.dll")] static extern int RtlAdjustPrivilege(int privilege, bool enable, bool thread, out bool before);
  static string Text(byte[] b, int at, int most) { StringBuilder s = new StringBuilder(); for (int i = 0; i < most; i++) { char c = (char)BitConverter.ToUInt16(b, at + i * 2); if (c == 0) break; s.Append(c); } return s.ToString(); }
  static string Plain(string t) { StringBuilder s = new StringBuilder(); foreach (char c in t) if (c < 127) s.Append(c); else s.Append("\\u" + ((int)c).ToString("x4")); return s.ToString(); }
  static void One(string full, string shown, string shortName) {
    using (SafeFileHandle h = CreateFileW(full, 0x20080, 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero)) {
      if (h.IsInvalid) { Console.WriteLine(Plain(shown) + " | BŁĄD " + Marshal.GetLastWin32Error()); return; }
      byte[] basic = new byte[40], standard = new byte[24], id = new byte[24], streams = new byte[65536], sd = new byte[65536]; int n;
      GetFileInformationByHandleEx(h, 0, basic, 40); GetFileInformationByHandleEx(h, 1, standard, 24); GetFileInformationByHandleEx(h, 18, id, 24); GetKernelObjectSecurity(h, 7, sd, sd.Length, out n);
      List<string> all = new List<string>();
      if (GetFileInformationByHandleEx(h, 7, streams, streams.Length)) for (int at = 0; ; ) { all.Add(Encoding.Unicode.GetString(streams, at + 24, BitConverter.ToInt32(streams, at + 4)) + "=" + BitConverter.ToInt64(streams, at + 8) + "/" + BitConverter.ToInt64(streams, at + 16)); int step = BitConverter.ToInt32(streams, at); if (step == 0) break; at += step; }
      all.Sort(StringComparer.Ordinal);
      Console.WriteLine(Plain(shown + " | " + BitConverter.ToUInt32(basic, 32).ToString("x") + " | " + BitConverter.ToInt64(basic, 0) + " " + BitConverter.ToInt64(basic, 16) + " " + BitConverter.ToInt64(basic, 24) + " | " + shortName + " | " + BitConverter.ToUInt32(standard, 16) + " | " + BitConverter.ToString(id, 8).Replace("-", "") + " | " + new RawSecurityDescriptor(sd, 0).GetSddlForm(AccessControlSections.Access | AccessControlSections.Owner | AccessControlSections.Group) + " | " + string.Join(" ", all.ToArray())));
    }
  }
  static void Walk(string folder, string shown) {
    byte[] d = new byte[592]; IntPtr h = FindFirstFileW(folder + "\\*", d); if (h == new IntPtr(-1)) return;
    List<string[]> below = new List<string[]>();
    do { string name = Text(d, 44, 260); if (name == "." || name == "..") continue; uint a = BitConverter.ToUInt32(d, 0); below.Add(new[] { name, Text(d, 564, 14), (a & 0x10) != 0 && (a & 0x400) == 0 ? "d" : "" }); } while (FindNextFileW(h, d));
    FindClose(h); below.Sort(delegate(string[] x, string[] y) { return string.CompareOrdinal(x[0], y[0]); });
    foreach (string[] b in below) { One(folder + "\\" + b[0], shown + "\\" + b[0], b[1]); if (b[2] == "d") Walk(folder + "\\" + b[0], shown + "\\" + b[0]); }
  }
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(SafeFileHandle h, uint code, byte[] input, int inputSize, byte[] output, int outputSize, out int got, IntPtr overlapped);
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool SetKernelObjectSecurity(SafeFileHandle h, uint what, byte[] sd);
  static SafeFileHandle Open(string path, uint access) { SafeFileHandle h = CreateFileW("\\\\?\\" + path, access, 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero); if (h.IsInvalid) throw new System.ComponentModel.Win32Exception(); return h; }
  static long Asked(SafeFileHandle h, uint code, int at) { byte[] b = new byte[1024]; int n; if (!DeviceIoControl(h, code, null, 0, b, b.Length, out n, IntPtr.Zero)) throw new System.ComponentModel.Win32Exception(); return BitConverter.ToInt64(b, at); }
  static long Usn(SafeFileHandle h) { return Asked(h, 0x900eb, 24); }
  static string Hash(byte[] b, int most) { using (System.Security.Cryptography.SHA256 h = System.Security.Cryptography.SHA256.Create()) return BitConverter.ToString(h.ComputeHash(b)).Replace("-", "").ToLowerInvariant().Substring(0, most); }
  // The mark of one file as the helper counts it (QuarantineContent.Trace): anybody can.
  static string Stamp(string path) {
    using (SafeFileHandle h = Open(path, 0x80)) {
      byte[] basic = new byte[40], standard = new byte[24], id = new byte[24];
      GetFileInformationByHandleEx(h, 0, basic, 40); GetFileInformationByHandleEx(h, 1, standard, 24); GetFileInformationByHandleEx(h, 18, id, 24);
      long[] numbers = { BitConverter.ToInt64(id, 8), BitConverter.ToInt64(basic, 0), BitConverter.ToInt64(basic, 16), BitConverter.ToInt64(basic, 24), Usn(h), BitConverter.ToUInt32(basic, 32), 0, BitConverter.ToInt64(standard, 0), BitConverter.ToUInt32(standard, 16), 0 };
      List<byte> all = new List<byte>(); foreach (long n in numbers) all.AddRange(BitConverter.GetBytes(n));
      return Hash(all.ToArray(), 16) + Hash(new byte[0], 32);
    }
  }
  static void Rights(SafeFileHandle h, string sddl) { RawSecurityDescriptor sd = new RawSecurityDescriptor(sddl); byte[] b = new byte[sd.BinaryLength]; sd.GetBinaryForm(b, 0); if (!SetKernelObjectSecurity(h, 4, b)) throw new System.ComponentModel.Win32Exception(); }
  static int Main(string[] a) {
    if (a[0] == "stamp") { Console.WriteLine(Stamp(a[1])); return 0; }
    // Backup: also what an administrator has no right to look at.
    bool before; RtlAdjustPrivilege(17, true, false, out before);
    if (a[0] == "half") { using (SafeFileHandle h = CreateFileW("\\\\?\\" + a[1] + "\\pol\ud800znaku.txt", 0x40000000, 0, IntPtr.Zero, 1, 0x80, IntPtr.Zero)) return h.IsInvalid ? Marshal.GetLastWin32Error() : 0; }
    string path = "\\\\?\\" + a[1]; byte[] d = new byte[592]; IntPtr f = FindFirstFileW(path, d); if (f == new IntPtr(-1)) { Console.WriteLine("nie ma"); return 0; } FindClose(f);
    One(path, ".", Text(d, 564, 14)); if ((BitConverter.ToUInt32(d, 0) & 0x410) == 0x10) Walk(path, "."); return 0;
  }
}`

function buildTool(): void {
  if (existsSync(TOOL)) return
  writeFileSync(`${ROOT}\\migawka.cs`, `\ufeff${SOURCE}`)
  const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/nowarn:0649,0169', `/out:${TOOL}`, `${ROOT}\\migawka.cs`])
  if (r.code !== 0) throw new Error(r.out)
}
function snap(path: string): string[] {
  const { out } = run(TOOL, ['snap', path])
  // Two equal errors would look like two equal files.
  if (/\| B.{1,2}D \d+/.test(out)) throw new Error(out)
  return out.trim().split(/\r?\n/)
}

/** The test helper with this place of the test, running, and an open pipe to it. */
async function ready(place = DRIVE): Promise<void> {
  rmSync(POINT, { force: true })
  rmSync(`${POINT}.here`, { force: true })
  const config = `${TEST.data}\\config.json`
  let changed = !pipe
  if (!service(TEST).exists || !existsSync(config) || (JSON.parse(readFileSync(config, 'utf8')) as { testRoot: string }).testRoot !== place) {
    pipe?.close()
    changed = true
    await stopService(TEST)
    const r = run(exe('helper-test', 'rs-setup'), ['install', '--test-root', place, '--test-owner', owner.sid])
    if (r.code !== 0) throw new Error(`instalacja: ${r.code} ${r.out}`)
  }
  await startService(TEST)
  if (changed || pipe.closed) pipe = await Pipe.open(TEST)
}

test.beforeAll(async () => {
  prepare()
  buildTool()
  owner = makeAccount('rs-wlasciciel')
  // His first sign-in makes his folder.
  psAs(owner, `Say 'jestem'`)
  attach(DISK, 'T', 'ntfs')
  run('fsutil.exe', ['8dot3name', 'set', 'T:', '0'])
  await ready()
})

test.afterAll(async () => {
  pipe?.close()
  mkdirSync('wyniki', { recursive: true })
  for (const f of ['service.log', 'admin.log']) if (existsSync(`${TEST.data}\\log\\${f}`)) copyFileSync(`${TEST.data}\\log\\${f}`, `wyniki\\${test.info().workerIndex}-${f}`)
  await stopService(TEST)
  // A failed test may have left things in the quarantine, and with them the helper would stay. Without its disk they are gone.
  detach(DISK)
  rmSync(`${PLACE}\\$RegulatedSpace.Quarantine Test`, { recursive: true, force: true })
  for (const [build, names] of [['helper-test', TEST], ['helper', REAL]] as const) if (service(names).exists) run(exe(build, 'rs-setup'), ['remove'])
})

test.beforeEach(async () => {
  await ready()
})

// ------------------------------------------------------------------ the commands

interface Measured {
  path: string
  dir: boolean
  record: number
  seq: number
  bytes: number
  files: number
  stamp?: string
  newest?: number
  code?: string
  error?: string
}

const LONG = 5 * 60_000
async function good(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  const r = await pipe.ask(cmd, args, LONG)
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return r
}
const measure = async (...paths: string[]): Promise<Measured[]> => (await good('files.measure', { paths })).items as Measured[]
const wish = ({ path, record, seq, bytes, files }: Measured): Record<string, unknown> => ({ path, record, seq, bytes, files })
/** And nothing in it may have changed since it was measured. */
const exact = (m: Measured): Record<string, unknown> => ({ ...wish(m), stamp: m.stamp })

async function putAs(items: Record<string, unknown>[], keep: string[] = []): Promise<PutResult[]> {
  return (await good('q.put', { items, reason: 'Test', keep })).results as PutResult[]
}
/** Every one has to succeed: a test that removes the old place next would otherwise remove the thing itself. */
async function moved(items: Record<string, unknown>[]): Promise<PutResult[]> {
  const results = await putAs(items)
  expect(results.filter((r) => !r.id)).toEqual([])
  return results
}
/** Measured and moved. */
async function put(...paths: string[]): Promise<PutResult[]> {
  const items = await measure(...paths)
  expect(items.filter((i) => i.code)).toEqual([])
  return moved(items.map(exact))
}
/** The code of the refusal for a path nothing may be done with. */
const refuse = async (path: string, keep: string[] = []): Promise<PutResult> => (await putAs([{ path, record: 5, seq: 5, bytes: 0, files: 0 }], keep))[0]!
/** For a thing that is there and would be moved, if not for the rules: with its true number, also when it was not measured. */
const attempt = async (path: string, keep: string[] = []): Promise<PutResult> => {
  const [m] = await measure(path)
  const { ino } = lstatSync(path, { bigint: true })
  return (await putAs([m!.code ? { path, record: Number(ino & 0xffff_ffff_ffffn), seq: Number(ino >> 48n), bytes: 0, files: 0 } : wish(m!)], keep))[0]!
}
const restore = async (...ids: string[]): Promise<RestoreResult[]> => (await good('q.restore', { ids })).results as RestoreResult[]
/** Everything has to come back. */
async function back(...ids: string[]): Promise<void> {
  expect((await restore(...ids)).filter((r) => r.error)).toEqual([])
}
interface Page {
  items: QuarantineItem[]
  total: number
  version: string
  gaps: string[]
}
const page = async (offset = 0): Promise<Page> => (await good('q.list', { offset })) as unknown as Page
const list = async (): Promise<QuarantineItem[]> => (await page()).items
const journal = async (limit = 500): Promise<JournalEntry[]> => (await good('journal.list', { offset: 0, limit })).entries as JournalEntry[]

interface TicketLine {
  ticketId: string
  files: number
  bytes: number
  paths: string[]
  summary: string
}
const ticket = async (...ids: string[]): Promise<TicketLine> => (await good('q.ticket', { ids })) as unknown as TicketLine
const ADMIN = `${TEST.programs}\\rs-admin.exe`
const purgeArgs = (t: { ticketId: string; files: number; bytes: number }): string[] => ['purge', '--ticket', t.ticketId, '--files', String(t.files), '--bytes', String(t.bytes)]
const purge = (t: { ticketId: string; files: number; bytes: number }): number | null => run(ADMIN, purgeArgs(t)).code

/** One command of the service, sent by the agent on the ordinary account the helper works for. */
const asOwner = (cmd: string, args: Record<string, unknown>): Line => agentAs(owner, 'helper-test', [{ send: { cmd: 'svc', call: { ...args, cmd } } }]).answers[0]!

const ownerRestores = (...ids: string[]): RestoreResult[] => asOwner('q.restore', { ids }).results as RestoreResult[]
/** Where only an administrator may write, nothing goes without the consent of Windows. */
const needsConsent = (id: string): RestoreResult => ({ id, code: 'uprawnienia', error: 'W tym miejscu może pisać tylko administrator komputera. Przywrócenie wymaga zgody Windowsa.' })
/** The consent of Windows itself, as the window has it asked for. */
const consent = (t: { ticketId: string; summary: string }): number | null => run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', t.summary]).code
const consentOf = (t: { ticketId: string }): string => `${TEST.data}\\tickets\\${t.ticketId}.allowed`
/** The same consent as if it had been given 11 minutes ago, signed as rs-admin signs it. */
function aged(t: { ticketId: string }): void {
  const given = JSON.parse(readFileSync(consentOf(t), 'utf8')) as { ticket: string }
  const body = JSON.stringify({ ticket: given.ticket.replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`) }).slice(0, -1)
  const key = Buffer.from(ps(`[BitConverter]::ToString((Get-ItemProperty 'HKLM:\\SOFTWARE\\RegulatedSpace Test\\Signature').Key).Replace('-', '')`).trim(), 'hex')
  expect(key).toHaveLength(32)
  writeFileSync(consentOf(t), `${body},"signature":"${createHmac('sha256', key).update(`zgoda\n${body}`).digest('hex')}"}\n`)
}

const ownerPuts = (items: Record<string, unknown>[]): PutResult[] => asOwner('q.put', { items, reason: 'Test', keep: [] }).results as PutResult[]
/** Things of an administrator, taken by the ordinary account with as many consents of Windows as it needs. */
async function taken(...paths: string[]): Promise<string[]> {
  const items = (await measure(...paths)).map(exact)
  expect(ownerPuts(items).map((r) => r.code)).toEqual(paths.map(() => 'uprawnienia'))
  const ids = new Map<string, string>()
  while (ids.size < items.length) {
    const before = ids.size
    const t = asOwner('q.allow', { items: items.filter((i) => !ids.has(i.path as string)), reason: 'Test', keep: [] }) as Line & TicketLine
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
    expect(consent(t)).toBe(0)
    const results = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
    expect(results.filter((r) => r.error)).toEqual([])
    expect(results.map((r) => r.path)).toEqual(t.paths)
    for (const r of results) ids.set(r.path, r.id!)
    expect(ids.size).toBeGreaterThan(before)
  }
  return paths.map((p) => ids.get(p)!)
}
type Back = Line & { ticketId: string; ids: string[]; summary: string; files: number; bytes: number }
/** Asked for by the account and agreed to by Windows. */
function returned(id: string): RestoreResult {
  const t = asOwner('q.allowBack', { ids: [id] }) as Back
  if (!t.ok) return { id, code: t.code, error: t.error }
  expect(consent(t)).toBe(0)
  return (asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[])[0]!
}
const TOUCHED = 'Ktoś miał dostęp do tej rzeczy w kwarantannie, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'

/** A fresh folder on the test disk. */
function fresh(name: string): string {
  const path = DRIVE + name
  rmSync(raw(path), { recursive: true, force: true })
  mkdirSync(path, { recursive: true })
  return path
}
function file(path: string, size: number | string = 5000): string {
  writeFileSync(raw(path), typeof size === 'string' ? size : Buffer.alloc(size, 7))
  return path
}
/** The entries on the disk, also those the list does not show. */
const held = (): string[] => (existsSync(HOLD) ? readdirSync(HOLD) : [])
const itemOf = (id: string): string => `${HOLD}\\${id}\\item`
/** The mark of one file as the service makes it, here without the service. */
const stampOf = (path: string): string => run(TOOL, ['stamp', path]).out.trim()
/** The log of changes Windows keeps of the test disk; what is not ended here ends with the test. */
function log(how: 'createjournal' | 'deletejournal'): void {
  const r = run('fsutil.exe', ['usn', how, ...(how === 'createjournal' ? ['m=8388608', 'a=1048576'] : ['/n']), 'T:'])
  if (r.code !== 0) throw new Error(r.out)
}
/** Works beside a command another account waits for: `work` (PowerShell of an administrator) as soon as the service stands at `point`. */
function meanwhile(point: string, work: string, ms = 8000, more: object = {}): () => Promise<void> {
  writeFileSync(POINT, JSON.stringify({ pause: point, ms, ...more }))
  const helper = spawn('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'; for ($i = 0; $i -lt 1200 -and -not (Test-Path -LiteralPath '${POINT}.here'); $i++) { Start-Sleep -Milliseconds 100 }; if ($i -eq 1200) { throw 'usługa nie stanęła' }; $item = @(Get-ChildItem -LiteralPath '${HOLD}' -Force)[0].FullName + '\\item'; ${work}; 'zrobione'`], { stdio: ['ignore', 'pipe', 'inherit'] })
  let said = ''
  helper.stdout!.on('data', (b) => (said += String(b)))
  const ended = new Promise<void>((go) => helper.once('exit', () => go()))
  return async () => {
    await ended
    rmSync(POINT, { force: true })
    rmSync(`${POINT}.here`, { force: true })
    expect(said).toContain('zrobione')
  }
}
/** Taken with one consent, with whatever happens on the way: the answers of the service. */
async function takenAs(paths: string[]): Promise<PutResult[]> {
  const t = asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  expect(t, JSON.stringify(t)).toMatchObject({ ok: true, paths })
  expect(consent(t)).toBe(0)
  return asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
}

// ------------------------------------------------------------------ there and back

test('folder z tym, co najtrudniejsze, wraca z kwarantanny taki sam: prawa, daty, strumienie, atrybuty, nazwy', async () => {
  const top = `${fresh('Dane')}\\Folder z bardzo długą nazwą`
  mkdirSync(top)
  file(`${top}\\zwykły plik.txt`)
  file(`${top}\\strumień.bin`)
  writeFileSync(`${top}\\strumień.bin:drugi`, Buffer.alloc(70_000, 1))
  writeFileSync(`${top}:na folderze`, 'x')
  file(`${top}\\tylko do odczytu.txt`)
  file(`${top}\\ukryty.txt`)
  run('attrib.exe', ['+R', `${top}\\tylko do odczytu.txt`])
  run('attrib.exe', ['+H', '+S', `${top}\\ukryty.txt`])
  file(`${top}\\kropka na końcu.`)
  file(`${top}\\spacja na końcu `)
  mkdirSync(raw(`${top}\\folder z kropką.`))
  file(`${top}\\folder z kropką.\\w środku.txt`)
  expect(run(TOOL, ['half', top]).code).toBe(0)
  let deep = top
  for (let i = 0; i < 12; i++) {
    deep += `\\${String(i).padStart(3, '0')} poziom o nazwie, która zajmuje sporo`
    mkdirSync(raw(deep))
  }
  expect(deep.length).toBeGreaterThan(400)
  file(`${deep}\\na dnie.txt`)
  linkSync(file(`${top}\\jeden.bin`, 20_000), `${top}\\dwa.bin`)
  ps(`
    icacls '${top}\\zwykły plik.txt' /inheritance:r /grant '*${owner.sid}:R' '*S-1-5-18:F' | Out-Null
    icacls '${top}\\ukryty.txt' /setowner '*${owner.sid}' | Out-Null
    icacls '${top}' /deny '*S-1-5-32-546:(OI)(CI)W' | Out-Null
    $i = Get-Item -LiteralPath '${top}'; $i.CreationTime = '2011-02-03 04:05:06'; $i.LastWriteTime = '2012-03-04 05:06:07'`)
  const before = snap(top)
  expect(before.length).toBeGreaterThan(22)
  expect(before[0]).toMatch(/~1/)

  const [moved] = await put(top)
  expect(existsSync(top)).toBe(false)
  // The same things, down to their numbers in the file table: moved, not copied.
  expect(snap(itemOf(moved!.id!)).slice(1)).toEqual(before.slice(1))
  expect(await list()).toMatchObject([{ id: moved!.id, path: top, dir: true, expired: false, reason: 'Test', files: 10 }])
  expect((await restore(moved!.id!))[0]).toEqual({ id: moved!.id, path: top })
  expect(snap(top)).toEqual(before)
  expect(await list()).toEqual([])
  expect(existsSync(`${HOLD}\\${moved!.id}`)).toBe(false)
})

test('pojedynczy plik: tylko do odczytu, ze strumieniem, z krótką nazwą i z drugą nazwą gdzie indziej', async () => {
  const dir = fresh('Pliki')
  const path = file(`${dir}\\Raport o długiej nazwie.docx`, 30_000)
  writeFileSync(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
  ps(`$i = Get-Item -LiteralPath '${path}'; $i.LastWriteTime = '2012-03-04 05:06:07'; $i.Attributes = 'ReadOnly'; icacls '${path}' /inheritance:r /grant '*${owner.sid}:RX' | Out-Null`)
  const before = snap(path)
  expect(before[0]).toMatch(/RAPORT~1/)
  const [moved] = await put(path)
  expect(moved!.shared).toBeUndefined()
  expect((await restore(moved!.id!))[0]!.path).toBe(path)
  expect(snap(path)).toEqual(before)

  const other = `${dir}\\x`
  linkSync(file(`${dir}\\dłuższa nazwa`, 30_000), other)
  // The shorter path is the main one: this name has no size of its own.
  expect((await measure(`${dir}\\dłuższa nazwa`, other)).map((m) => [m.files, m.bytes > 0])).toEqual([[0, false], [1, true]])
  const [half] = await put(other)
  expect(half!.shared).toBe(true)
  expect(statSync(`${dir}\\dłuższa nazwa`).size).toBe(30_000)
  await back(half!.id!)
  expect(statSync(other).nlink).toBe(2)
})

test('we wpisie kwarantanny nie ma krótkich nazw, a rzecz wraca ze swoją', async () => {
  const dir = fresh('Krotkie nazwy')
  const path = file(`${dir}\\plik o dlugiej nazwie.json`, 'a')
  const shortOf = (lines: string[], name: string): string | undefined => lines.find((l) => l.startsWith(`${name} | `))?.split(' | ')[3]
  const before = shortOf(snap(path), '.')
  // This disk gives them, or there would be nothing to see here.
  expect(before).toMatch(/~/)
  const [a] = await put(path)
  const entry = snap(`${HOLD}\\${a!.id}`)
  expect(entry.map((l) => l.split(' | ')[0]).sort()).toEqual(['.', '.\\content.bin', '.\\item', '.\\meta.json'])
  for (const name of ['.', '.\\meta.json']) expect(shortOf(entry, name), name).toBe('')
  await back(a!.id!)
  expect(shortOf(snap(path), '.')).toBe(before)
})

test('lista mówi, że miejsce nie wróci w całości, gdy plik ma drugą nazwę poza folderem', async () => {
  const dir = fresh('Dwie nazwy')
  for (const d of ['Na zewnątrz', 'W środku']) mkdirSync(`${dir}\\${d}`)
  linkSync(file(`${dir}\\Na zewnątrz\\a.bin`, 30_000), `${dir}\\druga nazwa poza folderem.bin`)
  linkSync(file(`${dir}\\W środku\\a.bin`, 30_000), `${dir}\\W środku\\b.bin`)
  const [out, inside] = await put(`${dir}\\Na zewnątrz`, `${dir}\\W środku`)
  expect([out!.shared, inside!.shared]).toEqual([true, undefined])
  const shown = async (): Promise<Record<string, boolean | undefined>> => Object.fromEntries((await list()).map((i) => [i.id, i.shared]))
  expect(await shown()).toEqual({ [out!.id!]: true, [inside!.id!]: undefined })
  // A description written before this was noted is as good as any other.
  const meta = `${HOLD}\\${out!.id}\\meta.json`
  writeFileSync(meta, readFileSync(meta, 'utf8').replace(',"shared":true', ''))
  expect(await shown()).toEqual({ [out!.id!]: undefined, [inside!.id!]: undefined })
  await back(out!.id!, inside!.id!)
})

test('przywrócenie niczego nie nadpisuje i odtwarza brakujące foldery z ich prawami', async () => {
  const dir = fresh('Powroty')
  const [a, b] = await put(file(`${dir}\\raport.txt`, 'stary'), file(`${dir}\\bez końcówki`, 'stary'))
  file(`${dir}\\raport.txt`, 'nowy')
  file(`${dir}\\raport (przywrócone).txt`, 'też nowy')
  file(`${dir}\\bez końcówki`, 'nowy')
  expect((await restore(a!.id!, b!.id!)).map((r) => r.path)).toEqual([`${dir}\\raport (przywrócone 2).txt`, `${dir}\\bez końcówki (przywrócone)`])
  expect(readFileSync(`${dir}\\raport.txt`, 'utf8')).toBe('nowy')
  expect(readFileSync(`${dir}\\raport (przywrócone).txt`, 'utf8')).toBe('też nowy')
  expect(readFileSync(`${dir}\\raport (przywrócone 2).txt`, 'utf8')).toBe('stary')
  expect(readFileSync(`${dir}\\bez końcówki (przywrócone)`, 'utf8')).toBe('stary')

  mkdirSync(`${dir}\\Zniknie\\Środek`, { recursive: true })
  ps(`icacls '${dir}\\Zniknie' /setowner '*${owner.sid}' | Out-Null; icacls '${dir}\\Zniknie' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null; icacls '${dir}\\Zniknie\\Środek' /inheritance:r /grant '*${owner.sid}:(OI)(CI)F' '*S-1-5-32-544:F' | Out-Null`)
  const deep = file(`${dir}\\Zniknie\\Środek\\plik.txt`, 'treść')
  const rights = [sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]
  const [c] = await put(deep)
  rmSync(`${dir}\\Zniknie`, { recursive: true })
  expect((await restore(c!.id!))[0]!.path).toBe(deep)
  expect([sddl(`${dir}\\Zniknie`), sddl(`${dir}\\Zniknie\\Środek`), sddl(deep)]).toEqual(rights)
})

test('plik otwarty w programie zostaje, a wynik mówi, w którym', async () => {
  const dir = fresh('Otwarte')
  mkdirSync(`${dir}\\Folder`)
  const inside = file(`${dir}\\Folder\\w środku.txt`)
  const alone = file(`${dir}\\sam.txt`)
  const wishes = (await measure(inside, alone, `${dir}\\Folder`)).map(wish)
  const holds = [openSync(inside, 'r'), openSync(alone, 'r')]
  try {
    for (const r of await putAs(wishes)) {
      expect(r, r.path).toMatchObject({ code: 'uzywane' })
      // The window adds the name by itself, so said here as well it would be there twice.
      expect(r.detail, r.path).toMatch(/node/i)
      expect(r.error, r.path).toBe('Inny program ma to otwarte. Zamknij go i spróbuj jeszcze raz.')
      expect(r.id).toBeUndefined()
    }
  } finally {
    for (const h of holds) closeSync(h)
  }
  expect(existsSync(inside) && existsSync(alone)).toBe(true)
  expect(await list()).toEqual([])
  expect((await putAs(wishes.slice(1))).map((r) => r.code)).toEqual([undefined, undefined])
  await back(...(await list()).map((i) => i.id))
})

test('wiele plików otwartych naraz nie zatrzymuje przenoszenia na minuty, a wolne idą', async () => {
  const dir = fresh('Otwarte wiele')
  const paths = Array.from({ length: 120 }, (_, i) => file(`${dir}\\${i}.txt`))
  const wishes = (await measure(...paths)).map(wish)
  const holds = paths.slice(0, 100).map((p) => openSync(p, 'r'))
  const from = performance.now()
  let results: PutResult[] = []
  try {
    results = await putAs(wishes)
  } finally {
    for (const h of holds) closeSync(h)
  }
  const ms = performance.now() - from
  console.log(`czas: q.put ze 100 otwartymi plikami ${Math.round(ms)} ms`)
  expect(results.slice(0, 100).every((r) => r.code === 'uzywane')).toBe(true)
  expect(results.slice(100).every((r) => r.id && !r.error)).toBe(true)
  // A second for each of a hundred, eight at a time, would be over twelve.
  expect(ms).toBeLessThan(9000)
  await back(...(await list()).map((i) => i.id))
})

// ------------------------------------------------------------------ the same numbers as the scan

test('files.measure podaje te same liczby co skan: strumienie, twarde dowiązania, kompresja, WOF, dziury', async () => {
  const dir = fresh('Liczby')
  for (const d of ['Strumienie', 'Nazwy', 'Nazwy\\Głębiej', 'Kompresja', 'WOF', 'Dziury', 'Duży', 'Pusty', 'Dowiązania']) mkdirSync(`${dir}\\${d}`)
  file(`${dir}\\Strumienie\\a`, 10_000)
  for (let i = 0; i < 150; i++) writeFileSync(`${dir}\\Strumienie\\a:strumień ${i}`, Buffer.alloc(i * 97, 1))
  writeFileSync(`${dir}\\Strumienie:folderu`, Buffer.alloc(50_000, 1))
  linkSync(file(`${dir}\\Nazwy\\w środku 1`, 20_000), `${dir}\\Nazwy\\Głębiej\\w środku 2`)
  linkSync(file(`${dir}\\Nazwy\\krótszy na zewnątrz`, 20_000), `${dir}\\x`)
  linkSync(file(`${dir}\\Nazwy\\y`, 20_000), `${dir}\\dłuższy na zewnątrz`)
  run('compact.exe', ['/c', `${dir}\\Kompresja`])
  file(`${dir}\\Kompresja\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  file(`${dir}\\WOF\\tekst`, 'to samo zdanie wiele razy '.repeat(40_000))
  run('fltmc.exe', ['attach', 'wof', 'T:'])
  const wof = run('compact.exe', ['/c', '/i', '/exe:xpress4k', `${dir}\\WOF\\tekst`])
  ps(`
    fsutil file createnew '${dir}\\Dziury\\d' 0 | Out-Null; fsutil sparse setflag '${dir}\\Dziury\\d' | Out-Null
    $s = [IO.File]::OpenWrite('${dir}\\Dziury\\d'); $s.SetLength(50MB); $s.Position = 30MB; $s.Write((New-Object byte[] 100000), 0, 100000); $s.Close()`)
  for (let i = 0; i < 600; i++) file(`${dir}\\Duży\\plik o dosyć długiej nazwie numer ${i}`, i)
  symlinkSync(`${dir}\\Duży`, `${dir}\\Dowiązania\\folder`, 'junction')
  symlinkSync(`${dir}\\Strumienie\\a`, `${dir}\\Dowiązania\\plik`, 'file')
  ps('Write-VolumeCache T')
  await sleep(1000)

  const started = await good('scan.start', { letter: 'T' })
  const done = await pipe.until((l) => l.scanId === started.scanId && String(l.type).startsWith('scan.') && l.type !== 'scan.progress', LONG)
  expect(done.type, JSON.stringify(done)).toBe('scan.done')
  const view = new ScanView('t', readFileSync(String(done.file)))
  await good('scan.release', { scanId: started.scanId })
  const wofNode = findPath(view.s, view.t, `${dir}\\WOF\\tekst`)
  expect(view.s.flags[wofNode]! & F.WOF, wof.out).toBeTruthy()

  const paths = [dir, ...['Strumienie', 'Strumienie\\a', 'Nazwy', 'Nazwy\\Głębiej', 'Nazwy\\w środku 1', 'Nazwy\\Głębiej\\w środku 2', 'Nazwy\\krótszy na zewnątrz', 'x', 'Nazwy\\y', 'dłuższy na zewnątrz', 'Kompresja', 'Kompresja\\tekst', 'WOF', 'WOF\\tekst', 'Dziury', 'Dziury\\d', 'Duży', 'Pusty', 'Dowiązania'].map((p) => `${dir}\\${p}`)]
  const measured = await measure(...paths)
  const scanned = paths.map((path) => {
    const i = findPath(view.s, view.t, path)
    const r = view.row(i)
    return { path, dir: r.dir, record: view.s.record[i], seq: view.s.seq[i], bytes: r.alloc, files: r.files }
  })
  expect(measured.map(({ stamp: _, newest: __, ...m }) => m)).toEqual(scanned)
  say(`files.measure = skan: ${measured.map((m) => `${m.path.slice(dir.length) || '\\'} ${m.files}/${m.bytes}`).join(', ')}`)

  // Through the agent, as the window asks; what cannot be counted says why.
  const agent = Agent.open('helper-test')
  expect((await agent.ask('files.measure', { paths: [dir, `${dir}\\nie ma`, `${dir}\\Dowiązania\\folder`, 'T:\\Windows'] })).items).toMatchObject([scanned[0], { code: 'brak' }, { code: 'odmowa' }, { code: 'brak' }])
  await agent.close()

  // And what the scan says is enough to move the thing: no measuring in between.
  const [whole] = await putAs([wish(scanned[0] as Measured)])
  expect(whole!.error).toBeUndefined()
  await back(whole!.id!)
})

test('files.measure mówi, kiedy ostatnio coś tam powstało albo się zmieniło, także głęboko i przy starej dacie zmiany', async () => {
  const dir = fresh('Daty')
  mkdirSync(`${dir}\\a\\b`, { recursive: true })
  const deep = file(`${dir}\\a\\b\\stary`, 100)
  const copied = file(`${dir}\\a\\b\\skopiowany`, 100)
  ps(`
    Get-ChildItem -LiteralPath '${dir}' -Recurse -Force | Sort-Object { -$_.FullName.Length } | ForEach-Object { $_.CreationTime = '2019-01-02 03:04:05'; $_.LastWriteTime = '2020-02-03 04:05:06' }
    (Get-Item -LiteralPath '${copied}').CreationTime = '2023-05-06 07:08:09'`)
  ps('Write-VolumeCache T')
  const [written, created] = [statSync(deep).mtimeMs, statSync(copied).birthtimeMs]
  expect((await measure(`${dir}\\a`, deep, copied)).map((m) => m.newest)).toEqual([created, written, created])
  // Something came into the folder: the folder itself says so.
  rmSync(file(`${dir}\\a\\b\\chwilowy`, 1))
  expect((await measure(`${dir}\\a`))[0]!.newest).toBeGreaterThan(created)
})

// ------------------------------------------------------------------ the guard

test('straż ścieżek odmawia tekstom, które mówią co innego, niż otwierają', async () => {
  const dir = fresh('Straz')
  mkdirSync(`${dir}\\Folder o długiej nazwie`)
  const path = file(`${dir}\\Folder o długiej nazwie\\Plik.txt`)
  const target = fresh('Cel')
  file(`${target}\\cenne.txt`, 'cenne')
  symlinkSync(target, `${dir}\\dowiązanie`, 'junction')
  symlinkSync(`${target}\\cenne.txt`, `${dir}\\symlink.txt`, 'file')
  const guid = ps(`(Get-Volume -DriveLetter T).UniqueId`)
  // So that there is something in the quarantine to ask for.
  const [kept] = await put(file(`${dir}\\w kwarantannie.txt`))
  const before = snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))
  for (const p of [
    `${dir}\\..\\Straz\\Folder o długiej nazwie\\Plik.txt`, `${dir}\\.\\Folder o długiej nazwie`, `\\\\?\\${path}`, `\\\\.\\${path}`, `${guid}Straz\\Folder o długiej nazwie`, `\\??\\${path}`, `\\\\localhost\\T$\\Straz\\Folder o długiej nazwie`,
    `${path}:strumień`, `${path}::$DATA`, path.replaceAll('\\', '/'), 'T:Straz\\x', 'T:', 'T:\\', `${dir}\\FOLDER~1`, `${dir}\\FOLDER~1\\Plik.txt`, `${dir}\\`, `${dir}\\\\Folder o długiej nazwie`, `${dir}\\Plik*.txt`,
    `${dir}\\dowiązanie`, `${dir}\\dowiązanie\\cenne.txt`, `${dir}\\symlink.txt`, HOLD, `${HOLD}\\${kept!.id}`, itemOf(kept!.id!), `${HOLD}\\${kept!.id}\\meta.json`
  ]) expect(await refuse(p), p).toMatchObject({ code: 'odmowa', error: expect.any(String) })
  // Names that are only not there.
  for (const p of [`${dir}\\Folder o długiej nazwie.`, `${path} `, `${dir}\\brak`]) expect(await refuse(p), p).toMatchObject({ code: 'brak' })
  expect(snap(DRIVE.slice(0, 2) + '\\Straz').concat(snap(target))).toEqual(before)
  // The size of letters does not matter; the answer and the list have the name from the disk.
  const [m] = await measure(path.toUpperCase().replace('T:', 't:'))
  const [r] = await putAs([wish(m!)])
  expect(r!.error).toBeUndefined()
  expect((await list())[0]!.path).toBe(path)
  await back(r!.id!, kept!.id!)
})

test('straż miejsc: system, programy, usługi, działające, repozytoria, „nie ruszać”, chmury', async () => {
  for (const d of ['Windows\\Temp', 'Program Files', 'Users\\Obcy', 'ProgramData\\x', '$Recycle.Bin\\x', 'Boot', 'Programy\\Edytor\\dane', 'Programy\\Edytor\\cache\\1', 'Uslugi\\Serwer', 'Dziala\\Program', 'Kod\\Projekt\\.git', 'Kod\\Projekt\\src', 'Praca\\Ważne', 'Dropbox\\x', 'Synchro\\.stfolder', 'Riot Vanguard', 'inetpub\\logs', 'Goly\\projekt.git\\objects', 'Goly\\projekt.git\\refs', 'Google\\My Drive\\x', 'Gry\\Epic\\Zamek\\dane', 'Gry\\Gog\\Wieza', 'Steam\\steamapps', 'Biblioteka\\steamapps\\common\\Most', 'Programy z nazwą\\Kalkulator'])
    mkdirSync(DRIVE + d, { recursive: true })
  file('T:\\Uslugi\\Serwer\\serwer.exe')
  file('T:\\bootmgr')
  file('T:\\Goly\\projekt.git\\HEAD', 'ref: refs/heads/main')
  file('T:\\Steam\\steamapps\\libraryfolders.vdf', '"libraryfolders" { "0" { "path" "T:\\\\Steam" } "1" { "path" "T:\\\\Biblioteka" } }')
  file('T:\\Biblioteka\\steamapps\\appmanifest_1.acf', '"AppState" { "appid" "1" "name" "Most testowy" "installdir" "Most" }')
  const epic = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests'
  const epicThere = existsSync('C:\\ProgramData\\Epic')
  mkdirSync(epic, { recursive: true })
  file(`${epic}\\rs-test.item`, JSON.stringify({ DisplayName: 'Zamek testowy', AppName: 'rs', InstallLocation: 'T:/Gry/Epic/Zamek' }))
  copyFileSync(process.execPath, 'T:\\Dziala\\Program\\node.exe')
  const program: ChildProcess = spawn('T:\\Dziala\\Program\\node.exe', ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', cwd: 'C:\\' })
  ps(`
    New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' -Force | New-ItemProperty -Name DisplayName -Value 'Edytor testowy' | Out-Null
    Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test' InstallLocation 'T:\\Programy\\Edytor\\'
    $short = (New-Object -ComObject Scripting.FileSystemObject).GetFolder('T:\\Programy z nazwą\\Kalkulator').ShortPath
    if ($short -notlike '*~*') { throw "brak krótkiej nazwy: $short" }
    New-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test-2' -Force | New-ItemProperty -Name DisplayName -Value 'Kalkulator testowy' | Out-Null
    Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test-2' UninstallString "$short\\usun.exe /S"
    New-Item 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\rs-test' -Force | New-ItemProperty -Name path -Value 'T:\\Gry\\Gog\\Wieza' | Out-Null
    Set-ItemProperty 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\rs-test' gameName 'Wieża testowa'
    New-Item 'HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam' -Force | New-ItemProperty -Name InstallPath -Value 'T:\\Steam' | Out-Null`)
  expect(run('sc.exe', ['create', 'rs-test-usluga', 'binPath=', 'T:\\Uslugi\\Serwer\\serwer.exe -x', 'start=', 'demand']).code).toBe(0)
  try {
    const refused: [string, RegExp][] = [
      ['T:\\Windows', /Windows/], ['T:\\Windows\\Temp', /Windows/], ['T:\\Program Files', /w całości/], ['T:\\Users', /w całości/], ['T:\\ProgramData', /w całości/], ['T:\\$Recycle.Bin\\x', /systemu/], ['T:\\Boot', /rozruchu/], ['T:\\bootmgr', /rozruchu/], ['T:\\System Volume Information', /rozruchu/],
      ['T:\\Programy', /Edytor testowy/], ['T:\\Programy\\Edytor', /Edytor testowy/], ['T:\\Programy\\Edytor\\dane', /Edytor testowy/], ['T:\\Uslugi', /rs-test-usluga/], ['T:\\Uslugi\\Serwer', /rs-test-usluga/], ['T:\\Uslugi\\Serwer\\serwer.exe', /rs-test-usluga/],
      ['T:\\Dziala', /node\.exe/], ['T:\\Dziala\\Program', /node\.exe/], ['T:\\Kod', /repozytorium/], ['T:\\Kod\\Projekt', /repozytorium/], ['T:\\Kod\\Projekt\\src', /repozytorium/], ['T:\\Dropbox', /chmur/], ['T:\\Dropbox\\x', /chmur/], ['T:\\Synchro', /synchronizowany/], ['T:\\Riot Vanguard', /Vanguard/],
      ['T:\\inetpub', /w całości/], ['T:\\Goly', /repozytorium/], ['T:\\Goly\\projekt.git', /repozytorium/], ['T:\\Goly\\projekt.git\\objects', /repozytorium/], ['T:\\Google', /synchronizowany/], ['T:\\Google\\My Drive\\x', /synchronizowany/],
      ['T:\\Gry\\Epic', /Zamek testowy/], ['T:\\Gry\\Epic\\Zamek\\dane', /Zamek testowy/], ['T:\\Gry\\Gog\\Wieza', /Wieża testowa/], ['T:\\Biblioteka', /Most testowy/], ['T:\\Biblioteka\\steamapps\\common\\Most', /Most testowy/], ['T:\\Programy z nazwą\\Kalkulator', /Kalkulator testowy/]
    ]
    for (const [path, why] of refused) {
      const r = await attempt(path)
      expect(r, path).toMatchObject({ code: 'odmowa' })
      expect(r.error, path).toMatch(why)
      expect(existsSync(path), path).toBe(true)
    }
    for (const p of ['T:\\Praca', 'T:\\Praca\\Ważne', 'T:\\praca\\ważne']) expect(await attempt(p, ['T:\\Praca\\Ważne']), p).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/nie ruszać/) })
    // Without the list nobody knows whether the window asked about them.
    for (const keep of [undefined, null, 'x', [1], ['x']]) expect(await pipe.ask('q.put', { items: [wish((await measure('T:\\Praca'))[0]!)], reason: 'x', keep }), String(keep)).toMatchObject({ ok: false, code: 'argument' })
    expect(await list()).toEqual([])
    const [cache] = await put('T:\\Programy\\Edytor\\cache\\1')
    await back(cache!.id!)
  } finally {
    program.kill()
    run('sc.exe', ['delete', 'rs-test-usluga'])
    ps(`Remove-Item 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test', 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\rs-test-2', 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\rs-test', 'HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam' -Recurse`)
    rmSync(epicThere ? `${epic}\\rs-test.item` : 'C:\\ProgramData\\Epic', { recursive: true, force: true })
    await sleep(500)
    for (const d of ['Windows', 'Program Files', 'Users', 'ProgramData', '$Recycle.Bin\\x', 'Boot', 'bootmgr', 'Programy', 'Uslugi', 'Dziala', 'Kod', 'Dropbox', 'Synchro', 'Riot Vanguard', 'inetpub', 'Goly', 'Google', 'Gry', 'Steam', 'Biblioteka', 'Programy z nazwą']) rmSync(DRIVE + d, { recursive: true, force: true })
  }
})

test('program zainstalowany przez dowiązanie: jego prawdziwy folder zostaje, a dowiązanie do sieci nikogo nie zatrzymuje', async () => {
  const dir = fresh('Dowiazane')
  for (const d of ['Program', 'Serwer\\bin', 'Trzeci\\w środku', 'Skróty']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  file(`${dir}\\Serwer\\bin\\serwer.exe`)
  file(`${dir}\\Program\\p.dll`)
  symlinkSync(`${dir}\\Program`, `${dir}\\Skróty\\Program`, 'junction')
  symlinkSync(`${dir}\\Serwer`, `${dir}\\Skróty\\Serwer`, 'junction')
  // A link to a link, and one written from where it lies.
  symlinkSync('..\\Trzeci', `${dir}\\Skróty\\Trzeci`, 'dir')
  symlinkSync(`${dir}\\Skróty\\Trzeci`, `${dir}\\Skróty\\Czwarty`, 'junction')
  // An address nobody answers at: whoever goes there waits for more than 20 seconds.
  symlinkSync('\\\\192.0.2.1\\programy\\x', `${dir}\\Skróty\\Siec`, 'dir')
  symlinkSync(`${dir}\\Skróty\\Kolo`, `${dir}\\Skróty\\Kolo`, 'junction')
  const list = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
  const entries: [string, string][] = [['Program', 'Program przez dowiązanie'], ['Czwarty\\w środku', 'Trzeci przez dwa'], ['Siec', 'Sieciowy'], ['Kolo', 'W kółko']]
  ps(entries.map(([place, name], i) => `New-Item '${list}\\rs-test-l${i}' -Force | New-ItemProperty -Name DisplayName -Value '${name}' | Out-Null; Set-ItemProperty '${list}\\rs-test-l${i}' InstallLocation '${dir}\\Skróty\\${place}'`).join('\n'))
  expect(run('sc.exe', ['create', 'rs-test-link', 'binPath=', `${dir}\\Skróty\\Serwer\\bin\\serwer.exe`, 'start=', 'demand']).code).toBe(0)
  try {
    const from = Date.now()
    for (const [path, why] of [['Program', /Program przez dowiązanie/], ['Program\\p.dll', /Program przez dowiązanie/], ['Trzeci', /Trzeci przez dwa/], ['Trzeci\\w środku', /Trzeci przez dwa/], ['Serwer', /rs-test-link/], ['Serwer\\bin\\serwer.exe', /rs-test-link/]] as const) {
      const r = await attempt(`${dir}\\${path}`)
      expect(r, path).toMatchObject({ code: 'odmowa' })
      expect(r.error, path).toMatch(why)
      expect(existsSync(`${dir}\\${path}`), path).toBe(true)
    }
    say(`dowiązania: 6 odmów w ${Date.now() - from} ms`)
    expect(Date.now() - from).toBeLessThan(15_000)
    // The agent works out the same without any right of an administrator.
    expect(psAs(owner, `New-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\RsMoj' -Force | New-ItemProperty -Name DisplayName -Value 'Mój przez dowiązanie' | Out-Null; Set-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\RsMoj' InstallLocation '${dir}\\Skróty\\Program'; Say 'gotowe'`)).toBe('gotowe')
    const programs = agentAs(owner, 'helper-test', [{ send: { cmd: 'programs.list' } }]).answers[0]!.entries as { name: string; folder: string | null }[]
    expect(programs.find((p) => p.name === 'Mój przez dowiązanie')).toMatchObject({ folder: `${dir}\\Program` })
    expect(programs.find((p) => p.name === 'Sieciowy')).toMatchObject({ folder: null })
  } finally {
    run('sc.exe', ['delete', 'rs-test-link'])
    ps(`Remove-Item '${list}\\rs-test-l*' -Recurse`)
  }
})

test('dysk z exFAT dostaje odmowę ze zdaniem, że kwarantanna tam nie działa', async () => {
  const image = 'D:\\rs-kwarantanna-exfat.vhdx'
  attach(image, 'U', 'exfat')
  try {
    writeFileSync('U:\\plik.txt', 'x')
    for (const r of [await refuse('U:\\plik.txt'), (await measure('U:\\plik.txt'))[0]!]) {
      expect(r).toMatchObject({ code: 'odmowa' })
      expect(r.error).toMatch(/exFAT.*Kwarantanna tam nie działa/)
    }
    expect(readdirSync('U:\\')).toContain('plik.txt')
    expect(readdirSync('U:\\').filter((n) => n.startsWith('$Reg'))).toEqual([])
  } finally {
    detach(image)
  }
})

// ------------------------------------------------------------------ what changed since the scan

test('inny plik pod tą samą nazwą i inna zawartość folderu: „zmienione”, nic się nie dzieje', async () => {
  const dir = fresh('Zmiany')
  mkdirSync(`${dir}\\Folder`)
  file(`${dir}\\Folder\\a`)
  const [one, folder] = await measure(file(`${dir}\\plik`), `${dir}\\Folder`)
  for (const bad of [{ ...wish(one!), seq: one!.seq + 1 }, { ...wish(one!), record: one!.record + 1 }, { ...wish(one!), bytes: one!.bytes + 4096 }, { ...wish(one!), files: 2 }, { ...wish(folder!), files: 2 }, { ...wish(folder!), bytes: 0 }])
    expect((await putAs([bad]))[0], JSON.stringify(bad)).toMatchObject({ code: 'zmienione' })
  // The same name, the same size, another file.
  renameSync(`${dir}\\plik`, `${dir}\\stary`)
  file(`${dir}\\plik`)
  file(`${dir}\\Folder\\b`)
  expect((await putAs([wish(one!), wish(folder!)])).map((r) => r.code)).toEqual(['zmienione', 'zmienione'])
  // A folder swapped for another one with the same content.
  const [again] = await measure(`${dir}\\Folder`)
  renameSync(`${dir}\\Folder`, `${dir}\\Tamten`)
  mkdirSync(`${dir}\\Folder`)
  file(`${dir}\\Folder\\a`)
  file(`${dir}\\Folder\\b`)
  expect((await putAs([wish(again!)]))[0]).toMatchObject({ code: 'zmienione' })
  expect(readdirSync(dir).sort()).toEqual(['Folder', 'Tamten', 'plik', 'stary'])
  expect(await list()).toEqual([])
  expect(held()).toEqual([])
  for (const items of [[], null, [{ path: `${dir}\\plik` }], [{ ...wish(one!), record: -1 }], [{ ...wish(one!), bytes: 1.5e300 }], [null], Array.from({ length: 2001 }, () => wish(one!))]) expect(await pipe.ask('q.put', { items, reason: 'x', keep: [] }), JSON.stringify(items)?.slice(0, 80)).toMatchObject({ ok: false, code: 'argument' })
})

const waitFor = async (path: string): Promise<void> => {
  for (const end = Date.now() + 20_000; !existsSync(path); await sleep(20)) if (Date.now() > end) throw new Error(`nie ma ${path}`)
}

test('rzecz podmieniona między sprawdzeniem a zajęciem: ani nowa rzecz, ani cel dowiązania nie znika', async () => {
  const dir = fresh('Wyscig')
  const target = fresh('Cel')
  mkdirSync(`${dir}\\a`)
  const inside = file(`${dir}\\a\\plik.txt`, 'mój')
  file(`${target}\\plik.txt`, 'cenny')
  const swapped = async (what: string, swap: () => void): Promise<void> => {
    const [m] = await measure(what)
    writeFileSync(POINT, '{"pause":"put.seen","ms":4000}')
    const answer = putAs([wish(m!)])
    // Whatever comes first: a swap that fails must not leave this answer without a listener.
    answer.catch(() => null)
    await waitFor(`${POINT}.here`)
    swap()
    expect((await answer)[0], what).toMatchObject({ code: expect.stringMatching(/^(odmowa|zmienione)$/) })
    expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
    await ready()
  }
  await swapped(inside, () => {
    // Windows itself does not let anybody rename a folder while something in it is open.
    expect(() => renameSync(`${dir}\\a`, `${dir}\\b`)).toThrow(/EPERM|EBUSY|EACCES/)
    renameSync(inside, `${inside}.mój`)
    file(inside, 'mój')
  })
  expect(readdirSync(`${dir}\\a`).sort()).toEqual(['plik.txt', 'plik.txt.mój'])
  await swapped(inside, () => {
    rmSync(inside)
    symlinkSync(`${target}\\plik.txt`, inside, 'file')
  })
  await swapped(`${dir}\\a`, () => {
    renameSync(`${dir}\\a`, `${dir}\\b`)
    symlinkSync(target, `${dir}\\a`, 'junction')
  })
  expect(readFileSync(`${dir}\\b\\plik.txt.mój`, 'utf8')).toBe('mój')
  expect(await list()).toEqual([])
})

test('między ostatnim sprawdzeniem a zmianą nazwy nikt nie podmieni ani pliku, ani folderu nad nim', async () => {
  const dir = fresh('Trzymane')
  mkdirSync(`${dir}\\a\\b`, { recursive: true })
  file(`${dir}\\a\\b\\plik.txt`, 'mój')
  for (const what of [`${dir}\\a\\b\\plik.txt`, `${dir}\\a\\b`]) {
    const [m] = await measure(what)
    writeFileSync(POINT, '{"pause":"put.checked","ms":8000}')
    const answer = putAs([wish(m!)])
    answer.catch(() => null)
    await waitFor(`${POINT}.here`)
    for (const held of [what, `${dir}\\a`]) expect(() => renameSync(held, `${held} inny`), held).toThrow(/EPERM|EBUSY|EACCES/)
    // At the same time: only one operation that changes anything. Each waits a few seconds for its turn, so both ask at once.
    const [other, third] = [await Pipe.open(TEST), await Pipe.open(TEST)]
    const refused = [other.ask('q.restore', { ids: ['0'.repeat(32)] }), third.ask('q.ticket', { ids: ['0'.repeat(32)] })]
    for (const r of await Promise.all(refused)) expect(r).toMatchObject({ ok: false, code: 'zajete' })
    expect(await other.ask('q.list')).toMatchObject({ ok: true })
    other.close()
    third.close()
    const [r] = await answer
    expect(r!.error).toBeUndefined()
    await ready()
    expect((await restore(r!.id!))[0]!.path).toBe(what)
    expect(readFileSync(`${dir}\\a\\b\\plik.txt`, 'utf8')).toBe('mój')
  }
})

test('ze znacznikiem przenosi tylko to, czego nikt nie zmienił od sprawdzenia, choćby rozmiar i liczba plików były te same', async () => {
  const dir = fresh('Znacznik')
  const folder = `${dir}\\Folder`
  mkdirSync(`${folder}\\Głębiej`, { recursive: true })
  const inside = `${folder}\\Głębiej\\plik.txt`
  const alone = `${dir}\\sam.txt`
  const both = (text: string): void => {
    for (const p of [inside, alone]) writeFileSync(p, text)
  }
  both('treść 0')
  file(`${folder}\\inny.txt`, 'inny')
  const stamps = async (): Promise<unknown[]> => (await measure(alone, folder)).map((m) => m.stamp)
  const before = await stamps()
  // To read and to copy is not to change.
  copyFileSync(alone, `${dir}\\kopia.txt`)
  cpSync(folder, `${dir}\\Kopia`, { recursive: true })
  expect(await stamps()).toEqual(before)
  const steps: [string, () => void][] = [
    ['treść tej samej długości', () => both('treść 1')],
    ['treść i dawna data zmiany', () => {
      const times = [inside, alone].map((p) => statSync(p))
      both('treść 2')
      for (const [i, p] of [inside, alone].entries()) utimesSync(p, times[i]!.atime, times[i]!.mtime)
    }],
    ['strumień', () => { for (const p of [inside, alone]) writeFileSync(`${p}:s`, 'x') }],
    ['atrybut', () => { for (const p of [inside, alone]) run('attrib.exe', ['+H', p]) }],
    ['uprawnienia', () => { for (const p of [inside, alone]) run('icacls.exe', [p, '/grant', `*${owner.sid}:R`]) }]
  ]
  for (const [what, change] of steps) {
    const items = await measure(alone, folder)
    change()
    expect((await putAs(items.map(exact))).map((r) => [r.code, r.id]), what).toEqual([['zmienione', undefined], ['zmienione', undefined]])
    expect(existsSync(alone) && existsSync(inside), what).toBe(true)
  }
  // Two files of one folder change names with each other: the same files, the same size.
  const [m] = await measure(folder)
  renameSync(`${folder}\\inny.txt`, `${folder}\\x`)
  renameSync(inside, `${folder}\\inny.txt`)
  renameSync(`${folder}\\x`, inside)
  expect((await putAs([exact(m!)]))[0]).toMatchObject({ code: 'zmienione' })
  expect(await list()).toEqual([])

  // Without the mark such a write goes unnoticed: this is what it is for.
  run('attrib.exe', ['-H', alone])
  const [old] = await measure(alone)
  writeFileSync(alone, 'treść 9')
  const [r] = await putAs([wish(old!)])
  expect(r!.error).toBeUndefined()
  await back(r!.id!)
  for (const stamp of ['', 'x', 'A'.repeat(48), 5, {}]) expect(await pipe.ask('q.put', { items: [{ ...wish(old!), stamp }], reason: 'x', keep: [] }), String(stamp)).toMatchObject({ ok: false, code: 'argument' })
})

test('znacznik nie zmienia się sam: Windows zapisuje daty folderów w tablicy plików dopiero po chwili', async () => {
  const dir = fresh('Znacznik sam')
  const paths = Array.from({ length: 100 }, (_, i) => `${dir}\\f${i}`)
  for (const p of paths) {
    mkdirSync(`${p}\\w`, { recursive: true })
    for (const n of ['p0', 'w\\p1', 'p2']) writeFileSync(`${p}\\${n}`, n)
  }
  const first = (await measure(...paths)).map((m) => m.stamp)
  for (const ms of [0, 500, 6000]) {
    await sleep(ms)
    expect((await measure(...paths)).filter((m, i) => m.stamp !== first[i]).map((m) => m.path), `po ${ms} ms`).toEqual([])
  }
  // Something was there and is gone: the folder itself says so.
  writeFileSync(`${paths[0]}\\w\\nowy`, 'x')
  rmSync(`${paths[0]}\\w\\nowy`)
  expect((await measure(paths[0]!))[0]!.stamp).not.toBe(first[0])
})

test('przeniesienie na inny dysk: kopiowanie nie zmienia znacznika, więc oryginał idzie do kwarantanny, a zmieniony w trakcie zostaje', async () => {
  const dir = fresh('Na inny dysk')
  // The test build writes below the place of the test, never into that folder itself.
  const place = `${ROOT}\\na-inny-dysk`
  const target = `${place}\\Cel`
  rmSync(place, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })
  let agent = Agent.open('helper-test')
  try {
    expect(await agent.ask('init')).toMatchObject({ ok: true })
    const move = async (path: string, to: string, then?: () => void): Promise<Line> => {
      const from = agent.lines.length
      const started = await agent.ask('move.start', { path, to, test: { from: DRIVE, to: place, ...(then && { pause: 'copied' }) } })
      expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
      if (then) {
        await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 60_000)
        then()
        await agent.ask('move.test.go')
      }
      return agent.until((l) => agent.lines.indexOf(l) >= from && ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type)), 120_000)
    }
    for (const name of ['Album', 'sam.bin', 'Zmieniony']) {
      const path = `${dir}\\${name}`
      if (name === 'sam.bin') writeFileSync(path, Buffer.alloc(3_000_000, 7))
      else {
        mkdirSync(`${path}\\Głębiej`, { recursive: true })
        for (const n of ['a.txt', 'Głębiej\\b.txt']) writeFileSync(`${path}\\${n}`, n)
        writeFileSync(`${path}\\a.txt:strumień`, 'x')
      }
      // The order of the window: counted, copied, given to the quarantine with the mark of the count.
      const [before] = await measure(path)
      expect(before!.stamp).toMatch(/^[0-9a-f]{48}$/)
      const done = await move(path, `${target}\\${name}`)
      expect(done).toMatchObject({ type: 'move.done', record: before!.record, seq: before!.seq })
      expect((await measure(path))[0]!.stamp, name).toBe(before!.stamp)
      if (name === 'Zmieniony') {
        writeFileSync(`${path}\\Głębiej\\b.txt`, 'nowa treść')
        expect((await putAs([exact(before!)]))[0]).toMatchObject({ code: 'zmienione' })
        expect(readFileSync(`${path}\\Głębiej\\b.txt`, 'utf8')).toBe('nowa treść')
      } else {
        const [r] = await moved([exact(before!)])
        expect(existsSync(path)).toBe(false)
        await back(r!.id!)
        expect(existsSync(path)).toBe(true)
      }
      expect(existsSync(`${target}\\${name}`)).toBe(true)
    }

    // Written to on the way and copied again: only the numbers the agent took after that let the original go.
    const written = `${dir}\\Dopisany`
    mkdirSync(written)
    for (const n of ['a.txt', 'b.txt']) writeFileSync(`${written}\\${n}`, n)
    const [before] = await measure(written)
    const done = await move(written, `${target}\\Dopisany`, () => writeFileSync(`${written}\\b.txt`, 'dopisane w trakcie'))
    expect(done, JSON.stringify(done)).toMatchObject({ type: 'move.done', fresh: { path: written, record: before!.record, seq: before!.seq, files: before!.files, stamp: expect.stringMatching(/^[0-9a-f]{48}$/) } })
    expect(readFileSync(`${target}\\Dopisany\\b.txt`, 'utf8')).toBe('dopisane w trakcie')
    expect((await putAs([exact(before!)]))[0]).toMatchObject({ code: 'zmienione' })
    const [gone] = await moved([exact(done.fresh as Measured)])
    expect(existsSync(written)).toBe(false)
    await back(gone!.id!)
    expect(readFileSync(`${written}\\b.txt`, 'utf8')).toBe('dopisane w trakcie')

    // A copy that a sudden end left behind goes away the same way, and is then forgotten.
    const started = await agent.ask('move.start', { path: `${target}\\Album`, to: `${dir}\\Kopia`, test: { from: place, to: DRIVE, pause: 'copied' } })
    expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
    await agent.until((l) => l.type === 'move.test' && l.moveId === started.moveId, 60_000)
    agent.child.kill('SIGKILL')
    await agent.gone()
    agent = Agent.open('helper-test')
    const left = async (): Promise<string[]> => ((await agent.ask('move.left')).items as { path: string }[]).map((i) => i.path)
    const [copy, ...more] = await left()
    expect(more).toEqual([])
    expect(copy!.startsWith(`${dir}\\~RegulatedSpace `), copy).toBe(true)
    const [m] = await measure(copy!)
    const [r] = await moved([exact(m!)])
    expect(existsSync(copy!)).toBe(false)
    expect(await left()).toEqual([])
    // The next tests count on an empty quarantine.
    await back(r!.id!)
  } finally {
    await agent.close()
    rmSync(place, { recursive: true, force: true })
  }
})

test('plik i folder z atrybutem rozszerzonym przechodzą całą drogę: skan, „Duplikaty”, „Przenieś”, kwarantanna, „Cofnij”', async () => {
  const dir = fresh('Z atrybutem')
  // The test build writes below the place of the test, never into that folder itself.
  const place = `${ROOT}\\z-atrybutem`
  rmSync(place, { recursive: true, force: true })
  mkdirSync(`${place}\\Cel`, { recursive: true })
  const folder = `${dir}\\Folder`
  mkdirSync(folder)
  const content = Buffer.alloc(300_000, 5)
  const paths = [`${dir}\\uruchomiony.exe`, `${folder}\\w środku.exe`]
  for (const p of paths) writeFileSync(p, content)
  const extra = (path: string): string => run('fsutil.exe', ['file', 'queryEA', path]).out
  // Windows gives one to every program it has checked before its start, and it may lie on a folder as well.
  for (const p of [folder, ...paths]) {
    const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/atrybut-rozszerzony.ps1'), '-Sciezka', p])
    if (r.code !== 0) throw new Error(r.out)
  }
  const before = [folder, paths[0]!].map(snap)
  const agent = Agent.open('helper-test')
  try {
    expect(await agent.ask('init')).toMatchObject({ ok: true })

    const started = await good('scan.start', { letter: 'T' })
    const scanned = await pipe.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), LONG)
    expect(scanned, JSON.stringify(scanned)).toMatchObject({ type: 'scan.done' })
    const view = new ScanView('t', readFileSync(String(scanned.file)))
    for (const p of [folder, ...paths]) {
      const node = findPath(view.s, view.t, p)
      expect(node, p).toBeGreaterThan(0)
      expect(view.s.flags[node]! & (F.CLOUD | F.RECALL), p).toBe(0)
    }

    const digests = (await agent.ask('files.digest', { runId: 'atrybut', paths, whole: true })).items as { digest?: string; error?: string }[]
    const sha = createHash('sha256').update(content).digest('hex')
    expect(digests.map((d) => d.digest ?? d.error)).toEqual([sha, sha])

    for (const [i, path] of [folder, paths[0]!].entries()) {
      const to = `${place}\\Cel\\${i}`
      const [counted] = await measure(path)
      const move = await agent.ask('move.start', { path, to, test: { from: DRIVE, to: place } })
      expect(move, JSON.stringify(move)).toMatchObject({ ok: true })
      const end = await agent.until((l) => l.moveId === move.moveId && ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type)), 120_000)
      expect(end, JSON.stringify(end)).toMatchObject({ type: 'move.done' })
      const copies = i ? [to] : [to, `${to}\\w środku.exe`]
      for (const copy of copies) expect(extra(copy), copy).toContain('RSTEST')
      expect(readFileSync(copies.at(-1)!).equals(content)).toBe(true)
      // The original, with the numbers it was counted with before the copying.
      const [gone] = await moved([exact(counted!)])
      expect(existsSync(path)).toBe(false)
      expect((await list()).map((x) => x.path)).toEqual([path])
      await back(gone!.id!)
      expect(snap(path)).toEqual(before[i])
    }
    for (const p of [folder, ...paths]) expect(extra(p), p).toContain('RSTEST')
    for (const p of paths) expect(readFileSync(p).equals(content)).toBe(true)
  } finally {
    await agent.close()
    rmSync(place, { recursive: true, force: true })
  }
})

test('files.measure przed przeniesieniem: folder programu znanego tylko z ikony jest odrzucany od razu, a sam pomiar dalej działa', async () => {
  const dir = fresh('Program z ikoną')
  mkdirSync(`${dir}\\Edytor`)
  file(`${dir}\\Edytor\\edytor.exe`, 'MZ')
  // For every account: the helper belongs to another one than the tests.
  const key = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\RsIkonaKwarantanna'
  ps(`New-Item '${key}' -Force | Out-Null; Set-ItemProperty '${key}' DisplayName 'Edytor z ikoną'; Set-ItemProperty '${key}' DisplayIcon '"${dir}\\Edytor\\edytor.exe",0'`)
  try {
    const leaving = async (path: string): Promise<Measured> => ((await good('files.measure', { paths: [path], leaving: true })).items as Measured[])[0]!
    expect(await leaving(`${dir}\\Edytor`)).toMatchObject({ code: 'odmowa', error: expect.stringContaining('„Edytor z ikoną”') })
    expect(await leaving(dir)).toMatchObject({ code: 'odmowa' })
    const [plain] = await measure(`${dir}\\Edytor`)
    expect(plain!.stamp).toMatch(/^[0-9a-f]{48}$/)
  } finally {
    ps(`Remove-Item '${key}' -Recurse -Force`)
  }
  expect((await measure(`${dir}\\Edytor`))[0]!.error).toBeUndefined()
})

test('files.measure przed przeniesieniem odmawia tam, gdzie kwarantanna potem nie weźmie oryginału: repozytorium i folder w zgodzie z chmurą', async () => {
  const dir = fresh('Przed kopiowaniem')
  const leaving = async (path: string): Promise<Measured> => ((await good('files.measure', { paths: [path], leaving: true })).items as Measured[])[0]!
  const kinds: [string, (folder: string) => void, string][] = [
    ['wysyłane', (f) => mkdirSync(`${f}\\.tmp.driveupload`), 'synchronizowany'],
    ['pobierane', (f) => mkdirSync(`${f}\\.tmp.drivedownload`), 'synchronizowany'],
    ['w zgodzie', (f) => mkdirSync(`${f}\\.sync`), 'synchronizowany'],
    ['repozytorium', (f) => mkdirSync(`${f}\\.git`), 'repozytorium'],
    ['gołe repozytorium', (f) => ['HEAD', 'objects', 'refs'].forEach((n) => (n === 'HEAD' ? void file(`${f}\\${n}`, 'ref: refs/heads/main') : mkdirSync(`${f}\\${n}`))), 'repozytorium']
  ]
  for (const [name, mark, why] of kinds) {
    const folder = `${dir}\\${name}\\Środek`
    mkdirSync(`${folder}\\Głębiej`, { recursive: true })
    const film = file(`${folder}\\Głębiej\\film.txt`, 'treść')
    expect((await leaving(film)).stamp, name).toMatch(/^[0-9a-f]{48}$/)
    mark(folder)
    // The file in it, the folder itself, and the folder that holds it.
    for (const path of [film, folder, `${dir}\\${name}`]) {
      const refused = await leaving(path)
      expect(refused, path).toMatchObject({ code: 'odmowa', error: expect.stringContaining(why) })
      // The same as after the copying, when it would be too late.
      const [m] = await measure(path)
      expect((await putAs([exact(m!)]))[0], path).toMatchObject({ code: 'odmowa', error: refused.error })
      expect(existsSync(film)).toBe(true)
    }
  }
  mkdirSync(`${dir}\\Dysk\\Mój dysk`, { recursive: true })
  const drive = file(`${dir}\\Dysk\\Mój dysk\\film.txt`, 'treść')
  for (const path of [drive, `${dir}\\Dysk\\Mój dysk`, `${dir}\\Dysk`]) expect(await leaving(path), path).toMatchObject({ code: 'odmowa', error: expect.stringContaining('synchronizowany') })
  // Somebody only counts what is there: these rules are for what is to leave.
  expect((await measure(`${dir}\\Dysk`))[0]!.stamp).toMatch(/^[0-9a-f]{48}$/)
})

test('zapis w folderze między ostatnim sprawdzeniem a zmianą nazwy: folder wraca z nową treścią', async () => {
  const dir = fresh('Ostatnia chwila')
  const folder = `${dir}\\Folder`
  mkdirSync(folder)
  const inside = file(`${folder}\\plik.txt`, 'treść 0')
  const paused = async (point: string, work: () => void): Promise<PutResult> => {
    const [m] = await measure(folder)
    writeFileSync(POINT, JSON.stringify({ pause: point, ms: 3000 }))
    const answer = putAs([exact(m!)])
    answer.catch(() => null)
    await waitFor(`${POINT}.here`)
    work()
    const [r] = await answer
    await ready()
    return r!
  }
  const r = await paused('put.checked', () => writeFileSync(inside, 'treść 1'))
  expect(r).toMatchObject({ code: 'zmienione', error: expect.stringContaining(folder) })
  expect(r.id).toBeUndefined()
  expect(readFileSync(inside, 'utf8')).toBe('treść 1')
  expect(await list()).toEqual([])
  expect(held()).toEqual([])
  expect((await journal(2)).map((e) => e.what)).toEqual(['przywrocenie', 'przeniesienie'])

  // It cannot go back, because its place is a link now: the answer says where it is.
  const target = fresh('Cel')
  const stays = await paused('put.count', () => {
    writeFileSync(`${itemOf(held()[0]!)}\\plik.txt`, 'treść 2')
    renameSync(dir, `${dir} inna`)
    symlinkSync(target, dir, 'junction')
  })
  expect(stays).toMatchObject({ code: 'zmienione', error: expect.stringContaining('leży w kwarantannie') })
  expect(await list()).toMatchObject([{ id: stays.id, path: folder }])
  expect(readdirSync(target)).toEqual([])
  rmSync(dir)
  renameSync(`${dir} inna`, dir)
  await back(stays.id!)
  expect(readFileSync(inside, 'utf8')).toBe('treść 2')
})

// ------------------------------------------------------------------ chance: one seed for every random number

const SEED = Number(process.env.RS_SEED ?? Date.now() % 1_000_000_000)
function chance(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

test('program, który bez przerwy podmienia folder na dowiązanie, nie przenosi cudzych plików', async () => {
  test.setTimeout(15 * 60_000)
  const dir = fresh('Podmiany')
  const target = fresh('Cel')
  mkdirSync(`${dir}\\real`)
  file(`${dir}\\real\\plik.txt`, 'mój')
  file(`${target}\\plik.txt`, 'cenny')
  symlinkSync(target, `${dir}\\link`, 'junction')
  const swap = `
    const fs = require('fs'), d = ${JSON.stringify(dir)}; let n = 0
    const move = (a, b) => { for (;;) try { fs.renameSync(d + '\\\\' + a, d + '\\\\' + b); return } catch (e) { if (fs.existsSync(d + '\\\\stop')) process.exit(0); if (e.code === 'ENOENT') return } }
    const wait = () => { for (const end = Date.now() + Math.random() * 30; Date.now() < end; ); }
    while (!fs.existsSync(d + '\\\\stop')) { move('real', 'a'); wait(); move('a', 'real'); move('link', 'a'); wait(); move('a', 'link'); n++ }
    fs.writeFileSync(d + '\\\\ile', String(n))`
  const [real] = await measure(`${dir}\\real`)
  const [cenny] = await measure(target)
  const worker = spawn(process.execPath, ['-e', swap], { stdio: 'inherit' })
  const codes: Record<string, number> = {}
  try {
    for (let i = 0; i < 150; i++) {
      // Even what the foreign program would like: the numbers of the target itself.
      const w = i % 3 === 0 ? cenny! : real!
      const [r] = await putAs([{ ...wish(w), path: `${dir}\\a` }])
      codes[r!.code ?? 'ok'] = (codes[r!.code ?? 'ok'] ?? 0) + 1
      expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
      if (!r!.id) continue
      expect(readFileSync(`${itemOf(r!.id)}\\plik.txt`, 'utf8')).toBe('mój')
      expect((await restore(r!.id)).map((x) => x.error)).toEqual([undefined])
      // Back under the name „a”, or beside the link that took it: the worker goes on with „real”.
      // The worker moves the names all the time, so each of these steps may find nothing.
      for (const n of readdirSync(dir)) if (n.startsWith('a')) try {
        if (readFileSync(`${dir}\\${n}\\plik.txt`, 'utf8') === 'mój') renameSync(`${dir}\\${n}`, `${dir}\\real`)
      } catch { /* the worker was faster */ }
    }
  } finally {
    file(`${dir}\\stop`)
    await new Promise((r) => worker.on('exit', r))
  }
  say(`podmiany w kółko: 150 prób, wyniki ${JSON.stringify(codes)}`)
  // Both sides of the race were seen.
  expect(codes.ok).toBeGreaterThan(0)
  expect(codes.odmowa).toBeGreaterThan(0)
  expect(readFileSync(`${target}\\plik.txt`, 'utf8')).toBe('cenny')
  expect(await list()).toEqual([])
})

// ------------------------------------------------------------------ foreign things in the quarantine

// ------------------------------------------------------------------ who else may change what lies there

const uninstall = (): number | null => run(exe('helper-test', 'rs-setup'), ['remove']).code
const strange = (): string[] => readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))

test('zmienione prawa do kwarantanny wracają i nic nie znika z listy, a opis, który ktoś mógł poprawić, wstawia plik tylko tam, gdzie właściciel sam może pisać', async () => {
  const dir = fresh('Kontynuuj')
  // A folder of the account, as Documents.
  ps(`icacls '${dir}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  const results = await put(file(`${dir}\\a.txt`, 'a'), file(`${dir}\\b.txt`, 'b'), file(`${dir}\\c.txt`, 'c'))
  const [a, b, c] = results.map((r) => r.id!)
  const rights = sddl(HOLD), entry = sddl(`${HOLD}\\${a}`)
  // „Kontynuuj” in Explorer: the account gets rights and Windows stays the owner.
  const open = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  open(HOLD)
  for (const id of [a, b]) open(`${HOLD}\\${id}`)
  expect(psAs(owner, `Say ([IO.File]::ReadAllText('${itemOf(b!)}'))`)).toBe('b')
  expect(await page()).toMatchObject({ total: 3, gaps: [] })
  expect(sddl(HOLD)).toBe(rights)
  for (const id of [a, b]) expect(sddl(`${HOLD}\\${id}`)).toBe(entry)
  expect(sddl(`${HOLD}\\${b}\\meta.json`)).not.toContain(owner.sid)
  expect(psAs(owner, `Say ([IO.File]::ReadAllText('${HOLD}\\${b}\\meta.json'))`)).toMatch(/BŁĄD UnauthorizedAccess/)
  await back(a!)
  expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')

  // While it was open, a program of the account wrote another way back into it, with the very rights that place has.
  const target = fresh('Cudze programy')
  ps(`icacls '${target}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null`)
  const meta = `${HOLD}\\${b}\\meta.json`
  const probe = file(`${target}\\wzor.txt`, 'x')
  const [sample] = await put(probe)
  const theirs = JSON.parse(readFileSync(`${HOLD}\\${sample!.id}\\meta.json`, 'utf8')) as { parents: unknown }
  await back(sample!.id!)
  open(`${HOLD}\\${b}`)
  // The file takes no rights from its folder, so it needs its own.
  ps(`icacls '${meta}' /grant '*${owner.sid}:F' | Out-Null`)
  expect(sddl(meta)).toContain(owner.sid)
  const forged = { ...(JSON.parse(readFileSync(meta, 'utf8')) as object), path: '\\Cudze programy\\b.txt', parents: theirs.parents }
  writeFileSync(`${dir}\\podmiana.json`, JSON.stringify(forged))
  expect(psAs(owner, `[IO.File]::WriteAllBytes('${meta}', [IO.File]::ReadAllBytes('${dir}\\podmiana.json')); Say 'zapisane'`)).toBe('zapisane')
  expect((await page()).total).toBe(2)
  // The rights are whole again, and that says nothing of the description.
  expect(sddl(`${HOLD}\\${b}`)).toBe(entry)
  expect(ownerRestores(b!)).toEqual([needsConsent(b!)])
  expect(readdirSync(target)).toEqual(['wzor.txt'])
  ps(`icacls '${target}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  expect(ownerRestores(b!)).toEqual([{ id: b, path: `${target}\\b.txt` }])
  expect(readFileSync(`${target}\\b.txt`, 'utf8')).toBe('b')
  await back(c!)
  expect(readFileSync(`${dir}\\c.txt`, 'utf8')).toBe('c')
})

/** As Program Files: the account reads what is there and writes nothing. */
function programFiles(name: string): string {
  const dir = fresh(name)
  ps(`icacls '${dir}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null`)
  return dir
}

/** What a program of the account writes over the entry it was let into: its own library and a way into this folder with its true rights. */
async function forgery(id: string, target: string): Promise<{ write: string; entry: string }> {
  const [sample] = await put(file(`${target}\\wzor.dll`, 'x'))
  const { parents } = JSON.parse(readFileSync(`${HOLD}\\${sample!.id}\\meta.json`, 'utf8')) as { parents: unknown }
  await back(sample!.id!)
  rmSync(`${target}\\wzor.dll`)
  const entry = `${HOLD}\\${id}`
  const forged = `${SHARED}\\${id}.json`
  writeFileSync(forged, JSON.stringify({ ...(JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as object), path: `${target.slice(2)}\\version.dll`, parents }))
  return { entry, write: `[IO.File]::WriteAllText('${entry}\\item', 'obca biblioteka'); [IO.File]::WriteAllBytes('${entry}\\meta.json', [IO.File]::ReadAllBytes('${forged}'))` }
}
/** „Kontynuuj” in Explorer: every right to the entry and all that is in it, for the account and so for its programs. */
const enter = (entry: string): void => void ps(`icacls '${entry}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; foreach ($f in 'item', 'meta.json', 'content.bin') { icacls '${entry}\\$f' /grant '*${owner.sid}:F' | Out-Null }`)

test('opis podmieniony po „Kontynuuj” nie wstawia pliku tam, gdzie może pisać tylko administrator, choćby prawa wróciły same', async () => {
  const dir = fresh('Kontynuuj sam')
  const target = programFiles('Program obcy')
  const [r] = await put(file(`${dir}\\film.txt`, 'film'))
  const { entry, write } = await forgery(r!.id!, target)
  // icacls leaves only the word that these rights are inherited on their own.
  const now = (): string[] => [entry, `${entry}\\meta.json`].map((f) => sddl(f).replace(/D:(P?)(?:AI)?\(/, 'D:$1('))
  const rights = now()
  enter(entry)
  // It takes its own rights away again, before the service looks.
  expect(psAs(owner, `${write}; foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  expect(now()).toEqual(rights)
  expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('obca biblioteka')
  const [no] = ownerRestores(r!.id!)
  expect(readdirSync(target)).toEqual([])
  expect(no).toEqual(needsConsent(r!.id!))
  // Not with a consent of Windows either: it would only say where the thing goes.
  expect(returned(r!.id!)).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/więc program nie wstawi jej w miejsce administratora/) })
  expect(readdirSync(target)).toEqual([])
  rmSync(entry, { recursive: true })
})

test('uchwyt do wpisu otwarty przed naprawą praw nie wstawia pliku tam, gdzie może pisać tylko administrator', async () => {
  const dir = fresh('Uchwyt')
  const target = programFiles('Program obcy')
  const [r] = await put(file(`${dir}\\film.txt`, 'film'))
  const { entry, write } = await forgery(r!.id!, target)
  const rights = sddl(entry)
  enter(entry)
  const go = `${SHARED}\\${r!.id}.go`
  const D = 'D:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)'
  const said = psAs(owner, `
    Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("advapi32.dll", SetLastError = true)] public static extern bool SetKernelObjectSecurity(SafeFileHandle h, uint what, byte[] sd); }'
    function Rights($text) { $sd = New-Object Security.AccessControl.RawSecurityDescriptor $text; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); if (-not [U]::SetKernelObjectSecurity($h, 2147483652, $b)) { throw "prawa: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" } }
    ${write}
    $h = [U]::CreateFileW('${entry}', 0x60000, 7, [IntPtr]::Zero, 3, 0x02000000, [IntPtr]::Zero)
    if ($h.IsInvalid) { throw 'uchwyt' }
    Say 'trzymam'
    while (-not (Test-Path -LiteralPath '${go}')) { Start-Sleep -Milliseconds 100 }
    Rights '${D}(A;OICI;FA;;;${owner.sid})'
    foreach ($f in [IO.Directory]::GetFiles('${entry}')) { if ([IO.Path]::GetFileName($f) -notin 'item', 'meta.json', 'content.bin') { [IO.File]::Delete($f) } }
    Rights '${D}'
    Say 'cofnięte'`, false)
  const heard = async (word: string): Promise<void> => {
    for (const end = Date.now() + 60_000; ; await sleep(100)) {
      const text = existsSync(said) ? readFileSync(said, 'utf8') : ''
      if (text.includes('BŁĄD')) throw new Error(text)
      if (text.includes(word)) return
      if (Date.now() > end) throw new Error(`nie powiedział „${word}”: ${text}`)
    }
  }
  await heard('trzymam')
  expect(await page()).toMatchObject({ total: 1, gaps: [] })
  expect(sddl(entry)).toBe(rights)
  writeFileSync(go, '')
  await heard('cofnięte')
  expect(sddl(entry)).toBe(rights)
  expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('obca biblioteka')
  const [no] = ownerRestores(r!.id!)
  expect(readdirSync(target)).toEqual([])
  expect(no).toEqual(needsConsent(r!.id!))
  // Not with a consent of Windows either: it would only say where the thing goes.
  expect(returned(r!.id!)).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/więc program nie wstawi jej w miejsce administratora/) })
  expect(readdirSync(target)).toEqual([])
  rmSync(entry, { recursive: true })
})

test('kwarantanna, którą ktoś przejął na własność: nic nie znika z oczu, nic nowego do niej nie trafia, a pomocnik zostaje', async () => {
  const dir = fresh('Przejeta')
  const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  const id = r!.id!
  const other = file(`${dir}\\inny.txt`, 'inny')
  const [items] = [(await measure(other)).map(wish)]
  const take = (sid: string, path = HOLD): void => void ps(`icacls '${path}' /setowner '*${sid}' /T /C | Out-Null`)
  const told = async (where: string): Promise<void> => {
    const p = await page()
    expect(p.total).toBe(0)
    const about = p.gaps.filter((g) => g.includes(id))
    expect(about).toHaveLength(1)
    expect(about[0]).toContain(`${where}\\${id}\\item`)
    expect(about[0]).toContain(`${dir}\\umowa.docx`)
  }
  take(owner.sid)
  await told(HOLD)
  const [no] = await putAs(items)
  expect(no).toMatchObject({ code: 'odmowa' })
  expect(no!.error).toContain(HOLD)
  expect(strange()).toEqual([])
  expect(held()).toEqual([id])
  expect(readFileSync(other, 'utf8')).toBe('inny')
  expect(uninstall()).toBe(19)
  // Only the entry and what is in it.
  ps(`icacls '${HOLD}' /setowner '*S-1-5-18' | Out-Null`)
  await told(HOLD)
  expect(uninstall()).toBe(19)
  // Set aside by an older version of the program, with things of the person in it.
  const old = `${HOLD}.obcy-0123abcd`
  renameSync(HOLD, old)
  await told(old)
  expect(uninstall()).toBe(19)
  renameSync(old, HOLD)
  take('S-1-5-18')
  expect(await page()).toMatchObject({ total: 1, gaps: [] })
  await back(id)
})

test('rzeczy innego konta Windowsa: lista mówi tylko, ile ich jest, a przywrócić i usunąć ich stąd nie można', async () => {
  const dir = fresh('Profil obcego')
  const mine = fresh('Moje')
  const [theirs, own] = await put(file(`${dir}\\list.txt`, 'list'), file(`${mine}\\list.txt`, 'mój'))
  const key = `HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList\\S-1-5-21-1-2-3-7777`
  ps(`New-Item '${key}' -Force | New-ItemProperty -Name ProfileImagePath -Value '${dir}' -PropertyType ExpandString | Out-Null`)
  try {
    const p = await page()
    expect(p.items.map((i) => i.id)).toEqual([own!.id])
    expect(p.total).toBe(1)
    expect(p.gaps).toHaveLength(1)
    expect(p.gaps[0]).toMatch(/^1 rzecz innego konta Windowsa/)
    expect(JSON.stringify(p)).not.toContain('Profil obcego')
    for (const cmd of ['q.ticket', 'q.restore', 'q.allowBack']) {
      const r = await pipe.ask(cmd, { ids: [theirs!.id] })
      expect(cmd !== 'q.restore' ? r : (r.results as RestoreResult[])[0], cmd).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/innego konta/) })
      expect(JSON.stringify(r), cmd).not.toContain('Profil obcego')
    }
    // The journal has a line for it, or its pages would not fit together, and the line names nothing.
    const lines = await journal(2)
    expect(lines).toMatchObject([{ path: `${mine}\\list.txt`, undo: { id: own!.id } }, { what: 'przeniesienie', summary: 'Rzecz innego konta Windowsa', path: null, undo: null }])
    // Not even its number.
    expect(lines.map((l) => 'item' in l)).toEqual([true, false])
    expect(JSON.stringify(lines)).not.toContain('Profil obcego')
    // Nor does the sentence about one whose description is not believed.
    const theirEntry = `${HOLD}\\${theirs!.id}`
    ps(`icacls '${theirEntry}' /setowner '*${owner.sid}' | Out-Null`)
    const { gaps } = await page()
    ps(`icacls '${theirEntry}' /setowner '*S-1-5-18' | Out-Null`)
    expect(gaps).toHaveLength(1)
    expect(gaps[0]).toContain(`${theirEntry}\\item`)
    expect(gaps[0]).toContain('Według opisu należy do innego konta Windowsa.')
    expect(gaps[0]).not.toContain('Profil obcego')
    await back(own!.id!)
    expect(uninstall()).toBe(19)
  } finally {
    ps(`Remove-Item '${key}' -Recurse`)
  }
  await back(theirs!.id!)
})

test('dziennik, do którego nie da się pisać (pełny dysk): lista, przywracanie i usuwanie działają, a wpisy dochodzą później', async () => {
  const dir = fresh('Pelny')
  await back((await put(file(`${dir}\\zerowy.txt`, '0')))[0]!.id!)
  const book = `${TEST.data}\\journal\\operations.jsonl`
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${book}', 'Open', 'ReadWrite', 'None'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((go) => hold.stdout!.once('data', go))
  let ids: string[] = []
  try {
    const results = await put(file(`${dir}\\a.txt`, 'a'), file(`${dir}\\b.txt`, 'b'), file(`${dir}\\c.txt`, 'c'))
    ids = results.map((r) => r.id!)
    expect(await page()).toMatchObject({ total: 3, gaps: [] })
    await back(ids[0]!)
    expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
    expect(purge(await ticket(ids[1]!))).toBe(0)
    expect((await list()).map((i) => i.id)).toEqual([ids[2]])
    await stopService(TEST)
    await ready()
    expect(await page()).toMatchObject({ total: 1, gaps: [] })
  } finally {
    hold.kill()
    await new Promise((go) => hold.once('exit', go))
  }
  await list()
  const said = (await journal()).filter((e) => e.path?.startsWith(dir)).map((e) => `${e.what} ${e.path!.slice(dir.length + 1)}`)
  for (const line of ['przywrocenie a.txt', 'usuniecie b.txt', 'przeniesienie c.txt']) expect(said.filter((s) => s === line), line).toHaveLength(1)
  await back(ids[2]!)
  expect(existsSync(HOLD)).toBe(false)
})

// ------------------------------------------------------------------ what the client itself may not move


/** As ProgramData: everybody makes folders in it and nobody touches those of the others. */
function shared(name: string): string {
  const dir = fresh(name)
  ps(`icacls '${dir}' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-3-0:(OI)(CI)(IO)F' '*S-1-5-32-545:(OI)(CI)RX' '*S-1-5-32-545:(CI)(WD,AD,WEA,WA)' | Out-Null`)
  return dir
}

test('rzecz administratora: bez zgody Windowsa zwykły program jej nie zabierze, ze zgodą tylko tę i tylko raz', async () => {
  const dir = shared('Wspolne')
  const vendor = `${dir}\\Dostawca`
  mkdirSync(vendor)
  file(`${vendor}\\aktualizacja.exe`, 9000)
  file(`${vendor}\\dane.txt`, 'dane')
  expect(psAs(owner, `Rename-Item '${vendor}' 'Zabrany'; Say 'zmieniona'`)).toMatch(/^BŁĄD/)
  const [m] = await measure(vendor)
  const items = [exact(m!)]
  const refusal = { path: vendor, code: 'uprawnienia', error: 'To należy do administratora komputera. Przeniesienie wymaga zgody Windowsa.' }
  expect(ownerPuts(items)).toEqual([refusal])
  expect(readdirSync(vendor).sort()).toEqual(['aktualizacja.exe', 'dane.txt'])
  expect(existsSync(HOLD)).toBe(false)

  // His own needs no consent: made by him in the same folder, or by an administrator in a folder of his.
  expect(psAs(owner, `[IO.Directory]::CreateDirectory('${dir}\\Moj') | Out-Null; [IO.File]::WriteAllText('${dir}\\Moj\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  ps(`icacls '${dir}\\Moj' /inheritance:r /grant '*${owner.sid}:F' '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null`)
  const theirs = file(`${dir}\\Moj\\administratora.txt`, 'x')
  ps(`icacls '${theirs}' /inheritance:r /grant '*S-1-5-32-544:F' '*${owner.sid}:R' | Out-Null`)
  const own = (await measure(theirs, `${dir}\\Moj`)).map(exact)
  const [first] = ownerPuts(own.slice(0, 1))
  expect(first!.error).toBeUndefined()
  await back(first!.id!)
  const [second] = ownerPuts([exact((await measure(`${dir}\\Moj`))[0]!)])
  expect(second!.error).toBeUndefined()
  await back(second!.id!)

  const allow = (what = items): Line & TicketLine => asOwner('q.allow', { items: what, reason: 'Test', keep: [] }) as Line & TicketLine
  const put = (id: string): Line => asOwner('q.put', { ticketId: id })
  const t = allow()
  expect(t).toMatchObject({ ok: true, files: 2, bytes: m!.bytes })
  expect(t.paths).toEqual([vendor])
  expect(t.summary).toBe(`Do kwarantanny: 2\u00a0pliki, ${(m!.bytes / 1024).toFixed(1).replace('.', ',')}\u00a0KB: ${vendor}`)
  // The ticket alone is no consent, and rs-admin moves nothing.
  expect(put(t.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  expect(run(ADMIN, ['run', '--ticket', t.ticketId, '--summary', 'inny opis']).code).toBe(32)
  const t2 = allow()
  expect(consent(t2)).toBe(0)
  expect(existsSync(vendor)).toBe(true)
  expect(sddl(consentOf(t2))).toMatch(/^O:BAG:BAD:P(AI)?\(A;;FA;;;SY\)\(A;;FA;;;BA\)$/)
  expect(psAs(owner, `[IO.File]::ReadAllText('${consentOf(t2)}'); Say 'widać'`)).toMatch(/^BŁĄD/)
  // Consented to for one account of Windows, asked for by another one.
  expect(await pipe.ask('q.put', { ticketId: t2.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  expect(existsSync(consentOf(t2))).toBe(false)

  const late = allow()
  expect(consent(late)).toBe(0)
  aged(late)
  expect(put(late.ticketId)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })

  // A forged consent: the text is right, but not who wrote it or who could have changed it.
  for (const forge of [`icacls $f /setowner '*${owner.sid}' | Out-Null`, `icacls $f /grant '*${owner.sid}:M' | Out-Null`]) {
    const f = allow()
    expect(consent(f)).toBe(0)
    ps(`$f = '${consentOf(f)}'; ${forge}`)
    expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'odmowa' })
    expect(put(f.ticketId), forge).toMatchObject({ ok: false, code: 'brak' })
  }
  // The ticket of the service itself under the name of a consent: its owner and rights are all right, but nobody has agreed.
  const unasked = allow()
  renameSync(`${TEST.data}\\tickets\\${unasked.ticketId}.json`, consentOf(unasked))
  expect(put(unasked.ticketId)).toMatchObject({ ok: false, code: 'odmowa' })
  expect(readdirSync(vendor).length).toBeGreaterThan(0)
  const other = allow()
  expect(consent(other)).toBe(0)
  const name = 'e'.repeat(32)
  renameSync(consentOf(other), consentOf({ ...other, ticketId: name }))
  expect(put(name)).toMatchObject({ ok: false, code: 'odmowa' })
  expect(asOwner('q.put', { ticketId: '..\\config' })).toMatchObject({ ok: false, code: 'argument' })
  expect(asOwner('q.put', { ticketId: name, items, reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'argument' })

  // Changed after the consent: what was consented to is not there any more.
  const stale = allow()
  expect(consent(stale)).toBe(0)
  file(`${vendor}\\dane.txt`, 'DANE')
  expect(put(stale.ticketId).results).toMatchObject([{ path: vendor, code: 'zmienione' }])
  expect(readdirSync(vendor)).toHaveLength(2)
  // Nor is a consent asked for something that would be refused anyway.
  expect(allow()).toMatchObject({ ok: false, code: 'zmienione' })
  expect(allow([{ ...exact(m!), path: 'C:\\Windows\\Temp' }])).toMatchObject({ ok: false, code: expect.stringMatching(/odmowa/) })
  expect(held()).toEqual([])

  const last = allow([exact((await measure(vendor))[0]!)])
  expect(consent(last)).toBe(0)
  const [gone] = put(last.ticketId).results as PutResult[]
  expect(gone!.error).toBeUndefined()
  expect(existsSync(vendor)).toBe(false)
  expect(put(last.ticketId)).toMatchObject({ ok: false, code: 'brak' })
  await back(gone!.id!)
  expect(readdirSync(vendor)).toHaveLength(2)
  expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
})

test('foldery pomocnika w trakcie pracy usługi: nie da się ich podmienić, a po zmianie praw usługa niczego nie robi', async () => {
  const dir = fresh('Podmiana folderu')
  const [moved] = await put(file(`${dir}\\a.txt`))
  const id = moved!.id!
  for (const f of ['scans', 'tickets', 'journal\\changes', 'journal', 'seals', 'log'].map((n) => `${TEST.data}\\${n}`).concat(TEST.data)) {
    expect(() => renameSync(f, `${f}-obok`), f).toThrow(/EPERM|EBUSY|EACCES/)
    expect(existsSync(f), f).toBe(true)
  }
  const refused = { ok: false, code: 'blad', error: expect.stringContaining('zmienione uprawnienia') as unknown }
  for (const f of ['seals', 'tickets', 'journal'].map((n) => `${TEST.data}\\${n}`)) {
    // „Kontynuuj” in the Explorer while the program is open.
    ps(`icacls '${f}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
    try {
      expect(await pipe.ask('q.restore', { ids: [id] }, LONG), f).toMatchObject(refused)
      expect(await pipe.ask('q.list', { offset: 0 }, LONG), f).toMatchObject(refused)
    } finally {
      ps(`icacls '${f}' /remove '*${owner.sid}' /T | Out-Null`)
    }
    expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  }
  await back(id)
  expect(readdirSync(dir)).toEqual(['a.txt'])
})

test('rzecz z miejsca administratora wraca tylko za zgodą Windowsa, na to samo miejsce i tylko raz', async () => {
  const dir = programFiles('Programy admina')
  const app = `${dir}\\Stary program`
  mkdirSync(`${app}\\dane\\głębiej`, { recursive: true })
  file(`${app}\\dane\\a.txt`, 'a')
  file(`${app}\\dane\\głębiej\\b.txt`, 'b')
  const loose = file(`${dir}\\luzem.txt`, 'luzem')
  const rights = [app, `${app}\\dane\\a.txt`, loose].map(sddl)
  const ids = await taken(`${app}\\dane`, loose)
  const [data, text] = ids as [string, string]
  const seals = (): string[] => readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))
  expect(seals().sort()).toEqual(ids.map((id) => `${id}.json`).sort())
  // The folder it lay in is gone as well.
  rmSync(app, { recursive: true })
  const allow = (what = ids): Back => {
    const t = asOwner('q.allowBack', { ids: what }) as Back
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true })
    return t
  }
  const consented = (what = ids): Back => {
    const t = allow(what)
    expect(consent(t)).toBe(0)
    return t
  }
  const answer = (t: Back): Line => asOwner('q.restore', { ticketId: t.ticketId })
  const nothing = (): void => {
    expect(readdirSync(dir)).toEqual([])
    expect(held().sort()).toEqual([...ids].sort())
  }
  expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  nothing()

  const first = allow()
  expect(first).toMatchObject({ ids, files: 3 })
  expect(first.summary).toMatch(/^Powrót z kwarantanny: 3\u00a0pliki, \d/)
  expect(first.summary.endsWith(`: ${app}\\dane; ${loose}`), first.summary).toBe(true)
  // The ticket alone is no consent, and rs-admin moves nothing.
  expect(answer(first)).toMatchObject({ ok: false, code: 'brak' })
  const second = consented()
  nothing()
  // For one account of Windows, asked for by another one.
  expect(await pipe.ask('q.restore', { ticketId: second.ticketId }, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/innym koncie/) })
  expect(existsSync(consentOf(second))).toBe(false)
  const late = consented()
  aged(late)
  expect(answer(late)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/ponad 10 minut/) })
  // A consent to put back takes nothing, and the other way round.
  const turned = consented()
  expect(asOwner('q.put', { ticketId: turned.ticketId })).toMatchObject({ ok: false })
  expect(answer(turned)).toMatchObject({ ok: false, code: 'brak' })
  for (const args of [{ ticketId: turned.ticketId, ids }, { ticketId: '..\\config' }]) expect(asOwner('q.restore', args)).toMatchObject({ ok: false, code: 'argument' })
  nothing()

  const changed = (r: Line, id: string): void => expect(r.results).toEqual([{ id, code: 'zmienione', error: expect.stringMatching(/^Od Twojej zgody coś się tu zmieniło/) }])
  // The name is taken now. What is there stays, and a name nobody was asked about is not used either.
  const occupied = consented([text])
  file(loose, 'nowy')
  changed(answer(occupied), text)
  expect(readdirSync(dir)).toEqual(['luzem.txt'])
  expect(readFileSync(loose, 'utf8')).toBe('nowy')
  const beside = allow([text])
  expect(beside.summary).toContain(`${dir}\\luzem (przywrócone).txt`)
  rmSync(loose)

  // Somebody has the file open so that he can give himself any right to it later: the sharing of files does not show that.
  const wait = `Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); }'; $h = [U]::CreateFileW('${itemOf(text)}', 0x60000, 7, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; 'trzymam'; Start-Sleep 120`
  const holder = spawn('powershell.exe', ['-NoProfile', '-Command', wait], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((go, fail) => {
    holder.stdout!.once('data', go)
    holder.once('exit', () => fail(new Error('uchwyt')))
  })
  const open = consented([text])
  const [busy] = answer(open).results as RestoreResult[]
  const ended = new Promise((go) => holder.once('exit', go))
  holder.kill()
  await ended
  // This answer has no other place for the name.
  expect(busy).toEqual({ id: text, code: 'uzywane', error: expect.stringMatching(/^Inny program ma to otwarte\. .* Trzyma to program: .*powershell/i) })
  nothing()

  const last = consented()
  expect(answer(last).results).toEqual([{ id: data, path: `${app}\\dane` }, { id: text, path: loose }])
  expect([app, `${app}\\dane\\a.txt`, loose].map(sddl)).toEqual(rights)
  expect(readFileSync(`${app}\\dane\\głębiej\\b.txt`, 'utf8')).toBe('b')
  expect(readFileSync(loose, 'utf8')).toBe('luzem')
  expect(existsSync(HOLD)).toBe(false)
  expect(seals()).toEqual([])
  expect(answer(last)).toMatchObject({ ok: false, code: 'brak' })
  expect(readdirSync(`${TEST.data}\\tickets`).filter((n) => n.endsWith('.allowed'))).toEqual([])
})

test('rzecz ruszona już po zgodzie Windowsa nie wraca w miejsce administratora, a usunąć ją można', async () => {
  const dir = programFiles('Po zgodzie')
  const app = `${dir}\\Program`
  mkdirSync(`${app}\\sub`, { recursive: true })
  file(`${app}\\sub\\a.dll`, 'a')
  const other = file(`${dir}\\luzem.txt`, 'luzem')
  const ids = await taken(app, other)
  const t = asOwner('q.allowBack', { ids }) as Back
  expect(consent(t)).toBe(0)
  writeFileSync(`${itemOf(ids[0]!)}\\sub\\a.dll`, 'A')
  const meta = `${HOLD}\\${ids[1]}\\meta.json`
  writeFileSync(meta, readFileSync(meta, 'utf8').replace('luzem.txt', 'inny.txt'))
  expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id) => ({ id, code: 'odmowa', error: TOUCHED })))
  expect(readdirSync(dir)).toEqual([])
  expect(purge(await ticket(...ids))).toBe(0)
  expect(await page()).toMatchObject({ total: 0, gaps: [] })
  expect(readdirSync(`${TEST.data}\\seals`).filter((n) => ids.includes(n.slice(0, 32)))).toEqual([])
})

// ------------------------------------------------------------------ what comes back to a place of an administrator

/** Everything `SetFileInformationByHandle` can put back, the time of the last change included. */
const dates = (path: string, work: string): void => void ps(`
  Add-Type 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public static class U { [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int what, byte[] b, int size); [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetFileInformationByHandle(SafeFileHandle h, int what, byte[] b, int size); }'
  function Open { $h = [U]::CreateFileW('${path}', 0x180, 7, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero); if ($h.IsInvalid) { throw 'uchwyt' }; $h }
  $b = New-Object byte[] 40; $h = Open; if (-not [U]::GetFileInformationByHandleEx($h, 0, $b, 40)) { throw 'daty' }; $h.Dispose()
  ${work}
  $h = Open; if (-not [U]::SetFileInformationByHandle($h, 0, $b, 40)) { throw 'daty z powrotem' }; $h.Dispose()`)

test('w miejsce administratora za zgodą wraca tylko rzecz, której w kwarantannie nikt nie ruszył', async () => {
  const dir = programFiles('Miejsce administratora')
  const target = fresh('Folder konta')
  const program = (name: string): string => {
    const app = `${dir}\\${name}`
    mkdirSync(`${app}\\sub`, { recursive: true })
    file(`${app}\\program.exe`, 'program')
    file(`${app}\\sub\\biblioteka.dll`, 'prawdziwa')
    return app
  }
  const lone = (name: string): string => {
    mkdirSync(`${dir}\\${name}\\plugins`, { recursive: true })
    return file(`${dir}\\${name}\\plugins\\Opis programu.txt`, 'opis')
  }
  const grant = (path: string, how = 'F'): void => void ps(`icacls '${path}' /grant '*${owner.sid}:${how}' | Out-Null`)
  /** What a program of the account may write as soon as „Kontynuuj” has let it in, here without a trace in the rights. */
  const rewrite = (entry: string, change: (m: Record<string, unknown> & { parents: { security: string }[] }) => object): void => {
    const m = JSON.parse(readFileSync(`${entry}\\meta.json`, 'utf8')) as Parameters<typeof change>[0]
    writeFileSync(`${entry}\\meta.json`, JSON.stringify({ ...m, ...change(m) }))
  }
  const theirs = ps(`$sd = New-Object Security.AccessControl.RawSecurityDescriptor 'O:SYG:SYD:P(A;OICI;FA;;;${owner.sid})'; $b = New-Object byte[] $sd.BinaryLength; $sd.GetBinaryForm($b, 0); [Convert]::ToBase64String($b)`)
  const cases: [string, string, ((entry: string) => void) | null][] = [
    ['nietknięta, choć ktoś ją czytał', program('A'), null],
    ['„Kontynuuj” w Eksploratorze', program('B'), (e) => enter(e)],
    ['prawa do samej rzeczy', program('C'), (e) => grant(`${e}\\item`)],
    ['prawa do jednego folderu w środku', program('D'), (e) => grant(`${e}\\item\\sub`)],
    ['prawa do jednego pliku w środku', program('E'), (e) => grant(`${e}\\item\\sub\\biblioteka.dll`)],
    ['prawa dane i zabrane', program('F'), (e) => (grant(`${e}\\item\\sub\\biblioteka.dll`), void ps(`icacls '${e}\\item\\sub\\biblioteka.dll' /remove '*${owner.sid}' | Out-Null`))],
    ['ta sama długość i wszystkie daty z powrotem', program('G'), (e) => dates(`${e}\\item\\sub\\biblioteka.dll`, `[IO.File]::WriteAllText('${e}\\item\\sub\\biblioteka.dll', 'podmiana1')`)],
    ['prawa brakującego folderu w opisie', lone('H'), (e) => rewrite(e, (m) => ({ parents: m.parents.map((p, i) => (i === m.parents.length - 1 ? { ...p, security: theirs } : p)) }))],
    ['krótka nazwa w opisie', lone('I'), (e) => rewrite(e, () => ({ shortName: 'VERSION.DLL' }))],
    ['dowiązanie zamiast rzeczy', `${program('J')}\\sub`, (e) => (rmSync(`${e}\\item`, { recursive: true }), symlinkSync(target, `${e}\\item`, 'junction'))]
  ]
  const ids = await taken(...cases.map(([, path]) => path))
  for (const name of ['H', 'I']) rmSync(`${dir}\\${name}\\plugins`, { recursive: true })
  for (const [i, [what, path, spoil]] of cases.entries()) {
    const id = ids[i]!, entry = `${HOLD}\\${id}`
    if (spoil) spoil(entry)
    else expect(readFileSync(`${entry}\\item\\sub\\biblioteka.dll`, 'utf8') + readdirSync(`${entry}\\item`).length).toBe('prawdziwa2')
    const above = existsSync(dirname(path)) ? dirname(path) : dirname(dirname(path))
    const beside = readdirSync(above)
    const r = returned(id)
    if (!spoil) {
      expect.soft(r, what).toEqual({ id, path })
      continue
    }
    expect.soft(r, what).toEqual({ id, code: 'odmowa', error: `${path}: ${TOUCHED}` })
    expect.soft(readdirSync(above), what).toEqual(beside)
    expect.soft(held(), what).toContain(id)
  }
  for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
})

const NOT_BACK = ' więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.'

test('pieczęć napisana na nowo przez kogoś, kto dostał prawa do ich folderu, nie wstawia pliku w miejsce administratora', async () => {
  const dir = programFiles('Podrobiona pieczęć')
  const [path, second] = [file(`${dir}\\version.dll`), file(`${dir}\\druga.dll`)]
  // The account can make the mark itself: it is no secret.
  expect(stampOf(path)).toBe((await measure(path))[0]!.stamp)
  const [id, other] = (await taken(path, second)) as [string, string]
  const seals = `${TEST.data}\\seals`
  const entry = `${HOLD}\\${id}`, seal = `${seals}\\${id}.json`
  const genuine = readFileSync(seal, 'utf8')
  enter(entry)
  expect(psAs(owner, `[IO.File]::WriteAllText('${entry}\\item', 'x' * 5000); Say 'podmieniony'`)).toBe('podmieniony')
  ps(`foreach ($f in 'item', 'content.bin', 'meta.json') { icacls '${entry}\\$f' /remove '*${owner.sid}' | Out-Null }; icacls '${entry}' /remove '*${owner.sid}' | Out-Null`)
  const meta = createHash('sha256').update(readFileSync(`${entry}\\meta.json`)).digest('hex')
  const write = (text: string): void => {
    ps(`icacls '${seals}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${seal}' /grant '*${owner.sid}:F' | Out-Null`)
    expect(psAs(owner, `[IO.File]::WriteAllText('${seal}', '${text.trim()}'); Say 'zapisana'`)).toBe('zapisana')
    ps(`icacls '${seal}' /remove '*${owner.sid}' | Out-Null; icacls '${seals}' /remove '*${owner.sid}' | Out-Null`)
  }
  const refused = (what: string): void => {
    expect.soft(returned(id), what).toEqual({ id, code: 'odmowa', error: expect.stringContaining(NOT_BACK) })
    expect.soft(readdirSync(dir), what).toEqual([])
  }
  write(JSON.stringify({ ...(JSON.parse(genuine) as object), meta, stamp: stampOf(`${entry}\\item`) }))
  refused('nowy znacznik')
  write(readFileSync(`${seals}\\${other}.json`, 'utf8'))
  refused('prawdziwa pieczęć innej rzeczy')
  write(genuine)
  refused('jej własna pieczęć')
  expect(returned(other)).toEqual({ id: other, path: second })
  if (existsSync(entry)) expect(purge(await ticket(id))).toBe(0)
})

test('bez dziennika zmian na dysku rzecz administratora zostaje na miejscu, a z kwarantanny nie wraca jako nietknięta', async () => {
  const dir = programFiles('Bez dziennika')
  const mine = fresh('Moje bez dziennika')
  ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  const paths = ['a', 'b', 'c'].map((n) => file(`${dir}\\${n}.dll`))
  const [kept, again] = (await taken(paths[0]!, paths[1]!)) as [string, string]
  const before = asOwner('q.allow', { items: (await measure(paths[2]!)).map(wish), reason: 'Test', keep: [] }) as Line & TicketLine
  expect(consent(before)).toBe(0)
  const own = file(`${mine}\\moje.txt`)
  let ownId = ''
  log('deletejournal')
  try {
    const why = expect.stringMatching(/Windows nie zapisuje zmian w plikach.*[Zz]ostaje na miejscu/) as unknown
    expect.soft(asOwner('q.allow', { items: (await measure(paths[2]!)).map(exact), reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: why })
    expect.soft(asOwner('q.put', { ticketId: before.ticketId }).results).toEqual([{ path: paths[2], code: 'odmowa', error: why }])
    expect.soft(existsSync(paths[2]!)).toBe(true)
    // What the account may move itself goes as before.
    const [r] = ownerPuts((await measure(own)).map(exact))
    expect(r!.error).toBeUndefined()
    expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: own }])
    ownId = ownerPuts((await measure(own)).map(exact))[0]!.id!
    expect.soft(returned(kept)).toEqual({ id: kept, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  } finally {
    log('createjournal')
  }
  // The same bytes and the dates put back leave nothing to see now.
  dates(itemOf(again), `[IO.File]::WriteAllText('${itemOf(again)}', 'x' * 5000)`)
  for (const id of [kept, again]) expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/nie wiadomo, czy/) })
  // Taken when nothing was noted, and its place has become one of an administrator since.
  ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  expect.soft(returned(ownId)).toEqual({ id: ownId, code: 'odmowa', error: expect.stringMatching(/Windows nie zapisywał zmian w plikach/) })
  for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
})

test('zapis do pliku, który program wciąż trzyma otwarty, zmienia znacznik od razu, także bez dziennika zmian', async () => {
  const path = file(`${fresh('Otwarte do zapisu')}\\zostaje.bin`, 65536)
  const stamp = async (): Promise<string> => (await measure(path))[0]!.stamp!
  const look = async (where: string): Promise<void> => {
    const quiet = await stamp()
    const open = openSync(raw(path), 'r+')
    const seen = [quiet, await stamp()]
    try {
      // The second time too: the log of changes notes only the first of the kind until the file is closed.
      for (const byte of [1, 2]) {
        await new Promise((go) => setTimeout(go, 100))
        writeSync(open, Buffer.alloc(65536, byte), 0, 65536, 0)
        seen.push(await stamp())
      }
    } finally {
      closeSync(open)
    }
    seen.push(await stamp())
    say(`${where}: spokojny, otwarty, zapis, drugi zapis, zamknięty: ${seen.join(' ')}`)
    expect.soft(seen[1], `${where}: samo otwarcie nic nie zmienia`).toBe(quiet)
    expect.soft(seen[2], `${where}: zapis`).not.toBe(seen[1])
    expect.soft(seen[3], `${where}: drugi zapis`).not.toBe(seen[2])
    expect.soft(seen[4], `${where}: po zamknięciu`).not.toBe(quiet)
  }
  await look('z dziennikiem')
  log('deletejournal')
  try {
    await look('bez dziennika')
  } finally {
    log('createjournal')
  }
})

test('własna rzecz konta też ma pieczęć: wraca za zgodą, gdy jej miejsce należy już do administratora', async () => {
  const mine = fresh('Moje do oddania')
  ps(`icacls '${mine}' /grant '*${owner.sid}:(OI)(CI)M' | Out-Null`)
  const paths = [file(`${mine}\\moje.txt`), file(`${mine}\\ruszone.txt`)]
  const ids = ownerPuts((await measure(...paths)).map(exact)).map((r) => r.id!)
  ps(`icacls '${mine}' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null; icacls '${mine}' /remove:g '*${owner.sid}' | Out-Null`)
  expect(ownerRestores(...ids)).toEqual(ids.map(needsConsent))
  enter(`${HOLD}\\${ids[1]}`)
  expect.soft(returned(ids[0]!)).toEqual({ id: ids[0], path: paths[0] })
  expect.soft(returned(ids[1]!)).toEqual({ id: ids[1], code: 'odmowa', error: `${paths[1]}: ${TOUCHED}` })
  for (const id of held()) expect(purge(await ticket(id))).toBe(0)
})

test('dwie nazwy jednego pliku, wzięte za jedną zgodą, wracają obie: razem, po kolei i z folderu', async () => {
  const dir = programFiles('Dwie nazwy')
  const pair = (name: string): [string, string] => {
    mkdirSync(`${dir}\\${name}\\dłuższa nazwa folderu`, { recursive: true })
    const names: [string, string] = [`${dir}\\${name}\\a.dll`, `${dir}\\${name}\\dłuższa nazwa folderu\\b.dll`]
    linkSync(file(names[0], 9000), names[1])
    return names
  }
  const both = (names: string[]): void => {
    for (const n of names) expect.soft(existsSync(n) && statSync(n).nlink, n).toBe(2)
  }
  const sums = async (names: string[]): Promise<number> => (await measure(...names)).reduce((n, m) => n + m.files, 0)

  const first = pair('Razem')
  expect(await sums(first)).toBe(1)
  const ids = await taken(...first)
  // The same file in the same number on every screen, also when both of its names lie in the quarantine.
  const shown = (await list()).filter((i) => ids.includes(i.id))
  expect.soft(shown.reduce((n, i) => n + i.files, 0)).toBe(1)
  expect.soft((await ticket(...ids)).files).toBe(1)
  const t = asOwner('q.allowBack', { ids }) as Back
  expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ids, files: 1 })
  expect(consent(t)).toBe(0)
  expect.soft(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual(ids.map((id, i) => ({ id, path: first[i] })))
  both(first)

  // The other way round, and each with a consent of its own.
  const second = pair('Po kolei').reverse()
  for (const [i, id] of (await taken(...second)).entries()) expect.soft(returned(id)).toEqual({ id, path: second[i] })
  both(second)

  // One of them deep in a folder that lies in the quarantine already.
  const third = pair('Z folderem')
  const folder = `${dir}\\Z folderem\\dłuższa nazwa folderu`
  const [whole, single] = (await taken(folder, third[0])) as [string, string]
  expect.soft(returned(whole)).toEqual({ id: whole, path: folder })
  expect.soft(returned(single)).toEqual({ id: single, path: third[0] })
  both(third)
  for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
})

/** Writes `now` over the description of an entry; for `meanwhile`. */
const described = (id: string, now: string): string => {
  const copy = `${ROOT}\\opis-${id}.json`
  writeFileSync(copy, now)
  return `[IO.File]::WriteAllBytes('${HOLD}\\${id}\\meta.json', [IO.File]::ReadAllBytes('${copy}'))`
}
const descriptionOf = (id: string): string => readFileSync(`${HOLD}\\${id}\\meta.json`, 'utf8')

test('nietknięty plik wraca za zgodą, także ten bez znacznika archiwum, który Windows dopisuje przy zmianie nazwy', async () => {
  const dir = programFiles('Archiwum')
  const paths = [file(`${dir}\\ze znacznikiem.dll`), file(`${dir}\\bez znacznika.dll`)]
  ps(`attrib -A '${paths[1]}'`)
  const before = paths.map(snap)
  for (const [i, id] of (await taken(...paths)).entries()) expect.soft(returned(id)).toEqual({ id, path: paths[i] })
  expect(paths.map(snap)).toEqual(before)
})

test('opis jednej nazwy pliku zmieniony, gdy przenosi się druga, nie dostaje pieczęci', async () => {
  const dir = programFiles('Cudzy opis')
  for (const point of ['put.moved', 'restore.moved']) {
    const names = [`${dir}\\pierwsza.dll`, `${dir}\\druga.dll`] as const
    linkSync(file(names[0], 9000), names[1])
    const [first] = (await taken(names[0])) as [string]
    const other = descriptionOf(first).replace('pierwsza.dll', 'podmieniona.dll')
    expect(other).toContain('podmieniona.dll')
    let done = async (): Promise<void> => {}
    if (point === 'put.moved') done = meanwhile(point, described(first, other))
    const [r] = await takenAs([names[1]])
    expect(r!.error).toBeUndefined()
    const second = r!.id!
    if (point === 'put.moved') await done()
    const t = asOwner('q.allowBack', { ids: [second] }) as Back
    expect(consent(t)).toBe(0)
    if (point === 'restore.moved') done = meanwhile(point, described(first, other))
    expect(asOwner('q.restore', { ticketId: t.ticketId }).results).toEqual([{ id: second, path: names[1] }])
    if (point === 'restore.moved') await done()
    expect.soft(returned(first), point).toEqual({ id: first, code: 'odmowa', error: `${dir}\\podmieniona.dll: ${TOUCHED}` })
    expect.soft(readdirSync(dir), point).toEqual(['druga.dll'])
    for (const n of readdirSync(dir)) rmSync(`${dir}\\${n}`)
    for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  }
})

test('opis podmieniony między ustaleniem drogi powrotnej a sprawdzeniem pieczęci: zgoda nie pokazuje innej ścieżki niż ta, którą rzecz wraca', async () => {
  const dir = programFiles('Inna droga')
  const path = file(`${dir}\\prawdziwa.dll`)
  const [id] = (await taken(path)) as [string]
  const genuine = descriptionOf(id)
  const other = genuine.replace('prawdziwa.dll', 'podmieniona.dll')
  expect(other).not.toBe(genuine)
  for (const [what, before, after] of [['cudzy opis, potem prawdziwy', other, genuine], ['prawdziwy opis, potem cudzy', genuine, other]] as const) {
    writeFileSync(`${HOLD}\\${id}\\meta.json`, before)
    const done = meanwhile('back.way', described(id, after))
    const t = asOwner('q.allowBack', { ids: [id] }) as Back
    await done()
    let r: { code?: string } = t
    if (t.ok) {
      expect.soft(t.summary, what).toContain(path)
      expect(consent(t)).toBe(0)
      r = (asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[])[0]!
    }
    expect.soft(r.code, `${what}: ${JSON.stringify(r)}`).toBe('odmowa')
    expect.soft(readdirSync(dir), what).toEqual([])
    if (!held().includes(id)) return
  }
  // The thing itself was never touched, so with its own description it goes back.
  writeFileSync(`${HOLD}\\${id}\\meta.json`, genuine)
  expect(returned(id)).toEqual({ id, path })
})

test('gdy rzeczy nie da się policzyć po powrocie, program próbuje jeszcze raz, a potem nie mówi, że ktoś miał do niej dostęp', async () => {
  const dir = programFiles('Bez liczenia')
  const path = file(`${dir}\\a.dll`)
  for (const times of [1, 1000]) {
    const [id] = (await taken(path)) as [string]
    const t = asOwner('q.allowBack', { ids: [id] }) as Back
    expect(consent(t)).toBe(0)
    writeFileSync(POINT, JSON.stringify({ fail: 'restore.count', passes: 0, times }))
    const [r] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
    rmSync(POINT)
    if (times === 1) {
      expect.soft(r).toEqual({ id, path })
      if (r!.error) for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
      if (!existsSync(path)) file(path)
      continue
    }
    expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/odczyt przerwany przez test.*wróciła do kwarantanny/) })
    expect.soft(existsSync(path)).toBe(false)
    expect.soft(returned(id)).toEqual({ id, code: 'odmowa', error: `${path}: Przy poprzednim przywracaniu nie udało się sprawdzić, czy to nadal ta sama rzecz,${NOT_BACK}` })
    expect(purge(await ticket(id))).toBe(0)
  }
})

test('rzecz cofnięta zaraz po przeniesieniu wraca na swoje miejsce, choćby ktoś zmienił jej opis na dysku', async () => {
  const dir = programFiles('Cofnięta')
  const path = `${dir}\\Folder`
  mkdirSync(path)
  file(`${path}\\a.dll`)
  // An administrator: everything is their own, so a change in the quarantine still lets it go back.
  const [m] = await measure(path)
  const done = meanwhile('put.count', `$f = (Split-Path $item) + '\\meta.json'; [IO.File]::WriteAllText($f, [IO.File]::ReadAllText($f).Replace('Folder"', 'Obcy"')); [IO.File]::WriteAllText("$item\\a.dll", 'nowe')`)
  const [r] = await putAs([exact(m!)])
  await done()
  expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining(`wszystko wróciło na miejsce: ${path}`) })
  expect.soft(readdirSync(dir)).toEqual(['Folder'])
  expect.soft(held()).toEqual([])
})

test('rzecz administratora cofana zaraz po przeniesieniu: antywirus jej nie zatrzymuje, a ruszona po policzeniu nie wraca', async () => {
  const dir = programFiles('Cofana')
  // Without a seal it has to go back, and that is where these are looked at.
  const unsealed = { fail: 'seal.write', passes: 0 }
  const scanned = file(`${dir}\\skanowana.dll`)
  let done = meanwhile('put.count', `$h = $null; try { $h = [IO.File]::Open($item, 'Open', 'Read', 'ReadWrite, Delete') } catch { }; Start-Sleep 8; if ($h) { $h.Dispose() }`, 3000, unsealed)
  const [first] = await takenAs([scanned])
  await done()
  expect.soft(first).toEqual({ path: scanned, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test.*wszystko wróciło na miejsce/) })
  expect.soft(existsSync(scanned)).toBe(true)
  for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })

  const folder = `${dir}\\Program`
  mkdirSync(folder)
  file(`${folder}\\w.dll`)
  for (const [path, touched] of [[file(`${dir}\\ruszona.dll`), '$item'], [folder, '"$item\\w.dll"']] as const) {
    done = meanwhile('put.journal', `icacls ${touched} /grant '*${owner.sid}:F' | Out-Null`, 8000, unsealed)
    const [r] = await takenAs([path])
    await done()
    expect.soft(r, path).toMatchObject({ path, code: 'zmienione', id: expect.any(String), error: expect.stringContaining('Ktoś miał dostęp') })
    expect.soft(r!.error, path).not.toContain('można ją stamtąd przywrócić')
    expect.soft(existsSync(path), path).toBe(false)
    if (r!.id) expect.soft(returned(r!.id), path).toMatchObject({ code: 'odmowa' })
    for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
  }

  // Its place leads elsewhere now, so it stays, and without a seal for good.
  const place = `${dir}\\Miejsce`
  mkdirSync(place)
  const path = file(`${place}\\a.dll`)
  const target = fresh('Cel')
  done = meanwhile('put.journal', `Rename-Item -LiteralPath '${place}' 'Miejsce inne'; New-Item -ItemType Junction -Path '${place}' -Target '${target}' | Out-Null`, 8000, unsealed)
  const [stays] = await takenAs([path])
  await done()
  rmSync(place)
  renameSync(`${place} inne`, place)
  expect.soft(stays).toMatchObject({ path, code: 'zmienione', id: expect.any(String), error: expect.stringContaining('nie wstawi jej w miejsce administratora') })
  expect.soft(stays!.error).not.toContain('można ją stamtąd przywrócić')
  expect.soft(returned(stays!.id!)).toMatchObject({ code: 'odmowa' })
  expect(purge(await ticket(stays!.id!))).toBe(0)
})

test('rzecz cofnięta i zmieniona, której Windows nie daje zabrać z powrotem: jedno zdanie, gdzie naprawdę leży', async () => {
  const path = `${programFiles('Nie do zabrania')}\\Program`
  mkdirSync(path)
  const inner = file(`${path}\\w.dll`)
  // Windows moves no folder with a file open in it.
  const done = meanwhile('restore.moved', `$h = [IO.File]::Open('${inner}', 'Open', 'Read', 'ReadWrite, Delete'); icacls '${inner}' /grant '*${owner.sid}:F' | Out-Null; Start-Sleep 15; $h.Dispose()`, 6000, { fail: 'seal.write', passes: 0 })
  const [r] = await takenAs([path])
  await done()
  expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringMatching(/^Nie wiadomo, czy ta rzecz .* Leży w „[^”]+”: sprawdź ją albo usuń\.$/) })
  expect.soft(r!.error).toContain(`Leży w „${path}”`)
  expect.soft(existsSync(inner)).toBe(true)
  for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
})

test('plik, którego druga nazwa została poza kwarantanną: pytanie mówi o tym od razu, a odmowa powrotu nie zwala na kwarantannę', async () => {
  const dir = programFiles('Druga nazwa')
  const names = ['Zostaje', 'Znika', 'Zmieniona'].map((n) => {
    mkdirSync(`${dir}\\${n}`)
    linkSync(file(`${dir}\\${n}\\a.dll`, 9000), `${dir}\\${n}\\druga nazwa.dll`)
    return `${dir}\\${n}\\druga nazwa.dll`
  })
  const lone = file(`${dir}\\sam.dll`)
  const allow = async (...paths: string[]): Promise<Line> => asOwner('q.allow', { items: (await measure(...paths)).map(exact), reason: 'Test', keep: [] })
  expect.soft((await allow(...names, lone)).warning).toMatch(/inne nazwy/)
  expect((await allow(lone)).warning).toBeUndefined()
  const [stays, gone, changed] = (await taken(...names)) as [string, string, string]
  expect(returned(stays)).toEqual({ id: stays, path: names[0] })
  rmSync(`${dir}\\Znika\\a.dll`)
  writeFileSync(`${dir}\\Zmieniona\\a.dll`, Buffer.alloc(9000, 8))
  for (const [i, id] of [[1, gone], [2, changed]] as const) {
    const r = returned(id)
    expect.soft(r).toEqual({ id, code: 'odmowa', error: expect.stringMatching(/inne nazwy.*nie wiadomo/) })
    expect.soft(r.error).not.toContain('Ktoś miał dostęp')
    expect.soft(existsSync(names[i]!)).toBe(false)
  }
  // The only name left now, so the numbers are others than on the day it came: the list and the removal agree on them.
  const shown = (await list()).find((i) => i.id === gone)!
  const t = await ticket(gone)
  expect.soft([shown.files, shown.bytes]).toEqual([t.files, t.bytes])
  expect.soft(t.files).toBe(1)
  for (const id of [gone, changed]) expect(purge(await ticket(id))).toBe(0)
})

test('gdy pieczęci nie da się zapisać, rzecz wraca na miejsce, a po zaniku prądu przed nią program mówi prawdę', async () => {
  const dir = programFiles('Bez pieczęci')
  const paths = [file(`${dir}\\a.dll`), `${dir}\\Folder`]
  mkdirSync(paths[1]!)
  file(`${paths[1]}\\b.dll`)
  for (const [i, path] of paths.entries())
    for (const point of ['seal.begin', 'seal.write']) {
      writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0 }))
      const [r] = await takenAs([path])
      rmSync(POINT)
      expect.soft(r, `${point} ${i}`).toMatchObject({ path, code: 'blad', error: expect.stringMatching(/odczyt przerwany przez test/) })
      expect.soft(existsSync(path), `${point} ${i}`).toBe(true)
      expect.soft(held(), `${point} ${i}`).toEqual([])
      if (r!.id) expect(returned(r!.id)).toEqual({ id: r!.id, path })
    }
  // As when the power goes between the rename and the seal.
  writeFileSync(POINT, JSON.stringify({ crash: 'put.moved' }))
  const t = asOwner('q.allow', { items: (await measure(paths[0]!)).map(exact), reason: 'Test', keep: [] }) as Line & TicketLine
  expect(consent(t)).toBe(0)
  asOwner('q.put', { ticketId: t.ticketId })
  expect(existsSync(paths[0]!)).toBe(false)
  await ready()
  const [kept] = await list()
  expect(kept).toMatchObject({ path: paths[0] })
  expect.soft(returned(kept!.id)).toEqual({ id: kept!.id, code: 'odmowa', error: `${paths[0]}: Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył,${NOT_BACK}` })
  expect.soft(readFileSync(`${TEST.data}\\log\\service.log`, 'utf8')).toMatch(new RegExp(`${kept!.id}.*przerwan`))
  expect(purge(await ticket(kept!.id))).toBe(0)
})

test('ktoś dostaje prawa i podmienia rzecz w trakcie jej przenoszenia: tak zmieniona nie trafia w miejsce administratora', async () => {
  const dir = programFiles('W trakcie')
  const grant = (what: string): string => `icacls ${what} /grant '*${owner.sid}:F' | Out-Null`
  /** Windows may not let it be written now, and then there is nothing to tell. */
  const swap = (what: string): string => `try { [IO.File]::WriteAllText("${what}", 'x' * 5000) } catch { }`
  const make = (n: number, folder: boolean): string => {
    if (!folder) return file(`${dir}\\${n}.dll`)
    mkdirSync(`${dir}\\${n}`)
    file(`${dir}\\${n}\\w.dll`)
    return `${dir}\\${n}`
  }
  const inside = (path: string): string => readFileSync(statSync(path).isDirectory() ? `${path}\\w.dll` : path, 'latin1')
  const real = Buffer.alloc(5000, 7).toString('latin1')
  let n = 0
  for (const [what, folder, work] of [
    ['plik, prawa do wpisu', false, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('$item')}; ${swap('$item')}`],
    ['plik, prawa tylko do niego', false, `${grant('$item')}; ${swap('$item')}`],
    ['folder, prawa do wpisu', true, `icacls (Split-Path $item) /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; ${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`],
    ['folder, prawa tylko do pliku w środku', true, `${grant('"$item\\w.dll"')}; ${swap('$item\\w.dll')}`]
  ] as const) {
    const path = make(n++, folder)
    let done = meanwhile('put.count', work)
    const [r] = await takenAs([path])
    await done()
    // Whatever the answer is: what lies in the place of an administrator is what lay there before.
    expect.soft(r, what).toMatchObject({ path, code: 'zmienione', id: expect.any(String) })
    expect.soft(existsSync(path), what).toBe(false)
    if (r!.id) {
      expect.soft(returned(r!.id), what).toMatchObject({ code: 'odmowa' })
      if (existsSync(path)) expect.soft(inside(path), what).toBe(real)
    }
    for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })

    const away = make(n++, folder)
    const [id] = (await taken(away)) as [string]
    const t = asOwner('q.allowBack', { ids: [id] }) as Back
    expect(consent(t)).toBe(0)
    done = meanwhile('restore.sealed', work)
    const [b] = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
    await done()
    expect.soft(b, `z powrotem: ${what}`).toEqual({ id, code: 'odmowa', error: TOUCHED })
    expect.soft(existsSync(away), `z powrotem: ${what}`).toBe(false)
    expect.soft(held(), `z powrotem: ${what}`).toEqual([id])
    for (const x of held()) rmSync(`${HOLD}\\${x}`, { recursive: true })
  }
  // What a program of an administrator writes before the thing has left goes back with it: nobody else had a way to it.
  const path = make(n++, true)
  const done = meanwhile('put.checked', `[IO.File]::WriteAllText('${path}\\w.dll', 'nowe')`)
  const [r] = await takenAs([path])
  await done()
  expect.soft(r).toEqual({ path, code: 'zmienione', error: expect.stringContaining('wszystko wróciło na miejsce') })
  expect.soft(existsSync(path) && inside(path)).toBe('nowe')
  expect.soft(held()).toEqual([])
})

test('antywirus, który trzyma rzecz dłużej niż sekundę po przeniesieniu, nie psuje jej powrotu', async () => {
  const dir = programFiles('Antywirus')
  const app = `${dir}\\Program`
  mkdirSync(app)
  file(`${app}\\w.dll`)
  for (const path of [file(`${dir}\\sam.dll`), app]) {
    const look = `$h = $null; for ($i = 0; $i -lt 600 -and -not $h; $i++) { try { $h = [IO.File]::Open($(if (Test-Path -LiteralPath "$item\\w.dll") { "$item\\w.dll" } else { $item }), 'Open', 'Read', 'ReadWrite, Delete') } catch { Start-Sleep -Milliseconds 20 } }; if (-not $h) { throw 'nie otwarty' }; Start-Sleep 2; $h.Dispose()`
    const done = meanwhile('put.moved', look, 300)
    const [r] = await takenAs([path])
    await done()
    expect(r!.error).toBeUndefined()
    expect.soft(returned(r!.id!)).toEqual({ id: r!.id, path })
  }
  for (const id of held()) rmSync(`${HOLD}\\${id}`, { recursive: true })
})

test('ta sama ścieżka dwa razy albo rzecz leżąca w innej z listy: pytania o zgodę nie ma, bo liczby w nim byłyby nieprawdziwe', async () => {
  const dir = programFiles('Powtórzone')
  mkdirSync(`${dir}\\App\\sub`, { recursive: true })
  const deep = file(`${dir}\\App\\sub\\a.dll`)
  const beside = file(`${dir}\\App.txt`)
  const [app, inner, other] = (await measure(`${dir}\\App`, deep, beside)).map(exact)
  const ask = (...items: unknown[]): Line => asOwner('q.allow', { items, reason: 'Test', keep: [] })
  for (const items of [[app, app], [app, { ...app, path: `${dir}\\APP` }], [app, inner], [inner, other, app]]) expect.soft(ask(...items)).toMatchObject({ ok: false, code: 'argument' })
  expect(ask(app, other)).toMatchObject({ ok: true })
})

test('zgoda na powrót nie obejmuje więcej, niż zmieści jedna odpowiedź: wszystko, na co była zgoda, wraca', async () => {
  const dir = `${programFiles('Długie')}\\${'d'.repeat(200)}\\${'e'.repeat(200)}`
  mkdirSync(raw(dir), { recursive: true })
  const paths = Array.from({ length: 500 }, (_, i) => file(`${dir}\\${i}.tmp`, 10))
  const ids: string[] = []
  for (let at = 0; at < paths.length; at += 125) ids.push(...(await taken(...paths.slice(at, at + 125))))
  let rounds = 0
  for (let rest = ids; rest.length; rounds++) {
    const t = asOwner('q.allowBack', { ids: rest }) as Back
    expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true })
    expect(consent(t)).toBe(0)
    const results = asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]
    expect(results.map((r) => r.id)).toEqual(t.ids)
    expect(results.filter((r) => r.error)).toEqual([])
    rest = rest.filter((id) => !t.ids.includes(id))
  }
  expect(rounds).toBeGreaterThan(1)
  expect(held()).toEqual([])
})

test('jedna zgoda na 1200 rzeczy z jednego folderu, w obie strony, i mały folder obok nie znika w jej opisie', async () => {
  const dir = programFiles('Tysiąc')
  for (const d of ['Temp', 'App']) mkdirSync(`${dir}\\${d}`)
  const paths = Array.from({ length: 1200 }, (_, i) => file(`${dir}\\Temp\\${i}.tmp`, 100))
  paths.splice(600, 0, file(`${dir}\\App\\version.dll`, 'x'))
  const items: Record<string, unknown>[] = []
  for (let at = 0; at < paths.length; at += 200) items.push(...(await measure(...paths.slice(at, at + 200))).map(exact))
  const places = `: ${dir}\\Temp\\ (1\u00a0200\u00a0rzeczy); ${dir}\\App\\version.dll`

  const t = asOwner('q.allow', { items, reason: 'Test', keep: [] }) as Line & TicketLine
  expect(t, JSON.stringify(t).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  expect(t.paths).toEqual(paths)
  expect(t.summary.endsWith(places), t.summary).toBe(true)
  expect(consent(t)).toBe(0)
  const put = asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]
  expect(put.filter((r) => !r.id || r.error)).toEqual([])
  expect(paths.filter(existsSync)).toEqual([])

  const ids = put.map((r) => r.id!)
  const b = asOwner('q.allowBack', { ids }) as Back
  expect(b, JSON.stringify(b).slice(0, 500)).toMatchObject({ ok: true, files: 1201 })
  expect(b.ids).toEqual(ids)
  expect(b.summary.endsWith(places), b.summary).toBe(true)
  expect(consent(b)).toBe(0)
  expect((asOwner('q.restore', { ticketId: b.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
  expect(paths.filter((p) => !existsSync(p))).toEqual([])
})

test('gdy foldery nie mieszczą się w opisie, zgoda obejmuje część z nich, zawsze całych, i mówi które', async () => {
  const dir = programFiles('Każdy folder')
  const folders = Array.from({ length: 5 }, (_, i) => `${dir}\\Folder o dość długiej nazwie ${i}`)
  for (const f of folders) mkdirSync(f)
  // Two of each folder, but not one after another.
  const paths = ['a.txt', 'b.txt'].flatMap((n) => folders.map((f) => file(`${f}\\${n}`)))
  const items = (await measure(...paths)).map(exact)
  const whole = (t: { summary: string }, some: string[], asked: string[]): void => {
    const covered = folders.filter((f) => some.includes(`${f}\\a.txt`))
    expect(covered.length).toBeGreaterThan(0)
    expect(some).toEqual(asked.filter((p) => covered.some((f) => p.startsWith(`${f}\\`))))
    for (const f of folders) expect(t.summary.includes(f), `${f} w „${t.summary}”`).toBe(covered.includes(f))
  }
  const ids = new Map<string, string>()
  let rounds = 0
  for (let rest = items; rest.length; rounds++) {
    const t = asOwner('q.allow', { items: rest, reason: 'Test', keep: [] }) as Line & TicketLine
    whole(t, t.paths, rest.map((i) => i.path as string))
    expect(consent(t)).toBe(0)
    for (const r of asOwner('q.put', { ticketId: t.ticketId }).results as PutResult[]) ids.set(r.path, r.id!)
    rest = rest.filter((i) => !t.paths.includes(i.path as string))
  }
  expect(rounds).toBeGreaterThan(1)
  expect(paths.filter(existsSync)).toEqual([])
  for (let rest = paths; rest.length;) {
    const t = asOwner('q.allowBack', { ids: rest.map((p) => ids.get(p)) }) as Back
    const some = rest.filter((p) => t.ids.includes(ids.get(p)!))
    whole(t, some, rest)
    expect(consent(t)).toBe(0)
    expect((asOwner('q.restore', { ticketId: t.ticketId }).results as RestoreResult[]).filter((r) => r.error)).toEqual([])
    rest = rest.filter((p) => !some.includes(p))
  }
  expect(paths.filter((p) => !existsSync(p))).toEqual([])
})

test('zadanie chroni swój skrypt i folder startowy, ale nie dane obok, a wyłączone nie chroni niczego', async () => {
  const dir = shared('Kopie i zadania')
  for (const d of ['Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca\\bin']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  const files = ['Kopie\\kopia.cmd', 'Kopie\\stary.zip', 'Kopie\\2024\\obraz.vhdx', 'Start\\nocne.cmd', 'Start\\Filmy\\film.mkv', 'Skrypty\\kopia.pyw', 'Skrypty\\Dane\\1.txt', 'Dostawca\\bin\\stary.exe', 'Dostawca\\bin\\obok.dll']
  for (const f of files) file(`${dir}\\${f}`)
  const task = (name: string, action: string): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) | Out-Null`
  ps([
    task('Kopia testowa', `-Execute '${dir}\\Kopie\\kopia.cmd'`),
    task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`),
    task('Python testowy', `-Execute 'python.exe' -Argument '-WorkingDirectory ${dir}\\Skrypty\\Dane -File ${dir}\\Skrypty\\kopia.pyw'`),
    task('Dawne testowe', `-Execute '${dir}\\Dostawca\\bin\\stary.exe'`),
    `Disable-ScheduledTask -TaskPath '\\rs-test\\' -TaskName 'Dawne testowe' | Out-Null`
  ].join('\n'))
  try {
    for (const path of ['Kopie', 'Kopie\\kopia.cmd', 'Start', 'Start\\nocne.cmd', 'Skrypty', 'Skrypty\\kopia.pyw']) {
      const r = await attempt(`${dir}\\${path}`)
      expect.soft(r, path).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/zadani.* testow.*Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz\.$/) })
    }
    for (const path of ['Kopie\\stary.zip', 'Kopie\\2024', 'Start\\Filmy', 'Skrypty\\Dane', 'Dostawca']) {
      const r = await attempt(`${dir}\\${path}`)
      expect.soft(r, path).toEqual({ path: `${dir}\\${path}`, id: expect.any(String) })
      if (r.id) await back(r.id)
    }
  } finally {
    ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  }
})

test('zadanie dodane, wyłączone, włączone i usunięte między poleceniami: usługa wie o tym przy następnym', async () => {
  const dir = shared('Zadania w trakcie')
  const path = file(`${dir}\\narzedzie testowe.exe`)
  const free = async (when: string): Promise<void> => {
    const r = await attempt(path)
    expect(r, when).toEqual({ path, id: expect.any(String) })
    await back(r.id!)
  }
  const kept = async (when: string): Promise<void> => expect(await attempt(path), when).toMatchObject({ code: 'odmowa', error: expect.stringMatching(/Narzedzie testowe/) })
  const named = `-TaskPath '\\rs-test\\' -TaskName 'Narzedzie testowe'`
  const steps: [string, (when: string) => Promise<void>][] = [
    [`Register-ScheduledTask ${named} -User 'SYSTEM' -Action (New-ScheduledTaskAction -Execute '${path}') | Out-Null`, kept],
    [`Disable-ScheduledTask ${named} | Out-Null`, free],
    [`Enable-ScheduledTask ${named} | Out-Null`, kept],
    [`Set-ScheduledTask ${named} -Action (New-ScheduledTaskAction -Execute 'cmd.exe') | Out-Null`, free],
    [`Set-ScheduledTask ${named} -Action (New-ScheduledTaskAction -Execute '${path}') | Out-Null`, kept],
    [`Unregister-ScheduledTask ${named} -Confirm:$false`, free]
  ]
  try {
    for (const [step, expected] of steps) {
      // Longer than the service waits before it trusts a list, and the second time it goes by the one it has.
      await sleep(2500)
      for (let i = 0; i < 2; i++) await (expected === kept ? free : kept)(`przed: ${step}`)
      ps(step)
      await expected(`po: ${step}`)
      await expected(`po, drugi raz: ${step}`)
    }
  } finally {
    ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' -EA 0 | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  }
})

test('lista zadań jest po pół minucie czytana na nowo, także gdy nic się nie zmieniło, a po nieudanym czytaniu jeszcze raz', () => {
  test.setTimeout(5 * 60_000)
  const r = run(exe('helper-test', 'rs-service'), ['selftest-tasks'], {}, 4 * 60_000)
  expect(r.code, r.out).toBe(0)
})

test('zadanie, które zapytane razem z innymi nie odpowiada, jest pytane jeszcze raz, samo', () => {
  const r = run(exe('helper-test', 'rs-service'), ['selftest-tasks-again'])
  const all = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `z${i}.exe`)
  expect(r.out.trim()).toBe(`${all.join(' ')} wszystkie; ${all.filter((z) => z !== 'z5.exe').join(' ')} nie wszystkie`)
})

test('brakujący folder innego właściciela wraca jako folder tego konta, bez pytania, gdy konto może go tam założyć', async () => {
  const dir = shared('Założył instalator')
  const folder = `${dir}\\Instalator\\dane`
  mkdirSync(folder, { recursive: true })
  const path = file(`${folder}\\zapis.txt`, 'mój')
  ps(`icacls '${path}' /grant '*${owner.sid}:F' | Out-Null`)
  const [r] = ownerPuts([exact((await measure(path))[0]!)])
  expect(r!.error).toBeUndefined()
  rmSync(`${dir}\\Instalator`, { recursive: true })
  expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path }])
  expect(readFileSync(path, 'utf8')).toBe('mój')
  // As if made by the account itself just now: its own, with what the folder above gives.
  const own = `${dir}\\Zwykły`
  expect(psAs(owner, `[IO.Directory]::CreateDirectory('${own}\\dane') | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  expect([`${dir}\\Instalator`, folder].map(sddl)).toEqual([own, `${own}\\dane`].map(sddl))
  expect(sddl(folder)).toMatch(new RegExp(`^O:${owner.sid}`))
})

test('po zmianie litery dysku folder przejęty na własność dalej jest nasz, gdy leżą w nim nasze rzeczy', async () => {
  const dir = fresh('Inna litera')
  const [r] = await put(file(`${dir}\\umowa.docx`, 'umowa'))
  const other = (await measure(file(`${dir}\\inny.txt`))).map(wish)
  // As the journal is when the disk was Q: at the time.
  const log = `${TEST.data}\\journal\\operations.jsonl`
  const lines = readFileSync(log, 'utf8')
  writeFileSync(log, lines.replaceAll('"path":"T:', '"path":"Q:'))
  const take = (sid: string): void => void ps(`icacls '${HOLD}' /setowner '*${sid}' /T /C | Out-Null`)
  take(owner.sid)
  const [no] = await putAs(other)
  expect.soft(no).toMatchObject({ code: 'odmowa' })
  expect(strange()).toEqual([])
  expect(uninstall()).toBe(19)
  take('S-1-5-18')
  writeFileSync(log, lines)
  await back(r!.id!)
})

test('odłożony folder z setkami podstawionych opisów nie spowalnia listy', async () => {
  const many = 200
  const old = `${HOLD}.obcy-01234567`
  mkdirSync(old)
  const big = file(`${fresh('Wielki opis')}\\meta.json`, JSON.stringify({ version: 1, reason: 'x'.repeat(100), parents: Array.from({ length: 60_000 }, () => ({ name: 'folder', security: 'AAAAAAAAAAAAAAAA' })) }))
  for (let i = 0; i < many; i++) {
    const entry = `${old}\\${i.toString(16).padStart(32, '0')}`
    mkdirSync(entry)
    linkSync(big, `${entry}\\meta.json`)
  }
  const from = Date.now()
  const { gaps } = await page()
  const took = Date.now() - from
  say(`lista przy ${many} podstawionych opisach po ${(statSync(big).size / 2 ** 20).toFixed(1)} MB: ${took} ms`)
  rmSync(old, { recursive: true })
  expect(took).toBeLessThan(10_000)
  expect(gaps.length).toBeLessThanOrEqual(51)
  // Each of them and the folder itself.
  expect(gaps.at(-1)).toMatch(new RegExp(`^I jeszcze ${many + 1 - 50} `))
})

test('rzecz, której nie da się sprawdzić, jest nazwana w odmowie, więc reszta nie musi na nią czekać', async () => {
  const dir = programFiles('Jedna zepsuta')
  const paths = ['dobra.txt', 'zepsuta.txt'].map((n) => file(`${dir}\\${n}`))
  const ids = await taken(...paths)
  writeFileSync(POINT, JSON.stringify({ fail: 'back.check', passes: 1 }))
  const no = asOwner('q.allowBack', { ids })
  rmSync(POINT)
  const good = returned(ids[0]!)
  expect(good).toEqual({ id: ids[0], path: paths[0] })
  expect(returned(ids[1]!)).toEqual({ id: ids[1], path: paths[1] })
  expect(no).toMatchObject({ ok: false, code: 'blad', error: expect.stringMatching(/zepsuta\.txt: Nie udało się: /) })
  expect(no.error!.startsWith(`${paths[1]}: `)).toBe(true)
})

test('co konto samo by odtworzyło, wraca bez pytania: jego plik i jego folder, którego już nie ma', async () => {
  const dir = shared('Własne konta')
  const mine = `${dir}\\Moj`
  expect(psAs(owner, `[IO.Directory]::CreateDirectory('${mine}\\głębiej') | Out-Null; [IO.File]::WriteAllText('${mine}\\głębiej\\plik.txt', 'mój'); Say 'gotowe'`)).toBe('gotowe')
  const rights = [mine, `${mine}\\głębiej`].map(sddl)
  const [r] = ownerPuts([exact((await measure(`${mine}\\głębiej\\plik.txt`))[0]!)])
  expect(r!.error).toBeUndefined()
  expect(psAs(owner, `[IO.Directory]::Delete('${mine}', $true); Say 'gotowe'`)).toBe('gotowe')
  expect(ownerRestores(r!.id!)).toEqual([{ id: r!.id, path: `${mine}\\głębiej\\plik.txt` }])
  expect([mine, `${mine}\\głębiej`].map(sddl)).toEqual(rights)
  expect(readFileSync(`${mine}\\głębiej\\plik.txt`, 'utf8')).toBe('mój')
})

test('czego używa zaplanowane zadanie, zostaje: program, skrypt z jego poleceń i folder, w którym zaczyna', async () => {
  const dir = shared('Zadania')
  for (const d of ['Dostawca\\bin', 'Dostawca\\dane', 'Skrypty', 'Start', 'Inny']) mkdirSync(`${dir}\\${d}`, { recursive: true })
  for (const f of ['Dostawca\\bin\\aktualizacja.exe', 'Dostawca\\bin\\obok.dll', 'Dostawca\\dane\\1.txt', 'Skrypty\\sprzątaj.ps1', 'Start\\nocne.cmd', 'Inny\\plik.txt']) file(`${dir}\\${f}`)
  const task = (name: string, action: string, more = ''): string => `Register-ScheduledTask -TaskPath '\\rs-test\\' -TaskName '${name}' -User 'SYSTEM' -RunLevel Highest -Action (New-ScheduledTaskAction ${action}) ${more} | Out-Null`
  ps([
    task('Aktualizacja testowa', `-Execute '"${dir}\\Dostawca\\bin\\aktualizacja.exe"' -Argument '/cicho'`, '-Settings (New-ScheduledTaskSettingsSet -Hidden)'),
    task('Sprzątanie testowe', `-Execute 'powershell.exe' -Argument '-NoProfile -File "${dir}\\Skrypty\\sprzątaj.ps1"'`),
    task('Nocne testowe', `-Execute 'cmd.exe' -Argument '/c nocne.cmd' -WorkingDirectory '${dir}\\Start'`)
  ].join('\n'))
  const leaving = async (path: string): Promise<Measured> => ((await good('files.measure', { paths: [path], leaving: true })).items as Measured[])[0]!
  try {
    const from = Date.now()
    for (const [path, name] of [['Dostawca', 'Aktualizacja'], ['Dostawca\\bin', 'Aktualizacja'], ['Dostawca\\bin\\aktualizacja.exe', 'Aktualizacja'], ['Dostawca\\bin\\obok.dll', 'Aktualizacja'], ['Skrypty', 'Sprzątanie'], ['Skrypty\\sprzątaj.ps1', 'Sprzątanie'], ['Start', 'Nocne'], ['Start\\nocne.cmd', 'Nocne']] as const) {
      const r = await attempt(`${dir}\\${path}`)
      expect(r, path).toMatchObject({ code: 'odmowa' })
      expect(r.error, path).toMatch(new RegExp(`zadani.*„${name} testow`))
      expect(existsSync(`${dir}\\${path}`), path).toBe(true)
      // Before a move to another disk it is said at once, not after an hour of copying.
      expect.soft(await leaving(`${dir}\\${path}`), path).toMatchObject({ code: 'odmowa', error: r.error })
    }
    say(`zaplanowane zadania: 8 odmów w ${Date.now() - from} ms`)
    for (const path of ['Inny', 'Dostawca\\dane']) expect((await leaving(`${dir}\\${path}`)).stamp, path).toMatch(/^[0-9a-f]{48}$/)
    // No consent of Windows is asked for it either.
    const [m] = await measure(`${dir}\\Dostawca`)
    expect(asOwner('q.allow', { items: [exact(m!)], reason: 'Test', keep: [] })).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/Aktualizacja testowa/) })
    await back(...(await put(`${dir}\\Inny`, `${dir}\\Dostawca\\dane`)).map((r) => r.id!))
  } finally {
    ps(`Get-ScheduledTask -TaskPath '\\rs-test\\' | Unregister-ScheduledTask -Confirm:$false; $s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\').DeleteFolder('rs-test', 0)`)
  }
})

test('folder kwarantanny, który zwykłe konto założyło wcześniej z wpisem o zmyślonym numerze, niczego nie blokuje', async () => {
  const dir = fresh('Podstawiony')
  const entry = `${HOLD}\\${'a1'.repeat(16)}`
  expect(existsSync(HOLD)).toBe(false)
  expect(psAs(owner, `[IO.Directory]::CreateDirectory('${entry}') | Out-Null; [IO.File]::WriteAllText('${entry}\\item', 'cudze'); [IO.File]::WriteAllText('${entry}\\meta.json', '{}'); Say 'gotowe'`)).toBe('gotowe')
  const before = await page()
  expect(before.total).toBe(0)
  expect(before.gaps.join('\n')).toContain(HOLD)
  // A look changes nothing.
  expect(strange()).toEqual([])
  expect(uninstall()).toBe(0)
  expect(readFileSync(`${entry}\\item`, 'utf8')).toBe('cudze')
  await ready()

  const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  expect(r!.error).toBeUndefined()
  const [aside] = strange()
  expect(strange()).toHaveLength(1)
  expect(readFileSync(`${DRIVE}${aside}\\${'a1'.repeat(16)}\\item`, 'utf8')).toBe('cudze')
  const after = await page()
  expect(after.items.map((i) => i.id)).toEqual([r!.id])
  expect(after.gaps.join('\n')).toContain(DRIVE + aside!)
  expect(uninstall()).toBe(19)
  await back(r!.id!)
  // What is ours is out of it, and what is not does not keep the helper here.
  expect(uninstall()).toBe(0)
  rmSync(DRIVE + aside!, { recursive: true })
})

test('cudzy folder i dowiązanie o nazwie kwarantanny nie są używane', async () => {
  const dir = fresh('Obce')
  const target = fresh('Cel')
  file(`${target}\\cenne.txt`, 'cenne')
  for (const [what, make] of [
    ['folder zwykłego konta', () => expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; [IO.File]::WriteAllText('${HOLD}\\moje.txt', 'moje'); Say 'gotowe'`)).toBe('gotowe')],
    ['dowiązanie', () => symlinkSync(target, HOLD, 'junction')],
    ['plik', () => void file(HOLD, 'plik')]
  ] as const) {
    rmSync(HOLD, { recursive: true, force: true })
    make()
    expect(await list(), what).toEqual([])
    const [r] = await put(file(`${dir}\\plik.txt`, 'x'))
    const old = readdirSync(DRIVE).filter((n) => n.startsWith('$RegulatedSpace.Quarantine Test.obcy-'))
    expect(old, what).toHaveLength(1)
    expect(sddl(HOLD), what).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
    expect(statSync(HOLD).isDirectory()).toBe(true)
    if (what === 'dowiązanie') expect(readdirSync(target)).toEqual(['cenne.txt'])
    if (what === 'plik') expect(readFileSync(DRIVE + old[0]!, 'utf8')).toBe('plik')
    if (what === 'folder zwykłego konta') expect(readFileSync(`${DRIVE}${old[0]}\\moje.txt`, 'utf8')).toBe('moje')
    // Not only in a log: the person has to know what it is, where it lies and why the program leaves it alone.
    const { gaps, total } = await page()
    expect(total, what).toBe(1)
    expect(gaps, what).toHaveLength(1)
    expect(gaps[0], what).toContain(DRIVE + old[0]!)
    expect(gaps[0], what).toMatch({ 'folder zwykłego konta': /obcy właściciel/, dowiązanie: /dowiązanie/, plik: /plik zamiast folderu/ }[what])
    rmSync(DRIVE + old[0]!, { recursive: true, force: true })
    expect((await page()).gaps, what).toEqual([])
    if (what === 'plik') {
      expect(psAs(owner, `[IO.File]::WriteAllText('${HOLD}\\x', 'x'); Say 'zapisane'`)).toMatch(/BŁĄD UnauthorizedAccess/)
      expect(psAs(owner, `Rename-Item '${HOLD}' 'inna'; Say 'zmieniona'`)).toMatch(/BŁĄD/)
    }
    await back(r!.id!)
  }
})

test('folder kwarantanny jest na dysku tylko wtedy, gdy coś w nim leży, i widzi go każde konto', async () => {
  const dir = fresh('Pusty')
  const [a, b] = await put(file(`${dir}\\a`, 'a'), file(`${dir}\\b`, 'b'))
  const name = HOLD.slice(DRIVE.length)
  // As the uninstaller looks: by the name in the root of the disk. What is inside stays hidden.
  expect(psAs(owner, `Say ([IO.Directory]::Exists('${HOLD}')); Say ([IO.Directory]::GetFileSystemEntries('${DRIVE}', '${name}').Count)`)).toBe('True\n1')
  for (const look of [`Get-ChildItem -LiteralPath '${HOLD}' -Force`, `[IO.Directory]::GetFileSystemEntries('${HOLD}')`, `Get-Item -LiteralPath '${HOLD}\\${a!.id}' -Force`]) expect(psAs(owner, `${look} | Out-Null; Say 'widać'`), look).toMatch(/^BŁĄD/)
  await back(a!.id!)
  expect(existsSync(HOLD)).toBe(true)
  await back(b!.id!)
  expect(existsSync(HOLD), 'po przywróceniu').toBe(false)

  const again = await put(`${dir}\\a`, `${dir}\\b`)
  expect(purge(await ticket(again[0]!.id!))).toBe(0)
  expect(existsSync(HOLD)).toBe(true)
  expect(purge(await ticket(again[1]!.id!))).toBe(0)
  expect(existsSync(HOLD), 'po usunięciu').toBe(false)

  // Cut off before the thing came in: the start of the service is enough, no command is needed.
  const cut = async (): Promise<void> => {
    const [m] = await measure(file(`${dir}\\c`, 'c'))
    writeFileSync(POINT, JSON.stringify({ pause: 'put.checked', ms: 30_000 }))
    const answer = putAs([wish(m!)]).catch(() => null)
    await waitFor(`${POINT}.here`)
    run('taskkill.exe', ['/F', '/PID', String(service(TEST).pid)])
    await answer
    expect(held()).toHaveLength(1)
    expect(readFileSync(`${dir}\\c`, 'utf8')).toBe('c')
    rmSync(POINT)
    rmSync(`${POINT}.here`)
  }
  await cut()
  await startService(TEST)
  await expect.poll(() => existsSync(HOLD), { message: 'po starcie usługi' }).toBe(false)
  await ready()

  // Something of an administrator in it: only an empty folder goes.
  const [d] = await put(`${dir}\\c`)
  file(`${HOLD}\\cudzy.txt`, 'cudzy')
  await back(d!.id!)
  expect(await list()).toEqual([])
  expect(readFileSync(`${HOLD}\\cudzy.txt`, 'utf8')).toBe('cudzy')
  rmSync(`${HOLD}\\cudzy.txt`)
  expect(await list()).toEqual([])
  expect(existsSync(HOLD)).toBe(false)

  // An empty folder of somebody else under this name is not ours to remove.
  expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  expect(await list()).toEqual([])
  expect(existsSync(HOLD)).toBe(true)
  rmSync(HOLD, { recursive: true })

  // The same after a cut-off when the helper is removed and never starts again. What was set aside does not hold it back.
  await cut()
  mkdirSync(`${HOLD}.obcy-12345678`)
  expect(run(exe('helper-test', 'rs-setup'), ['remove']).code).toBe(0)
  expect(existsSync(HOLD), 'po odinstalowaniu').toBe(false)
  expect(existsSync(`${HOLD}.obcy-12345678`)).toBe(true)
  rmSync(`${HOLD}.obcy-12345678`, { recursive: true })
})

test('podrobiony i zmieniony opis nie wstawia pliku w obce miejsce i niczego nie usuwa', async () => {
  const dir = fresh('Opisy')
  const [r] = await put(file(`${dir}\\plik.txt`, 'mój'))
  const id = r!.id!
  const meta = `${HOLD}\\${id}\\meta.json`
  const original = readFileSync(meta, 'utf8')
  // It does lie there, so nobody is told that it does not.
  const unusable = { code: 'blad', error: expect.stringMatching(/^Ta rzecz leży w kwarantannie na dysku T:, ale program nie może jej użyć/) }
  const change = (work: (m: Record<string, unknown> & { parents: { name: string; security: string }[] }) => void): void => {
    const m = JSON.parse(original) as Record<string, unknown> & { parents: { name: string; security: string }[] }
    work(m)
    // Over the old one, so that Windows itself still is its owner.
    writeFileSync(meta, JSON.stringify(m))
  }
  const root = (JSON.parse(original) as { parents: { security: string }[] }).parents[0]!
  mkdirSync('T:\\Windows\\System32', { recursive: true })
  change((m) => { m.path = '\\Windows\\System32\\plik.txt'; m.parents = [root, { ...root, name: 'Windows' }, { ...root, name: 'System32' }] as never })
  expect((await restore(id))[0]).toMatchObject({ code: 'odmowa' })
  for (const path of ['\\Opisy\\..\\Windows\\plik.txt', '\\Windows\\System32\\plik.txt', '\\Opisy\\plik.txt:x', 'plik.txt', '\\\\?\\C:\\x']) {
    change((m) => { m.path = path })
    expect((await restore(id))[0], path).toMatchObject(unusable)
    expect(await pipe.ask('q.ticket', { ids: [id] }), path).toMatchObject({ ok: false, ...unusable })
  }
  writeFileSync(meta, original.slice(0, 40))
  expect(await list()).toEqual([])
  expect(readdirSync('T:\\Windows\\System32')).toEqual([])
  expect(readFileSync(itemOf(id), 'utf8')).toBe('mój')
  // The right words, but written by an administrator and not by the service.
  rmSync(meta)
  writeFileSync(meta, original)
  expect(await list()).toEqual([])
  expect((await restore(id))[0]).toMatchObject(unusable)
  expect(readFileSync(itemOf(id), 'utf8')).toBe('mój')
  rmSync(`${HOLD}\\${id}`, { recursive: true, force: true })
  rmSync('T:\\Windows', { recursive: true, force: true })
  for (const ids of [[], null, ['..'], ['X'.repeat(32)], [1], 'x']) for (const cmd of ['q.restore', 'q.ticket']) expect(await pipe.ask(cmd, { ids }), `${cmd} ${JSON.stringify(ids)}`).toMatchObject({ ok: false, code: 'argument' })
})

test('przywrócenie nie idzie przez dowiązanie ani do folderu, do którego właściciel nie ma już dostępu', async () => {
  const dir = fresh('Powrot')
  const target = fresh('Cel')
  mkdirSync(`${dir}\\a`)
  const path = file(`${dir}\\a\\plik.txt`, 'mój')
  const [r] = await put(path)
  renameSync(`${dir}\\a`, `${dir}\\b`)
  symlinkSync(target, `${dir}\\a`, 'junction')
  expect((await restore(r!.id!))[0]).toMatchObject({ code: 'odmowa' })
  // Nor is a consent asked for something that would not happen anyway.
  const asked = asOwner('q.allowBack', { ids: [r!.id] })
  expect(asked).toMatchObject({ ok: false, code: 'odmowa' })
  expect(asked.error).toContain(`${path}: `)
  rmSync(`${dir}\\a`)
  file(`${dir}\\a`, 'plik w miejscu folderu')
  expect((await restore(r!.id!))[0]).toMatchObject({ code: 'odmowa' })
  rmSync(`${dir}\\a`)
  mkdirSync(`${dir}\\a`)
  ps(`icacls '${dir}\\a' /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null`)
  expect(ownerRestores(r!.id!)).toEqual([needsConsent(r!.id!)])
  expect(readdirSync(target)).toEqual([])
  expect(readdirSync(`${dir}\\a`)).toEqual([])
  expect(await list()).toHaveLength(1)
  rmSync(`${dir}\\a`, { recursive: true })
  renameSync(`${dir}\\b`, `${dir}\\a`)
  expect((await restore(r!.id!))[0]!.path).toBe(path)
})

// ------------------------------------------------------------------ removing for good

test('trwałe usunięcie: tylko z biletu, tylko to, co w nim jest, dowiązanie jako dowiązanie', async () => {
  const dir = fresh('Usuwanie')
  const target = fresh('Cel')
  file(`${target}\\cenne.txt`, 'cenne')
  mkdirSync(`${dir}\\Folder\\Głębiej`, { recursive: true })
  file(`${dir}\\Folder\\a`, 9000)
  file(`${dir}\\Folder\\Głębiej\\kropka.`, 9000)
  file(`${dir}\\Folder\\tylko do odczytu`)
  run('attrib.exe', ['+R', `${dir}\\Folder\\tylko do odczytu`])
  run(TOOL, ['half', `${dir}\\Folder`])
  symlinkSync(target, `${dir}\\Folder\\junction`, 'junction')
  symlinkSync(`${target}\\cenne.txt`, `${dir}\\Folder\\symlink`, 'file')
  linkSync(`${dir}\\Folder\\a`, `${dir}\\druga nazwa a`)
  const secret = file(`${dir}\\Folder\\Głębiej\\zamknięty`, 9000)
  ps(`icacls '${secret}' /inheritance:r /grant '*${owner.sid}:R' | Out-Null; icacls '${secret}' /setowner '*${owner.sid}' | Out-Null`)
  const [a, b, stays] = await put(`${dir}\\Folder`, file(`${dir}\\plik.txt`, 20_000), file(`${dir}\\zostaje.txt`, 'zostaje'))
  const items = await list()
  const t = await ticket(a!.id!, b!.id!)
  const sum = items.filter((i) => i.id !== stays!.id).reduce((s, i) => ({ files: s.files + i.files, bytes: s.bytes + i.bytes }), { files: 0, bytes: 0 })
  expect(t).toMatchObject({ ...sum, paths: [`${dir}\\Folder`, `${dir}\\plik.txt`] })
  expect(t.summary).toBe(`Usuń trwale: ${sum.files}\u00a0plików, ${(sum.bytes / 1024).toFixed(1).replace('.', ',')}\u00a0KB`)
  expect(purge(t)).toBe(0)
  const result = JSON.parse(readFileSync(`${TEST.data}\\tickets\\${t.ticketId}.result`, 'utf8')) as { items: { ok: boolean }[] }
  expect(result.items.map((i) => i.ok)).toEqual([true, true])
  expect(held()).toEqual([stays!.id])
  expect(readdirSync(target)).toEqual(['cenne.txt'])
  expect(statSync(`${dir}\\druga nazwa a`)).toMatchObject({ size: 9000, nlink: 1 })
  // The window marks the old scans with it, however far back the line of the move is.
  for (const e of (await journal(3)).filter((x) => x.what === 'usuniecie')) expect(e.movedAt! > 0 && e.movedAt! <= e.at, e.path ?? '').toBe(true)
  expect((await journal(3)).map((e) => [e.what, e.path, e.ok, e.undo])).toEqual([['usuniecie', `${dir}\\plik.txt`, true, null], ['usuniecie', `${dir}\\Folder`, true, null], ['przeniesienie', `${dir}\\zostaje.txt`, true, { kind: 'kwarantanna', id: stays!.id }]])
  // Through the agent and the consent of Windows, with the description the service made.
  const agent = Agent.open('helper-test')
  const last = await ticket(stays!.id!)
  expect(await agent.ask('admin.run', { ticketId: last.ticketId, summary: last.summary }, LONG)).toMatchObject({ ok: true, exitCode: 0 })
  await agent.close()
  expect(await list()).toEqual([])
})

test('agent mówi zdaniem i kodem, dlaczego kwarantanna albo pomocnik zostały', async () => {
  const dir = fresh('Kody')
  mkdirSync(`${dir}\\Folder`)
  for (const n of ['a', 'b']) file(`${dir}\\Folder\\${n}`, n)
  const [r] = await put(`${dir}\\Folder`)
  const agent = Agent.open('helper-test')
  const consent = async (t: TicketLine): Promise<Line> => agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, LONG)
  const holding = async (path: string, work: () => Promise<void>): Promise<void> => {
    const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${path}', 'OpenOrCreate', 'Read', 'None'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
    await new Promise((go) => hold.stdout!.once('data', go))
    try { await work() } finally {
      hold.kill()
      await new Promise((go) => hold.once('exit', go))
    }
  }
  try {
    const t = await ticket(r!.id!)
    const more = file(`${itemOf(r!.id!)}\\dodany`, 'x')
    expect(await consent(t)).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringMatching(/zmieniła się od przygotowania operacji\. Nic nie zostało usunięte/) })
    rmSync(more)
    const second = await ticket(r!.id!)
    await holding(`${TEST.data}\\journal\\quarantine.lock`, async () => {
      expect(await consent(second)).toMatchObject({ ok: false, code: 'zajete', error: expect.stringMatching(/Trwa inna operacja na kwarantannie/) })
    })
    expect(await agent.ask('helper.remove', {}, LONG)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringMatching(/W kwarantannie coś leży/) })
    expect(readdirSync(itemOf(r!.id!)).sort()).toEqual(['a', 'b'])
    await ready()
    const last = await ticket(r!.id!)
    await holding(`${itemOf(r!.id!)}\\b`, async () => {
      expect(await consent(last)).toMatchObject({ ok: false, code: 'czesciowo', error: expect.stringMatching(/Części rzeczy nie udało się usunąć/) })
    })
    await back(r!.id!)
    expect(readdirSync(`${dir}\\Folder`)).toEqual(['b'])
  } finally {
    await agent.close()
  }
})

test('bilet: podmieniony, użyty dwa razy, przeterminowany, obcy albo z innymi liczbami niczego nie usuwa', async () => {
  const dir = fresh('Bilety')
  mkdirSync(`${dir}\\Folder`)
  file(`${dir}\\Folder\\a`)
  const [a, b] = await put(`${dir}\\Folder`, file(`${dir}\\inny.txt`, 90_000))
  const path = (id: string): string => `${TEST.data}\\tickets\\${id}.json`
  const whole = async (why: string): Promise<void> => {
    expect(existsSync(`${itemOf(a!.id!)}\\a`) && existsSync(itemOf(b!.id!)), why).toBe(true)
  }
  const mine = await ticket(a!.id!)
  const other = await ticket(b!.id!)
  // The numbers of one, the ticket of the other.
  expect(purge({ ...other, files: mine.files, bytes: mine.bytes })).toBe(32)
  await whole('cudze liczby')
  expect(purge(other)).toBe(30)
  await whole('drugi raz')
  const late = await ticket(a!.id!)
  writeFileSync(path(late.ticketId), readFileSync(path(late.ticketId), 'utf8').replace(/"createdAt":\d+/, `"createdAt":${Date.now() - 11 * 60_000}`))
  expect(purge(late)).toBe(31)
  await whole('przeterminowany')
  // Written by an administrator, not by the service.
  const forged = 'e'.repeat(32)
  writeFileSync(path(forged), readFileSync(path(mine.ticketId), 'utf8').replaceAll(mine.ticketId, forged))
  expect(purge({ ...mine, ticketId: forged })).toBe(34)
  await whole('obcy')
  // The content of the ticket changed: another thing, another disk, numbers that are not on the disk, a path in place of a number.
  for (const [from, to, code] of [[a!.id!, b!.id!, 50], ['"letter":"T"', '"letter":"C"', 50], [`"files":${mine.files}`, '"files":7', 50], [a!.id!, `..\\\\..\\\\Bilety`.padEnd(32, 'x'), 34]] as [string, string, number][]) {
    const t = await ticket(a!.id!)
    writeFileSync(path(t.ticketId), readFileSync(path(t.ticketId), 'utf8').replaceAll(from, to))
    expect(purge(to.includes('files') ? { ...t, files: 7 } : t), to).toBe(code)
    await whole(to)
  }
  // Something came to the thing after the ticket, or before it.
  const t = await ticket(a!.id!)
  file(`${itemOf(a!.id!)}\\nowy`)
  expect(purge(t)).toBe(50)
  await whole('nowy plik po bilecie')
  expect(await pipe.ask('q.ticket', { ids: [a!.id!] })).toMatchObject({ ok: false, code: 'zmienione' })
  rmSync(`${itemOf(a!.id!)}\\nowy`)
  for (const args of [['purge'], ['purge', '--ticket', mine.ticketId], ['purge', '--ticket', mine.ticketId, '--files', '-1', '--bytes', '0'], ['purge', '--ticket', '..\\config', '--files', '1', '--bytes', '1'], ['purge', '--ticket', mine.ticketId, '--files', '1', '--bytes', '1', 'x']]) expect(run(ADMIN, args).code, args.join(' ')).toBe(11)
  // „mine” is still good: nothing of the above was it.
  expect(purge(mine)).toBe(0)
  expect(existsSync(itemOf(b!.id!))).toBe(true)
  await back(b!.id!)
})

test('plik, którego nie da się usunąć, zostaje w kwarantannie i można go przywrócić albo dokończyć', async () => {
  const dir = fresh('Zajete')
  mkdirSync(`${dir}\\Folder`)
  for (const n of ['a', 'b', 'c']) file(`${dir}\\Folder\\${n}`, n)
  const [r] = await put(`${dir}\\Folder`)
  const t = await ticket(r!.id!)
  // Without the consent for others to delete it: FileShare.Read.
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${itemOf(r!.id!)}\\b', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((go) => hold.stdout!.once('data', go))
  expect(purge(t)).toBe(51)
  hold.kill()
  await new Promise((go) => hold.once('exit', go))
  expect(readdirSync(itemOf(r!.id!))).toEqual(['b'])
  expect(await list()).toMatchObject([{ id: r!.id, files: 1, partial: true }])
  expect((await journal(1))[0]).toMatchObject({ what: 'usuniecie', ok: false })
  expect(purge(await ticket(r!.id!))).toBe(0)
  expect(await list()).toEqual([])
})

interface Purging {
  state: string
  things: number
  ofThings: number
  files: number
  ofFiles: number
  gone: number
  bytes: number
  left: { id: string; path?: string; error: string }[]
}
const purging = async (t: { ticketId: string }): Promise<Purging> => (await good('q.purging', { ticketId: t.ticketId })) as unknown as Purging
/** rs-admin beside the test, so that the service can be asked meanwhile. */
function purgeBeside(t: TicketLine): Promise<number | null> {
  const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
  return new Promise((go) => child.once('exit', go))
}

test('jedna zła rzecz nie zatrzymuje usuwania reszty, a usługa mówi, co zostało i dlaczego', async () => {
  const dir = fresh('Reszta')
  for (const n of ['zły', 'późny']) {
    mkdirSync(`${dir}\\${n}`)
    file(`${dir}\\${n}\\a`, 9000)
  }
  const [bad, late, one, two] = await put(`${dir}\\zły`, `${dir}\\późny`, file(`${dir}\\jeden.txt`, 9000), file(`${dir}\\dwa.txt`, 9000))
  file(`${itemOf(bad!.id!)}\\dodany`)
  const nobody = 'a'.repeat(32)
  const t = (await good('q.ticket', { ids: [bad!.id!, late!.id!, nobody, one!.id!, two!.id!] })) as unknown as TicketLine & { left: { id: string; path?: string; code: string; error: string }[] }
  expect(t).toMatchObject({ files: 3, paths: [`${dir}\\późny`, `${dir}\\jeden.txt`, `${dir}\\dwa.txt`] })
  expect(t.left).toEqual([
    { id: bad!.id, path: `${dir}\\zły`, code: 'zmienione', error: expect.stringMatching(/przybyło plików/) },
    { id: nobody, code: 'nie-wiadomo', error: expect.stringMatching(/^Nie wiadomo, gdzie jest ta rzecz/) }
  ])
  // Before the consent nobody works on it, and there is nothing to end.
  expect(await purging(t)).toMatchObject({ state: 'zgoda' })
  expect(await good('q.purgeStop', { ticketId: t.ticketId })).toMatchObject({ stopping: false })
  file(`${itemOf(late!.id!)}\\nowy`)
  expect(purge(t)).toBe(51)
  const end = await purging(t)
  expect(end).toMatchObject({ state: 'koniec', gone: 2, files: 2, left: [{ id: late!.id, path: `${dir}\\późny`, error: 'przybyło tu plików, których nie było przy przeniesieniu' }] })
  expect(end.bytes).toBeGreaterThanOrEqual(18_000)
  expect(held().sort()).toEqual([bad!.id!, late!.id!].sort())
  expect(readdirSync(itemOf(late!.id!)).sort()).toEqual(['a', 'nowy'])
  rmSync(`${itemOf(bad!.id!)}\\dodany`)
  rmSync(`${itemOf(late!.id!)}\\nowy`)
  expect(purge(await ticket(bad!.id!, late!.id!))).toBe(0)
  expect(await list()).toEqual([])
})

test('puste foldery usuwają się tak samo jak pełne, także jeden w drugim', async () => {
  const dir = fresh('Puste')
  mkdirSync(`${dir}\\pusty`)
  mkdirSync(`${dir}\\pełen pustych\\a\\b`, { recursive: true })
  mkdirSync(`${dir}\\pełen pustych\\c`)
  const [one, many] = await put(`${dir}\\pusty`, `${dir}\\pełen pustych`)
  // A removal that waits for a file that is not there would wait for ever.
  const from = Date.now()
  expect(purge(await ticket(one!.id!))).toBe(0)
  expect(purge(await ticket(many!.id!))).toBe(0)
  expect(Date.now() - from).toBeLessThan(20_000)
  expect(await list()).toEqual([])
  expect(held()).toEqual([])
})

test('usuwanie mówi, ile już zniknęło, i daje się przerwać: reszta leży dalej i da się dokończyć', async () => {
  const dir = fresh('Postęp')
  const big = `${dir}\\Duży`
  mkdirSync(big)
  for (let i = 0; i < 3000; i++) file(`${big}\\${i}`, 10)
  const [a, b] = await put(big, file(`${dir}\\mały.txt`))
  // The big one goes first; rs-admin stands before the small one.
  const t = await ticket(a!.id!, b!.id!)
  writeFileSync(POINT, JSON.stringify({ pause: 'purge.gone', ms: 4000 }))
  const end = purgeBeside(t)
  await waitFor(`${POINT}.here`)
  await sleep(700)
  expect(await purging(t)).toMatchObject({ state: 'usuwanie', ofThings: 2, files: 3000, ofFiles: 3001 })
  // Another number is not this one.
  expect(await purging({ ticketId: 'b'.repeat(32) })).toMatchObject({ state: 'zgoda', files: 0 })
  expect(await good('q.purgeStop', { ticketId: t.ticketId })).toMatchObject({ stopping: true })
  expect(await end).toBe(54)
  rmSync(POINT)
  rmSync(`${POINT}.here`)
  expect(await purging(t)).toMatchObject({ state: 'koniec', gone: 1, files: 3000, left: [{ id: b!.id, path: `${dir}\\mały.txt`, error: 'usuwanie zostało przerwane' }] })
  expect(existsSync(`${TEST.data}\\tickets\\${t.ticketId}.progress`)).toBe(false)
  expect(existsSync(`${TEST.data}\\tickets\\${t.ticketId}.stop`)).toBe(false)
  // What nobody has begun has no mark of a removal, so it comes back like anything else.
  const [left] = await list()
  expect(left).toMatchObject({ id: b!.id })
  expect(left!.partial).toBeUndefined()
  await back(b!.id!)
})

test('przerwany w środku folder leży dalej w części, której nie zdążył usunąć', async () => {
  const dir = fresh('Połowa')
  const big = `${dir}\\Duży`
  mkdirSync(big)
  for (let i = 0; i < 6000; i++) file(`${big}\\${i}`, 10)
  const [a] = await put(big)
  const t = await ticket(a!.id!)
  writeFileSync(POINT, JSON.stringify({ pause: 'purge.marked', ms: 2500 }))
  const end = purgeBeside(t)
  await waitFor(`${POINT}.here`)
  expect(await good('q.purgeStop', { ticketId: t.ticketId })).toMatchObject({ stopping: true })
  expect(await end).toBe(54)
  rmSync(POINT)
  rmSync(`${POINT}.here`)
  expect(readdirSync(itemOf(a!.id!))).toHaveLength(6000)
  expect(await list()).toMatchObject([{ id: a!.id, files: 6000, partial: true }])
  expect(purge(await ticket(a!.id!))).toBe(0)
  expect(await list()).toEqual([])
})

type Sum = { files: number; bytes: number }
type JournalLine = Sum & { what: string; item: string; ok: boolean; at: number; summary: string; stayed?: Sum | null }
const journalLines = (): JournalLine[] => readFileSync(`${TEST.data}\\journal\\operations.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as JournalLine)
const told = (id: string, lines = journalLines()): Pick<JournalLine, 'what' | 'ok' | 'files' | 'bytes' | 'stayed'>[] =>
  lines.filter((l) => l.item === id).map(({ what, ok, files, bytes, stayed }) => ({ what, ok, files, bytes, ...(stayed !== undefined && { stayed: stayed && { files: stayed.files, bytes: stayed.bytes } }) }))
/** All that had come went somewhere, back or away for good, and the lines say how much each time. */
function adds(ids: string[], why = ''): void {
  const lines = journalLines()
  for (const id of ids) {
    const [came, ...rest] = told(id, lines)
    const sum = rest.reduce((a, l) => ({ files: a.files + l.files, bytes: a.bytes + l.bytes }), { files: 0, bytes: 0 })
    expect({ what: came!.what, ...sum }, `${why} ${id}: ${JSON.stringify(rest)}`).toEqual({ what: 'przeniesienie', files: came!.files, bytes: came!.bytes })
  }
}

/** A folder in the quarantine whose files are of different sizes, so that no number fits by chance. */
async function sized(name: string, files: number): Promise<{ id: string; path: string; bytes: number }> {
  const path = `${fresh(name)}\\Folder`
  mkdirSync(path)
  for (let i = 0; i < files; i++) file(`${path}\\${i}`, 9000 * (i + 1))
  const [r] = await put(path)
  return { id: r!.id!, path, bytes: told(r!.id!)[0]!.bytes }
}

/** rs-admin ends at its point `n` of this removal. */
async function cut(id: string, n: number): Promise<void> {
  const t = await ticket(id)
  writeFileSync(POINT, JSON.stringify({ crash: n }))
  expect(purge(t)).toBe(99)
  rmSync(POINT)
}
/** What the test wanted of the service is over: it reads that only when a command like this one begins, and not for a list. */
async function pointless(): Promise<void> {
  rmSync(POINT, { force: true })
  await restore('0'.repeat(32))
}
const left = async (id: string): Promise<Sum> => (await list()).filter((i) => i.id === id).map(({ files, bytes }) => ({ files, bytes }))[0]!

test('przerwane usuwanie: dziennik mówi, ile zniknęło i ile zostało, a następny wpis ma liczby reszty', async () => {
  for (const end of ['przywrocenie', 'usuniecie']) {
    const { id, path, bytes } = await sized('Przerwane', 3)
    const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${itemOf(id)}\\1', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
    await new Promise((go) => hold.stdout!.once('data', go))
    expect(purge(await ticket(id))).toBe(51)
    hold.kill()
    await new Promise((go) => hold.once('exit', go))
    const stayed = await left(id)
    expect(stayed.files).toBe(1)
    expect((await journal(1))[0]).toMatchObject({ what: 'usuniecie', path, ok: false, files: 2, bytes: bytes - stayed.bytes, stayed, undo: null, item: id })
    if (end === 'przywrocenie') await back(id)
    else expect(purge(await ticket(id))).toBe(0)
    expect((await journal(1))[0]).toMatchObject({ what: end, path, ok: true, ...stayed })
    expect(told(id)).toHaveLength(3)
    adds([id], end)
  }
})

test('zabity rs-admin: wpis o tym, co zniknęło, dopisuje się raz, a po drugim przerwaniu drugi, o reszcie', async () => {
  const { id, bytes } = await sized('Zabity', 8)
  const again = async (): Promise<void> => {
    await stopService(TEST)
    await ready()
    await list()
  }
  await cut(id, 4)
  const one = await left(id)
  expect(one.files).toBeGreaterThan(0)
  expect(one.files).toBeLessThan(8)
  const first = { what: 'usuniecie', ok: false, files: 8 - one.files, bytes: bytes - one.bytes, stayed: one }
  expect(told(id).slice(1)).toEqual([first])
  await list()
  await again()
  expect(told(id).slice(1)).toEqual([first])
  // Cut off before anything went: there is nothing to tell again.
  await cut(id, 1)
  await again()
  expect(told(id).slice(1)).toEqual([first])
  await cut(id, 3)
  const two = await left(id)
  expect(two.files).toBeLessThan(one.files)
  const second = { what: 'usuniecie', ok: false, files: one.files - two.files, bytes: one.bytes - two.bytes, stayed: two }
  expect(told(id).slice(1)).toEqual([first, second])
  await again()
  expect(told(id).slice(1)).toEqual([first, second])
  expect(purge(await ticket(id))).toBe(0)
  expect(told(id).slice(3)).toEqual([{ what: 'usuniecie', ok: true, ...two }])
  adds([id])
})

test('przerwane usuwanie folderu z twardymi dowiązaniami: liczby się nie zmieniły, a dziennik mówi, że zniknęły nazwy', async () => {
  const path = `${fresh('Dwie nazwy')}\\Folder`
  for (const sub of ['a', 'b']) mkdirSync(`${path}\\${sub}`, { recursive: true })
  for (let i = 0; i < 12; i++) linkSync(file(`${path}\\a\\${i}`, 9000), `${path}\\b\\${i}`)
  const id = (await put(path))[0]!.id!
  const whole = await left(id)
  expect(whole.files).toBe(12)
  const names = (): number => ['a', 'b'].reduce((n, sub) => n + (existsSync(`${itemOf(id)}\\${sub}`) ? readdirSync(`${itemOf(id)}\\${sub}`).length : 0), 0)
  // Each time some names of one of the two folders, so every file still has its other one.
  for (let n = 0, before = 24, lines = 2; n < 2; n++, before = names(), lines++) {
    await cut(id, 5)
    expect(names()).toBeLessThan(before)
    expect(names()).toBeGreaterThan(12)
    expect(await left(id)).toEqual(whole)
    expect((await journal(1))[0]).toMatchObject({
      what: 'usuniecie', path, ok: false, files: 0, bytes: 0, names: before - names(), item: id,
      summary: 'Zniknęły nazwy plików, które mogą mieć jeszcze inne, więc nie wiadomo, ile miejsca się zwolniło. Reszta została w kwarantannie: Folder'
    })
    // The window gets the two numbers of the contract and nothing else.
    expect((await journal(1))[0]!.stayed).toEqual(whole)
    expect(told(id)).toHaveLength(lines)
  }
  // Cut off before anything went: nothing is told a second time.
  await cut(id, 1)
  await list()
  expect(told(id)).toHaveLength(3)
  expect(purge(await ticket(id))).toBe(0)
  adds([id])
})

test('policzyć resztę udaje się dopiero za drugim razem: wpis o przerwanym usuwaniu nie przepada', async () => {
  const { id } = await sized('Druga próba', 8), other = await sized('Obok', 1)
  await cut(id, 4)
  const one = await left(id)
  expect(told(id)).toHaveLength(2)
  await cut(id, 3)
  writeFileSync(POINT, JSON.stringify({ fail: 'sum', passes: 0, times: 1000 }))
  try { await back(other.id) } finally { await pointless() }
  expect(told(id)).toHaveLength(2)
  const two = await left(id)
  expect(two.files).toBeLessThan(one.files)
  expect(told(id).slice(2)).toEqual([{ what: 'usuniecie', ok: false, files: one.files - two.files, bytes: one.bytes - two.bytes, stayed: two }])
  await back(id)
  adds([id])
})

test('nieprzewidziany błąd przy liczeniu reszty jednej rzeczy nie przerywa usuwania pozostałych', async () => {
  const some = await sized('Zła', 3), fine = await sized('Dobra', 2)
  const t = await ticket(some.id, fine.id)
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${itemOf(some.id)}\\1', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((go) => hold.stdout!.once('data', go))
  writeFileSync(POINT, JSON.stringify({ fail: 'sum', passes: 0, times: 1000, odd: true }))
  try { expect(purge(t)).toBe(51) } finally {
    rmSync(POINT, { force: true })
    hold.kill()
    await new Promise((go) => hold.once('exit', go))
  }
  expect(await purging(t)).toMatchObject({ state: 'koniec', gone: 1, left: [{ id: some.id }] })
  // The next one who works there writes the line.
  const stayed = await left(some.id)
  expect(stayed.files).toBe(1)
  expect(told(some.id).slice(1)).toMatchObject([{ what: 'usuniecie', ok: false, files: 2, stayed }])
  await back(some.id)
  adds([some.id, fine.id])
})

test('wpis o sprzątaniu Windowsa czeka w pliku: dochodzi raz, a gdy nie daje się zapisać, kwarantanna nie robi przez to pełnego porządku', async () => {
  const dir = fresh('Sprzątanie')
  const [a] = await put(file(`${dir}\\a.txt`))
  const line = JSON.stringify({ id: 'c'.repeat(31) + String(Math.floor(Math.random() * 10)), at: Date.now(), what: 'czyszczenie', summary: `Próba ${Date.now()}`, path: null, files: 0, bytes: 5, ok: true })
  const waits = `${TEST.data}\\tickets\\${'d'.repeat(32)}.cleaned`
  const times = (): number => readFileSync(`${TEST.data}\\journal\\operations.jsonl`, 'utf8').split('\n').filter((l) => l.trim() === line).length
  const entry = `${HOLD}\\${a!.id}`, strict = sddl(entry)
  await list()
  // Somebody is let into the entry: the next time everything is put in order that is taken back.
  ps(`icacls '${entry}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null`)
  const loose = sddl(entry)
  expect(loose).not.toBe(strict)
  writeFileSync(waits, line)
  writeFileSync(POINT, JSON.stringify({ fail: 'journal.clean', passes: 0, times: 1000 }))
  try {
    for (const name of ['b', 'c']) await put(file(`${dir}\\${name}.txt`))
    expect(times()).toBe(0)
    expect(existsSync(waits)).toBe(true)
    // While only this service works there, once a minute is enough.
    expect(sddl(entry)).toBe(loose)
  } finally { await pointless() }
  await list()
  expect(times()).toBe(1)
  expect(existsSync(waits)).toBe(false)
  expect(sddl(entry)).toBe(strict)
  // The program ended after the line was written and before the file was gone.
  writeFileSync(waits, line)
  await list()
  expect(times()).toBe(1)
  expect(existsSync(waits)).toBe(false)
  await back(...(await list()).map((i) => i.id))
})

test('przywrócenie reszty przerwane zaraz po zmianie nazwy: dziennik ma liczby tej reszty', async () => {
  const { id, path } = await sized('Reszta wraca', 6)
  await cut(id, 3)
  const stayed = await left(id)
  writeFileSync(POINT, JSON.stringify({ crash: 'restore.moved' }))
  await pipe.ask('q.restore', { ids: [id] }, LONG).catch(() => null)
  expect(readdirSync(path)).toHaveLength(stayed.files)
  await ready()
  expect(await list()).toEqual([])
  expect(told(id).at(-1)).toEqual({ what: 'przywrocenie', ok: true, ...stayed })
  adds([id])
})

test('reszty nie da się policzyć: dziennik mówi „nie wiadomo” i nie zgaduje, a całych rzeczy nikt nie liczy od nowa', async () => {
  const some = await sized('Nieznane', 4), whole = await sized('Całe', 2), comes = await sized('Wraca', 2)
  const [t, all] = [await ticket(some.id), await ticket(whole.id)]
  writeFileSync(POINT, JSON.stringify({ fail: 'sum', passes: 0, times: 1000 }))
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${itemOf(some.id)}\\1', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    await new Promise((go) => hold.stdout!.once('data', go))
    expect(purge(t)).toBe(51)
    expect(purge(all)).toBe(0)
    await back(comes.id)
  } finally {
    rmSync(POINT, { force: true })
    hold.kill()
    await new Promise((go) => hold.once('exit', go))
  }
  const unknown = { what: 'usuniecie', ok: false, files: 0, bytes: 0, stayed: null }
  expect(told(some.id).slice(1)).toEqual([unknown])
  expect((await journal(5)).find((e) => e.what === 'usuniecie' && e.path === some.path)).toMatchObject({ stayed: null, summary: 'Usuwanie przerwane i nie wiadomo, ile zniknęło, reszta została w kwarantannie: Folder' })
  adds([whole.id, comes.id])
  const stayed = await left(some.id)
  await back(some.id)
  expect(told(some.id).slice(1)).toEqual([unknown, { what: 'przywrocenie', ok: true, ...stayed }])
})

test('„Przerwij” przy ostatnim pliku folderu: folder zniknął cały, więc nic nie zostało', async () => {
  const dir = fresh('Ostatni')
  const big = `${dir}\\Duży`
  mkdirSync(big)
  for (let i = 0; i < 2200; i++) file(`${big}\\${i}`, 10)
  const [a] = await put(big)
  const t = await ticket(a!.id!)
  // The last file is gone and its folder is still open: the other threads have nothing to take and wait for the end.
  writeFileSync(POINT, JSON.stringify({ pause: 'purge.deleted', after: 2199, ms: 3000 }))
  const end = purgeBeside(t)
  await waitFor(`${POINT}.here`)
  expect(await good('q.purgeStop', { ticketId: t.ticketId })).toMatchObject({ stopping: true })
  expect(await end).toBe(0)
  rmSync(POINT)
  rmSync(`${POINT}.here`)
  expect(await purging(t)).toMatchObject({ state: 'koniec', gone: 1, files: 2200, left: [] })
  expect(await list()).toEqual([])
  expect((await journal(1))[0]).toMatchObject({ what: 'usuniecie', path: big, ok: true })
})

test('odpowiedź o tysiącach rzeczy, które nie mogą zniknąć, mieści się w jednej linii protokołu i nazywa każdą', async () => {
  const ids = Array.from({ length: 20_000 }, (_, i) => i.toString(16).padStart(32, '0'))
  const r = await good('q.ticket', { ids, more: true })
  expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThan(1000 * 1024)
  const left = r.left as { id: string; error?: string }[]
  expect(left.map((l) => l.id)).toEqual(ids)
  expect(left[0]).toMatchObject({ code: 'nie-wiadomo', error: expect.stringMatching(/^Nie wiadomo, gdzie jest ta rzecz/) })
})

test('jedna zgoda na rzeczy podane w częściach: suma jest wspólna, a cudzy albo stary szkic nic nie znaczy', async () => {
  const dir = fresh('Części')
  const paths = Array.from({ length: 30 }, (_, i) => file(`${dir}\\plik ${i}`, 9000))
  const ids = (await put(...paths)).map((r) => r.id!)
  const first = await good('q.ticket', { ids: ids.slice(0, 12), more: true })
  expect(first).toMatchObject({ files: 12, left: [] })
  expect(first.ticketId).toBeUndefined()
  // The same thing twice counts once.
  const second = await good('q.ticket', { ids: ids.slice(10, 20), more: true, draft: first.draft })
  expect(second).toMatchObject({ files: 20, draft: first.draft })
  const whole = (await good('q.ticket', { ids: ids.slice(20), draft: first.draft })) as unknown as TicketLine
  expect(whole).toMatchObject({ files: 30, paths })
  for (const draft of [first.draft, 'c'.repeat(32)]) expect(await pipe.ask('q.ticket', { ids: ids.slice(0, 1), draft })).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringMatching(/od nowa/) })
  expect(purge(whole)).toBe(0)
  expect(await purging(whole)).toMatchObject({ state: 'koniec', gone: 30, left: [] })
  expect(await list()).toEqual([])
})

test('długa operacja na kwarantannie nie zatrzymuje reszty rozmowy z usługą', async () => {
  const dir = fresh('Obok siebie')
  const what = file(`${dir}\\plik.txt`)
  const items = (await measure(what)).map(exact)
  const agent = Agent.open('helper-test')
  try {
    writeFileSync(POINT, JSON.stringify({ pause: 'put.checked', ms: 6000 }))
    let done = false
    const move = agent.service('q.put', { items, reason: 'Test', keep: [] }).then((r) => {
      done = true
      return r
    })
    await waitFor(`${POINT}.here`)
    expect(await agent.service('hello')).toMatchObject({ ok: true })
    expect(await agent.service('q.purging', { ticketId: 'd'.repeat(32) })).toMatchObject({ ok: true, state: 'zgoda' })
    expect(done).toBe(false)
    const results = (await move).results as PutResult[]
    expect(results).toMatchObject([{ path: what, id: expect.any(String) }])
    rmSync(POINT)
    rmSync(`${POINT}.here`)
    await back(results[0]!.id!)
  } finally {
    await agent.close()
  }
})

// ------------------------------------------------------------------ the whole list, and what is missing from it

test('lista dłuższa niż strona: stała kolejność, a zmiana między stronami zmienia znacznik listy', async () => {
  const dir = fresh('Strony')
  const paths = Array.from({ length: 450 }, (_, i) => file(`${dir}\\plik ${i}`, `${i}`))
  const measured: Measured[] = []
  for (let i = 0; i < paths.length; i += 200) measured.push(...(await measure(...paths.slice(i, i + 200))))
  const from = Date.now()
  // A long reason, so that a page is short.
  const moved = (await good('q.put', { items: measured.map(wish), reason: 'x'.repeat(1000), keep: [] })).results as PutResult[]
  expect(moved.filter((r) => !r.id)).toEqual([])
  const between = Date.now()
  const pages: Page[] = []
  for (let got = 0; got < paths.length; got += pages.at(-1)!.items.length) {
    pages.push(await page(got))
    expect(pages.at(-1)!.items.length).toBeGreaterThan(0)
  }
  expect(pages.length).toBeGreaterThan(1)
  say(`${paths.length} plików: przeniesienie ${between - from} ms, lista na ${pages.length} stronach ${Date.now() - between} ms`)
  for (const p of pages) expect(p).toMatchObject({ total: paths.length, version: pages[0]!.version, gaps: [] })
  const all = pages.flatMap((p) => p.items)
  expect(all.map((i) => i.path).sort()).toEqual([...paths].sort())
  expect(all).toEqual([...all].sort((a, b) => b.movedAt - a.movedAt || (a.id < b.id ? -1 : 1)))
  expect(await page(paths.length)).toMatchObject({ items: [], total: paths.length, version: pages[0]!.version })

  // One went and one came: the same number of things, and the second page would leave one out.
  await back(all[0]!.id)
  await put(file(`${dir}\\nowy`, 'nowy'))
  const after = await page(pages[0]!.items.length)
  expect(after.total).toBe(paths.length)
  expect(after.version).not.toBe(pages[0]!.version)
  expect(await pipe.ask('q.list', { offset: -1 })).toMatchObject({ ok: false, code: 'argument' })
  for (let i = 0; i < 10; i++) {
    const { items } = await page()
    if (!items.length) break
    expect((await restore(...items.map((x) => x.id))).filter((x) => x.error)).toEqual([])
  }
  expect((await page()).total).toBe(0)
})

test('czego nie da się odczytać, o tym lista mówi, a zmienione uprawnienia folderu kwarantanny wracają', async () => {
  const dir = fresh('Braki')
  const [whole, noText, opened] = await put(file(`${dir}\\cały`, 'cały'), file(`${dir}\\bez opisu`, 'bez opisu'), file(`${dir}\\otwarty`, 'otwarty'))
  expect((await page()).gaps).toEqual([])
  // Taken over by somebody: rights alone come back, but not what has another owner.
  const change = (path: string): void => void ps(`icacls '${path}' /grant '*${owner.sid}:(OI)(CI)F' | Out-Null; icacls '${path}' /setowner '*${owner.sid}' | Out-Null`)
  const rights = sddl(HOLD)
  change(HOLD)
  expect(sddl(HOLD)).not.toBe(rights)
  expect(await page()).toMatchObject({ total: 3, gaps: [] })
  expect(sddl(HOLD)).toBe(rights)

  const meta = `${HOLD}\\${noText!.id}\\meta.json`
  const text = readFileSync(meta, 'utf8')
  writeFileSync(meta, '{')
  change(`${HOLD}\\${opened!.id}`)
  const p = await page()
  expect(p.items.map((i) => i.id)).toEqual([whole!.id])
  expect(p.total).toBe(1)
  expect(p.gaps).toHaveLength(2)
  for (const id of [noText!.id!, opened!.id!]) expect(p.gaps.find((g) => g.includes(id)), id).toMatch(/^Program nie przywróci ani nie usunie rzeczy z „T:.*Nadal tam leży/)
  for (const r of [noText!, opened!]) expect(readFileSync(itemOf(r.id!), 'utf8')).toBe(r.path.slice(dir.length + 1))
  // Put right by hand: over the old text, so that Windows is still its owner.
  writeFileSync(meta, text)
  ps(`icacls '${HOLD}\\${opened!.id}' /setowner '*S-1-5-32-544' | Out-Null; icacls '${HOLD}\\${opened!.id}' /remove '*${owner.sid}' | Out-Null`)
  expect(await page()).toMatchObject({ total: 3, gaps: [] })
  expect((await restore(whole!.id!, noText!.id!, opened!.id!)).filter((r) => r.error)).toEqual([])
})

test('pomocnika nie da się odinstalować, dopóki coś leży w kwarantannie albo nie da się tego sprawdzić', async () => {
  const dir = fresh('Odinstalowanie')
  const remove = (): number | null => run(exe('helper-test', 'rs-setup'), ['remove']).code
  const [r] = await put(file(`${dir}\\plik`, 'mój'))
  expect(remove()).toBe(19)
  const meta = `${HOLD}\\${r!.id}\\meta.json`
  const text = readFileSync(meta, 'utf8')
  writeFileSync(meta, '{')
  expect(remove()).toBe(19)
  writeFileSync(meta, text)
  ps(`icacls '${HOLD}\\${r!.id}' /grant '*${owner.sid}:F' | Out-Null`)
  expect(remove()).toBe(19)
  ps(`icacls '${HOLD}\\${r!.id}' /remove '*${owner.sid}' | Out-Null`)
  // Nothing was touched: the service is there and gives the file back.
  expect(service(TEST).exists).toBe(true)
  expect(await list()).toMatchObject([{ id: r!.id }])
  expect((await restore(r!.id!))[0]!.path).toBe(`${dir}\\plik`)
  expect(readFileSync(`${dir}\\plik`, 'utf8')).toBe('mój')
  // Moved between the first look of rs-setup and the end of the service: the second look sees it.
  const late = (await measure(`${dir}\\plik`)).map(wish)
  writeFileSync(POINT, JSON.stringify({ pause: 'kept.none', ms: 5000 }))
  const removing = spawn(exe('helper-test', 'rs-setup'), ['remove'], { stdio: 'ignore' })
  const ended = new Promise((go) => removing.once('exit', go))
  await waitFor(`${POINT}.here`)
  rmSync(POINT)
  const [slow] = await putAs(late)
  expect(slow!.error).toBeUndefined()
  expect(await ended).toBe(19)
  await ready()
  expect((await restore(slow!.id!))[0]!.path).toBe(`${dir}\\plik`)
  // What stays of the helper must not have the names of files in it. A file somebody has open makes its folder stay.
  const busy = openSync(`${TEST.data}\\journal\\a.txt`, 'w')
  const lines = `${TEST.data}\\journal\\operations.jsonl`
  expect(readFileSync(lines, 'utf8')).toContain('Odinstalowanie')
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${TEST.data}\\journal\\a.txt', 'Open', 'Read', 'ReadWrite'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((go) => hold.stdout!.once('data', go))
  closeSync(busy)
  expect(remove()).toBe(20)
  expect(existsSync(`${TEST.data}\\journal\\a.txt`)).toBe(true)
  expect(existsSync(lines)).toBe(false)
  hold.kill()
  await new Promise((go) => hold.once('exit', go))
  expect(remove()).toBe(0)
  expect(service(TEST).exists).toBe(false)
  expect(existsSync(TEST.data)).toBe(false)
})

// ------------------------------------------------------------------ cut off

/** The things of one try: each file has a text nobody else has. */
interface Victims {
  dir: string
  paths: string[]
  texts: string[]
}
function victims(name: string, folders: number, files: number, mark: string): Victims {
  const dir = fresh(name)
  const v: Victims = { dir, paths: [], texts: [] }
  for (let i = 0; i < folders; i++) {
    const path = `${dir}\\f${i}`
    v.paths.push(path)
    // Every third one is a single file.
    if (i % 3 === 2) {
      v.texts.push(`${mark}-${i}`)
      writeFileSync(path, v.texts.at(-1)!)
      continue
    }
    mkdirSync(`${path}\\w`, { recursive: true })
    for (let k = 0; k < files; k++) {
      v.texts.push(`${mark}-${i}-${k}`)
      writeFileSync(`${path}\\${k % 2 ? 'w\\' : ''}p${k}`, v.texts.at(-1)!)
    }
  }
  return v
}
function textsBelow(path: string): string[] {
  if (!existsSync(path)) return []
  if (!statSync(path).isDirectory()) return [readFileSync(path, 'utf8')]
  return readdirSync(path).flatMap((n) => textsBelow(join(path, n)))
}
const textsKept = (): string[] => held().flatMap((id) => textsBelow(itemOf(id)))
/** Every file is there exactly once, in its place or in the quarantine. */
function once(v: Victims, why: string): void {
  expect([...textsBelow(v.dir), ...textsKept()].sort(), why).toEqual([...v.texts].sort())
}

/** So long before the end the order to kill has to go out: taskkill needs a moment itself. */
const KILL_MS = 80
/** A random moment of something that takes so long. */
const moment = (random: () => number, took: number): number => Math.max(0, Math.floor(random() * took) - KILL_MS)
/** So many times it has to be cut off before its end, and so many tries are enough for that. */
const CUTS = 50
const MOST = 120

test('wiele rzeczy w jednym poleceniu: osobne idą naraz, a to, co od siebie zależy, w swojej kolejności', async () => {
  test.setTimeout(10 * 60_000)
  const dir = fresh('Naraz')
  const single = Array.from({ length: 40 }, (_, i) => file(`${dir}\\p${i}.txt`, `treść ${i}`))
  const names = [file(`${dir}\\pierwsza.txt`, 'dwie nazwy'), `${dir}\\druga.txt`]
  linkSync(names[0]!, names[1]!)
  for (const f of ['d', 'e']) mkdirSync(`${dir}\\${f}`)
  const inside = file(`${dir}\\d\\w.txt`, 'z folderu d')
  const hidden = file(`${dir}\\e\\w.txt`, 'z folderu e')
  file(`${dir}\\d\\zostaje.txt`, 'zostaje')
  const order = [...single.slice(0, 15), ...names, inside, `${dir}\\d`, ...single.slice(15), `${dir}\\e`, hidden, single[0]!]
  const items = new Map((await measure(...new Set(order))).map((m) => [m.path, exact(m)]))
  const results = await putAs(order.map((p) => items.get(p)!))
  expect(results.map((r) => r.path)).toEqual(order)
  // The file that went first is missing in its folder, the one in a folder that went is not there any more, and nothing goes twice.
  expect(results.filter((r) => !r.id)).toMatchObject([{ path: `${dir}\\d`, code: 'zmienione' }, { path: hidden, code: 'brak' }, { path: single[0], code: 'brak' }])
  const gone = results.filter((r) => r.id)
  expect(gone.filter((r) => r.error)).toEqual([])
  expect(held().sort()).toEqual(gone.map((r) => r.id!).sort())
  expect((await list()).map((i) => i.path).sort()).toEqual(gone.map((r) => r.path).sort())
  const lines = (await journal(100)).slice(0, gone.length)
  expect(lines.map((e) => [e.what, e.path, (e.undo as { id: string } | null)?.id]).sort()).toEqual(gone.map((r) => ['przeniesienie', r.path, r.id]).sort())

  // The folder they came from is gone as well: the first one that goes back makes it, the others find it.
  rmSync(dir, { recursive: true })
  const returning = await restore(...gone.map((r) => r.id!))
  expect(returning).toEqual(gone.map((r) => ({ id: r.id, path: r.path })))
  for (const [i, f] of single.entries()) expect(readFileSync(f, 'utf8')).toBe(`treść ${i}`)
  expect(statSync(names[0]!).ino).toBe(statSync(names[1]!).ino)
  expect(readFileSync(hidden, 'utf8')).toBe('z folderu e')
  expect(held()).toEqual([])

  // Two of the same place, among many: the first of them gets its name back, as when they go alone.
  const twice: string[] = []
  for (const text of ['starszy', 'nowszy']) twice.push((await put(file(`${dir}\\ten sam.txt`, text)))[0]!.id!)
  const rest = (await put(...single)).map((r) => r.id!)
  const both = await restore(...rest.slice(0, 20), ...twice, ...rest.slice(20))
  expect(both.filter((r) => r.error)).toEqual([])
  expect(both.slice(20, 22).map((r) => r.path)).toEqual([`${dir}\\ten sam.txt`, `${dir}\\ten sam (przywrócone).txt`])
  expect(readFileSync(`${dir}\\ten sam.txt`, 'utf8')).toBe('starszy')
})

test('wiele rzeczy naraz przy cudzym folderze o nazwie kwarantanny: odsunięty jest tylko on, raz', async () => {
  const dir = fresh('Naraz obok obcego')
  const paths = Array.from({ length: 40 }, (_, i) => file(`${dir}\\${i}.txt`, String(i)))
  const items = (await measure(...paths)).map(exact)
  expect(existsSync(HOLD)).toBe(false)
  expect(psAs(owner, `New-Item -ItemType Directory '${HOLD}' | Out-Null; Say 'gotowe'`)).toBe('gotowe')
  const before = strange()
  const results = await moved(items)
  const aside = strange().filter((n) => !before.includes(n))
  expect(aside).toHaveLength(1)
  expect(readdirSync(DRIVE + aside[0]!)).toEqual([])
  expect(held().sort()).toEqual(results.map((r) => r.id!).sort())
  await back(...results.map((r) => r.id!))
  rmSync(DRIVE + aside[0]!, { recursive: true })
})

test('po przerwanym rs-admin następne przenoszenie najpierw sprząta, choć przed chwilą wszystko było przejrzane', async () => {
  const dir = fresh('Po obcym')
  const [a] = await put(file(`${dir}\\a.txt`, 'a'))
  const t = await ticket(a!.id!)
  writeFileSync(POINT, JSON.stringify({ crash: 'purge.journal' }))
  expect(purge(t)).toBe(99)
  rmSync(POINT)
  // The file is gone for good and its entry is not.
  expect(held()).toEqual([a!.id])
  const [b] = await put(file(`${dir}\\b.txt`, 'b'))
  expect(held()).toEqual([b!.id])
  await back(b!.id!)
})

test('po błędzie dysku w połowie jednej rzeczy następne polecenie najpierw ją kończy, choć przed chwilą wszystko było przejrzane', async () => {
  const dir = fresh('Po bledzie')
  // This puts everything in order, so for the next minute there would be no reason to do it again.
  await back((await put(file(`${dir}\\zerowy.txt`, '0')))[0]!.id!)
  const items = (await measure(file(`${dir}\\a.txt`, 'a'))).map(exact)
  writeFileSync(POINT, JSON.stringify({ fail: 'put.moved', passes: 0 }))
  const [a] = await putAs(items)
  rmSync(POINT)
  expect(a!.error).toMatch(/odczyt przerwany przez test/)
  expect(existsSync(`${dir}\\a.txt`)).toBe(false)
  const [b] = await put(file(`${dir}\\b.txt`, 'b'))
  const lines = (await journal(50)).filter((e) => e.path?.startsWith(dir) && e.what === 'przeniesienie').map((e) => e.path)
  expect(lines.filter((p) => p === `${dir}\\a.txt`)).toHaveLength(1)
  const kept = await list()
  expect(kept.map((i) => i.path).sort()).toEqual([`${dir}\\a.txt`, `${dir}\\b.txt`])
  await back(...kept.map((i) => i.id))
  expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
  expect(kept.map((i) => i.id)).toContain(b!.id)
})

test('zmyślona bardzo długa ścieżka: odmowa od razu, a usługa nie bierze na nią pamięci', async () => {
  const dir = fresh('Dluga')
  // With the number of a true file: that is all the service looks at before it checks the path itself.
  const [m] = await measure(file(`${dir}\\a.txt`, 'a'))
  const peak = (): number => Number(ps(`(Get-Process -Id ${service(TEST).pid}).PeakWorkingSet64`))
  const before = peak()
  // Every folder above it, one after another, would be a gigabyte of text.
  const [r] = await putAs([{ ...exact(m!), path: `T:${'\\a'.repeat(20_000)}` }])
  expect(r).toMatchObject({ code: 'odmowa', error: 'Ścieżka jest za długa.' })
  expect(peak() - before).toBeLessThan(200 * 1024 * 1024)
  expect(readFileSync(`${dir}\\a.txt`, 'utf8')).toBe('a')
})

test('wspólne czekanie na dysk: dysk odczytany w chwili, gdy ono się kończy, ma cały opis i każdą rzecz na nowym miejscu', () => {
  test.setTimeout(5 * 60_000)
  const disk = 'D:\\rs-zrzut.vhd', image = 'D:\\rs-zrzut-obraz.vhd', letter = 'V'
  // The fixed kind: the disk as it is and one sector of its own at the end, so an image of the disk is a disk as well.
  const text = (i: number): string => `opis ${i} `.padEnd(i % 3 === 0 ? 40 : i % 3 === 1 ? 700 + i * 7 : 5000 + i * 31, String.fromCharCode(97 + (i % 26)))
  const read = (path: string): string | undefined => (existsSync(path) ? readFileSync(path, 'latin1') : undefined)
  detach(disk)
  detach(image)
  try {
    diskpart([`create vdisk file=${disk} maximum=80 type=fixed`])
    copyFileSync(disk, image)
    diskpart([`select vdisk file=${disk}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick', `assign letter=${letter}`])
    const number = ps(`(Get-Partition -DriveLetter ${letter}).DiskNumber`)
    const r = run(exe('helper-test', 'rs-service'), ['selftest-flush', `${letter}:`, `\\\\.\\PhysicalDrive${number}`, image])
    expect(r.code, r.out).toBe(0)
    say(`wspólne czekanie na dysk: ${r.out.trim()}`)
    const n = JSON.parse(r.out) as Record<'things' | 'asked' | 'rounds', number>
    // Together, or there would be nothing here to check.
    expect(n.rounds).toBeLessThan(n.asked / 2)
    detach(disk)
    diskpart([`select vdisk file=${image}`, 'attach vdisk', 'select partition 1', `assign letter=${letter}`])
    const at = (i: number, name: string): string => `${letter}:\\wpis ${i}\\${name}`
    const bad: string[] = []
    let loose = 0
    for (let i = 0; i < n.things; i++) {
      if (read(at(i, 'content.bin')) !== text(i + 1)) bad.push(`spis ${i}`)
      if (read(at(i, 'meta.json')) !== text(i)) bad.push(`opis ${i}`)
      if (read(at(i, 'item')) === undefined || existsSync(`${letter}:\\rzecz ${i}`)) bad.push(`rzecz ${i}`)
      if (read(`${letter}:\\luzem ${i}`) !== text(i)) loose++
    }
    expect(bad).toEqual([])
    // The proof that the image is from that moment: what nobody waited for is not there yet.
    expect(loose).toBeGreaterThan(0)
    const check = run('chkdsk.exe', [`${letter}:`, '/f', '/x'])
    expect(check.code, check.out).toBe(0)
  } finally {
    detach(image)
    detach(disk)
  }
})

test('wspólne czekanie na dysk: błąd pliku jest tylko jego, błąd dysku wszystkich i bez drugiej próby, a dwa dyski dynamiczne to nie jeden', () => {
  const dir = fresh('Runda')
  const r = run(exe('helper-test', 'rs-service'), ['selftest-round', dir])
  expect(r.code, r.out).toBe(0)
  const refused = 5, broken = 1117
  expect(JSON.parse(r.out)).toEqual({
    file: { errors: [0, 0, refused], waits: 1, sent: 3 },
    disk: { errors: [broken, broken], waits: 1, sent: 2 },
    handle: { errors: [0, 0], waits: 2, sent: 2 },
    alone: { errors: [0], waits: 1, sent: 0 },
    aloneDisk: { errors: [broken], waits: 1, sent: 0 },
    aloneFile: { errors: [refused], waits: 1, sent: 0 },
    volumes: ['\\Device\\HarddiskVolume3', '\\Device\\HarddiskDmVolumes\\PcDg0\\Volume1', '\\Device\\HarddiskDmVolumes\\PcDg0\\Volume2', null, null, null, null, null]
  })
})

test('gdy po powrocie nie da się sprawdzić, na którym dysku jest dziennik, rzecz i tak jest przywrócona', async () => {
  const path = file(`${fresh('Dysk dziennika')}\\a.txt`)
  const id = (await put(path))[0]!.id!
  writeFileSync(POINT, JSON.stringify({ fail: 'journal.disk', passes: 0 }))
  try { expect(await restore(id)).toEqual([{ id, path }]) } finally { rmSync(POINT, { force: true }) }
  expect(readFileSync(path)).toHaveLength(5000)
  expect(journalLines().filter((l) => l.item === id).map((l) => l.what)).toContain('przywrocenie')
  expect((await page()).items.map((i) => i.id)).not.toContain(id)
})

/** A small disk of its own, for a test that fills it or looks at it past Windows. `shortNames`: as the disk with Windows has them; others as a rule do not. */
async function smallDisk(file: string, letter: string, shortNames: boolean, body: () => Promise<void>, megabytes = 80): Promise<void> {
  detach(file)
  try {
    diskpart([`create vdisk file=${file} maximum=${megabytes} type=fixed`, `select vdisk file=${file}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick', `assign letter=${letter}`])
    run('fsutil.exe', ['8dot3name', 'set', `${letter}:`, shortNames ? '0' : '1'])
    await ready(`${letter}:\\`)
    await body()
  } finally {
    rmSync(POINT, { force: true })
    await stopService(TEST)
    detach(file)
  }
}

/** Writes until nothing more fits. */
function fillDisk(letter: string): void {
  const h = openSync(`${letter}:\\zapychacz.bin`, 'a')
  for (let size = 16 << 20; size >= 512; ) try { writeSync(h, Buffer.alloc(size)) } catch { size /= 2 }
  fsyncSync(h)
  closeSync(h)
  expect(statfsSync(`${letter}:\\`).bfree).toBe(0)
}

for (const shortNames of [false, true]) test(`dysk zapełniony do ostatniego bajtu, ${shortNames ? 'z krótkimi nazwami' : 'bez krótkich nazw'}: przywracanie i trwałe usuwanie działają, plik i folder`, async () => {
  test.setTimeout(3 * 60_000)
  await smallDisk('D:\\rs-pelny.vhd', 'V', shortNames, async () => {
    const dir = 'V:\\Pelny'
    mkdirSync(`${dir}\\folder`, { recursive: true })
    const paths = [file(`${dir}\\wraca.txt`, 5000), file(`${dir}\\znika.txt`, 5000), `${dir}\\folder`]
    for (const n of ['a', 'b']) file(`${dir}\\folder\\${n}.txt`, 5000)
    // Free places in the file table, as on every disk that has been used.
    for (let i = 0; i < 100; i++) file(`${dir}\\chwila ${i}`, 10)
    for (let i = 0; i < 100; i++) rmSync(`${dir}\\chwila ${i}`)
    const ids = (await put(...paths)).map((r) => r.id!)
    fillDisk('V')
    await back(ids[0]!)
    expect(readFileSync(paths[0]!)).toHaveLength(5000)
    // Its entry has left some room.
    fillDisk('V')
    const t = await ticket(ids[1]!, ids[2]!)
    expect(purge(t)).toBe(0)
    expect(await page()).toMatchObject({ total: 0 })
  })
})

/** Files of nothing, until not even one more record or name finds a place beside them; the short names take what the long ones have left. */
function fillNames(folder: string): string[] {
  const made: string[] = []
  for (const digits of [50, 3]) for (;;) try { made.push(file(`${folder}\\z${String(made.length).padStart(digits, '0')}`, 0)) } catch { break }
  return made
}

test('na całkiem pełnym dysku przeniesienie i przywrócenie mówią zdaniem, co zrobić, i niczego nie ruszają', async () => {
  test.setTimeout(3 * 60_000)
  const full = (letter: string): object => ({ code: 'pelny', error: `Dysk ${letter}: jest całkiem pełny i nie ma na nim miejsca nawet na mały zapis, którego potrzebuje kwarantanna. Opróżnij Kosz tego dysku albo usuń z niego mały plik i spróbuj jeszcze raz.` })
  await smallDisk('D:\\rs-brak-miejsca.vhd', 'V', false, async () => {
    const hold = 'V:\\$RegulatedSpace.Quarantine Test'
    mkdirSync('V:\\Pelny')
    const paths = [file('V:\\Pelny\\film.bin', 50_000), file('V:\\Pelny\\drugi.bin', 50_000)]
    const wishes = (await measure(...paths)).map(wish)
    const small = [file('V:\\mały.bin', 16_384), file('V:\\drugi mały.bin', 16_384)]
    fillDisk('V')
    let stuffing = fillNames('V:')
    // There is no folder of the quarantine yet, and there is no room for one.
    expect(await putAs(wishes)).toEqual(paths.map((path) => ({ path, ...full('V') })))
    expect(existsSync(hold)).toBe(false)
    for (const p of paths) expect(readFileSync(p)).toHaveLength(50_000)
    // As the sentence says.
    rmSync(small[0]!)
    const [first] = await putAs(wishes.slice(0, 1))
    expect(first!.id, JSON.stringify(first)).toBeDefined()
    for (const p of stuffing) rmSync(p)
    fillDisk('V')
    stuffing = fillNames(hold)
    expect(await putAs(wishes.slice(1))).toEqual([{ path: paths[1], ...full('V') }])
    expect(readFileSync(paths[1]!)).toHaveLength(50_000)
    stuffing.push(...fillNames(`${hold}\\${first!.id}`))
    expect(await restore(first!.id!)).toEqual([{ id: first!.id, ...full('V') }])
    expect(existsSync(`${hold}\\${first!.id}\\item`)).toBe(true)
    for (const p of [...stuffing, small[1]!]) rmSync(p)
    await back(first!.id!)
    expect(readFileSync(paths[0]!)).toHaveLength(50_000)
  })
  await ready()
  // The seal is on the disk with Windows, whichever disk the thing is from.
  const dir = fresh('Pieczec')
  const path = file(`${dir}\\plik.txt`, 'mój')
  const went = (letter: string): object => ({ code: 'pelny', error: `Nie udało się zapisać, jaka ta rzecz trafiła do kwarantanny (dysk ${letter}: jest całkiem pełny), więc wszystko wróciło na miejsce: ${path}. Opróżnij Kosz tego dysku albo usuń z niego mały plik i spróbuj jeszcze raz.` })
  // Between the two it waits for the disk of the thing itself.
  for (const [point, said] of [['seal.begin', full('C')], ['put.settle', went('T')], ['seal.write', went('C')]] as const) {
    writeFileSync(POINT, JSON.stringify({ fail: point, passes: 0, full: true }))
    try { expect(await putAs([wish((await measure(path))[0]!)]), point).toEqual([{ path, ...said }]) } finally { rmSync(POINT) }
    expect(readFileSync(path, 'utf8')).toBe('mój')
    expect(await list()).toEqual([])
  }
  // A folder is not begun without its mark.
  mkdirSync(`${dir}\\Folder`)
  file(`${dir}\\Folder\\a`)
  const [r] = await put(`${dir}\\Folder`)
  const t = await ticket(r!.id!)
  writeFileSync(POINT, JSON.stringify({ fail: 'purge.mark', passes: 0, full: true }))
  try { expect(purge(t)).toBe(51) } finally { rmSync(POINT) }
  expect(await purging(t)).toMatchObject({ gone: 0, left: [{ id: r!.id, error: (full('T') as { error: string }).error }] })
  expect((await journal(1))[0]).toMatchObject({ what: 'przeniesienie' })
  await back(r!.id!)
})

test('rzecz z odłączonego dysku: dziennik mówi „nie wiadomo”, a odmowa, że leży gdzie indziej; po podłączeniu wraca', async () => {
  test.setTimeout(3 * 60_000)
  const disk = 'D:\\rs-odlaczony.vhd'
  await smallDisk(disk, 'V', false, async () => {
    mkdirSync('V:\\Dysk')
    const path = file('V:\\Dysk\\film.bin', 9000)
    const [lies, returned, gone] = (await put(path, file('V:\\Dysk\\wróci.txt'), file('V:\\Dysk\\zniknie.txt'))).map((r) => r.id!)
    await back(returned!)
    expect(purge(await ticket(gone!))).toBe(0)
    const came = async (): Promise<unknown[]> => (await journal(5)).filter((e) => e.what === 'przeniesienie').map((e) => [e.path, e.undo !== null, e.away]).sort()
    const others = [['V:\\Dysk\\wróci.txt', false, undefined], ['V:\\Dysk\\zniknie.txt', false, undefined]]
    expect(await came()).toEqual([[path, true, undefined], ...others])

    diskpart([`select vdisk file=${disk}`, 'detach vdisk'])
    expect(existsSync('V:\\')).toBe(false)
    expect(await list()).toEqual([])
    expect(await came()).toEqual([[path, false, true], ...others])
    const away = { code: 'blad', error: 'Ta rzecz leży w kwarantannie na dysku, który nie jest teraz podłączony albo nie daje się odczytać (miał literę V:). Podłącz go i spróbuj jeszcze raz.' }
    const over = { code: 'brak', error: 'Nie ma tej rzeczy w kwarantannie.' }
    expect(await restore(lies!, returned!, gone!)).toEqual([{ id: lies, ...away }, { id: returned, ...over }, { id: gone, ...over }])
    for (const cmd of ['q.ticket', 'q.allowBack']) {
      expect(await pipe.ask(cmd, { ids: [lies] }), cmd).toMatchObject({ ok: false, ...away })
      expect(await pipe.ask(cmd, { ids: [gone] }), cmd).toMatchObject({ ok: false, ...over })
    }

    diskpart([`select vdisk file=${disk}`, 'attach vdisk'])
    for (let i = 0; i < 50 && !existsSync('V:\\'); i++) await sleep(100)
    expect(existsSync('V:\\')).toBe(true)
    expect(await came()).toEqual([[path, true, undefined], ...others])
    await back(lies!)
    expect(readFileSync(path)).toHaveLength(9000)
  })
})

test('ostatni wolny klaster zostaje dla folderu, do którego rzecz wraca: znak powrotu go nie zabiera', async () => {
  test.setTimeout(3 * 60_000)
  await smallDisk('D:\\rs-ostatni.vhd', 'V', false, async () => {
    const dir = 'V:\\Ostatni', path = `${dir}\\${'w'.repeat(200)}`
    mkdirSync(dir)
    const id = (await put(file(path, 5000)))[0]!.id!
    // One such name still lies in the folder's own record, two do not: then the folder needs a cluster.
    file(`${dir}\\${'z'.repeat(200)}`, 0)
    file('V:\\jeden.bin', 4096)
    fillDisk('V')
    rmSync('V:\\jeden.bin')
    expect(statfsSync('V:\\').bfree).toBe(1)
    await back(id)
    expect(readFileSync(path)).toHaveLength(5000)
    expect(statfsSync('V:\\').bfree).toBeGreaterThan(0)
  })
})

test('dysk zapełnia się w trakcie przywracania: znak powrotu pyta o miejsce teraz, a nie na początku polecenia', async () => {
  test.setTimeout(3 * 60_000)
  await smallDisk('D:\\rs-zapelnia.vhd', 'V', false, async () => {
    const dir = 'V:\\Ostatni', path = `${dir}\\${'w'.repeat(200)}`
    mkdirSync(dir)
    const id = (await put(file(path, 5000)))[0]!.id!
    file(`${dir}\\${'z'.repeat(200)}`, 0)
    file('V:\\jeden.bin', 4096)
    expect(statfsSync('V:\\').bfree * 4096).toBeGreaterThan(64 << 20)
    rmSync(`${POINT}.here`, { force: true })
    writeFileSync(POINT, JSON.stringify({ pause: 'restore.mark', ms: 12_000 }))
    let over = false
    const asked = pipe.ask('q.restore', { ids: [id] }, LONG).finally(() => { over = true })
    while (!existsSync(`${POINT}.here`)) await sleep(5)
    fillDisk('V')
    rmSync('V:\\jeden.bin')
    expect({ free: statfsSync('V:\\').bfree, over }).toEqual({ free: 1, over: false })
    expect(await asked).toMatchObject({ ok: true, results: [{ id, path }] })
    expect(readFileSync(path)).toHaveLength(5000)
  }, 160)
})

test('znak powrotu ma własne miejsce na dysku, na który czeka się wtedy krócej, ale tylko gdy miejsca jest z zapasem', async () => {
  await smallDisk('D:\\rs-zapas.vhd', 'V', false, async () => {
    mkdirSync('V:\\Zapas')
    const ids = (await put(file('V:\\Zapas\\a.txt', 10), file('V:\\Zapas\\b.txt', 10))).map((r) => r.id!)
    const places = async (id: string): Promise<number> => {
      rmSync(`${POINT}.here`, { force: true })
      writeFileSync(POINT, JSON.stringify({ pause: 'restore.checked', ms: 4000 }))
      const asked = pipe.ask('q.restore', { ids: [id] }, LONG)
      while (!existsSync(`${POINT}.here`)) await sleep(5)
      const r = run('fsutil.exe', ['file', 'queryextents', `V:\\$RegulatedSpace.Quarantine Test\\${id}\\restore.json`])
      expect(r.code, r.out).toBe(0)
      expect(await asked).toMatchObject({ ok: true })
      rmSync(POINT, { force: true })
      return (r.out.match(/LCN/g) ?? []).length
    }
    expect(await places(ids[0]!)).toBe(1)
    file('V:\\zajete.bin', statfsSync('V:\\').bfree * 4096 - (50 << 20))
    expect(await places(ids[1]!)).toBe(0)
  }, 160)
})

test('dysk czytany kilkoma odczytami naraz i z wyprzedzeniem oddaje to samo, co czytany zwyczajnie, i nic starego', async () => {
  await smallDisk('D:\\rs-odczyt.vhd', 'V', false, async () => {
    for (let i = 0; i < 30; i++) file(`V:\\dane ${i}.bin`, 1 << 20)
    writeFileSync('V:\\znak.bin', 'stary'.repeat(820).slice(0, 4096))
    await stopService(TEST)
    ps('Write-VolumeCache -DriveLetter V')
    await sleep(6000)
    const r = run(exe('helper-test', 'rs-service'), ['selftest-volume', 'V'])
    expect(r.code, r.out).toBe(0)
  })
})

test('zanik prądu zaraz po wpisie „przywrócono” w dzienniku: rzecz jest na swoim miejscu także na innym dysku niż dziennik', async () => {
  test.setTimeout(3 * 60_000)
  const image = 'D:\\rs-powrot-obraz.vhd', disk = 'D:\\rs-powrot.vhd', path = 'V:\\Powrot\\a.txt'
  let id = ''
  detach(image)
  try {
    diskpart([`create vdisk file=${image} maximum=80 type=fixed`])
    await smallDisk(disk, 'V', true, async () => {
      mkdirSync('V:\\Powrot')
      id = (await put(file(path, 5000)))[0]!.id!
      const number = ps('(Get-Partition -DriveLetter V).DiskNumber')
      await sleep(3000)
      writeFileSync(POINT, JSON.stringify({ pause: 'restore.journal', ms: 15_000 }))
      const asked = pipe.ask('q.restore', { ids: [id] }, LONG)
      while (!existsSync(`${POINT}.here`)) await sleep(5)
      const r = run(exe('helper-test', 'rs-service'), ['selftest-image', `\\\\.\\PhysicalDrive${number}`, image])
      expect(r.code, r.out).toBe(0)
      expect(await asked).toMatchObject({ ok: true })
    })
    expect(journalLines().filter((l) => l.item === id).map((l) => l.what)).toContain('przywrocenie')
    diskpart([`select vdisk file=${image}`, 'attach vdisk', 'select partition 1', 'assign letter=V'])
    expect({ there: existsSync(path), held: existsSync(`V:\\$RegulatedSpace.Quarantine Test\\${id}\\item`) }).toEqual({ there: true, held: false })
  } finally {
    detach(image)
  }
})

test('dysk, który nie potwierdza zapisu, zostawia wpis o usunięciu na później: raz na dysk, a nie na rzecz', async () => {
  const [one, two, other] = [await sized('Pierwsza', 3), await sized('Druga', 2), (await put(file('T:\\obok.txt')))[0]!]
  const gone = (): number[] => [one.id, two.id].map((id) => told(id).filter((l) => l.what === 'usuniecie').length)
  // One refusal is enough for both things: nobody asks this disk again for the second one.
  writeFileSync(POINT, JSON.stringify({ fail: 'journal.settle', passes: 0, times: 1 }))
  const t = await ticket(one.id, two.id)
  try {
    expect(purge(t)).toBe(0)
    expect(gone()).toEqual([0, 0])
    // The service asks once as well.
    await back(other.id!)
    expect(gone()).toEqual([0, 0])
  } finally { await pointless() }
  expect(gone()).toEqual([1, 1])
  expect(held()).not.toEqual(expect.arrayContaining([one.id]))
  expect(await purging(t)).toMatchObject({ state: 'koniec', gone: 2 })
  adds([one.id, two.id])
})

test('zanik prądu zaraz po wpisie o trwałym usunięciu: na innym dysku niż dziennik jest tak, jak mówi wpis', async () => {
  test.setTimeout(6 * 60_000)
  const image = 'D:\\rs-usuniecie-obraz.vhd', disk = 'D:\\rs-usuniecie.vhd', quarantine = 'V:\\$RegulatedSpace.Quarantine Test'
  /** The disk as the cut of power would leave it at this moment of the work. */
  const cutAt = async (point: string, work: () => Promise<unknown>): Promise<void> => {
    const number = ps('(Get-Partition -DriveLetter V).DiskNumber')
    await sleep(3000)
    writeFileSync(POINT, JSON.stringify({ pause: point, ms: 8000 }))
    rmSync(`${POINT}.here`, { force: true })
    const end = work()
    while (!existsSync(`${POINT}.here`)) await sleep(5)
    const r = run(exe('helper-test', 'rs-service'), ['selftest-image', `\\\\.\\PhysicalDrive${number}`, image])
    expect(r.code, r.out).toBe(0)
    await end
    rmSync(POINT)
    rmSync(`${POINT}.here`)
  }
  for (const how of ['całe', 'część', 'po zabiciu']) {
    let id = '', said: ReturnType<typeof told> = []
    detach(image)
    try {
      diskpart([`create vdisk file=${image} maximum=80 type=fixed`])
      await smallDisk(disk, 'V', true, async () => {
        mkdirSync('V:\\Folder')
        for (let i = 0; i < 40; i++) file(`V:\\Folder\\${i}`, 9000)
        const [thing, other] = await put('V:\\Folder', file('V:\\obok.txt'))
        id = thing!.id!
        if (how === 'po zabiciu') {
          // The line comes from the service, which finds the entry without its thing.
          const t = await ticket(id)
          await cutAt('reconcile.journal', async () => {
            const pause = readFileSync(POINT, 'utf8')
            writeFileSync(POINT, JSON.stringify({ crash: 'purge.gone' }))
            expect(purge(t)).toBe(99)
            writeFileSync(POINT, pause)
            await back(other!.id!)
          })
        } else {
          const t = await ticket(id)
          const hold = how === 'część' ? spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${quarantine}\\${id}\\item\\7', 'Open', 'Read', 'Read'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] }) : null
          if (hold) await new Promise((go) => hold.stdout!.once('data', go))
          try { await cutAt('purge.journal', async () => expect(await purgeBeside(t)).toBe(hold ? 51 : 0)) } finally {
            hold?.kill()
            if (hold) await new Promise((go) => hold.once('exit', go))
          }
        }
        said = told(id).filter((l) => l.what === 'usuniecie')
      })
      expect(said, how).toMatchObject([{ ok: how !== 'część', files: how === 'część' ? 39 : 40 }])
      diskpart([`select vdisk file=${image}`, 'attach vdisk', 'select partition 1', 'assign letter=V'])
      const item = `${quarantine}\\${id}\\item`
      expect(existsSync(item) ? readdirSync(item) : [], how).toEqual(how === 'część' ? ['7'] : [])
    } finally {
      detach(image)
    }
  }
})

test('wątki, które czekają na swoją kolej przy zapisie, śpią, a nie zajmują procesora', () => {
  const r = run(exe('helper-test', 'rs-service'), ['selftest-lock'])
  // In hundredths of one processor: 0 to 3 here, and with a plain `lock` 24 to 50.
  expect(r.code, r.out).toBeGreaterThanOrEqual(0)
  expect(r.code, r.out).toBeLessThan(12)
})

test('liczenie przed usunięciem nie bierze tylu wątków, co czekanie na zapis', async () => {
  const dir = fresh('Watki')
  const paths = Array.from({ length: 12 }, (_, i) => file(`${dir}\\${i}.txt`, 100))
  const said = (): string[] => readFileSync(`${TEST.data}\\log\\service.log`, 'utf8').split('\n').flatMap((l) => /naraz: (\d+)/.exec(l)?.[1] ?? [])
  await measure(...paths)
  expect(said().at(-1)).toBe('8')
  await back(...(await put(...paths)).map((r) => r.id!))
  expect(said().at(-1)).toBe('32')
})

test('usługa przerwana w środku wielu rzeczy: w połowie jest najwyżej osiem, każda cała', async () => {
  const most = 8
  for (const [what, n] of [['q.put', 200], ['q.put', 330], ['q.restore', 150], ['q.restore', 260]] as const) {
    const v = victims('Wiele w polowie', 80, 1, `${what}${n}`)
    const items = (await measure(...v.paths)).map(exact)
    const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
    writeFileSync(POINT, JSON.stringify({ crash: n }))
    await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
    const inside = held().filter((id) => existsSync(`${HOLD}\\${id}\\item`))
    const there = v.paths.filter((p) => existsSync(p))
    expect(inside.length + there.length, `${what} ${n}`).toBe(v.paths.length)
    expect(inside.length, `${what} ${n}: przerwane w środku`).toBeGreaterThan(0)
    expect(there.length, `${what} ${n}: przerwane w środku`).toBeGreaterThan(0)
    const told = journalLines().filter((l) => l.what === 'przywrocenie').map((l) => l.item)
    const half = what === 'q.put'
      ? inside.filter((id) => !/"stamp"/.test(readFileSync(`${TEST.data}\\seals\\${id}.json`, 'utf8')))
      : held().filter((id) => !inside.includes(id) && !told.includes(id))
    say(`${what}, punkt ${n}: w kwarantannie ${inside.length}, na miejscu ${there.length}, w połowie ${half.length}`)
    expect(half.length, `${what} ${n}`).toBeLessThanOrEqual(most)
    await ready()
    const kept = await list()
    expect([...kept.map((i) => i.path), ...v.paths.filter((p) => existsSync(p))].sort(), `${what} ${n}`).toEqual([...v.paths].sort())
    await back(...kept.map((i) => i.id))
    expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  }
})

test('usługa przerwana w każdym punkcie przenoszenia i przywracania: plik jest dokładnie raz', async () => {
  test.setTimeout(20 * 60_000)
  let points = 0
  for (const what of ['q.put', 'q.restore'] as const) {
    for (let n = 1; ; n++) {
      const v = victims('Punkty', 1, 3, `${what}${n}`)
      const items = (await measure(...v.paths)).map(exact)
      const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
      if (what === 'q.restore') rmSync(v.dir, { recursive: true })
      writeFileSync(POINT, JSON.stringify({ crash: n }))
      const r = await pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).catch(() => null)
      once(v, `${what}, punkt ${n}, zaraz po przerwaniu`)
      await ready()
      const kept = await list()
      once(v, `${what}, punkt ${n}, po uruchomieniu`)
      // Whatever is not in its place is on the list, with a description, and the journal knows it.
      expect(kept.map((i) => i.path), `${what} ${n}`).toEqual(existsSync(v.paths[0]!) ? [] : v.paths)
      expect(held(), `${what} ${n}`).toEqual(kept.map((i) => i.id))
      const last = (await journal(5)).filter((e) => e.path === v.paths[0])
      if (kept.length) expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przeniesienie', undo: { id: kept[0]!.id } })
      else if (what === 'q.restore') expect(last[0], `${what} ${n}`).toMatchObject({ what: 'przywrocenie' })
      if (kept.length) expect((await restore(kept[0]!.id)).map((x) => x.path)).toEqual(v.paths)
      expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
      if (r) break
      points++
    }
  }
  say(`przerwania w punktach: ${points}`)
  expect(points).toBeGreaterThanOrEqual(12)
})

test('rs-admin przerwany w każdym punkcie usuwania: reszta jest cała, a usuwanie da się dokończyć', async () => {
  test.setTimeout(20 * 60_000)
  let points = 0
  for (let n = 1; ; n++) {
    const v = victims('Punkty', 2, 3, `purge${n}`)
    const beside = victims('Obok', 3, 2, `obok${n}`)
    const moved = await put(...v.paths, ...beside.paths)
    const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
    const t = await ticket(...ids)
    writeFileSync(POINT, JSON.stringify({ crash: n }))
    const code = purge(t)
    rmSync(POINT)
    const kept = await list()
    const texts = textsKept()
    // Nothing twice, nothing foreign, and everything that was not in the ticket.
    expect(new Set(texts).size, `punkt ${n}`).toBe(texts.length)
    for (const x of texts) expect([...v.texts, ...beside.texts], `punkt ${n}`).toContain(x)
    for (const x of beside.texts) expect(texts, `punkt ${n}`).toContain(x)
    const left = ids.filter((id) => kept.some((i) => i.id === id))
    expect(held().length, `punkt ${n}`).toBe(kept.length)
    const removed = (await journal(40)).filter((e) => e.what === 'usuniecie' && e.ok && v.paths.includes(e.path!)).length
    expect(removed, `punkt ${n}: dziennik`).toBeGreaterThanOrEqual(ids.length - left.length)
    if (left.length) expect(purge(await ticket(...left)), `punkt ${n}: dokończenie`).toBe(0)
    const rest = await list()
    adds(ids, `punkt ${n}`)
    expect(rest.map((i) => i.path).sort()).toEqual([...beside.paths].sort())
    await back(...rest.map((i) => i.id))
    expect(textsBelow(beside.dir).sort()).toEqual([...beside.texts].sort())
    if (code === 0) break
    points++
  }
  say(`przerwania usuwania w punktach: ${points}`)
  expect(points).toBeGreaterThanOrEqual(10)
})

test('usługa zabita w losowej chwili 50 razy: każdy plik jest dokładnie raz', async () => {
  test.setTimeout(30 * 60_000)
  const random = chance(SEED)
  let cut = 0
  let half = 0
  let tries = 0
  const took = { 'q.put': 0, 'q.restore': 0 }
  for (let n = 0; cut < CUTS && n < MOST; n++) {
    const what = n % 2 ? 'q.restore' : 'q.put'
    const v = victims('Losowe', 40, 3, `los${n}`)
    const items = (await measure(...v.paths)).map(exact)
    const ids = what === 'q.restore' ? (await moved(items)).map((r) => r.id!) : []
    const { pid } = await good('hello')
    const from = Date.now()
    const answer = pipe.ask(what, what === 'q.put' ? { items, reason: 'x', keep: [] } : { ids }, LONG).then(() => Date.now() - from, () => 0)
    // The first two only measure the time.
    const delay = n < 2 ? -1 : moment(random, took[what])
    if (delay >= 0) {
      tries++
      await sleep(delay)
      run('taskkill.exe', ['/F', '/PID', String(pid)])
      await pipe.gone()
    }
    const ms = await answer
    if (delay < 0) took[what] = ms
    else if (!ms) cut++
    // The machine has become faster: the next moments are drawn from what the work takes now.
    else took[what] = Math.min(took[what], ms)
    once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms`)
    await ready()
    const kept = await list()
    once(v, `ziarno ${SEED}, próba ${n}, ${what}, ${delay} ms, po uruchomieniu`)
    if (kept.length && kept.length < v.paths.length) half++
    expect(kept.map((i) => i.path).sort()).toEqual(v.paths.filter((p) => !existsSync(p)).sort())
    if (kept.length) expect((await restore(...kept.map((i) => i.id))).filter((r) => r.error)).toEqual([])
    expect(textsBelow(v.dir).sort()).toEqual([...v.texts].sort())
  }
  say(`usługa zabita ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy między rzeczami; całość trwa ${took['q.put']} i ${took['q.restore']} ms`)
  expect(cut).toBe(CUTS)
})

test('rs-admin zabity w losowej chwili 50 razy: znika tylko to, co z biletu, reszta wraca cała', async () => {
  test.setTimeout(30 * 60_000)
  const random = chance(SEED + 1)
  let cut = 0
  let half = 0
  let tries = 0
  let took = Infinity
  for (let n = 0; cut < CUTS && n < MOST; n++) {
    const v = victims('Losowe', 24, 12, `adm${n}`)
    const beside = victims('Obok', 2, 2, `ob${n}`)
    const moved = await put(...v.paths, ...beside.paths)
    const ids = moved.slice(0, v.paths.length).map((r) => r.id!)
    const t = await ticket(...ids)
    const from = Date.now()
    const child = spawn(ADMIN, purgeArgs(t), { stdio: 'ignore' })
    const end = new Promise<number | null>((r) =>
      child.once('exit', (code) => {
        // The shortest whole run counts: one that the machine held up would send most of the kills after the end.
        if (code === 0) took = Math.min(took, Date.now() - from)
        r(code)
      })
    )
    const delay = n < 2 ? -1 : Math.floor(random() * took)
    if (delay >= 0) {
      tries++
      await sleep(delay)
      child.kill()
    }
    const code = await end
    if (delay < 0) expect(code, `próba ${n}`).toBe(0)
    else if (code !== 0) cut++
    const why = `ziarno ${SEED}, próba ${n}, ${delay} ms`
    expect(textsBelow(v.dir), why).toEqual([])
    const kept = await list()
    const texts = textsKept()
    expect(new Set(texts).size, why).toBe(texts.length)
    for (const x of beside.texts) expect(texts, why).toContain(x)
    const left = kept.filter((i) => ids.includes(i.id))
    if (texts.length > beside.texts.length && texts.length < v.texts.length + beside.texts.length) half++
    // One time it is finished, the other time what is left comes back.
    if (left.length && n % 2) expect(purge(await ticket(...left.map((i) => i.id))), why).toBe(0)
    const rest = await list()
    if (rest.length) expect((await restore(...rest.map((i) => i.id))).filter((r) => r.error), why).toEqual([])
    expect(textsBelow(beside.dir).sort(), why).toEqual([...beside.texts].sort())
    expect(textsBelow(v.dir).sort(), why).toEqual(n % 2 ? [] : texts.filter((x) => v.texts.includes(x)).sort())
    expect(held(), why).toEqual([])
    await journal(1)
    adds(ids, why)
  }
  say(`rs-admin zabity ${tries} razy, z tego ${cut} w trakcie (ziarno ${SEED}), w tym ${half} razy w połowie; całość trwa ${took} ms`)
  expect(cut).toBe(CUTS)
})

// ------------------------------------------------------------------ the journal, the system disk

test('dziennik: strony, uszkodzona ostatnia linia i cofnięcie tylko tego, co jeszcze leży', async () => {
  const dir = fresh('Dziennik')
  const { total } = await good('journal.list', { offset: 0, limit: 1 })
  const [a] = await put(file(`${dir}\\a`))
  const book = `${TEST.data}\\journal\\operations.jsonl`
  appendFileSync(book, '{"id":"urwane","at":1,"what":"przen')
  const [b] = await put(file(`${dir}\\b`))
  await back(a!.id!)
  const page = await good('journal.list', { offset: 0, limit: 2 })
  expect(page.total).toBe(Number(total) + 3)
  expect(page.entries).toMatchObject([{ what: 'przywrocenie', path: `${dir}\\a`, undo: null, ok: true, item: a!.id }, { what: 'przeniesienie', path: `${dir}\\b`, summary: 'Przeniesiono do kwarantanny: b', undo: { kind: 'kwarantanna', id: b!.id }, item: b!.id }])
  expect((await good('journal.list', { offset: 2, limit: 1 })).entries).toMatchObject([{ what: 'przeniesienie', path: `${dir}\\a`, undo: null, item: a!.id }])
  for (const args of [{ offset: -1, limit: 1 }, { offset: 0, limit: 0 }, { offset: 0, limit: 2001 }]) expect(await pipe.ask('journal.list', args)).toMatchObject({ ok: false, code: 'argument' })
  await back(b!.id!)
})

test('wersja testowa odmawia wszystkiego poza miejscem testu', async () => {
  const [far] = await put(file(`${fresh('Daleko')}\\plik.txt`, 'daleko'))
  await ready(PLACE)
  mkdirSync(`${ROOT}\\obok`, { recursive: true })
  const outside = [`${ROOT}\\obok\\plik.txt`, 'C:\\Users\\Public\\rs-test-obok.txt', 'T:\\obok.txt', `${PROGRAMS}\\agent-steps.mjs`, `${PLACE}x`]
  for (const p of outside) if (!existsSync(p)) writeFileSync(p, 'obok')
  const before = outside.map((p) => snap(p))
  for (const p of [...outside, PLACE, ROOT, `${ROOT}\\obok`]) {
    expect(await refuse(p), p).toMatchObject({ code: 'odmowa-test' })
    expect((await measure(p))[0], p).toMatchObject({ code: 'odmowa-test' })
  }
  for (const p of ['C:\\Windows\\notepad.exe', 'C:\\Windows', 'C:\\Users', 'C:\\Program Files']) expect((await refuse(p)).code, p).toMatch(/^odmowa/)
  expect(outside.map((p) => snap(p))).toEqual(before)
  // The quarantine of the other disk does not exist for it either.
  expect(await list()).toEqual([])
  const away = { code: 'blad', error: expect.stringMatching(/^Ta rzecz leży w kwarantannie na dysku, który nie jest teraz podłączony/) }
  expect((await restore(far!.id!))[0]).toMatchObject(away)
  expect(await pipe.ask('q.ticket', { ids: [far!.id!] })).toMatchObject({ ok: false, ...away })
  // Inside it works, on the disk Windows runs from.
  const [near] = await put(file(`${PLACE}\\plik w miejscu.txt`, 'blisko'))
  expect(existsSync(`${PLACE}\\$RegulatedSpace.Quarantine Test\\${near!.id}\\item`)).toBe(true)
  const t = await ticket(near!.id!)
  const path = `${TEST.data}\\tickets\\${t.ticketId}.json`
  writeFileSync(path, readFileSync(path, 'utf8').replace('"letter":"C"', '"letter":"T"').replace(near!.id!, far!.id!))
  expect(purge(t)).toBe(50)
  expect(readFileSync(itemOf(far!.id!), 'utf8')).toBe('daleko')
  expect(purge(await ticket(near!.id!))).toBe(0)
  for (const p of outside.filter((p) => !p.startsWith(PROGRAMS))) rmSync(p)
  await ready()
  expect((await restore(far!.id!))[0]!.path).toBe('T:\\Daleko\\plik.txt')
})

test('zwykła wersja robi to samo na całym dysku T:, a jej odinstalowania pilnuje jej własna kwarantanna', async () => {
  const dir = fresh('Zwykla')
  const plain = `${DRIVE}$RegulatedSpace.Quarantine`
  const setup = (what: string): number | null => run(exe('helper', 'rs-setup'), [what]).code
  expect(setup('install')).toBe(0)
  const agent = Agent.open('helper')
  try {
    mkdirSync(`${dir}\\Folder`)
    file(`${dir}\\Folder\\w środku`, 'w środku')
    const paths = [`${dir}\\Folder`, file(`${dir}\\plik.txt`, 'plik')]
    const before = snap(dir)
    const { items } = (await agent.ask('files.measure', { paths })) as unknown as { items: Measured[] }
    const { results } = (await agent.service('q.put', { items: items.map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
    expect(results.map((r) => r.error)).toEqual([undefined, undefined])
    const [folder, alone] = results.map((r) => r.id!)
    expect(readdirSync(plain).sort()).toEqual([folder, alone].sort())
    expect(sddl(plain)).toMatch(/^O:SYG:SYD:P(AI)?\(A;OICI;FA;;;SY\)\(A;OICI;FA;;;BA\)$/)
    // The two versions do not see each other's things.
    expect(await list()).toEqual([])
    expect(await agent.service('q.list')).toMatchObject({ ok: true, total: 2, gaps: [] })
    // With a number no file has: were the rules not there, this would still not move anything.
    const system = ['C:\\Windows', 'C:\\Windows\\notepad.exe', 'C:\\Program Files', 'C:\\Users', 'C:\\ProgramData\\Microsoft', `${REAL.programs}\\rs-service.exe`]
    const no = (await agent.service('q.put', { items: system.map((path) => ({ path, record: 5, seq: 9999, bytes: 0, files: 0 })), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
    expect(no.results.map((r) => r.code)).toEqual(system.map(() => 'odmowa'))
    expect(setup('remove')).toBe(19)
    // A copy of the whole disk, as after moving to a bigger one: the same things twice.
    const copy = 'C:\\$RegulatedSpace.Quarantine'
    expect(existsSync(copy)).toBe(false)
    try {
      const r = run('robocopy.exe', [plain, copy, '/E', '/COPYALL', '/DCOPY:DAT', '/B', '/R:0'])
      expect(r.code, r.out).toBeLessThan(8)
      const twice = (await agent.service('q.list')) as unknown as Page
      expect(twice.total).toBe(2)
      expect(twice.items.map((i) => i.path[0])).toEqual(['C', 'C'])
      expect(twice.gaps).toEqual(['Dysk T: ma kopię kwarantanny z dysku C:. Odłącz jeden z nich.'])
      expect((await agent.service('q.restore', { ids: [alone] })).results).toMatchObject([{ id: alone, code: 'odmowa', error: expect.stringMatching(/C:.*T:/) }])
      expect(await agent.service('q.ticket', { ids: [alone] })).toMatchObject({ ok: false, code: 'odmowa' })
    } finally {
      rmSync(copy, { recursive: true, force: true })
    }
    expect((await agent.service('q.restore', { ids: [folder, alone] })).results).toEqual([{ id: folder, path: paths[0] }, { id: alone, path: paths[1] }])
    expect(snap(dir).slice(1)).toEqual(before.slice(1))
    const again = (await agent.service('q.put', { items: items.slice(0, 1).map(wish), reason: 'Test', keep: [] })) as unknown as { results: PutResult[] }
    const t = await agent.service('q.ticket', { ids: [again.results[0]!.id] })
    expect(await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, LONG)).toMatchObject({ ok: true, exitCode: 0 })
    expect(existsSync(plain)).toBe(false)
    expect(readdirSync(dir)).toEqual(['plik.txt'])
  } finally {
    await agent.close()
  }
  expect(setup('remove')).toBe(0)
  expect(service(REAL).exists).toBe(false)
})

test('plik, który jest tylko w chmurze, i jego folder zostają na miejscu i nikt go nie pobiera', async () => {
  await ready(PLACE)
  const cloud = `${PLACE}\\Kopie\\chmura`
  const script = (...args: string[]): void => {
    const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', cloud])
    if (r.code !== 0) throw new Error(r.out)
  }
  script('-Zbuduj')
  try {
    const only = `${cloud}\\tylko w chmurze.bin`
    const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${only}')`))
    const before = attributes()
    expect(before & 0x400000).toBeTruthy()
    for (const p of [only, cloud, `${PLACE}\\Kopie`]) {
      const r = await attempt(p)
      expect(r, p).toMatchObject({ code: 'odmowa' })
      say(`chmura: ${p.slice(PLACE.length)}: ${r.error}`)
    }
    expect(attributes()).toBe(before)
    expect(await list()).toEqual([])
  } finally {
    script('-Sprzatnij')
  }
})
