/**
 * The services of Windows from the short list (D20, D56), the real ones: the build for tests refuses everything outside its
 * place, so this is the ordinary helper. Only on a machine of CI, which nobody uses after the run.
 */
import { expect, test } from '@playwright/test'
import type { Change, ServiceEntry } from '../../src/shared/slow'
import { Agent, exe, prepare, REAL, run, service, untilState, type Line } from './tools'

test.skip(process.platform !== 'win32' || !process.env.CI, 'tylko maszyna CI z Windowsem')

const LIST = ['SysMain', 'WSearch', 'DiagTrack', 'MapsBroker', 'PcaSvc', 'TrkWks', 'stisvc', 'Spooler']
/** Windows writes `StiSvc`; the names of services do not differ by the size of letters. */
const listed = (key: string): boolean => LIST.some((k) => k.toLowerCase() === key.toLowerCase())
const setup = (what: string): number | null => run(exe('helper', 'rs-setup'), [what]).code
/** As Windows' service manager has it in its memory. */
const startOf = (key: string): string => /START_TYPE\s*: \d\s+(.+)/.exec(run('sc.exe', ['qc', key]).out)![1]!.replace(/\s+/g, ' ').trim()
/** Every value of the service in the register, without its subkeys, where a running one keeps its own notes. */
const values = (key: string): string => {
  const r = run('reg.exe', ['query', `HKLM\\SYSTEM\\CurrentControlSet\\Services\\${key}`])
  expect(r.code, r.out).toBe(0)
  return r.out.split(/\r?\n/).filter((l) => /^ {4}\S/.test(l)).join('\n')
}
const starts = (key: string, how: 'auto' | 'delayed-auto' | 'demand' | 'disabled'): void => {
  const r = run('sc.exe', ['config', key, 'start=', how])
  expect(r.code, `${key}: ${r.out}`).toBe(0)
}
const HOW: Record<string, 'auto' | 'delayed-auto' | 'demand' | 'disabled'> = { AUTO_START: 'auto', 'AUTO_START (DELAYED)': 'delayed-auto', DEMAND_START: 'demand', DISABLED: 'disabled' }

let agent: Agent
const was = new Map<string, string>()

test.beforeAll(() => {
  prepare()
  if (service(REAL).exists) setup('remove')
  expect(setup('install')).toBe(0)
  agent = Agent.open('helper')
})
test.afterAll(async () => {
  try {
    for (const [key, start] of was) if (startOf(key) !== start) starts(key, HOW[start]!)
  } finally {
    await agent?.close()
    expect(setup('remove')).toBe(0)
  }
})

const entries = async (): Promise<ServiceEntry[]> => {
  const r = await agent.ask('services.list')
  expect(r, JSON.stringify(r).slice(0, 300)).toMatchObject({ ok: true })
  return r.entries as ServiceEntry[]
}
const state = async (id: unknown): Promise<string | undefined> => ((await agent.service('changes.list')).entries as Change[]).find((c) => c.id === id)?.state
/** The question of Windows; on a machine of CI it is answered by itself. */
const consent = async (cmd: string, args: Record<string, unknown>, before: () => void): Promise<Line> => {
  const t = await agent.service(cmd, args)
  expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ticketId: expect.any(String) as unknown, summary: expect.any(String) as unknown })
  before()
  expect(await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 120_000), String(t.summary)).toMatchObject({ ok: true })
  return t
}

test('usługi Windowsa z listy: każda zmienia się naprawdę, działa dalej i wraca co do wartości', async () => {
  test.setTimeout(10 * 60_000)
  const here = (await entries()).filter((s) => listed(s.key))
  console.log('usługi z listy na tej maszynie:', here.map((s) => `${s.key} ${s.start}${s.running ? ', działa' : ''}`).join(' · '), '| brak:', LIST.filter((k) => !here.some((s) => s.key.toLowerCase() === k.toLowerCase())).join(', ') || 'żadnej')
  expect(here.length).toBeGreaterThanOrEqual(6)
  // Without one that runs „it goes on” would prove nothing.
  expect(here.filter((s) => s.running).length).toBeGreaterThanOrEqual(2)
  for (const s of here) {
    expect.soft(s, s.key).toMatchObject({ windows: true, changeable: 'zgoda', only: s.key === 'WSearch' ? 'delayed' : 'manual', protected: null })
    was.set(s.key, startOf(s.key))
    // Windows Server lets some of them rest; on the owner's computer they start by themselves.
    starts(s.key, 'auto')
    const [before, pid] = [values(s.key), service({ ...REAL, service: s.key }).pid]
    const t = await consent('service.set', { target: s.id, start: s.only }, () => expect(values(s.key), s.key).toBe(before))
    expect.soft(startOf(s.key), s.key).toBe(s.only === 'delayed' ? 'AUTO_START (DELAYED)' : 'DEMAND_START')
    expect.soft(await state(t.changeId), s.key).toBe('active')
    // Nothing is stopped: the change is about the next start.
    expect.soft(service({ ...REAL, service: s.key }).pid, s.key).toBe(pid)
    // As after a restart of the computer: it stands, and „Cofnij” starts it again.
    if (s.key === 'Spooler') {
      run('sc.exe', ['stop', s.key])
      await untilState({ ...REAL, service: s.key }, 1)
    }
    await consent('change.undo', { changeId: t.changeId }, () => undefined)
    if (pid > 0) expect.soft((await untilState({ ...REAL, service: s.key }, 4)).state, s.key).toBe(4)
    expect.soft(await state(t.changeId), s.key).toBe('undone')
    expect.soft(values(s.key), s.key).toBe(before)
    expect.soft(startOf(s.key), s.key).toBe('AUTO_START')
  }
})

test('usługi Windowsa z listy: niczego poza tą jedną zmianą, a spoza listy niczego', async () => {
  const rows = await entries()
  const spooler = rows.find((s) => s.key === 'Spooler')!
  const before = values('Spooler')
  const pid = service({ ...REAL, service: 'Spooler' }).pid
  for (const [cmd, more] of [['service.stop', {}], ['service.set', { start: 'disabled' }], ['service.set', { start: 'disabled', stopNow: true }], ['service.set', { start: 'delayed' }], ['service.set', { start: 'manual', stopNow: true }]] as const) {
    expect(await agent.service(cmd, { target: spooler.id, ack: true, ...more }), JSON.stringify(more)).toMatchObject({ ok: false, code: 'odmowa', error: 'Dla tej usługi Windowsa sprawdzona jest tylko inna zmiana.' })
  }
  expect([values('Spooler'), service({ ...REAL, service: 'Spooler' }).pid]).toEqual([before, pid])
  for (const s of rows.filter((s) => s.windows && !listed(s.key))) expect.soft({ key: s.key, changeable: s.changeable, only: s.only }).toEqual({ key: s.key, changeable: 'nie', only: null })
  for (const key of ['Dhcp', 'wuauserv', 'mpssvc', 'EventLog']) expect(await agent.service('service.set', { target: `service:${key}`, start: 'manual', ack: true }), key).toMatchObject({ ok: false, code: 'odmowa' })
})
