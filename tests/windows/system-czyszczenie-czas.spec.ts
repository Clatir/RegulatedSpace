/**
 * How long the work on many small things takes, with the real helper: counting, moving, the list and the way back
 * (docs/kontrakty.md 6). Windows CI only.
 */
import { createHash, randomBytes } from 'node:crypto'
import { appendFileSync, closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { Agent, exe, PROGRAMS, REAL, ROOT, run, stopService, type Line } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

/** As many as the window asks for at once when the parts go quickly (src/main/quarantine). */
const PART = 200
const HERE = 'C:\\Windows\\Temp\\rs-czas'
let agent: Agent
test.beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  mkdirSync(PROGRAMS, { recursive: true })
  cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  const r = run(exe('helper', 'rs-setup'), ['install'])
  if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  agent = Agent.open('helper')
})
test.afterAll(async () => {
  rmSync(HERE, { recursive: true, force: true })
  await agent?.close()
  await stopService(REAL)
  run(exe('helper', 'rs-setup'), ['remove'])
})

const say = (text: string): void => {
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`)
}
async function timed(cmd: string, args: Record<string, unknown> = {}): Promise<{ ms: number; r: Line }> {
  const from = performance.now()
  const r = await agent.ask(cmd, args, 5 * 60_000)
  return { ms: performance.now() - from, r }
}
async function good(cmd: string, args: Record<string, unknown> = {}): Promise<{ ms: number; r: Line }> {
  const done = await timed(cmd, args)
  expect(done.r, JSON.stringify(done.r).slice(0, 500)).toMatchObject({ ok: true })
  return done
}
const service = (cmd: string, args: Record<string, unknown> = {}): Promise<{ ms: number; r: Line }> => good('svc', { call: { ...args, cmd } })
const middle = (all: number[]): number => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]!
const shown = (all: number[]): string => all.map((ms) => ms.toFixed(0)).join(' ')
const parts = <T>(all: T[], size: number): T[][] => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size))

interface Item {
  path: string
  record: number
  seq: number
  bytes: number
  files: number
  stamp: string
  code?: string
}

test('how long it takes: many small files are counted, moved, listed and brought back', async () => {
  test.setTimeout(20 * 60_000)
  mkdirSync(HERE, { recursive: true })
  const files = Array.from({ length: 1200 }, (_, i) => `${HERE}\\plik ${i}.tmp`)
  for (const f of files) writeFileSync(f, f)

  const one = [(await good('files.measure', { paths: [files[0]!] })).ms]
  for (let i = 1; i < 6; i++) one.push((await good('files.measure', { paths: [files[i]!] })).ms)
  say(`czas: files.measure z jednym plikiem: ${shown(one)} ms`)
  const leaving: number[] = []
  for (let i = 6; i < 10; i++) leaving.push((await good('files.measure', { paths: [files[i]!], leaving: true })).ms)
  say(`czas: to samo z pytaniem, kto tego używa: ${shown(leaving)} ms`)
  // Who uses a thing is looked for only when it is about to go: 1.1.1 did half of it for every hundred names, and with thousands of
  // temporary files the question before the cleaning took a quarter of an hour.
  expect(middle(one) * 10).toBeLessThan(middle(leaving))

  // As the window asked in 1.1.1: each file with the three names a database has beside it, a hundred paths at a time.
  const four = parts(files.slice(0, 200).flatMap((f) => ['', '-wal', '-shm', '-journal'].map((end) => f + end)), 100)
  const asked: number[] = []
  for (const paths of four) asked.push((await good('files.measure', { paths })).ms)
  say(`czas: files.measure po 100 ścieżek (25 plików i 75 nazw, których nie ma): ${shown(asked)} ms`)

  // As it asks now: each file once, and its folder once for the names that a database has beside it. The folder is no thing of
  // its own here, and only the service may list it.
  writeFileSync(`${HERE}\\dane.db-wal`, 'x')
  const around = await good('files.measure', { paths: files.slice(0, 200), beside: [files[0]!, `${HERE} nie ma\\x.tmp`, 'C:\\Windows\\System32\\x.tmp'] })
  say(`czas: files.measure 200 plików i jeden spis folderu: ${around.ms.toFixed(0)} ms`)
  expect(around.r.beside).toMatchObject([{ path: files[0], names: ['dane.db-wal'] }, { code: 'brak' }, { code: 'odmowa' }])
  rmSync(`${HERE}\\dane.db-wal`)

  const items: Item[] = []
  const counted: number[] = []
  for (const paths of parts(files, 200)) {
    const { ms, r } = await good('files.measure', { paths })
    counted.push(ms)
    items.push(...(r.items as Item[]))
  }
  expect(items.filter((i) => i.code)).toEqual([])
  say(`czas: files.measure po 200 plików: ${shown(counted)} ms`)

  const moving: number[] = []
  const ids: string[] = []
  for (const some of parts(items, PART)) {
    const { ms, r } = await service('q.put', { items: some.map(({ path, record, seq, bytes, files: n, stamp }) => ({ path, record, seq, bytes, files: n, stamp })), reason: 'x'.repeat(1000), keep: [] })
    moving.push(ms)
    const results = r.results as { id?: string; error?: string }[]
    expect(results.filter((x) => !x.id)).toEqual([])
    ids.push(...results.map((x) => x.id!))
  }
  say(`czas: q.put po ${PART} plików, ${files.length} razem: ${shown(moving)} ms`)
  expect(files.filter(existsSync)).toEqual([])

  const pages: number[] = []
  for (let got = 0, total = 1; got < total; ) {
    const { ms, r } = await service('q.list', { offset: got })
    pages.push(ms)
    got += (r.items as unknown[]).length
    total = r.total as number
  }
  say(`czas: q.list, ${files.length} rzeczy, strona po stronie: ${shown(pages)} ms`)
  // Only the first page opens every entry. The later ones and the journal did it too, so the time grew with the square of the number.
  expect(pages.length).toBeGreaterThan(3)
  // Things that came together are opened with their group, so the first page may be as quick as any; then only time nobody would wait says something.
  const most = Math.max(pages[0]! / 4, 250)
  expect(middle(pages.slice(1))).toBeLessThan(most)
  const lines: number[] = []
  for (let offset = 0; offset < 1500; offset += 500) lines.push((await service('journal.list', { offset, limit: 500 })).ms)
  say(`czas: journal.list po 500: ${shown(lines)} ms`)
  expect(middle(lines)).toBeLessThan(most)

  const back: number[] = []
  for (const some of parts(ids, PART)) {
    const { ms, r } = await service('q.restore', { ids: some })
    back.push(ms)
    expect((r.results as { error?: string }[]).filter((x) => x.error)).toEqual([])
  }
  say(`czas: q.restore po ${PART}: ${shown(back)} ms`)
  for (const f of files) expect(readFileSync(f, 'utf8')).toBe(f)

  const again = (await good('files.measure', { paths: files.slice(0, 200) })).r.items as Item[]
  const put = await service('q.put', { items: again.map(({ path, record, seq, bytes, files: n, stamp }) => ({ path, record, seq, bytes, files: n, stamp })), reason: 'Test', keep: [] })
  const t = await service('q.ticket', { ids: (put.r.results as { id: string }[]).map((x) => x.id) })
  const from = performance.now()
  expect(run(exe('helper', 'rs-admin'), ['purge', '--ticket', String(t.r.ticketId), '--files', String(t.r.files), '--bytes', String(t.r.bytes)]).code).toBe(0)
  say(`czas: q.ticket i trwałe usunięcie 200 plików: ${shown([t.ms, performance.now() - from])} ms`)
})

test('how long it takes: one folder with many files', async () => {
  test.setTimeout(20 * 60_000)
  const top = `${HERE}-folder`
  for (let i = 0; i < 100; i++) {
    mkdirSync(`${top}\\${i}`, { recursive: true })
    for (let k = 0; k < 200; k++) writeFileSync(`${top}\\${i}\\${k}`, 'x')
  }
  const counted: number[] = []
  for (let i = 0; i < 3; i++) counted.push((await good('files.measure', { paths: [top] })).ms)
  say(`czas: files.measure folderu z 20 000 plików: ${shown(counted)} ms`)
  const measureId = 'a'.repeat(32)
  const from = performance.now()
  const stopped = timed('files.measure', { paths: [top], measureId })
  await new Promise((done) => setTimeout(done, 20))
  const list = await service('q.list')
  await service('files.measureStop', { measureId })
  expect((await stopped).r.items).toMatchObject([{ path: top, code: 'przerwane' }])
  // Neither the list nor the word to stop waits for the end of the counting.
  say(`czas: q.list w trakcie liczenia ${list.ms.toFixed(0)} ms, przerwane po ${(performance.now() - from).toFixed(0)} ms`)
  expect((await good('files.measure', { paths: [top], measureId })).r.items).toMatchObject([{ code: 'przerwane' }])
  const [item] = (await good('files.measure', { paths: [top] })).r.items as Item[]
  const put = await service('q.put', { items: [{ path: top, record: item!.record, seq: item!.seq, bytes: item!.bytes, files: item!.files, stamp: item!.stamp }], reason: 'Test', keep: [] })
  const [moved] = put.r.results as { id?: string; error?: string }[]
  expect(moved!.error).toBeUndefined()
  const back = await service('q.restore', { ids: [moved!.id] })
  say(`czas: q.put i q.restore tego folderu: ${shown([put.ms, back.ms])} ms`)
  rmSync(top, { recursive: true })
})

const asItem = ({ path, record, seq, bytes, files, stamp }: Item): Record<string, unknown> => ({ path, record, seq, bytes, files, stamp })
/** Through the ticket and rs-admin, as after „Tak” in Windows' window. */
async function removed(ids: string[], what: string): Promise<{ ticket: number; admin: number }> {
  const t = await service('q.ticket', { ids })
  const from = performance.now()
  const r = run(exe('helper', 'rs-admin'), ['purge', '--ticket', String(t.r.ticketId), '--files', String(t.r.files), '--bytes', String(t.r.bytes)])
  const admin = performance.now() - from
  expect(r.code, r.out).toBe(0)
  say(`czas: trwałe usunięcie, ${what}: q.ticket ${t.ms.toFixed(0)} ms, rs-admin ${admin.toFixed(0)} ms`)
  return { ticket: t.ms, admin }
}

test('how long it takes: removing for good many things and one big folder', async () => {
  test.setTimeout(20 * 60_000)
  mkdirSync(HERE, { recursive: true })
  const files = Array.from({ length: 3000 }, (_, i) => `${HERE}\\duzo ${i}.tmp`)
  for (const f of files) writeFileSync(f, f)
  const items: Item[] = []
  for (const paths of parts(files, 200)) items.push(...((await good('files.measure', { paths })).r.items as Item[]))
  const ids: string[] = []
  for (const some of parts(items, PART)) ids.push(...((await service('q.put', { items: some.map(asItem), reason: 'Test', keep: [] })).r.results as { id: string }[]).map((x) => x.id))
  expect(ids.filter(Boolean)).toHaveLength(files.length)
  await removed(ids, '3000 osobnych plików')

  const top = `${HERE}-duzy`
  for (let i = 0; i < 150; i++) {
    mkdirSync(`${top}\\${i}`, { recursive: true })
    for (let k = 0; k < 200; k++) writeFileSync(`${top}\\${i}\\${k}`, 'x')
  }
  const [folder] = (await good('files.measure', { paths: [top] })).r.items as Item[]
  const [moved] = (await service('q.put', { items: [asItem(folder!)], reason: 'Test', keep: [] })).r.results as { id: string }[]
  await removed([moved!.id], 'folder z 30 000 plików')
})

test('how long it takes: a bin with thousands of things is checked by one listing of its folder', async () => {
  test.setTimeout(10 * 60_000)
  const account = (await agent.ask('app.list', { names: [] })).account as string
  const bin = `C:\\$Recycle.Bin\\${account}`
  mkdirSync(bin, { recursive: true })
  const mine = (n: string | number): string => `${bin}\\$Irsczas${n}.txt`
  const count = 20_000
  try {
    for (let i = 0; i < count; i++) writeFileSync(mine(i), 'x')
    const seenAt = Date.now() + 1000
    await new Promise((done) => setTimeout(done, 1500))
    const calm = await good('bin.check', { bins: [{ letter: 'C', seenAt }] })
    say(`czas: bin.check, ${count} rzeczy w Koszu: ${calm.ms.toFixed(0)} ms`)
    expect(calm.ms).toBeLessThan(5000)
    // The date in the listing is that of the file, also of one thrown away a moment ago.
    writeFileSync(mine('nowy'), 'x')
    expect((await timed('bin.check', { bins: [{ letter: 'C', seenAt }] })).r).toMatchObject({ ok: false, code: 'odmowa' })
  } finally {
    for (let i = 0; i < count; i++) rmSync(mine(i), { force: true })
    rmSync(mine('nowy'), { force: true })
  }
})

test('how long it takes: the digest of whole files, next to the one of Node', async () => {
  test.setTimeout(10 * 60_000)
  mkdirSync(HERE, { recursive: true })
  const block = randomBytes(64 * 1024 ** 2)
  const files = ['a', 'b'].map((n) => `${HERE}\\film ${n}.bin`)
  for (const f of files) for (let i = 0; i < 8; i++) appendFileSync(f, block)
  // Read once before, so that neither of the two waits for the disk.
  const digests = files.map((f) => sha(f))
  const from = performance.now()
  for (const f of files) sha(f)
  const node = performance.now() - from
  const mine = await good('files.digest', { runId: 'czas', paths: files, whole: true })
  say(`czas: files.digest 2 × 512 MB: ${mine.ms.toFixed(0)} ms, Node ${node.toFixed(0)} ms`)
  expect((mine.r.items as { digest: string }[]).map((i) => i.digest)).toEqual(digests)
  expect(mine.ms).toBeLessThan(3 * node)
})
function sha(file: string): string {
  const hash = createHash('sha256')
  const buffer = Buffer.alloc(1 << 20)
  const fd = openSync(file, 'r')
  for (let got = readSync(fd, buffer); got > 0; got = readSync(fd, buffer)) hash.update(buffer.subarray(0, got))
  closeSync(fd)
  return hash.digest('hex')
}

test('how long it takes: what the screens ask the agent for', async () => {
  test.setTimeout(20 * 60_000)
  for (const cmd of ['helper.status', 'volumes', 'startup.list', 'tasks.list', 'services.list', 'addons.list', 'startup.other', 'programs.list', 'system.facts', 'diagnosis.read', 'troubles.list', 'system.settings', 'sensors.read', 'usage.user', 'app.list']) {
    const times: number[] = []
    for (let i = 0; i < 3; i++) {
      times.push((await timed(cmd, cmd === 'app.list' ? { names: [] } : {})).ms)
    }
    say(`czas: ${cmd}: ${shown(times)} ms`)
  }
  say(`czas: usage.system: ${shown([(await service('usage.system')).ms, (await service('usage.system')).ms])} ms`)
})
