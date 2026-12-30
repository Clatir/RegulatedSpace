/** The slow readings of „Co zamula”: one at a time, with time enough, and never one from before a change. */
import { describe, expect, it, vi } from 'vitest'
import type { CommandArgs, HelperReply } from '../../src/shared/protocol'
import { createDiagnosis } from '../../src/main/slow/diagnosis'
import { createSlowApi } from '../../src/main/slow/service'
import { sharing } from '../../src/main/slow/sharing'

type Answer = (r: Record<string, unknown>) => void
/** A helper that answers when the test says so. */
function helper() {
  const sent: { cmd: string; args?: CommandArgs; ms?: number; answer: Answer }[] = []
  const send = (cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply> => new Promise((r) => sent.push({ cmd, args, ms, answer: (o) => r({ re: 1, ok: true, ...o }) }))
  const link = sharing({ agent: send, service: (cmd, args) => send(cmd, args), consent: (ticketId) => send('admin.run', { ticketId }) })
  const slow = createSlowApi({ link, browsers: () => ({ entries: [], gaps: [] }), measure: () => ({ changed: async () => undefined, of: () => ({}), catchUp: async () => undefined, dispose: () => undefined }) as never, now: () => 0 })
  const diagnosis = createDiagnosis({ link, startup: slow.startup, seenFile: 'nie-ma/seen.json', disksFile: 'nie-ma/disks.json', open: async () => undefined, now: () => 0, log: () => undefined })
  const of = (cmd: string) => sent.filter((s) => s.cmd === cmd)
  return { link, slow, diagnosis, sent, of, answerAll: (cmd: string, o: Record<string, unknown>) => of(cmd).forEach((s) => s.answer(o)) }
}
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

describe('a slow list', () => {
  it('has two minutes, as the agent reads on after a shorter wait', async () => {
    const t = helper()
    void t.diagnosis.startup()
    void t.slow.tasks()
    void t.slow.services()
    void t.slow.addons()
    void t.slow.sensors()
    void t.slow.facts()
    void t.diagnosis.diagnosis()
    void t.diagnosis.troubles()
    await settle()
    for (const cmd of ['startup.list', 'startup.other', 'tasks.list', 'services.list', 'addons.list', 'sensors.read', 'system.facts', 'diagnosis.read', 'troubles.list']) expect([cmd, t.of(cmd).map((s) => s.ms)]).toEqual([cmd, [120_000]])
    // What waits for a person or answers at once keeps its own time.
    void t.link.agent('process.close', { pid: 1 })
    expect(t.of('process.close')[0]!.ms).toBeUndefined()
  })

  it('is read once for everybody who asks meanwhile, together with the changes, and anew afterwards', async () => {
    const t = helper()
    const both = [t.slow.services(), t.slow.services(), t.slow.tasks()]
    await settle()
    expect(t.sent.map((s) => s.cmd).sort()).toEqual(['changes.list', 'services.list', 'tasks.list'])
    for (const cmd of ['services.list', 'tasks.list', 'changes.list']) t.answerAll(cmd, { entries: [], gaps: [] })
    expect((await Promise.all(both)).every((r) => r.ok)).toBe(true)
    void t.slow.services()
    expect(t.of('services.list')).toHaveLength(2)
  })

  it('with other arguments is another question', () => {
    const t = helper()
    void t.slow.changes()
    void t.slow.changes(6)
    void t.slow.changes(6)
    expect(t.of('changes.list').map((s) => s.args)).toEqual([undefined, { wakeReading: 6 }])
  })

  it('begun before a change does not answer a question asked after it', async () => {
    const t = helper()
    void t.slow.services()
    const change = t.slow.setService('service:a', 'manual', false, false)
    t.of('service.set')[0]!.answer({ change: { id: 'c1', at: 1 } })
    await change
    void t.slow.services()
    expect(t.of('services.list')).toHaveLength(2)
    // The end of the older one leaves the newer to be shared.
    t.of('services.list')[0]!.answer({ entries: [], gaps: [] })
    await settle()
    void t.slow.services()
    expect(t.of('services.list')).toHaveLength(2)
  })

  it('nor does one begun while Windows was asking for consent, or before an uninstaller has worked', async () => {
    const t = helper()
    const change = t.slow.setService('service:a', 'manual', false, false)
    t.of('service.set')[0]!.answer({ ticketId: 't1', summary: 'Zmiana', changeId: 'c1' })
    await settle()
    void t.slow.services()
    t.of('admin.run')[0]!.answer({})
    await settle()
    void t.slow.services()
    expect(t.of('services.list')).toHaveLength(2)
    t.answerAll('changes.list', { entries: [{ id: 'c1', at: 1, state: 'active' }], gaps: [] })
    expect(await change).toMatchObject({ ok: true })
    t.link.forget()
    void t.slow.services()
    expect(t.of('services.list')).toHaveLength(3)
  })

  it('nor does one begun before the monitor was given another refresh rate', async () => {
    const t = helper()
    void t.diagnosis.diagnosis()
    for (const [k, cmd] of ['display.try', 'display.keep', 'display.set', 'display.drop'].entries()) {
      const change = t.link.agent(cmd)
      t.of(cmd)[0]!.answer({})
      await change
      void t.diagnosis.diagnosis()
      expect(t.of('diagnosis.read')).toHaveLength(k + 2)
    }
  })
})

it('what is not such a reading is sent every time', () => {
  const send = vi.fn(async (): Promise<HelperReply> => ({ re: 1, ok: true }))
  const link = sharing({ agent: send, service: send, consent: send })
  void link.agent('processes.sample', { ms: 500 })
  void link.agent('processes.sample', { ms: 500 })
  expect(send).toHaveBeenCalledTimes(2)
})
