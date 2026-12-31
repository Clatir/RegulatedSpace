/**
 * `window.rs.helper` and the way of the other parts to the helper: the agent (rs-agent.exe, the user's own) and, through
 * it, the service with rights. Whether the service is installed is known only from the agent, never guessed.
 */
import type { HelperInstallStatus, HelperStatus, Outcome } from '@shared/api'
import type { CommandArgs, HelperEvent, HelperReply } from '@shared/protocol'
import type { FeatureDeps, HelperFeature } from '../features'
import { AgentClient } from './client'

/** Starting the service and its first answer. The agent tries three times (ServiceLink.cs); an answer after the window gave up would leave a scan nobody waits for. */
const SERVICE_MS = 130_000
/** These count and move whole folders: given up on too early, the window would say „failed” about work that goes on. */
const LONG_MS = 2 * 60 * 60_000
const LONG = new Set(['q.put', 'q.allow', 'q.list', 'q.restore', 'q.allowBack', 'q.ticket', 'files.measure', 'journal.list'])
/** Windows' consent window waits for a person. */
const CONSENT_MS = 30 * 60_000

export interface HelperLink {
  /** A command of the user's own agent; never rejects. */
  agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>
  /** A command of the service, passed on by the agent; never rejects. */
  service(cmd: string, args?: CommandArgs): Promise<HelperReply>
  /** One prepared operation with rights, after Windows' consent; never rejects. */
  consent(ticketId: string, summary: string, ms?: number): Promise<HelperReply>
  onEvent(cb: (e: HelperEvent) => void): () => void
  /** The agent ended: whatever it was doing will not end by itself. */
  onGone(cb: () => void): () => void
}

const STATES: readonly string[] = ['missing', 'outdated', 'ready', 'newer', 'error'] satisfies HelperInstallStatus['state'][]
const textOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/** `window`: the handle of the program's window as a decimal text, so that Windows shows its consent in front of it. */
export function createHelper(deps: Pick<FeatureDeps, 'agentPath' | 'userData' | 'log'>, window: () => string | null = () => null): HelperFeature & { link: HelperLink } {
  const client = new AgentClient({ program: deps.agentPath, cwd: deps.userData, log: deps.log })
  const listeners = new Set<(s: HelperStatus) => void>()
  let installed: HelperInstallStatus | null = null

  const now = (): HelperStatus => ({ agent: client.status.state, helper: client.status.state === 'running' ? installed : null, note: client.status.note })
  const tell = (): void => {
    for (const cb of [...listeners]) cb(now())
  }

  const read = async (): Promise<HelperStatus> => {
    const r = await client.request('helper.status')
    if (client.status.state === 'running') {
      installed =
        r.ok && STATES.includes(String(r.state))
          ? { state: r.state as HelperInstallStatus['state'], installed: textOrNull(r.installed), bundled: textOrNull(r.bundled), detail: textOrNull(r.detail) }
          : { state: 'error', installed: null, bundled: null, detail: r.error ?? 'Nie udało się sprawdzić pomocnika.' }
    }
    return now()
  }

  const change = async <T>(cmd: 'helper.install' | 'helper.remove', value: (r: HelperReply) => T): Promise<Outcome<T>> => {
    const hwnd = window()
    const r = await client.request(cmd, hwnd ? { hwnd } : {}, CONSENT_MS)
    await read()
    tell()
    return r.ok ? { ok: true, value: value(r) } : { ok: false, error: r.error ?? 'Nie udało się zmienić pomocnika.', ...(r.code && { code: r.code }) }
  }

  client.onStatus((s) => {
    if (s.state !== 'running') return tell()
    void read().then(tell)
  })
  client.start()

  return {
    status: read,
    install: () => change('helper.install', () => undefined),
    remove: () => change('helper.remove', (r) => ({ activeChanges: typeof r.activeChanges === 'number' ? r.activeChanges : null, left: Array.isArray(r.left) ? r.left.map(String) : [] })),
    onStatus: (cb) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
    dispose: () => client.stop(),
    link: {
      agent: (cmd, args, ms) => client.request(cmd, args, ms),
      service: (cmd, args) => client.request('svc', { call: { ...args, cmd } }, LONG.has(cmd) ? LONG_MS : SERVICE_MS),
      consent: (ticketId, summary, ms = CONSENT_MS) => client.request('admin.run', { ticketId, summary, ...(window() && { hwnd: window() }) }, ms),
      onEvent: (cb) => client.onEvent(cb),
      onGone: (cb) => client.onGone(cb)
    }
  }
}
