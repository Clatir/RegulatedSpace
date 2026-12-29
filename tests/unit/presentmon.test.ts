/** PresentMon (D55) comes from the network once, at build time, and only the file whose sum is written in the repository. */
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFailed } from 'vitest'

interface Pinned {
  version: string
  file: string
  url: string
  sha256: string
}
const { PRESENTMON, fetched, notCarried, trouble } = (await import(new URL('../../scripts/presentmon.mjs', import.meta.url).href)) as {
  PRESENTMON: Pinned
  trouble: (path: string, sha256?: string) => string | null
  notCarried: (dir: string, pinned: Pinned) => string | null
  fetched: (dir: string, o: { pinned: Pinned; get: (url: string) => Promise<Buffer>; wait?: number }) => Promise<string>
}

let dir = ''
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-presentmon-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const good = Buffer.from('dobry plik')
const pinned: Pinned = { version: '1.0', file: 'PresentMon-1.0-x64.exe', url: 'https://example.invalid/p.exe', sha256: createHash('sha256').update(good).digest('hex') }

describe('the pinned file', () => {
  it('names one version everywhere and a whole sum', () => {
    expect(PRESENTMON.file).toBe(`PresentMon-${PRESENTMON.version}-x64.exe`)
    expect(PRESENTMON.url).toBe(`https://github.com/GameTechDev/PresentMon/releases/download/v${PRESENTMON.version}/${PRESENTMON.file}`)
    expect(PRESENTMON.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('comes with its license, and with where its parts by others are listed, of the same version', () => {
    const text = readFileSync(resolve('src/shared/licenses/PresentMon.txt'), 'utf8')
    expect(text).toContain('Copyright (C) 2017-2024 Intel Corporation')
    expect(text).toContain(`https://github.com/GameTechDev/PresentMon/blob/v${PRESENTMON.version}/THIRD_PARTY.txt`)
  })

  it('is downloaded once and then taken from the disk', async () => {
    let asked = 0
    const get = (url: string): Promise<Buffer> => {
      expect(url).toBe(pinned.url)
      asked++
      return Promise.resolve(good)
    }
    const at = await fetched(dir, { pinned, get })
    expect(readFileSync(at)).toEqual(good)
    expect(await fetched(dir, { pinned, get })).toBe(at)
    expect(asked).toBe(1)
  })

  it('with another sum stops the build, names both sums and leaves no file behind', async () => {
    const bad = Buffer.from('podmieniony plik')
    const sum = createHash('sha256').update(bad).digest('hex')
    await expect(fetched(dir, { pinned, get: () => Promise.resolve(bad) })).rejects.toThrow(new RegExp(`${sum}[\\s\\S]*${pinned.sha256}|${pinned.sha256}[\\s\\S]*${sum}`))
    expect(readdirSync(dir)).toEqual([])
  })

  it('a damaged file on the disk is downloaded anew, never used', async () => {
    writeFileSync(join(dir, pinned.file), 'uszkodzony')
    expect(readFileSync(await fetched(dir, { pinned, get: () => Promise.resolve(good) }))).toEqual(good)
  })

  it('without the network the build stops after a few tries', async () => {
    let asked = 0
    const get = (): Promise<Buffer> => (asked++, Promise.reject(new Error('brak sieci')))
    await expect(fetched(dir, { pinned, get, wait: 0 })).rejects.toThrow('brak sieci')
    expect(asked).toBe(3)
    expect(existsSync(join(dir, pinned.file))).toBe(false)
  })

  it('an installer is not made without it, or with a setup of the helper that does not carry it', () => {
    const setup = join(dir, 'rs-setup.exe')
    writeFileSync(setup, 'instalator')
    expect(notCarried(dir, pinned)).toContain('Brak pliku')
    writeFileSync(join(dir, pinned.file), 'inny')
    expect(notCarried(dir, pinned)).toContain(pinned.sha256)
    writeFileSync(join(dir, pinned.file), good)
    expect(notCarried(dir, pinned)).toContain('nie zawiera')
    writeFileSync(setup, Buffer.concat([Buffer.from('insta'), good, Buffer.from('lator')]))
    expect(notCarried(dir, pinned)).toBeNull()
    rmSync(setup)
    expect(notCarried(dir, pinned)).toContain('nie zawiera')
  })

  it('trouble says what is wrong in a sentence', () => {
    expect(trouble(join(dir, 'nie-ma.exe'), pinned.sha256)).toContain('Brak pliku')
    writeFileSync(join(dir, 'a.exe'), 'inny')
    expect(trouble(join(dir, 'a.exe'), pinned.sha256)).toContain(pinned.sha256)
    writeFileSync(join(dir, 'a.exe'), good)
    expect(trouble(join(dir, 'a.exe'), pinned.sha256)).toBeNull()
  })
})

// ------------------------------------------------------------------ what the service and the agent make of its output

// CI always has the .NET SDK; a computer without it can still run the rest of the tests.
const able = !!process.env.CI || spawnSync('dotnet', ['--version']).status === 0
let built = ''
beforeAll(() => {
  if (!able) return
  built = mkdtempSync(join(tmpdir(), 'rs-klatki-'))
  execFileSync('dotnet', ['build', resolve('helper/tests/frames-cli/frames-cli.csproj'), '-c', 'Release', '-v', 'q', '--nologo', '-o', join(built, 'bin'), `-p:BaseIntermediateOutputPath=${join(built, 'obj')}/`], { stdio: 'inherit' })
}, 180_000)
afterAll(() => {
  if (built) rmSync(built, { recursive: true, force: true })
})
/** What the service wrote in its log, and what came back, are told when the test fails: numbers alone do not say why. */
const ask = <T>(q: Record<string, unknown>): T => {
  const r = spawnSync('dotnet', [join(built, 'bin', 'frames-cli.dll')], { input: `${JSON.stringify(q)}\n`, encoding: 'utf8' })
  onTestFailed(() => console.error(`frames-cli (${String(q.of)})\n${r.stderr.slice(-4000)}\n${r.stdout.slice(-2000)}`))
  if (r.status !== 0) throw new Error(`frames-cli: ${r.error?.message ?? `kod ${r.status}`}\n${r.stderr}`)
  return JSON.parse(r.stdout) as T
}

const PLAIN = 'Application,ProcessID,SwapChainAddress,PresentRuntime,SyncInterval,PresentFlags,TimeInQPC,MsBetweenSimulationStart,MsBetweenPresents,MsInPresentAPI,MsRenderPresentLatency,CPUStartQPC,MsBetweenAppStart,MsCPUBusy,MsCPUWait'
const SCREEN = 'Application,ProcessID,SwapChainAddress,PresentRuntime,SyncInterval,PresentFlags,AllowsTearing,PresentMode,TimeInQPC,MsBetweenPresents,MsBetweenDisplayChange,DisplayedTime'
interface Read {
  /** [counter, process, ms since the one before, ms on the screen, place] */
  rows: number[][]
  missing: string | null
  said: string[]
}
const table = (text: string | Buffer, chunk?: number): Read => ask({ of: 'table', bytes: Buffer.from(text as string).toString('base64'), ...(chunk && { chunk }) })

describe.skipIf(!able)('the table PresentMon writes', () => {
  it('is read by the names of its columns, in any order', () => {
    expect(table(`${PLAIN}\r\ngra.exe,10,0x1C,DXGI,0,0,3333886870,NA,17.45080000000000,0.10,0.00,3333713044,17.4922,17.3826,0.1096\r\n`).rows).toEqual([[3333886870, 10, 17.45, -2, 0]])
    expect(table('MsBetweenPresents,ProcessID,TimeInQPC\n16.6,10,500\n').rows).toEqual([[500, 10, 16.6, -2, 0]])
  })
  it('a frame that never reached the screen is −1, and „not known” is another thing', () => {
    const r = table(`${SCREEN}\n<unknown>,10,0x1,DXGI,0,0,0,Composed,100,16.6,NA,NA\n<unknown>,10,0x1,DXGI,0,0,0,Composed,200,16.7,33.31,16.654\n`)
    expect(r.rows).toEqual([[100, 10, 16.6, -1, 0], [200, 10, 16.7, 16.65, 0]])
  })
  it('tells apart the places in which one program draws, and nothing by their addresses', () => {
    const line = (pid: number, place: string, at: number): string => `gra.exe,${pid},${place},DXGI,0,0,${at},NA,16.5,0,0,90,16,16,0\n`
    const r = table(`${PLAIN}\n${line(10, '0x1C', 100)}${line(10, '0x2F', 110)}${line(11, '0x2F', 120)}${line(10, '0x1C', 130)}${line(10, '0x2F', 140)}`)
    expect(r.rows.map((x) => [x[1], x[4]])).toEqual([[10, 0], [10, 1], [11, 0], [10, 0], [10, 1]])
  })
  it('a comma in the name of a program moves nothing', () => {
    expect(table('Application,ProcessID,TimeInQPC,MsBetweenPresents\nGra, część 2.exe,10,500,16.6\n').rows).toEqual([[500, 10, 16.6, -2, 0]])
  })
  it('UTF-16 and UTF-8, whole and cut anywhere, are the same', () => {
    const text = `warning: ostrzeżenie\r\n${PLAIN}\r\n<unknown>,10,0x1,DXGI,0,0,100,NA,16.5,0,0,90,16,16,0\r\n<unknown>,11,0x1,DXGI,0,0,200,NA,17,0,0,190,16,16,0\r\n`
    const want = [[100, 10, 16.5, -2, 0], [200, 11, 17, -2, 0]]
    for (const chunk of [undefined, 1, 7, 64])
      for (const bytes of [Buffer.from(text), Buffer.from(text, 'utf16le'), Buffer.from(`\ufeff${text}`, 'utf16le')]) expect(table(bytes, chunk), `${chunk}`).toMatchObject({ rows: want, said: ['warning: ostrzeżenie'] })
  })
  it('damaged lines are left out and remembered for the log, and the next ones still count', () => {
    const r = table(`${PLAIN}\nurwany\ngra.exe,abc,0x1,DXGI,0,0,100,NA,16.5,0,0,90,16,16,0\ngra.exe,10,0x1,DXGI,0,0,100,NA,NA,0,0,90,16,16,0\ngra.exe,10,0x1,DXGI,0,0,-5,NA,16.5,0,0,90,16,16,0\n${'x'.repeat(9000)}\ngra.exe,10,0x1,DXGI,0,0,300,NA,16.5,0,0,90,16,16,0\n`)
    expect(r.rows).toEqual([[300, 10, 16.5, -2, 0]])
    expect(r.said).toHaveLength(4)
  })
  it('an unknown header says so instead of guessing which column is which', () => {
    const r = table('Application,ProcessID,CzasKlatki\ngra.exe,10,16.6\n')
    expect(r.rows).toEqual([])
    expect(r.missing).toContain('CzasKlatki')
  })
})

describe.skipIf(!able)('the frames that wait for the agent', () => {
  it('come once each; one that asks too late learns from when to when some are gone, and nothing waits for it', () => {
    expect(ask({ of: 'ring', size: 4, steps: [2, 0, 3, 10] })).toEqual({
      answers: [
        { rows: [1, 2], next: 2, lost: null },
        { rows: [], next: 2, lost: null },
        { rows: [3, 4, 5], next: 5, lost: null },
        { rows: [12, 13, 14, 15], next: 15, lost: [5, 12] }
      ]
    })
  })
  it('one answer has only so many, the rest comes with the next', () => {
    expect(ask({ of: 'ring', size: 100, most: 3, steps: [5, 0] })).toEqual({ answers: [{ rows: [1, 2, 3], next: 3, lost: null }, { rows: [4, 5], next: 5, lost: null }] })
  })
})

describe.skipIf(!able)('what Windows lost', () => {
  it('has the time between the two looks at which its count grew, and the buffer before them', () => {
    const { spans } = ask<{ spans: unknown }>({ of: 'lost', looks: [[2000, 0], [4000, 3], [6000, 3], [8000, null], [10_000, 9]] })
    expect(spans).toEqual([null, [1000, 4000], null, null, [7000, 10_000]])
  })
})

describe.skipIf(!able)('does the computer say what reached the screen', () => {
  const probe = (o: { screen: boolean; plain: boolean; from?: number; seconds?: number }): { turns: [number, boolean][]; screen: boolean; settled: boolean } => ask({ of: 'probe', ...o })

  it('where it does, nothing is ever started again, however late the first frame comes', () => {
    expect(probe({ screen: true, plain: true })).toEqual({ turns: [], screen: true, settled: true })
    expect(probe({ screen: true, plain: true, from: 200, seconds: 400 })).toMatchObject({ screen: true, settled: true })
  })
  it('where it does not (a virtual machine), it is found out within a quarter of a minute and stays so', () => {
    const r = probe({ screen: false, plain: true, seconds: 600 })
    expect(r).toMatchObject({ screen: false, settled: true })
    expect(r.turns).toHaveLength(3)
    expect(r.turns.at(-1)![0]).toBeLessThan(15)
  })
  it('on a still desktop it is asked more and more rarely', () => {
    const r = probe({ screen: false, plain: false, seconds: 600 })
    expect(r.settled).toBe(false)
    const away = r.turns.filter(([, screen]) => !screen).map(([at]) => at)
    expect(away[1]! - away[0]!).toBeLessThan(15)
    expect(away.at(-1)! - away.at(-2)!).toBeGreaterThan(60)
  })
  it('a game that starts in the middle of a try is not taken for such a computer', () => {
    for (let from = 0; from < 30; from++) expect(probe({ screen: true, plain: true, from, seconds: 120 }), `${from}`).toMatchObject({ screen: true, settled: true })
  })
})

describe.skipIf(!able)('the frames of the program in front', () => {
  interface Told {
    rows: number[][]
    why: string | null
    front: number[][]
    until: number
    unmeasured: number[][]
    lost: number[][]
  }
  /** Rows without the place they were drawn in: there is one here. */
  const track = (steps: (number | string | null)[][], o: Record<string, unknown> = {}): Told & { used: number[]; waits: boolean } => {
    const { report, ...r } = ask<{ report: Told; used: number[]; waits: boolean }>({ of: 'track', steps, ...o })
    return { ...report, rows: report.rows.map((x) => x.slice(0, 4)), ...r }
  }
  /** Sixty a second. */
  const steady = (from: number, to: number, pid = 10): number[][] => Array.from({ length: Math.floor((to - from) / 16) }, (_, i) => [from + 16 * (i + 1), pid, 16, 16])

  it('are kept, those of others and of the desktop are not, also when they come late', () => {
    // At 1000 the game came to the front, at 3000 the desktop, at 4000 another program.
    const r = track([[0, 0], [1000, 10], [3000, 0], [4000, 20], [500, 10, 16, 16], [1500, 10, 16.6, 16], [1500, 20, 7, 7], [3500, 10, 16, 16], [4500, 20, 7, -1]])
    expect(r).toMatchObject({ rows: [[1500, 10, 16.6, 16], [4500, 20, 7, -1]], used: [10, 20] })
  })
  it('a game that comes back from the taskbar did not stutter all that time', () => {
    const r = track([[0, 10], [900, 10, 16, 16], [1000, 0], [61_000, 10], [61_030, 10, 60_100, 16], [61_046, 10, 16, 16]])
    expect(r.rows).toEqual([[900, 10, 16, 16], [61_030, 10, 30, 16], [61_046, 10, 16, 16]])
  })
  it('only the last two minutes stay, and only what was asked for goes out', () => {
    const frames = Array.from({ length: 200 }, (_, i) => [i * 1000 + 10, 10, 1000, 1000])
    const r = track([[0, 10], ...frames])
    expect(r.rows[0]![0]).toBe(79_010)
    expect(track([[0, 10], ...frames], { from: 150_000, to: 152_500 }).rows.map((x) => x[0])).toEqual([150_010, 151_010, 152_010, 153_010])
  })

  it('who was in front, and when it was last seen there', () => {
    const r = track([[0, 10], [250, 10], [500, 10], [750, 0], [1000, 20], [1250, 20], [1500, 20]], { from: 100, to: 1300 })
    expect(r.front).toEqual([[100, 500, 10], [750, 750, 0], [1000, 1300, 20]])
  })
  it('a game that does not answer stays in front, though Windows put a picture of its own over it', () => {
    const r = track([[0, 10], ...steady(0, 3000), [8000, -1], [11_050, -1], [11_060, 10, 8068, 16], [11_100, 10]], { to: 12_000 })
    expect(r.rows.at(-1)).toEqual([11_060, 10, 8068, 16])
    expect(r.front).toEqual([[0, 11_100, 10]])
  })
  it('the one that began by the shortcut and ended after it is whole', () => {
    const steps = [[0, 10], ...steady(0, 3000), [5000, 10], [5400, 10, 2408, 16], [5416, 10, 16, 16]]
    expect(track(steps, { to: 5000 }).rows.at(-1)).toEqual([5400, 10, 2408, 16])
  })

  it('it is known that all have come once the game goes on, or once enough time went by', () => {
    const before = [[0, 10], ...steady(0, 3000), [5000, 10]]
    expect(track([...before, ['heard', 5100]], { to: 5000 })).toMatchObject({ waits: true, until: 2992 })
    expect(track([...before, ['heard', 6000]], { to: 5000 })).toMatchObject({ waits: true, until: 3500 })
    // Frozen: nothing came for longer than a frame can be late.
    expect(track([...before, ['heard', 7600]], { to: 5000 })).toMatchObject({ waits: false, until: 5000 })
    // Another program goes on, and says nothing of this one.
    expect(track([...before, [5100, 30, 16, 16], ['heard', 5200]], { to: 5000 })).toMatchObject({ waits: true, until: 2992 })
    expect(track([...before, [5010, 10, 2018, 16], ['heard', 5200]], { to: 5000 })).toMatchObject({ waits: false, until: 5000 })
    // One that shows no frames at all: nothing to wait for.
    expect(track([[0, 40], [5000, 40]], { to: 5000 }).waits).toBe(false)
  })

  it('also when the desktop came to the front just before: those of the game before it are still on their way', () => {
    const left = [[0, 10], ...steady(0, 3000), [4700, 10], [4750, 0], [5000, 0]]
    expect(track([...left, ['heard', 5100]], { to: 5000 })).toMatchObject({ waits: true, until: 2992 })
    // It came up to when the game left the front, or can come no more.
    expect(track([...left, [4710, 10, 16, 16], ['heard', 5200]], { to: 5000 })).toMatchObject({ waits: false, until: 4710 })
    expect(track([...left, ['heard', 7250]], { to: 5000 })).toMatchObject({ waits: false, until: 4750 })
    // It left long ago, and nothing at all was in front before.
    expect(track([[0, 10], ...steady(0, 1000), [1100, 10], [1200, 0], [5000, 0], ['heard', 4900]], { to: 5000 }).waits).toBe(false)
    expect(track([[0, 0], [5000, 0], [2000, 10, 16, 16]], { to: 5000 }).waits).toBe(false)
  })

  it('what breaks is told only of the time it happened in, and never that there are none when there are', () => {
    const why = 'Usługa pomocnika przerwała połączenie.'
    const steps = [['broke', 0, null], ['works', 800], [0, 10], ...steady(800, 10_000), ['heard', 10_100], ['broke', 14_000, why], ['works', 17_000], ...steady(17_000, 20_000)]
    const r = track(steps, { to: 20_000 })
    expect(r.why).toBe(`Części klatek gier brakuje w nagraniu. ${why}`)
    // From the last frame that came, not from when it came out.
    expect(r.unmeasured).toEqual([[10_000, 17_000]])
    expect(track(steps, { from: 17_100, to: 20_000 })).toMatchObject({ why: null, unmeasured: [] })
    expect(track([['broke', 0, null], ['broke', 900, why], [0, 10]], { to: 20_000 })).toMatchObject({ rows: [], why: `Klatek gier nie ma w nagraniu. ${why}`, unmeasured: [[0, 20_000]] })
    // The first second, before anything measures, is no gap anybody has to hear of.
    expect(track(steps, { to: 9000 })).toMatchObject({ why: null, unmeasured: [] })
  })
  it('what was lost has its time and is told of in the same way', () => {
    const steps = [[0, 10], ...steady(0, 10_000), ['lost', 4000, 6000]]
    expect(track(steps, { to: 10_000 })).toMatchObject({ lost: [[4000, 6000]], why: 'Części klatek gier brakuje w nagraniu. Część danych o klatkach przepadła po drodze.' })
    expect(track(steps, { from: 7000, to: 10_000 })).toMatchObject({ lost: [], why: null })
  })
})

describe.skipIf(!able)('the agent and the service', () => {
  interface Stalled {
    now: number
    started: number
    said: [boolean, string | null][]
    report: { rows: number[][]; why: string | null; until: number; unmeasured: [number, number][] }
  }
  it('a computer that stood still for longer than the service waits goes on being measured', () => {
    const r = ask<Stalled>({ of: 'stall', ms: 3000 })
    expect(r.started).toBe(2)
    expect(r.said.at(-1)![0]).toBe(true)
    expect(r.said.map((x) => x[1]).join()).not.toContain('nie ma w nagraniu')
    expect(r.report.why).toContain('Części klatek gier brakuje w nagraniu.')
    expect(r.report.rows.at(-1)![0]).toBeGreaterThan(r.now - 200)
    expect(r.report.until).toBeCloseTo(r.now, 0)
    expect(r.report.unmeasured).toHaveLength(1)
    expect(r.report.unmeasured[0]![1] - r.report.unmeasured[0]![0]).toBeGreaterThan(2500)
  })
})
