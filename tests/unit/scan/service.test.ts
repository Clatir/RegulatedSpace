import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ScanProgress, Settings, VolumeInfo } from '@shared/api'
import type { HelperEvent, HelperReply } from '@shared/protocol'
import { registerScan, type ScanDeps } from '../../../src/main/scan'
import { ScanEngine, type RemoteEngine } from '../../../src/main/scan/engine'
import { buildScan } from '../../helpers/rsscan'

const MB = 1024 * 1024
let dir = ''
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-skan-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const disk = (o: Partial<VolumeInfo>): VolumeInfo => ({ letter: 'C', path: 'C:\\', label: '', fs: 'NTFS', serial: '1', clusterBytes: 4096, totalBytes: 100, kind: 'internal', system: true, usedBytes: 50, freeBytes: 50, method: 'mft', drives: [0], ...o })

function setup(o: { onStart?: (emit: (e: HelperEvent) => void, args: Record<string, unknown>) => HelperReply; onCancel?: () => HelperReply; hello?: HelperReply; silentMs?: number; /** When the helper answers that its file is gone. */ release?: Promise<unknown>; /** Before the write of a result; `unsaved`: whether that write finds no room. */ save?: () => Promise<void>; unsaved?: () => boolean } = {}) {
  const events = new Set<(e: HelperEvent) => void>()
  const gone = new Set<() => void>()
  const calls: [string, Record<string, unknown> | undefined][] = []
  const progress: ScanProgress[][] = []
  const opened: string[] = []
  let settings: Settings = { updates: { enabled: true }, keep: [], recording: { shortcut: 'Ctrl+Shift+F9' }, frames: { enabled: true }, zoom: 1, programs: { months: 6, keep: {} } }
  const emit = (e: HelperEvent): void => events.forEach((cb) => cb(e))
  const file = join(dir, 'wynik.bin')
  writeFileSync(file, buildScan({ tree: { a: { b: 5 * MB } } }))
  const start = o.onStart ?? ((send) => (queueMicrotask(() => send({ type: 'scan.done', scanId: 's1', file })), { re: 1, ok: true, scanId: 's1' }))
  const answer = async (cmd: string, args?: Record<string, unknown>): Promise<HelperReply> => {
    calls.push([cmd, args])
    if (cmd === 'volumes') return { re: 1, ok: true, volumes: [disk({}), disk({ letter: 'N', path: '\\\\serwer\\dane\\', kind: 'network', method: 'walk' })], silent: [{ path: 'E:\\', detail: 'Dysk nie odpowiada albo jest zablokowany.' }] }
    if (cmd === 'scan.start' || cmd === 'walk.start') return start(emit, args!)
    if (cmd === 'scan.cancel' && o.onCancel) return o.onCancel()
    if (cmd === 'hello') return o.hello ?? { re: 1, ok: true }
    if (cmd === 'scan.release') await o.release
    return { re: 1, ok: true }
  }
  const local = new ScanEngine(join(dir, 'scans'))
  const call = async (m: string, a: unknown[]): Promise<unknown> => {
    if (m === 'save') {
      const full = o.unsaved?.()
      await o.save?.()
      if (full) return { unsaved: 'Na dysku zabrakło na niego miejsca.' }
    }
    return (local[m as 'list'] as (...x: unknown[]) => unknown).apply(local, a)
  }
  const engine = new Proxy({}, { get: (_, m) => (...a: unknown[]) => call(String(m), a) }) as RemoteEngine
  const awake = { now: 0, times: 0 }
  const deps: ScanDeps = {
    dir: join(dir, 'scans'),
    engine,
    helper: { agent: answer, service: answer, onEvent: (cb) => (events.add(cb), () => events.delete(cb)), onGone: (cb) => (gone.add(cb), () => gone.delete(cb)) },
    settings: { get: () => settings, update: async (change) => (settings = { ...settings, ...change(settings) }) },
    shell: { showItemInFolder: (p) => opened.push(`show ${p}`), openPath: async (p) => (opened.push(`open ${p}`), '') },
    progress: (p) => progress.push(p),
    programFolders: async () => ({ folders: [], whole: true }),
    awake: async (work) => {
      awake.now++
      awake.times++
      return work().finally(() => awake.now--)
    },
    log: () => undefined,
    ...(o.silentMs ? { silentMs: o.silentMs } : {})
  }
  return { scan: registerScan(deps), calls, progress, opened, emit, agentGone: () => gone.forEach((cb) => cb()), file, settings: () => settings, listeners: events, engine: local, awake }
}

describe('a scan', () => {
  it('names the disks that did not answer', async () => {
    const t = setup()
    expect(await t.scan.silent()).toEqual([])
    await t.scan.volumes()
    expect(await t.scan.silent()).toEqual([{ path: 'E:\\', detail: 'Dysk nie odpowiada albo jest zablokowany.' }])
  })
  it('runs in the service, lands in the history and gives the helper its file back', async () => {
    const t = setup()
    const r = await t.scan.start('c:\\')
    expect(r).toMatchObject({ ok: true, value: { files: 1, balance: { files: 5 * MB } } })
    expect((await t.scan.list()).map((s) => s.id)).toEqual([(r as { value: { id: string } }).value.id])
    expect(t.calls.map(([c]) => c)).toEqual(['volumes', 'scan.start', 'scan.release'])
    expect(t.calls[1]![1]).toEqual({ letter: 'C' })
    expect(t.progress.at(-1)).toEqual([])
    expect(t.listeners.size).toBe(0)
  })

  it('takes events that come before the answer', async () => {
    let file = ''
    const t = setup({ onStart: (emit) => (emit({ type: 'scan.done', scanId: 's1', file }), { re: 1, ok: true, scanId: 's1' }) })
    file = t.file
    expect((await t.scan.start('C:\\')).ok).toBe(true)
  })

  it('walks a network folder with the user’s own rights and leaves no file behind', async () => {
    const t = setup({
      onStart: (emit, args) => {
        writeFileSync(String(args.out), buildScan({ tree: { x: MB }, header: { volume: { kind: 'network', path: '\\\\serwer\\dane\\' } } }))
        queueMicrotask(() => emit({ type: 'scan.done', scanId: 'w', file: args.out }))
        return { re: 1, ok: true, scanId: 'w' }
      }
    })
    expect((await t.scan.start('\\\\serwer\\dane\\')).ok).toBe(true)
    expect(t.calls.map(([c]) => c)).toEqual(['volumes', 'walk.start'])
    expect(readdirSync(join(dir, 'scans')).filter((f) => f.endsWith('.rss'))).toEqual([])
  })

  it('„Przerwij” counts from the first moment, also while the disks are being asked', async () => {
    const t = setup()
    const p = t.scan.start('C:\\')
    await t.scan.cancel()
    expect(await p).toMatchObject({ ok: false, code: 'przerwane' })
    expect(t.calls.map(([c]) => c)).toEqual(['volumes'])
    expect(await t.scan.list()).toEqual([])
    expect((await t.scan.start('C:\\')).ok).toBe(true)
  })

  it('a click that comes when the helper has just finished still throws the result away', async () => {
    const t = setup({ onStart: (emit) => (queueMicrotask(() => (void t.scan.cancel(), emit({ type: 'scan.done', scanId: 's1', file: t.file }))), { re: 1, ok: true, scanId: 's1' }) })
    expect(await t.scan.start('C:\\')).toMatchObject({ ok: false, code: 'przerwane' })
    expect(t.calls.at(-1)).toEqual(['scan.release', { scanId: 's1' }])
    expect(await t.scan.list()).toEqual([])
  })

  it('calls off a walk whose start was answered too late, and one still waiting for its server', async () => {
    const late = setup({ onStart: () => ({ re: 0, ok: false, code: 'blad', error: 'Program pomocniczy nie odpowiedział na czas.' }) })
    expect((await late.scan.start('\\\\serwer\\dane\\')).ok).toBe(false)
    const [, start, cancel] = late.calls
    expect(start![1]!.scanId).toMatch(/^[0-9a-f-]{36}$/)
    expect(cancel).toEqual(['walk.cancel', { scanId: start![1]!.scanId }])
  })

  it('says why there is none', async () => {
    const failed = setup({ onStart: (emit) => (queueMicrotask(() => emit({ type: 'scan.failed', scanId: 's', code: 'blad', error: 'Dysk nie odpowiada.' })), { re: 1, ok: true, scanId: 's' }) })
    expect(await failed.scan.start('C:\\')).toEqual({ ok: false, error: 'Dysk nie odpowiada.', code: 'blad' })
    const refused = setup({ onStart: () => ({ re: 1, ok: false, code: 'zajete', error: 'Trwa skan.' }) })
    expect(await refused.scan.start('C:\\')).toEqual({ ok: false, error: 'Trwa skan.', code: 'zajete' })
    expect(await refused.scan.start('X:\\')).toMatchObject({ ok: false, code: 'brak' })
    expect(await refused.scan.list()).toEqual([])
  })

  it('ends when the agent or the service disappears', async () => {
    const started = (): HelperReply => ({ re: 1, ok: true, scanId: 's' })
    const agent = setup({ onStart: started })
    const p = agent.scan.start('C:\\')
    await new Promise((r) => setTimeout(r, 10))
    agent.agentGone()
    expect(await p).toMatchObject({ ok: false })
    const service = setup({ onStart: started, silentMs: 20, hello: { re: 1, ok: false, error: 'Usługa nie działa.' } })
    expect(await service.scan.start('C:\\')).toMatchObject({ ok: false, error: 'Usługa nie działa.' })
  })

  it('is called off again when the helper did not hear it the first time', async () => {
    let send: (e: HelperEvent) => void = () => undefined
    const deaf: HelperReply[] = [{ re: 1, ok: false, code: 'blad', error: 'Usługa pomocnika nie odpowiada.' }]
    const t = setup({ onStart: (emit) => ((send = emit), { re: 1, ok: true, scanId: 's' }), onCancel: () => deaf.shift() ?? { re: 1, ok: true } })
    const p = t.scan.start('C:\\')
    await new Promise((r) => setTimeout(r, 10))
    await t.scan.cancel()
    const cancels = () => t.calls.filter(([c]) => c === 'scan.cancel').length
    expect(cancels()).toBe(1)
    await new Promise((r) => setTimeout(r, 5))
    send({ type: 'scan.progress', scanId: 's', phase: 'mft', done: 1, total: 4 })
    send({ type: 'scan.progress', scanId: 's', phase: 'mft', done: 2, total: 4 })
    await new Promise((r) => setTimeout(r, 5))
    send({ type: 'scan.progress', scanId: 's', phase: 'mft', done: 3, total: 4 })
    expect(cancels()).toBe(2)
    send({ type: 'scan.cancelled', scanId: 's' })
    expect(await p).toMatchObject({ ok: false, code: 'przerwane' })
  })
  it('removed from the history while it is written is neither ready nor failed', async () => {
    let write = (): void => undefined
    const slow = new Promise<void>((r) => (write = r))
    const t = setup({ save: () => slow })
    const p = t.scan.start('C:\\')
    await vi.waitFor(async () => expect(await t.scan.progress()).toMatchObject([{ phase: 'saving', ready: expect.any(String) }]))
    await t.scan.remove((await t.scan.progress())[0]!.ready!)
    write()
    expect(await p).toMatchObject({ ok: false, code: 'usuniety' })
    expect(await t.scan.list()).toEqual([])
  })
  it('can be cancelled, and only one runs at a time', async () => {
    let send: (e: HelperEvent) => void = () => undefined
    const t = setup({ onStart: (emit) => ((send = emit), { re: 1, ok: true, scanId: 's' }) })
    const p = t.scan.start('C:\\')
    await new Promise((r) => setTimeout(r, 10))
    expect(await t.scan.start('C:\\')).toMatchObject({ ok: false, code: 'zajete' })
    send({ type: 'scan.progress', scanId: 's', phase: 'mft', done: 1, total: 4 })
    send({ type: 'scan.progress', scanId: 'cudzy', phase: 'mft', done: 3, total: 4 })
    expect(await t.scan.progress()).toMatchObject([{ volume: 'C:\\', done: 1, total: 4 }])
    expect(t.scan.busy()).toMatchObject({ what: 'Trwa skan dysku C:.' })
    await t.scan.cancel()
    expect(t.calls.at(-1)).toEqual(['scan.cancel', { scanId: 's' }])
    send({ type: 'scan.cancelled', scanId: 's' })
    expect(await p).toMatchObject({ ok: false, code: 'przerwane' })
    expect(await t.scan.progress()).toEqual([])
    expect(t.scan.busy()).toBeNull()
  })
})

describe('a scan and the time around it', () => {
  const tick = (ms = 10): Promise<unknown> => new Promise((r) => setTimeout(r, ms))
  const never = new Promise<never>(() => undefined)

  it('a start answered too late, or never, is called off as soon as its scan is heard of', async () => {
    let lost = true
    const t = setup({ onStart: (emit) => (lost ? { re: 0, ok: false, code: 'blad', error: 'Program pomocniczy nie odpowiedział na czas.', lost: true } : (queueMicrotask(() => emit({ type: 'scan.done', scanId: 's1', file: t.file })), { re: 1, ok: true, scanId: 's1' })) })
    const done = (): string[] => t.calls.filter(([c]) => c !== 'volumes' && c !== 'scan.start').map(([c, a]) => `${c} ${String(a?.scanId)}`)
    expect(await t.scan.start('C:\\')).toMatchObject({ ok: false, error: 'Program pomocniczy nie odpowiedział na czas.' })
    expect(done()).toEqual([])
    for (const done of [1, 2]) t.emit({ type: 'scan.progress', scanId: 'pozny', phase: 'mft', done, total: 4 })
    expect(done()).toEqual(['scan.cancel pozny'])
    t.emit({ type: 'scan.cancelled', scanId: 'pozny' })
    expect(t.listeners.size).toBe(0)
    // Two of them, and one of ours that is heard of before its own answer comes.
    await t.scan.start('C:\\')
    await t.scan.start('C:\\')
    lost = false
    expect((await t.scan.start('C:\\')).ok).toBe(true)
    t.emit({ type: 'scan.done', scanId: 'drugi', file: 'x' })
    t.emit({ type: 'scan.progress', scanId: 'trzeci', phase: 'mft', done: 1, total: 4 })
    expect(done()).toEqual(['scan.cancel pozny', 'scan.release s1', 'scan.release drugi', 'scan.cancel trzeci'])
    expect(t.listeners.size).toBe(0)
  })

  it('the end does not wait until the helper removes its file', async () => {
    const t = setup({ release: never })
    expect((await t.scan.start('C:\\')).ok).toBe(true)
    expect(t.calls.at(-1)).toEqual(['scan.release', { scanId: 's1' }])
  })

  it('gives the helper its file back also when the result does not open', async () => {
    const t = setup()
    writeFileSync(t.file, 'to nie jest skan')
    expect(await t.scan.start('C:\\')).toMatchObject({ ok: false })
    expect(t.calls.at(-1)).toEqual(['scan.release', { scanId: 's1' }])
  })

  it('the result can be looked at before it lies on the disk, and the program does not end meanwhile', async () => {
    let write = (): void => undefined
    const slow = new Promise<void>((r) => (write = r))
    const t = setup({ save: () => slow })
    const p = t.scan.start('C:\\')
    await vi.waitFor(async () => expect(await t.scan.progress()).toMatchObject([{ phase: 'saving', ready: expect.any(String) }]))
    const { ready } = (await t.scan.progress())[0]!
    expect((await t.scan.list()).map((s) => s.id)).toEqual([ready])
    expect((await t.scan.overview(ready!)).balance.files).toBe(5 * MB)
    expect(t.scan.busy()).toEqual({ what: 'Zapisuje się wynik skanu dysku C:.', loss: 'Gdy zapis nie zdąży się skończyć, tego wyniku nie będzie w historii.' })
    // There is nothing left to stop: the result is here.
    await t.scan.cancel()
    expect((await t.scan.progress())[0]).toMatchObject({ phase: 'saving', ready })
    let ended = false
    const written = t.scan.written().then(() => (ended = true))
    await tick()
    expect(ended).toBe(false)
    write()
    expect(await p).toMatchObject({ ok: true, value: { id: ready } })
    await written
    expect(readdirSync(join(dir, 'scans')).sort()).toEqual([`${ready}.json`, `${ready}.rss.zst`])
  })

  it('a disk too full for both files gets the result once the helper has given its own back', async () => {
    let full = true
    const saves: boolean[] = []
    const t = setup({ release: tick(5).then(() => void (full = false)), save: async () => void saves.push(full), unsaved: () => full })
    expect(((await t.scan.start('C:\\')) as { value: { unsaved?: string } }).value.unsaved).toBeUndefined()
    expect(saves).toEqual([true, false])
  })

  it('says at once that it is being called off, whatever the helper still reports', async () => {
    const t = setup({ onStart: () => ({ re: 1, ok: true, scanId: 'w' }) })
    const p = t.scan.start('\\\\serwer\\dane\\')
    await tick()
    t.emit({ type: 'scan.progress', scanId: 'w', phase: 'walk', done: 7, total: 0 })
    expect(t.progress.at(-1)).toEqual([{ volume: '\\\\serwer\\dane\\', phase: 'walk', done: 7, total: 0 }])
    await t.scan.cancel('\\\\serwer\\dane\\')
    const stopping = [{ volume: '\\\\serwer\\dane\\', phase: 'cancelling', done: 0, total: 0 }]
    expect(t.progress.at(-1)).toEqual(stopping)
    t.emit({ type: 'scan.progress', scanId: 'w', phase: 'walk', done: 9, total: 0 })
    expect(await t.scan.progress()).toEqual(stopping)
    t.emit({ type: 'scan.cancelled', scanId: 'w' })
    expect(await p).toMatchObject({ code: 'przerwane' })
  })

  it('keeps the computer awake from its turn to the saved result, not while it waits in the queue', async () => {
    let send: (e: HelperEvent) => void = () => undefined
    let write = (): void => undefined
    const slow = new Promise<void>((r) => (write = r))
    const t = setup({ onStart: (emit) => ((send = emit), { re: 1, ok: true, scanId: 's1' }), save: () => slow })
    const p = t.scan.start('C:\\')
    // Its server is read after the disk of Windows.
    const other = t.scan.start('\\\\serwer\\dane\\')
    await vi.waitFor(async () => expect((await t.scan.progress()).map((x) => x.phase)).toEqual(['starting', 'waiting']))
    expect(t.awake).toEqual({ now: 1, times: 1 })
    await t.scan.cancel('\\\\serwer\\dane\\')
    await other
    send({ type: 'scan.done', scanId: 's1', file: t.file })
    await vi.waitFor(async () => expect((await t.scan.progress())[0]?.ready).toBeDefined())
    expect(t.awake).toEqual({ now: 1, times: 1 })
    write()
    expect((await p).ok).toBe(true)
    expect(t.awake).toEqual({ now: 0, times: 1 })
    const failed = setup({ onStart: () => ({ re: 1, ok: false, code: 'odmowa', error: 'Nie.' }) })
    await failed.scan.start('C:\\')
    expect(failed.awake).toEqual({ now: 0, times: 1 })
    const thrown = setup()
    writeFileSync(thrown.file, 'to nie jest skan')
    await thrown.scan.start('C:\\')
    expect(thrown.awake).toEqual({ now: 0, times: 1 })
  })
})

describe('scans of several disks at once', () => {
  /** The helper does what the test says; `scans` are the numbers of those it took, by the letter or the path of the disk. */
  function several(volumes: VolumeInfo[], o: { most?: number; slow?: Record<string, Promise<unknown>> } = {}) {
    /** Disks somebody else's program is scanning. */
    const taken = new Set<string>()
    const listeners = new Set<(e: HelperEvent) => void>()
    const under = new Map<string, string>()
    const calls: string[] = []
    const files = new Map<string, string>()
    /** The disk by the number of its scan. */
    const named = new Map<string, string>()
    const answer = async (cmd: string, args: Record<string, unknown> = {}): Promise<HelperReply> => {
      if (cmd === 'volumes') return { re: 1, ok: true, volumes }
      const of = String(args.letter ?? args.path ?? named.get(String(args.scanId)))
      calls.push(`${cmd} ${of}`)
      if (cmd === 'scan.start' || cmd === 'walk.start') {
        await o.slow?.[of]
        if (taken.has(of) || under.size >= (o.most ?? 9)) return { re: 1, ok: false, code: 'zajete', error: 'Skan już trwa.' }
        under.set(of, args.out ? String(args.scanId) : `skan-${of}`)
        named.set(under.get(of)!, of)
        if (args.out) files.set(of, String(args.out))
        return { re: 1, ok: true, scanId: under.get(of)! }
      }
      if (cmd === 'scan.cancel') end(of, { type: 'scan.cancelled' })
      return { re: 1, ok: true }
    }
    const end = (of: string, e: { type: 'scan.cancelled' } | { type: 'scan.done' } | { type: 'scan.failed'; code: string; error: string }): void => {
      const scanId = under.get(of)!
      under.delete(of)
      const volume = volumes.find((v) => v.letter === of || v.path === of)!
      const file = files.get(of) ?? join(dir, `${volume.letter}.bin`)
      if (e.type === 'scan.done') writeFileSync(file, buildScan({ tree: { a: MB }, header: { volume: { letter: volume.letter, path: volume.path, serial: volume.serial, kind: volume.kind } } }))
      listeners.forEach((cb) => cb({ ...e, scanId, file } as HelperEvent))
    }
    const local = new ScanEngine(join(dir, 'scans'))
    const engine = new Proxy({}, { get: (_, m) => async (...a: unknown[]) => (local[m as 'list'] as (...x: unknown[]) => unknown).apply(local, a) }) as RemoteEngine
    const scan = registerScan({
      dir: join(dir, 'scans'),
      engine,
      helper: { agent: answer, service: answer, onEvent: (cb) => (listeners.add(cb), () => listeners.delete(cb)), onGone: () => () => undefined },
      settings: { get: () => ({ updates: { enabled: true }, keep: [], programs: { months: 6, keep: {} }, recording: { shortcut: 'Ctrl+Shift+F9' }, frames: { enabled: true }, zoom: 1 }), update: async () => ({}) as Settings },
      shell: { showItemInFolder: () => undefined, openPath: async () => '' },
      progress: () => undefined,
      programFolders: async () => ({ folders: [], whole: true }),
    awake: (work) => work(),
      log: () => undefined
    })
    /** The walk has its list and asks for the moment to write it down. */
    /** A disk ends only after it was started: on a busy machine a saved result may give way to the next disk late. */
    const once = (of: string, act: () => void): void => (under.has(of) ? act() : void vi.waitFor(() => expect(under.has(of)).toBe(true), 20_000).then(act))
    const written = (of: string): void => listeners.forEach((cb) => cb({ type: 'scan.progress', scanId: under.get(of)!, phase: 'waiting', done: 0, total: 0 }))
    return { scan, calls, taken, written, done: (of: string) => once(of, () => end(of, { type: 'scan.done' })), failed: (of: string) => once(of, () => end(of, { type: 'scan.failed', code: 'blad', error: 'Dysk nie odpowiada.' })) }
  }
  const soon = (): Promise<unknown> => new Promise((r) => setTimeout(r, 15))
  const called = (t: ReturnType<typeof several>, what: string): Promise<void> => vi.waitFor(() => expect(t.calls).toContain(what), 20_000)
  const phases = async (t: ReturnType<typeof several>) => (await t.scan.progress()).map((p) => `${p.volume} ${p.phase}`)
  const C = disk({})
  const D = disk({ letter: 'D', path: 'D:\\', serial: '2', system: false, drives: [1] })
  const E = disk({ letter: 'E', path: 'E:\\', serial: '3', system: false, drives: [1] })
  const N = disk({ letter: 'N', path: 'N:\\', serial: '', system: false, kind: 'network', method: 'walk', drives: [] })

  it('separate drives are read side by side and each has its own result', async () => {
    const t = several([C, D])
    const both = [t.scan.start('C:\\'), t.scan.start('D:\\')]
    await soon()
    expect(t.calls).toEqual(['scan.start C', 'scan.start D'])
    expect(await phases(t)).toEqual(['C:\\ starting', 'D:\\ starting'])
    expect(t.scan.busy()?.what).toBe('Trwa skan dysków C: i D:.')
    t.done('C')
    t.done('D')
    expect((await Promise.all(both)).map((r) => r.ok && r.value.volume.letter)).toEqual(['C', 'D'])
    expect((await t.scan.list()).map((s) => s.volume.letter).sort()).toEqual(['C', 'D'])
    expect(await t.scan.progress()).toEqual([])
  })

  it('partitions of one drive take turns', async () => {
    const t = several([C, D, E])
    const all = ['C:\\', 'D:\\', 'E:\\'].map((v) => t.scan.start(v))
    await soon()
    expect(await phases(t)).toEqual(['C:\\ starting', 'D:\\ starting', 'E:\\ waiting'])
    t.done('C')
    await all[0]
    expect(t.calls).not.toContain('scan.start E')
    t.done('D')
    await called(t, 'scan.start E')
    t.done('E')
    expect((await Promise.all(all)).map((r) => r.ok)).toEqual([true, true, true])
  })

  it('a result waits until the disk of Windows is read, because it is written there', async () => {
    const t = several([C, D])
    const both = [t.scan.start('C:\\'), t.scan.start('D:\\')]
    await soon()
    t.done('D')
    await soon()
    expect(await phases(t)).toEqual(['C:\\ starting', 'D:\\ waiting'])
    expect(await t.scan.list()).toEqual([])
    t.done('C')
    expect((await Promise.all(both)).map((r) => r.ok)).toEqual([true, true])
  })

  it('a network disk waits for the disk of Windows, never the other way round', async () => {
    const first = several([C, N])
    const both = [first.scan.start('C:\\'), first.scan.start('N:\\')]
    await soon()
    expect(await phases(first)).toEqual(['C:\\ starting', 'N:\\ waiting'])
    first.done('C')
    await soon()
    first.done('N:\\')
    expect((await Promise.all(both)).map((r) => r.ok)).toEqual([true, true])
    const second = several([C, N])
    void second.scan.start('N:\\')
    await soon()
    void second.scan.start('C:\\')
    await soon()
    expect(second.calls).toEqual(['walk.start N:\\', 'scan.start C'])
  })

  it('a walk writes its result down only while the disk of Windows is not being read', async () => {
    const t = several([C, N])
    const n = t.scan.start('N:\\')
    await soon()
    const c = t.scan.start('C:\\')
    await soon()
    t.written('N:\\')
    await soon()
    expect(t.calls).toEqual(['walk.start N:\\', 'scan.start C'])
    t.done('C')
    expect((await c).ok).toBe(true)
    await called(t, 'walk.write N:\\')
    // Now it is the disk of Windows that waits.
    const again = t.scan.start('C:\\')
    await vi.waitFor(async () => expect(await phases(t)).toEqual(['N:\\ waiting', 'C:\\ waiting']), 20_000)
    t.done('N:\\')
    expect((await n).ok).toBe(true)
    await soon()
    t.done('C')
    expect((await again).ok).toBe(true)
  })

  it('a result thrown away while the disk of Windows is read is removed from it later', async () => {
    const t = several([C, D])
    const c = t.scan.start('C:\\')
    const d = t.scan.start('D:\\')
    await soon()
    t.done('D')
    await soon()
    await t.scan.cancel('D:\\')
    expect(await d).toMatchObject({ ok: false, code: 'przerwane' })
    expect(t.calls).not.toContain('scan.release D')
    t.done('C')
    await c
    await called(t, 'scan.release D')
  })

  it('a disk that is refused as taken never leaves the others waiting for it', async () => {
    let answer = (): void => undefined
    const t = several([C, D], { slow: { C: new Promise<void>((r) => (answer = r)) } })
    t.taken.add('C')
    const d = t.scan.start('D:\\')
    const c = t.scan.start('C:\\')
    await soon()
    t.done('D')
    await soon()
    answer()
    expect((await d).ok).toBe(true)
    expect(await c).toMatchObject({ ok: false, code: 'zajete' })
  })

  it('a disk taken by another program is said at once, however long a network disk goes on', async () => {
    const t = several([C, N])
    t.taken.add('C')
    void t.scan.start('N:\\')
    await soon()
    expect(await t.scan.start('C:\\')).toMatchObject({ ok: false, code: 'zajete' })
  })

  it('„Przerwij” ends one disk, also one that waits, and the others go on', async () => {
    const t = several([C, D, E])
    const all = ['C:\\', 'D:\\', 'E:\\'].map((v) => t.scan.start(v))
    await soon()
    await t.scan.cancel('E:\\')
    expect(await all[2]).toMatchObject({ ok: false, code: 'przerwane' })
    await t.scan.cancel('D:\\')
    expect(await all[1]).toMatchObject({ ok: false, code: 'przerwane' })
    expect(t.calls).toEqual(['scan.start C', 'scan.start D', 'scan.cancel D'])
    t.done('C')
    expect((await all[0])!.ok).toBe(true)
  })

  it('„Przerwij wszystkie” ends them all', async () => {
    const t = several([C, D, E])
    const all = ['C:\\', 'D:\\', 'E:\\'].map((v) => t.scan.start(v))
    await soon()
    await t.scan.cancel()
    expect((await Promise.all(all)).map((r) => !r.ok && r.code)).toEqual(['przerwane', 'przerwane', 'przerwane'])
    expect(await t.scan.list()).toEqual([])
  })

  it('one that fails does not stop the others', async () => {
    const t = several([C, D])
    const both = [t.scan.start('C:\\'), t.scan.start('D:\\')]
    await soon()
    t.failed('C')
    expect(await both[0]).toMatchObject({ ok: false, error: 'Dysk nie odpowiada.' })
    t.done('D')
    expect((await both[1])!.ok).toBe(true)
  })

  it('a helper that takes one at a time gets the next when the first is over', async () => {
    const t = several([C, D], { most: 1 })
    const both = [t.scan.start('C:\\'), t.scan.start('D:\\')]
    await soon()
    expect(await phases(t)).toEqual(['C:\\ starting', 'D:\\ waiting'])
    t.done('C')
    await soon()
    t.done('D')
    expect((await Promise.all(both)).map((r) => r.ok)).toEqual([true, true])
    expect(t.calls.filter((c) => c === 'scan.start D')).toHaveLength(2)
  })
})

describe('actions on a row', () => {
  /** A scan whose disk is the test folder, so that its paths are real. */
  const real = async () => {
    mkdirSync(join(dir, 'folder'))
    writeFileSync(join(dir, 'folder', 'plik.txt'), 'x')
    const t = setup()
    const file = join(dir, 'prawdziwy.bin')
    writeFileSync(file, buildScan({ tree: { folder: { 'plik.txt': 1, zniknal: 1 } }, header: { volume: { path: dir + '/' } } }))
    const s = t.engine.take('00000000-0000-4000-8000-000000000001', file)
    return { ...t, id: s.id }
  }
  // The scan joins names with `\`; on Linux only the first level is a real path.
  it('opens a folder that is there and refuses one that is not', async () => {
    const t = await real()
    expect((await t.scan.reveal(t.id, 1)).ok).toBe(true)
    expect(t.opened).toEqual([`open ${dir}/folder`])
    rmSync(join(dir, 'folder'), { recursive: true })
    writeFileSync(join(dir, 'folder'), 'teraz to plik')
    await t.scan.reveal(t.id, 1)
    expect(t.opened[1]).toBe(`show ${dir}/folder`)
    rmSync(join(dir, 'folder'))
    expect(await t.scan.reveal(t.id, 1)).toMatchObject({ ok: false, code: 'brak' })
  })

  it('marks „nie ruszać” by path and shows it at once', async () => {
    const t = await real()
    await t.scan.keep(t.id, 1, true)
    await t.scan.keep(t.id, 1, true)
    expect(t.settings().keep).toEqual([`${dir}/folder`])
    expect((await t.scan.children(t.id, 1, { sort: 'name', desc: false, offset: 0, limit: 9 })).rows.every((r) => r.keep)).toBe(true)
    expect(await t.scan.keep(t.id, 2, false)).toMatchObject({ ok: false })
    await t.scan.keep(t.id, 1, false)
    expect(t.settings().keep).toEqual([])
    expect((await t.scan.trail(t.id, 1)).at(-1)!.keep).toBe(false)
  })
})
