import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { afterAwake, AGENT_CRASH_WINDOW_MS, AgentClient, agentUnavailable, restartDelay } from '../../src/main/helper/client'

const FAKE = resolve('tests/fakes/fake-agent.mjs')
const until = async (what: () => boolean): Promise<void> => {
  for (let i = 0; i < 250 && !what(); i++) await new Promise((r) => setTimeout(r, 20))
  expect(what()).toBe(true)
}

describe('rs-agent po awarii', () => {
  it('ponowny start po 5 s, potem coraz rzadziej, najwyżej co 5 min', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 12].map(restartDelay)).toEqual([5000, 10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000])
  })

  it('3 awarie w 10 min: „unavailable”; starsze się nie liczą', () => {
    const now = 1_000_000_000
    expect(agentUnavailable([now - 1000, now - 2000], now)).toBe(false)
    expect(agentUnavailable([now - 1000, now - 2000, now - 3000], now)).toBe(true)
    expect(agentUnavailable([now - AGENT_CRASH_WINDOW_MS - 1, now - 2000, now - 3000], now)).toBe(false)
  })
})

describe('czekanie na odpowiedź', () => {
  it('uśpienie komputera zabiera najwyżej jedną minutę, a nie całe czekanie', () => {
    vi.useFakeTimers()
    const asked = vi.spyOn(globalThis, 'setTimeout')
    const over = vi.fn()
    try {
      const off = afterAwake(65 * 60_000, over)
      vi.advanceTimersByTime(65 * 60_000 - 1)
      expect(over).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(over).toHaveBeenCalledOnce()
      // A timer that is overdue after the sleep fires once, so none of them may stand for more than a minute.
      expect(Math.max(...asked.mock.calls.map((c) => c[1] ?? 0))).toBe(60_000)
      off()
      const stop = afterAwake(120_000, over)
      vi.advanceTimersByTime(90_000)
      stop()
      vi.advanceTimersByTime(90_000)
      expect(over).toHaveBeenCalledOnce()
    } finally {
      asked.mockRestore()
      vi.useRealTimers()
    }
  })
})

describe('rozmowa z rs-agent', () => {
  let dir: string
  let logs: string[]
  let client: AgentClient
  const make = (program: string, silentMs?: number): AgentClient => (client = new AgentClient({ program, cwd: dir, log: (_l, m) => logs.push(m), silentMs }))
  const script = (code: string): string => {
    const file = join(dir, 'agent.mjs')
    writeFileSync(file, `import { createInterface } from 'node:readline'\nconst out = (m) => process.stdout.write(JSON.stringify(m) + '\\n')\ncreateInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l); ${code} })\n`)
    return file
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'rs-agent-'))
    logs = []
  })
  afterEach(async () => {
    await client.stop()
    rmSync(dir, { recursive: true, force: true })
  })

  it('bez pliku programu stan „missing”, a polecenie dostaje odpowiedź zamiast wyjątku', async () => {
    make(join(dir, 'nie-ma.exe')).start()
    expect(client.status.state).toBe('missing')
    // `lost`: nobody answered, which is not the same as an answer that something failed.
    // `sent`: with no agent there was nobody to send it to, so certainly nothing was done.
    expect(await client.request('volumes')).toMatchObject({ ok: false, code: 'blad', lost: true, sent: false })
  })

  it('program, którego nie da się uruchomić, to awaria: okno działa dalej', async () => {
    const program = join(dir, 'rs-agent.exe')
    writeFileSync(program, '')
    expect(() => make(program).start()).not.toThrow()
    await until(() => logs.some((l) => l.startsWith('rs-agent zakończył się')))
    expect(logs).toContain('rs-agent nie wystartował')
    expect(client.status.state).toBe('starting')
    expect(await client.request('volumes')).toMatchObject({ ok: false })
  })

  it('polecenie wysłane zaraz po starcie czeka na agenta', async () => {
    make(FAKE).start()
    expect(await client.request('volumes')).toMatchObject({ ok: true, volumes: [{ letter: 'C' }, { letter: 'D' }] })
    expect(client.status).toEqual({ state: 'running', note: null })
    const no = await client.request('format')
    expect(no).toMatchObject({ ok: false, code: 'nieznane' })
    expect(no).not.toHaveProperty('lost')
  })

  it('argument nie podmieni nazwy polecenia ani numeru', async () => {
    make(script(`out({ re: m.id, ok: true, got: m.cmd })`)).start()
    expect(await client.request('volumes', { cmd: 'quit', id: 999 } as never)).toMatchObject({ ok: true, got: 'volumes' })
  })

  it('agent żywy, ale bez pierwszej odpowiedzi, jest zamykany i startuje od nowa, zamiast wisieć w „starting”', async () => {
    make(script(`setInterval(() => out({ type: 'alive' }), 50)`), 300).start()
    await until(() => logs.some((l) => l.startsWith('rs-agent zakończył się')))
    expect(logs.join('\n')).toContain('ponowny start za 5 s')
  })

  it('agent, który ginie zaraz po pierwszej odpowiedzi, startuje coraz rzadziej', async () => {
    make(script(`out({ re: m.id, ok: true }); setTimeout(() => process.exit(3), 50)`)).start()
    for (let i = 0; i < 100 && !logs.some((l) => l.includes('za 10 s')); i++) await new Promise((r) => setTimeout(r, 100))
    expect(logs.filter((l) => l.startsWith('rs-agent zakończył się')).map((l) => /za (\d+) s/.exec(l)?.[1])).toEqual(['5', '10'])
  })

  it('śmieci na wyjściu nie psują rozmowy', async () => {
    make(script(`console.log('nie json'); console.log('null'); console.log('7'); out({ re: 5000, ok: true }); out({ re: m.id, ok: true })`)).start()
    expect(await client.request('volumes')).toMatchObject({ ok: true })
  })

  it('koniec agenta w trakcie: czekające polecenie dostaje odmowę, a słuchacze wiadomość', async () => {
    let gone = 0
    make(script(`if (m.cmd === 'init') out({ re: m.id, ok: true }); else process.exit(3)`))
    client.onGone(() => gone++)
    client.start()
    const cut = await client.request('walk.start')
    expect(cut).toMatchObject({ ok: false, code: 'blad', lost: true })
    expect(cut).not.toHaveProperty('sent')
    expect(gone).toBe(1)
    expect(client.status.state).toBe('starting')
  })

  it('milczące polecenie kończy się po czasie', async () => {
    make(script(`if (m.cmd === 'init') out({ re: m.id, ok: true })`)).start()
    expect(await client.request('volumes', {}, 200)).toMatchObject({ ok: false, error: 'Program pomocniczy nie odpowiedział na czas.' })
  })

  it('koniec na życzenie nie jest awarią', async () => {
    make(FAKE).start()
    await client.request('volumes')
    await client.stop()
    expect(client.status).toEqual({ state: 'unavailable', note: null })
    expect(logs.some((l) => l.includes('ponowny start'))).toBe(false)
  })
})
