#!/usr/bin/env node
// A stand-in for rs-agent.exe (and the service behind it) in tests and in CI on Linux: the JSON lines of
// docs/kontrakty.md 3, no Windows. It reads no disk: a scan "finds" the file named by RS_FAKE_SCAN.
//
//   RS_FAKE_SCAN          the result file (RSSCAN01) a scan gives back; none = the scan fails
//   RS_FAKE_SCAN_D        the same for the disk D: alone (any letter)
//   RS_FAKE_SCAN_MS       how long a scan takes (default 100)
//   RS_FAKE_SCANS         how many scans at once (default 3; 1 = the helper of 0.1.0)
//   RS_FAKE_SCAN_CHANGES  1 = the disk changed while it was read: the phase `changes`, first without a total
//   RS_FAKE_CANCEL_MS     how long a called off scan needs to end (default: at once)
//   RS_FAKE_SCAN_FAIL     a code (`blad`, `brak` …): the scan ends with scan.failed
//   RS_FAKE_HELPER        missing | outdated | ready (default) | newer | error
//   RS_FAKE_PRESENTMON=brak  the installed helper has lost the program that measures the frames of games
//   RS_FAKE_CONSENT=deny  the consent window is refused
//   RS_FAKE_VOLUMES       a JSON array in place of the two made-up disks
//   RS_FAKE_CRASH_MS      the agent dies after this long
//   RS_FAKE_BOOT, RS_FAKE_BUSY, RS_FAKE_MANY   the made-up computer of slow-data.mjs
//   RS_FAKE_LOG           a file that gets the name of every command, one per line
//   RS_FAKE_DIR           where the "service" keeps its result files (default: a new temporary folder)
// What „Co zamula” reads and changes is made up in slow-data.mjs, with switches of its own; programs, the quarantine and
// the journal in programs-data.mjs, those of network disks in net-data.mjs, likewise.
import { randomBytes } from 'node:crypto'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { createBootData } from './boot-data.mjs'
import { createCleanData } from './clean-data.mjs'
import { createMoveData } from './move-data.mjs'
import { createNetData } from './net-data.mjs'
import { createProgramsData } from './programs-data.mjs'
import { createSlowData } from './slow-data.mjs'

const env = process.env
const BUNDLED = '2'
const MAX_LINE = 1024 * 1024
const PHASES = ['mft', 'names', 'write']
const out = (message) => process.stdout.write(`${JSON.stringify(message)}\n`)
const ok = (id, extra = {}) => out({ re: id, ok: true, ...extra })
const no = (id, code, error) => out({ re: id, ok: false, code, error })

const GB = 1024 ** 3
const disk = (letter, label, total, free, system) => ({
  letter,
  path: `${letter}:\\`,
  label,
  fs: 'NTFS',
  serial: `TEST-${letter}`,
  clusterBytes: 4096,
  totalBytes: total,
  kind: 'internal',
  system,
  usedBytes: total - free,
  freeBytes: free,
  method: 'mft',
  drives: [system ? 0 : 1]
})
const volumes = env.RS_FAKE_VOLUMES ? JSON.parse(env.RS_FAKE_VOLUMES) : [disk('C', 'System', 500 * GB, 100 * GB, true), disk('D', 'Dane', 1000 * GB, 400 * GB, false)]

let helper = env.RS_FAKE_HELPER ?? 'ready'
let measures = env.RS_FAKE_PRESENTMON !== 'brak'
const slow = createSlowData(env, (o) => out(o))
const boot = createBootData(env)
const programs = createProgramsData(env, out)
const clean = createCleanData(env, programs.note)
const net = createNetData(env, volumes)
const files = createMoveData(env, (o) => out(o), programs.holds)
/** `{ ok, … }` as the reply to `id`; a reading that takes time comes as `{ delay, reply }`. */
function answer(id, result) {
  if (result.delay !== undefined) {
    let given = false
    setTimeout(() => {
      const r = result.reply()
      if (!given) answer(id, r)
    }, result.delay)
    // Given up before its time: the answer goes at once, and the work itself goes on to its end.
    result.early?.((r) => {
      given = true
      answer(id, r)
    })
    return
  }
  out({ re: id, ...result })
}
const results = env.RS_FAKE_DIR ?? mkdtempSync(join(tmpdir(), 'rs-fake-agent-'))
/** The timers of the scans under way. */
const scans = new Map()
/** Walks that have their list: what writes each of them down. */
const writes = new Map()
const atOnce = Number(env.RS_FAKE_SCANS ?? 3)
/** Result files the "service" named: the only ones `scan.release` removes. */
const made = new Map()

const helperStatus = () => ({
  state: helper,
  installed: helper === 'missing' ? null : helper === 'outdated' ? '1' : helper === 'newer' ? '3' : BUNDLED,
  bundled: BUNDLED,
  detail:
    helper === 'error'
      ? 'Usługa nie odpowiada.'
      : helper === 'newer'
        ? 'Na tym komputerze jest już nowszy pomocnik (wersja 3), zainstalowany przez inne konto Windowsa. Zaktualizuj program na tym koncie.'
        : helper === 'ready' && !measures
          ? 'Programu mierzącego klatki gier (PresentMon) brakuje albo został zmieniony, więc nagrania nie mają klatek. Zainstaluj pomocnika ponownie.'
          : null
})

function startScan(id, letter, target, given) {
  const result = env[`RS_FAKE_SCAN_${letter}`] ?? env.RS_FAKE_SCAN
  if (scans.size >= atOnce) return no(id, 'zajete', 'Trwa już inny skan.')
  const scanId = given ?? randomBytes(8).toString('hex')
  const file = target ?? join(results, `${scanId}.rss`)
  const total = 1000
  let step = 0
  const steps = PHASES.map((phase, i) => ({ phase: target ? 'walk' : phase, done: Math.round((total * (i + 1)) / PHASES.length), total }))
  if (!target && env.RS_FAKE_SCAN_CHANGES) steps.splice(2, 0, { phase: 'changes', done: 0, total: 0 }, { phase: 'changes', done: total, total })
  // A walk does not know how many there are, only how many it has found.
  if (target) for (const s of steps) Object.assign(s, { done: s.done * 12 + 345, total: 0 })
  const tick = Math.max(1, Math.floor(Number(env.RS_FAKE_SCAN_MS ?? 100) / (steps.length + 1)))
  ok(id, { scanId })
  const next = () => {
    if (step < steps.length) {
      out({ type: 'scan.progress', scanId, ...steps[step++] })
      scans.set(scanId, setTimeout(next, tick))
      return
    }
    // A walk writes its result down only when it is told to.
    if (target && !writes.has(scanId)) {
      writes.set(scanId, next)
      return out({ type: 'scan.progress', scanId, phase: 'waiting', done: 0, total: 0 })
    }
    writes.delete(scanId)
    scans.delete(scanId)
    const fail = env.RS_FAKE_SCAN_FAIL
    if (fail || !result || !existsSync(result)) {
      out({ type: 'scan.failed', scanId, code: fail ?? 'blad', error: 'Nie udało się przeskanować dysku.' })
      return
    }
    mkdirSync(dirname(file), { recursive: true })
    copyFileSync(result, file)
    made.set(scanId, file)
    out({ type: 'scan.done', scanId, file })
  }
  scans.set(scanId, setTimeout(next, tick))
}

function cancelScan(id, scanId) {
  if (!scans.has(scanId)) return no(id, 'brak', 'Nie ma takiego skanu.')
  clearTimeout(scans.get(scanId))
  scans.delete(scanId)
  writes.delete(scanId)
  ok(id)
  const end = () => out({ type: 'scan.cancelled', scanId })
  if (env.RS_FAKE_CANCEL_MS) setTimeout(end, Number(env.RS_FAKE_CANCEL_MS))
  else end()
}

function service(id, call) {
  if (helper === 'missing') return no(id, 'brak', 'Pomocnik nie jest zainstalowany.')
  if (helper !== 'ready') return no(id, 'blad', 'Pomocnik nie odpowiada.')
  switch (call?.cmd) {
    case 'hello':
      return ok(id, { version: BUNDLED, pid: process.pid, test: true })
    case 'scan.start':
      if (!/^[A-Z]$/.test(call.letter ?? '')) return no(id, 'argument', 'Zła litera dysku.')
      if (!volumes.some((v) => v.letter === call.letter && v.method === 'mft')) return no(id, 'odmowa', 'Tego dysku nie można tak skanować.')
      return startScan(id, call.letter, null)
    case 'scan.cancel':
      return cancelScan(id, call.scanId)
    case 'scan.release': {
      const file = made.get(call.scanId)
      if (!file) return no(id, 'brak', 'Nie ma takiego pliku wyniku.')
      rmSync(file, { force: true })
      made.delete(call.scanId)
      return ok(id)
    }
    default: {
      const result = slow.service(call) ?? net.service(call) ?? programs.service(call) ?? clean.service(call) ?? boot.service(call)
      return result ? answer(id, result) : no(id, 'nieznane', 'Nieznane polecenie.')
    }
  }
}

function consent(id, then, more) {
  if (env.RS_FAKE_CONSENT === 'deny') return no(id, 'zgoda', 'Nie wyrażono zgody w oknie Windowsa, więc nic się nie zmieniło.')
  then()
  ok(id, more?.())
}

const input = createInterface({ input: process.stdin })
input.on('close', () => process.exit(0))
input.on('line', (line) => {
  if (Buffer.byteLength(line) > MAX_LINE) process.exit(1)
  let m
  try {
    m = JSON.parse(line)
  } catch {
    return
  }
  const id = m.id
  if (env.RS_FAKE_LOG) appendFileSync(env.RS_FAKE_LOG, `${m.cmd === 'svc' ? m.call?.cmd : m.cmd}\n`)
  switch (m.cmd) {
    case 'init':
      if (id != null) ok(id)
      return
    case 'quit':
      process.exit(0)
      return
    case 'volumes':
      return ok(id, { volumes: volumes.map(net.disk), silent: env.RS_FAKE_SILENT ? JSON.parse(env.RS_FAKE_SILENT) : [] })
    case 'helper.status':
      return ok(id, helperStatus())
    case 'helper.install':
      return consent(id, () => ((helper = 'ready'), (measures = true)))
    case 'helper.remove':
      if (programs.lying()) return no(id, 'odmowa', 'W kwarantannie coś leży, więc pomocnik zostaje.')
      return consent(id, () => (helper = 'missing'), () => ({ activeChanges: env.RS_FAKE_KEPT === 'unknown' ? null : slow.active(), left: env.RS_FAKE_LEFT ? [env.RS_FAKE_LEFT] : [] }))
    case 'svc':
      // The agent numbers the call itself: an argument called `id` never reaches the service.
      return service(id, { ...m.call, id })
    case 'admin.run':
      return answer(id, net.consent(m) ?? programs.agent(m) ?? clean.agent(m) ?? slow.consent(m))
    case 'walk.start':
      if (typeof m.path !== 'string' || typeof m.out !== 'string' || typeof m.scanId !== 'string') return no(id, 'argument', 'Brakuje ścieżki.')
      return startScan(id, m.path[0], m.out, m.scanId)
    case 'walk.write':
      if (!writes.has(m.scanId)) return no(id, 'brak', 'Ten skan już się nie toczy.')
      ok(id)
      return writes.get(m.scanId)()
    case 'walk.cancel':
      return cancelScan(id, m.scanId)
    default: {
      const rest = (m) => files(m) ?? slow.agent(m) ?? clean.agent(m) ?? programs.agent(m)
      const result = net.agent(m, rest) ?? rest(m)
      return result ? answer(id, result) : no(id, 'nieznane', 'Nieznane polecenie.')
    }
  }
})

setInterval(() => out({ type: 'alive' }), 2000)
const crashMs = Number(env.RS_FAKE_CRASH_MS)
if (crashMs > 0) setTimeout(() => process.exit(3), crashMs)
