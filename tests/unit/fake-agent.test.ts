/** The stand-in agent speaks the protocol of docs/kontrakty.md 3 – the tests of the window and of the scan rely on it. */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

type Message = Record<string, unknown>

let dir = ''
const children: ChildProcessWithoutNullStreams[] = []

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'rs-fake-'))
  writeFileSync(join(dir, 'wynik.rss'), 'RSSCAN01 próbka')
})
afterEach(() => {
  for (const c of children.splice(0)) c.kill()
  rmSync(dir, { recursive: true, force: true })
})

function agent(env: Record<string, string> = {}) {
  const child = spawn(process.execPath, [resolve('tests/fakes/fake-agent.mjs')], {
    env: { ...process.env, RS_FAKE_DIR: join(dir, 'scans'), RS_FAKE_SCAN: join(dir, 'wynik.rss'), RS_FAKE_SCAN_MS: '40', ...env }
  })
  children.push(child)
  const messages: Message[] = []
  const waiting: Array<() => void> = []
  createInterface({ input: child.stdout }).on('line', (line) => {
    messages.push(JSON.parse(line) as Message)
    for (const w of waiting.splice(0)) w()
  })
  const until = async (match: (m: Message) => boolean): Promise<Message> => {
    for (;;) {
      const found = messages.find(match)
      if (found) return found
      await new Promise<void>((r) => waiting.push(r))
    }
  }
  let next = 0
  const ask = (cmd: string, args: Message = {}): Promise<Message> => {
    const id = ++next
    child.stdin.write(`${JSON.stringify({ id, cmd, ...args })}\n`)
    return until((m) => m.re === id)
  }
  const svc = (cmd: string, args: Message = {}) => ask('svc', { call: { cmd, ...args } })
  return { child, messages, until, ask, svc }
}

describe('atrapa agenta', () => {
  it('odpowiada na init, dyski i stan pomocnika; nieznane polecenie odrzuca', async () => {
    const a = agent()
    expect(await a.ask('init')).toMatchObject({ ok: true })
    const v = await a.ask('volumes')
    expect(v.volumes).toMatchObject([{ letter: 'C', system: true, method: 'mft' }, { letter: 'D' }])
    expect(await a.ask('helper.status')).toMatchObject({ ok: true, state: 'ready', installed: '2', bundled: '2' })
    expect(await a.ask('cmd.exe')).toMatchObject({ ok: false, code: 'nieznane' })
    expect(await a.svc('uruchom')).toMatchObject({ ok: false, code: 'nieznane' })
  })

  it('skan kończy się plikiem z RS_FAKE_SCAN, a release usuwa tylko jego kopię', async () => {
    const a = agent()
    const started = await a.svc('scan.start', { letter: 'C' })
    const done = await a.until((m) => m.type === 'scan.done')
    expect(done.scanId).toBe(started.scanId)
    expect(existsSync(done.file as string)).toBe(true)
    expect(a.messages.filter((m) => m.type === 'scan.progress').map((m) => m.phase)).toEqual(['mft', 'names', 'write'])
    expect(await a.svc('scan.release', { scanId: started.scanId })).toMatchObject({ ok: true })
    expect(existsSync(done.file as string)).toBe(false)
    expect(existsSync(join(dir, 'wynik.rss'))).toBe(true)
  })

  it('skan przez foldery zapisuje plik pod wskazaną ścieżką', async () => {
    const a = agent()
    await a.ask('walk.start', { path: 'D:\\', out: join(dir, 'moje.rss'), scanId: 'moj' })
    await a.until((m) => m.phase === 'waiting')
    await a.ask('walk.write', { scanId: 'moj' })
    expect(await a.until((m) => m.type === 'scan.done')).toMatchObject({ file: join(dir, 'moje.rss') })
    // It counts what it has found, and nobody knows how much there will be.
    const walk = a.messages.filter((m) => m.phase === 'walk')
    expect(walk.length).toBeGreaterThan(1)
    for (const m of walk) expect(m).toMatchObject({ done: expect.any(Number), total: 0 })
  })

  it('ponad miarę skan jest odrzucony, przerwany zgłasza się jako przerwany', async () => {
    const a = agent({ RS_FAKE_SCAN_MS: '5000', RS_FAKE_SCANS: '1' })
    const first = await a.svc('scan.start', { letter: 'C' })
    expect(await a.svc('scan.start', { letter: 'D' })).toMatchObject({ ok: false, code: 'zajete' })
    await a.svc('scan.cancel', { scanId: first.scanId })
    expect(await a.until((m) => m.type === 'scan.cancelled')).toMatchObject({ scanId: first.scanId })
  })

  it('skan nieudany, gdy tak każe RS_FAKE_SCAN_FAIL', async () => {
    const a = agent({ RS_FAKE_SCAN_FAIL: 'zajete' })
    await a.svc('scan.start', { letter: 'C' })
    expect(await a.until((m) => m.type === 'scan.failed')).toMatchObject({ code: 'zajete' })
  })

  it('bez pomocnika usługa nie odpowiada, a instalacja za zgodą to naprawia', async () => {
    const a = agent({ RS_FAKE_HELPER: 'missing' })
    expect(await a.svc('hello')).toMatchObject({ ok: false, code: 'brak' })
    expect(await a.ask('helper.install')).toMatchObject({ ok: true })
    expect(await a.svc('hello')).toMatchObject({ ok: true, version: '2' })
    expect(await a.ask('helper.remove')).toMatchObject({ ok: true })
    expect(await a.ask('helper.status')).toMatchObject({ state: 'missing' })
  })

  it('odrzucona zgoda niczego nie zmienia', async () => {
    const a = agent({ RS_FAKE_HELPER: 'missing', RS_FAKE_CONSENT: 'deny' })
    expect(await a.ask('helper.install')).toMatchObject({ ok: false, code: 'zgoda' })
    expect(await a.ask('helper.status')).toMatchObject({ state: 'missing' })
  })

  it('rzecz administratora idzie do kwarantanny i wraca tylko za zgodą, każda zgoda działa raz', async () => {
    const a = agent({ RS_FAKE_ADMIN: 'Program Files' })
    const items = ['C:\\Program Files\\Stary\\a.log', 'C:\\Program Files\\Stary\\b.log', 'C:\\Program Files\\Inny\\c.log', 'D:\\moje.txt'].map((path, record) => ({ path, record, seq: 1, bytes: 100, files: 1 }))
    const order = { reason: 'test', keep: [] }
    const consent = (t: Message) => a.ask('admin.run', { ticketId: t.ticketId, summary: t.summary })
    const first = (await a.svc('q.put', { items, ...order })).results as Message[]
    expect(first.map((r) => r.code)).toEqual(['uprawnienia', 'uprawnienia', 'uprawnienia', undefined])
    const there = await a.svc('q.allow', { items: items.slice(0, 3), ...order })
    // The folder of the third one is another: it needs a consent of its own.
    expect(there).toMatchObject({ ok: true, paths: items.slice(0, 2).map((i) => i.path), files: 2, bytes: 200, summary: expect.stringContaining('(2 rzeczy)') as string })
    const rest = await a.svc('q.allow', { items: items.slice(2, 3), ...order })
    expect(rest).toMatchObject({ ok: true, paths: [items[2]!.path], files: 1 })
    expect(await a.svc('q.put', { ticketId: there.ticketId })).toMatchObject({ ok: false, code: 'brak' })
    const ids: unknown[] = []
    for (const t of [there, rest]) {
      expect(await consent(t)).toMatchObject({ ok: true })
      ids.push(...((await a.svc('q.put', { ticketId: t.ticketId })).results as Message[]).map((r) => r.id))
    }
    expect(await a.svc('q.put', { ticketId: there.ticketId })).toMatchObject({ ok: false, code: 'brak' })

    expect((await a.svc('q.restore', { ids: [...ids, first[3]!.id] })).results).toMatchObject([{ code: 'uprawnienia' }, { code: 'uprawnienia' }, { code: 'uprawnienia' }, { path: 'D:\\moje.txt' }])
    const back = await a.svc('q.allowBack', { ids })
    expect(back).toMatchObject({ ok: true, ids: ids.slice(0, 2), files: 2, summary: expect.stringContaining('C:\\Program Files\\Stary') as string })
    await consent(back)
    expect((await a.svc('q.restore', { ticketId: back.ticketId })).results).toMatchObject([{ path: items[0]!.path }, { path: items[1]!.path }])
    expect(await a.svc('q.restore', { ticketId: back.ticketId })).toMatchObject({ ok: false, code: 'brak' })
    expect(await a.svc('q.list', { offset: 0 })).toMatchObject({ total: 1 })
  })

  it('bez zgody nic nie wraca, a odmówionej nie da się użyć', async () => {
    const a = agent({ RS_FAKE_QUARANTINE: '1', RS_FAKE_ADMIN: 'Nagrania', RS_FAKE_CONSENT: 'deny' })
    const back = await a.svc('q.allowBack', { ids: ['q-nagranie'] })
    expect(await a.ask('admin.run', { ticketId: back.ticketId, summary: back.summary })).toMatchObject({ ok: false, code: 'zgoda' })
    expect(await a.svc('q.restore', { ticketId: back.ticketId })).toMatchObject({ ok: false, code: 'brak' })
    expect(await a.svc('q.list', { offset: 0 })).toMatchObject({ total: 3 })
  })

  it('usługa: wyłączona razem z zatrzymaniem, a gdy nie stanęła, mówi dlaczego; cofnięcie ją uruchamia', async () => {
    const a = agent()
    const one = async (id: string) => ((await a.ask('services.list')).entries as Message[]).find((e) => e.id === id)
    const done = await a.svc('service.set', { target: 'service:GwiazdaUpdater', start: 'disabled', stopNow: true, ack: false })
    expect(await one('service:GwiazdaUpdater')).toMatchObject({ start: 'disabled', running: false })
    expect(await a.svc('service.set', { target: 'service:GwiazdaUpdater', start: 'manual', stopNow: false, ack: false })).toMatchObject({ ok: false, code: 'odmowa' })
    await a.svc('change.undo', { changeId: (done.change as Message).id })
    expect(await one('service:GwiazdaUpdater')).toMatchObject({ start: 'auto', running: true })
    expect(((await a.svc('service.set', { target: 'service:DrukarkaStatus', start: 'disabled', stopNow: true, ack: false })).change as Message).trouble).toContain('Zależy od niej')
    expect(await a.svc('service.stop', { target: 'service:DrukarkaStatus', ack: false })).toMatchObject({ ok: true, running: true, trouble: expect.stringContaining('30 s'), change: null })

    const stopped = await a.svc('service.stop', { target: 'service:GwiazdaUpdater', ack: false })
    expect(stopped).toMatchObject({ ok: true, running: false, trouble: null, change: { what: 'stop', target: 'service:GwiazdaUpdater', state: 'active', summary: expect.stringMatching(/^Zatrzymanie usługi „/) as unknown } })
    expect(await one('service:GwiazdaUpdater')).toMatchObject({ start: 'auto', running: false })
    expect(await a.svc('change.undo', { changeId: (stopped.change as Message).id })).toMatchObject({ ok: true })
    expect(await one('service:GwiazdaUpdater')).toMatchObject({ start: 'auto', running: true })
  })

  it('proces: prośba, siła i zgoda, zawsze dla tego jednego', async () => {
    const a = agent()
    const rows = async () => (await a.ask('processes.sample', { ms: 1 })).rows as Message[]
    const first = await rows()
    const one = (name: string) => {
      const { pid, born } = first.find((r) => r.name === name)!
      return { pid, born }
    }
    expect(await a.ask('process.close', { ...one('Gwiazdozbiór'), born: '1', ack: false })).toMatchObject({ ok: false, code: 'brak' })
    expect(await a.ask('process.close', { ...one('Gwiazdozbiór'), ack: false })).toMatchObject({ ok: true, closed: true })
    expect(await a.ask('process.close', { ...one('Argus Monitor'), ack: false })).toMatchObject({ ok: false, code: 'ostrzezenie' })
    expect(await a.ask('process.kill', one('Microsoft OneDrive'))).toMatchObject({ ok: false, code: 'odmowa' })
    expect(await a.ask('process.close', { ...one('Zmyślona Kopia'), ack: false })).toMatchObject({ ok: false, code: 'brak' })
    expect(await a.ask('process.kill', one('Czat głosowy'))).toMatchObject({ ok: false, code: 'uprawnienia' })
    const { ticketId, summary } = await a.svc('process.ticket', one('Czat głosowy'))
    expect(await a.ask('admin.run', { ticketId, summary })).toMatchObject({ ok: true })
    expect((await rows()).map((r) => r.name)).not.toEqual(expect.arrayContaining(['Czat głosowy']))
    expect((await rows()).map((r) => r.name)).toContain('Zmyślona Kopia')
  })

  it('dodatek Eksploratora wyłącza się i wraca', async () => {
    const a = agent()
    const done = await a.svc('addon.set', { target: 'eksplorator:{1}', enabled: false })
    expect(done.change).toMatchObject({ what: 'addon', target: 'eksplorator:{1}' })
    await a.svc('change.undo', { changeId: (done.change as Message).id })
    expect(((await a.ask('addons.list')).entries as Message[])[0]).toMatchObject({ enabled: true })
    expect(await a.ask('addon.open', { where: 'opera', profile: 'Default' })).toMatchObject({ ok: false, code: 'argument' })
  })

  it('kończy się na quit', async () => {
    const a = agent()
    await a.ask('init')
    const code = new Promise((r) => a.child.on('exit', r))
    a.child.stdin.write('{"cmd":"quit"}\n')
    expect(await code).toBe(0)
  })
})
