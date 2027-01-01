// adapted from RD src/main/helper/client.ts @ 36452d6
/**
 * The conversation with rs-agent.exe (docs/kontrakty.md 3): a child process of the window that talks in JSON lines and says
 * it is alive every 2 s. After a crash it starts again after 5 s, then ever more rarely, up to 5 min; after 3 crashes in
 * 10 min it is „unavailable”, still tried again later. A .mjs file in its place (tests) runs in Electron's Node.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import type { AgentState } from '@shared/api'
import type { CommandArgs, HelperEvent, HelperReply } from '@shared/protocol'
import type { LogLevel } from '../log'

export const AGENT_ALIVE_MS = 2000
export const AGENT_SILENT_MS = 10_000
/** An agent that worked this long is not one that cannot start. */
export const AGENT_STEADY_MS = 60_000
export const AGENT_RESTART_MIN_MS = 5000
export const AGENT_RESTART_MAX_MS = 5 * 60_000
export const AGENT_CRASH_WINDOW_MS = 10 * 60_000
export const AGENT_CRASH_LIMIT = 3
/** How long the agent has for its own end after `quit`. */
const QUIT_MS = 1500

const MISSING = 'W instalacji brakuje programu rs-agent.exe. Zainstaluj RegulatedSpace jeszcze raz.'
const UNAVAILABLE = 'Program pomocniczy rs-agent.exe kilka razy przestał działać. Sprawdź, czy nie blokuje go antywirus.'

/** The delay before the next start after `crashes` crashes in a row: 5 s, 10 s, 20 s … at most 5 min. */
export const restartDelay = (crashes: number): number => Math.min(AGENT_RESTART_MAX_MS, AGENT_RESTART_MIN_MS * 2 ** Math.max(0, crashes - 1))

/** 3 crashes within the last 10 min. */
export const agentUnavailable = (crashTimes: readonly number[], now: number): boolean => crashTimes.filter((t) => now - t < AGENT_CRASH_WINDOW_MS).length >= AGENT_CRASH_LIMIT

/** An answer made here, when none can come from the agent. */
export const noReply = (error: string): HelperReply => ({ re: 0, ok: false, code: 'blad', error, lost: true })

const STEP_MS = 60_000
/**
 * `over` after `ms` of the computer being awake: a timer that comes due during a sleep fires on waking, so the wait is made of
 * short ones and a sleep costs one of them, not the whole. Returns what calls it off.
 */
export function afterAwake(ms: number, over: () => void): () => void {
  let timer: NodeJS.Timeout
  const wait = (left: number): void => {
    timer = setTimeout(() => (left > STEP_MS ? wait(left - STEP_MS) : over()), Math.min(left, STEP_MS))
  }
  wait(ms)
  return () => clearTimeout(timer)
}

export interface AgentDeps {
  program: string
  cwd: string
  log: (level: LogLevel, message: string, detail?: unknown) => void
  now?: () => number
  /** How long the first answer may take (AGENT_SILENT_MS). */
  silentMs?: number
}

export interface AgentStatus {
  state: AgentState
  note: string | null
}

type Unsubscribe = () => void

class Listeners<A extends unknown[]> {
  private readonly all = new Set<(...args: A) => void>()
  add(cb: (...args: A) => void): Unsubscribe {
    this.all.add(cb)
    return () => void this.all.delete(cb)
  }
  call(...args: A): void {
    for (const cb of [...this.all]) cb(...args)
  }
}

export class AgentClient {
  private child: ChildProcess | null = null
  private readonly pending = new Map<number, { settle: (r: HelperReply) => void; off: () => void }>()
  private nextId = 1
  private crashTimes: number[] = []
  private crashesInRow = 0
  /** When the agent on duty began to answer, null = it has not yet. */
  private runningSince: number | null = null
  private lastAlive = 0
  private lastLook = 0
  private watchdog: NodeJS.Timeout | null = null
  private restartTimer: NodeJS.Timeout | null = null
  private stopped = false
  private state: AgentStatus = { state: 'starting', note: null }
  private readonly statusListeners = new Listeners<[AgentStatus]>()
  private readonly eventListeners = new Listeners<[HelperEvent]>()
  private readonly goneListeners = new Listeners<[]>()

  constructor(private readonly d: AgentDeps) {}

  private get now(): number {
    return this.d.now?.() ?? Date.now()
  }

  get status(): AgentStatus {
    return this.state
  }

  onStatus(cb: (s: AgentStatus) => void): Unsubscribe {
    return this.statusListeners.add(cb)
  }

  onEvent(cb: (e: HelperEvent) => void): Unsubscribe {
    return this.eventListeners.add(cb)
  }

  /** The agent ended, by itself or not: nothing it was doing will finish. */
  onGone(cb: () => void): Unsubscribe {
    return this.goneListeners.add(cb)
  }

  private setStatus(state: AgentState, note: string | null = null): void {
    if (state === this.state.state && note === this.state.note) return
    this.state = { state, note }
    this.statusListeners.call(this.state)
  }

  start(): void {
    this.stopped = false
    if (!existsSync(this.d.program)) return this.setStatus('missing', MISSING)
    this.spawnChild()
  }

  private spawnChild(): void {
    const { program } = this.d
    const script = /\.(m?js|cjs)$/i.test(program)
    let child: ChildProcess
    try {
      child = spawn(script ? process.execPath : program, script ? [program] : [], {
        cwd: this.d.cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        env: script ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env
      })
    } catch (e) {
      // There but not runnable (blocked by an antivirus, empty after a broken update – Windows throws at once).
      this.d.log('warn', 'rs-agent nie wystartował', e)
      this.crashed(String((e as NodeJS.ErrnoException).code ?? 'spawn'))
      return
    }
    this.child = child
    this.lastAlive = this.lastLook = this.now
    if (!agentUnavailable(this.crashTimes, this.now)) this.setStatus('starting')
    child.stdin!.setDefaultEncoding('utf8')
    child.stdin!.on('error', () => undefined)
    createInterface({ input: child.stdout! }).on('line', (line) => this.onLine(child, line))
    createInterface({ input: child.stderr! }).on('line', (line) => this.d.log('warn', `rs-agent: ${line.slice(0, 500)}`))
    child.on('error', (e) => {
      this.d.log('warn', 'rs-agent nie wystartował', e)
      // No process at all (ENOENT, EACCES): no 'exit' follows – this is its end.
      if (child.pid === undefined) this.onExit(child, null, null)
    })
    child.on('exit', (code, signal) => this.onExit(child, code, signal))
    void this.ask('init', {}, this.d.silentMs ?? AGENT_SILENT_MS).then((r) => {
      if (this.child !== child) return
      // Alive but without its first answer it would be „starting” for ever; its end brings the next start.
      if (!r.ok) return void child.kill()
      this.runningSince = this.now
      this.setStatus('running')
      this.d.log('info', `rs-agent działa (wersja ${String(r.version ?? '?')}, proces ${child.pid})`)
    })
    this.watchdog = setInterval(() => this.look(child), AGENT_ALIVE_MS)
    this.watchdog.unref()
  }

  private look(child: ChildProcess): void {
    if (this.child !== child) return
    // The computer slept, so the silence was not the agent's.
    if (this.now - this.lastLook > 3 * AGENT_ALIVE_MS) this.lastAlive = this.now
    this.lastLook = this.now
    if (this.now - this.lastAlive <= AGENT_SILENT_MS) return
    this.d.log('warn', `rs-agent milczy od ${Math.round((this.now - this.lastAlive) / 1000)} s – zamykam go`)
    child.kill()
  }

  private onLine(child: ChildProcess, line: string): void {
    if (this.child !== child) return
    let m: Record<string, unknown> | null
    try {
      m = JSON.parse(line) as Record<string, unknown> | null
    } catch {
      m = null
    }
    if (typeof m !== 'object' || m === null) {
      this.d.log('warn', `rs-agent: nieczytelna linia (${line.length} znaków)`)
      return
    }
    this.lastAlive = this.now
    if (typeof m.re === 'number') {
      const p = this.pending.get(m.re)
      if (!p) return
      this.pending.delete(m.re)
      p.off()
      p.settle(m as unknown as HelperReply)
      return
    }
    if (m.type === 'log') this.d.log(m.level === 'error' ? 'error' : m.level === 'warn' ? 'warn' : 'info', `rs-agent: ${String(m.message ?? '')}`)
    else if (typeof m.type === 'string' && m.type !== 'alive') this.eventListeners.call(m as HelperEvent)
  }

  private onExit(child: ChildProcess, code: number | null, signal: NodeJS.Signals | null): void {
    if (this.child !== child) return
    this.child = null
    if (this.watchdog) clearInterval(this.watchdog)
    this.watchdog = null
    const waiting = [...this.pending.values()]
    this.pending.clear()
    for (const p of waiting) {
      p.off()
      p.settle(noReply('Program pomocniczy rs-agent.exe przestał działać.'))
    }
    if (this.stopped) this.setStatus('unavailable')
    else this.crashed(String(code ?? signal ?? 'brak procesu'))
    this.goneListeners.call()
  }

  /** A crash (an end not asked for, or a start that failed): counted, and the next start after its delay. */
  private crashed(what: string): void {
    // Only one that worked for a while starts the delays anew, not one that dies right after its first answer.
    if (this.runningSince !== null && this.now - this.runningSince >= AGENT_STEADY_MS) this.crashesInRow = 0
    this.runningSince = null
    this.crashTimes = [...this.crashTimes.filter((t) => this.now - t < AGENT_CRASH_WINDOW_MS), this.now]
    this.crashesInRow++
    const delay = restartDelay(this.crashesInRow)
    const unavailable = agentUnavailable(this.crashTimes, this.now)
    this.d.log('warn', `rs-agent zakończył się (kod ${what}) – ponowny start za ${Math.round(delay / 1000)} s`)
    this.setStatus(unavailable ? 'unavailable' : 'starting', unavailable ? UNAVAILABLE : null)
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      if (!this.stopped) this.spawnChild()
    }, delay)
    this.restartTimer.unref()
  }

  private ask(cmd: string, args: CommandArgs, timeoutMs: number): Promise<HelperReply> {
    const stdin = this.child?.stdin
    if (!stdin || stdin.destroyed) return Promise.resolve({ ...noReply(this.state.note ?? 'Program pomocniczy rs-agent.exe nie działa.'), sent: false })
    const id = this.nextId++
    return new Promise((settle) => {
      const off = afterAwake(timeoutMs, () => {
        this.pending.delete(id)
        this.d.log('warn', `rs-agent nie odpowiedział na ${cmd} w ${timeoutMs} ms`)
        settle(noReply('Program pomocniczy nie odpowiedział na czas.'))
      })
      this.pending.set(id, { settle, off })
      stdin.write(`${JSON.stringify({ ...args, cmd, id })}\n`)
    })
  }

  /** Waits for a start under way, not for one after a crash. */
  private ready(): Promise<void> {
    if (!this.child || this.state.state === 'running') return Promise.resolve()
    return new Promise((done) => {
      const offs = [this.onStatus(() => end()), this.onGone(() => end())]
      const timer = setTimeout(() => end(), AGENT_SILENT_MS)
      const end = (): void => {
        clearTimeout(timer)
        for (const off of offs) off()
        done()
      }
    })
  }

  /** A command and its answer. Never rejects: no agent, its crash and its silence are answers with `ok: false` too. */
  async request(cmd: string, args: CommandArgs = {}, timeoutMs = 30_000): Promise<HelperReply> {
    await this.ready()
    return this.ask(cmd, args, timeoutMs)
  }

  /** Settles when the agent is gone, at most a moment after `quit`. */
  stop(): Promise<void> {
    this.stopped = true
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null
    const child = this.child
    if (!child) return Promise.resolve()
    return new Promise((done) => {
      const timer = setTimeout(() => child.kill(), QUIT_MS)
      this.onGone(() => {
        clearTimeout(timer)
        done()
      })
      child.stdin?.write(`${JSON.stringify({ cmd: 'quit' })}\n`)
    })
  }
}
