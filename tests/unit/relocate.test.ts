/** Moving to another disk and „only in the cloud”, against a stand-in agent and quarantine. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Settings } from '@shared/api'
import type { Relocation } from '@shared/files'
import type { HelperEvent, HelperReply } from '@shared/protocol'
import type { PutItem } from '@shared/quarantine'
import { createRelocate } from '../../src/main/relocate'
import { ScanEngine } from '../../src/main/scan/engine'
import { buildScan } from '../helpers/rsscan'

const MB = 1024 * 1024
const S = '11111111-2222-3333-4444-555555555555'
let dir = ''
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'rs-move-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const later = <T extends object>(o: T) => new Proxy({}, { get: (_, m) => async (...a: unknown[]) => (o[m as keyof T] as (...x: unknown[]) => unknown).apply(o, a) }) as never

function setup(o: { end?: (id: string) => HelperEvent; start?: HelperReply; put?: () => { ok: false; code?: string; error: string } | { stayed: string } | null; keep?: string[]; problem?: Settings['problem']; measured?: HelperReply; free?: HelperReply; silent?: boolean } = {}) {
  const file = join(dir, 'x.rss')
  writeFileSync(file, buildScan({ tree: { filmy: { 'film.mp4': 5 * MB }, 'inny.iso': 3 * MB } }))
  const engine = new ScanEngine(join(dir, 'scans'))
  engine.keep(o.keep ?? [])
  engine.take(S, file)
  const calls: [string, Record<string, unknown>][] = []
  const put: { items: PutItem[]; reason: string }[] = []
  let event: (e: HelperEvent) => void = () => undefined
  let gone: () => void = () => undefined
  const done = (id: string): HelperEvent => ({ type: 'move.done', moveId: id, path: 'C:\\filmy', to: 'D:\\Archiwum\\filmy', record: 77, seq: 3, bytes: 5 * MB, files: 1, shared: false })
  const relocate = createRelocate({
    link: {
      agent: async (cmd, args = {}) => {
        calls.push([cmd, args])
        if (cmd === 'files.measure') return o.measured ?? { re: 1, ok: true, items: [{ path: 'C:\\filmy', dir: true, record: 77, seq: 3, bytes: 5 * MB, files: 1, stamp: 's1' }] }
        if (cmd === 'cloud.free') return o.free ?? { re: 1, ok: true, freed: 3, already: 1, skipped: 0, bytes: MB, reasons: [] }
        if (cmd === 'move.cancel') {
          event({ type: 'move.cancelled', moveId: args.moveId as string })
          return { re: 1, ok: true }
        }
        if (o.start) return o.start
        // The first event may come before the answer is read.
        event({ type: 'move.progress', moveId: 'm1', phase: 'copy', done: MB, total: 10 * MB })
        if (!o.silent) setTimeout(() => event((o.end ?? done)('m1')))
        return { re: 1, ok: true, moveId: 'm1' }
      },
      onEvent: (cb) => {
        event = cb
        return () => undefined
      },
      onGone: (cb) => {
        gone = cb
        return () => undefined
      }
    },
    engine: later(engine),
    settings: () => ({ keep: o.keep ?? [], problem: o.problem ?? null }) as Settings,
    put: async (items, reason) => {
      put.push({ items, reason })
      const r = o.put?.()
      if (r && 'ok' in r) return r
      return { ok: true, value: items.map((i) => (r ? { path: i.path, code: 'odmowa', error: r.stayed } : { path: i.path, id: 'q1' })) }
    },
    pick: async () => 'D:\\Archiwum',
    awake: (work) => work(),
    pause: async () => undefined,
    log: () => undefined
  })
  const seen: (Relocation | null)[] = []
  relocate.onProgress((p) => seen.push(p))
  return { relocate, engine, calls, put, seen, gone: () => gone(), node: (path: string) => engine.places([path])[0]!.node }
}
const FILMY = 'C:\\filmy'

describe('przenoszenie na inny dysk', () => {
  it('kopiuje pod własną nazwą, a oryginał oddaje kwarantannie z numerem z kopiowania', async () => {
    const t = setup()
    await t.relocate.pickFolder()
    const r = await t.relocate.move(S, t.node(FILMY), 'D:\\Archiwum')
    expect(r).toEqual({ ok: true, value: { path: FILMY, to: 'D:\\Archiwum\\filmy', bytes: 5 * MB, files: 1, shared: false, stayed: null } })
    expect(t.calls.map((c) => c[0])).toEqual(['files.measure', 'move.start'])
    expect(t.calls[1]).toEqual(['move.start', { path: FILMY, to: 'D:\\Archiwum\\filmy' }])
    expect(t.put).toEqual([{ items: [{ path: FILMY, record: 77, seq: 3, bytes: 5 * MB, files: 1, stamp: 's1' }], reason: 'Przeniesione na inny dysk: D:\\Archiwum\\filmy' }])
    expect(t.seen).toContainEqual({ name: 'filmy', phase: 'copy', done: MB, total: 10 * MB })
    expect(t.seen.at(-1)).toBeNull()
    expect(t.relocate.busy()).toBeNull()
  })
  it('folder docelowy to tylko taki, który ktoś wybrał w oknie Windowsa', async () => {
    const t = setup()
    expect(await t.relocate.move(S, t.node(FILMY), 'D:\\Archiwum')).toMatchObject({ ok: false, code: 'argument' })
    expect(t.calls).toEqual([])
  })
  it('korzeń dysku nie daje podwójnego ukośnika', async () => {
    const t = setup()
    t.relocate.trust('D:\\')
    await t.relocate.move(S, t.node(FILMY), 'D:\\')
    expect(t.calls[1]![1]).toEqual({ path: FILMY, to: 'D:\\filmy' })
  })
  it('„nie ruszać” i nieznana lista „nie ruszać” zatrzymują, zanim cokolwiek się skopiuje', async () => {
    const t = setup({ keep: ['C:\\filmy\\film.mp4'] })
    t.relocate.trust('D:\\')
    expect(await t.relocate.move(S, t.node(FILMY), 'D:\\')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nie ruszać') })
    const lost = setup({ problem: 'unreadable' })
    lost.relocate.trust('D:\\')
    expect(await lost.relocate.move(S, lost.node(FILMY), 'D:\\')).toMatchObject({ ok: false, code: 'odmowa' })
    expect([...t.calls, ...lost.calls]).toEqual([])
  })
  it('gdy kwarantanna odmawia, mówi, że są teraz dwie kopie', async () => {
    const t = setup({ put: () => ({ stayed: 'Plik jest otwarty w innym programie.' }) })
    t.relocate.trust('D:\\')
    expect(await t.relocate.move(S, t.node(FILMY), 'D:\\')).toMatchObject({ ok: true, value: { stayed: 'Plik jest otwarty w innym programie.' } })
  })
  it('bez znacznika sprzed kopiowania nie zaczyna: zmiana w trakcie przeszłaby niezauważona', async () => {
    for (const measured of [
      { re: 1, ok: false, code: 'blad', error: 'Usługa nie odpowiada.' },
      { re: 1, ok: true, items: [{ path: FILMY, code: 'odmowa', error: 'To folder programu.' }] },
      { re: 1, ok: true, items: [{ path: FILMY, record: 77, seq: 3, bytes: 1, files: 1 }] }
    ] as HelperReply[]) {
      const t = setup({ measured })
      t.relocate.trust('D:\\')
      expect(await t.relocate.move(S, t.node(FILMY), 'D:\\')).toMatchObject({ ok: false })
      expect(t.calls.map((c) => c[0])).toEqual(['files.measure'])
    }
  })
  it('czeka na kwarantannę zajętą czymś innym', async () => {
    let tries = 0
    const t = setup({ put: () => (++tries < 3 ? { ok: false, code: 'zajete', error: 'Trwa już inna operacja.' } : null) })
    t.relocate.trust('D:\\')
    expect(await t.relocate.move(S, t.node(FILMY), 'D:\\')).toMatchObject({ ok: true, value: { stayed: null } })
    expect(tries).toBe(3)
  })
  it('odmowa i nieudane kopiowanie nie dotykają oryginału', async () => {
    const no = setup({ start: { re: 1, ok: false, code: 'odmowa', error: 'To ten sam dysk.' } })
    no.relocate.trust('D:\\')
    expect(await no.relocate.move(S, no.node(FILMY), 'D:\\')).toEqual({ ok: false, code: 'odmowa', error: 'To ten sam dysk.' })
    const bad = setup({ end: (moveId) => ({ type: 'move.failed', moveId, code: 'zmienione', error: 'Plik zmienił się w trakcie.' }) })
    bad.relocate.trust('D:\\')
    expect(await bad.relocate.move(S, bad.node(FILMY), 'D:\\')).toEqual({ ok: false, code: 'zmienione', error: 'Plik zmienił się w trakcie.' })
    expect([...no.put, ...bad.put]).toEqual([])
  })
  it('„Przerwij” i koniec pomocnika kończą czekanie, a drugie przenoszenie czeka na swoją kolej', async () => {
    const t = setup({ silent: true })
    t.relocate.trust('D:\\')
    const first = t.relocate.move(S, t.node(FILMY), 'D:\\')
    await new Promise((r) => setTimeout(r, 5))
    expect(t.relocate.busy()).toMatchObject({ what: 'Trwa przenoszenie „filmy” na inny dysk.' })
    expect(await t.relocate.move(S, t.node('C:\\inny.iso'), 'D:\\')).toMatchObject({ ok: false, code: 'zajete' })
    await t.relocate.stop()
    expect(await first).toMatchObject({ ok: false, code: 'przerwane' })
    const second = t.relocate.move(S, t.node(FILMY), 'D:\\')
    await new Promise((r) => setTimeout(r, 5))
    t.gone()
    expect(await second).toMatchObject({ ok: false, error: expect.stringContaining('Oryginał jest na swoim miejscu') })
    expect(t.put).toEqual([])
  })
})

describe('tylko w chmurze', () => {
  it('pyta agenta o ścieżkę ze skanu i oddaje jego liczby', async () => {
    const t = setup()
    expect(await t.relocate.free(S, t.node(FILMY))).toEqual({ ok: true, value: { freed: 3, already: 1, skipped: 0, bytes: MB, reasons: [] } })
    expect(t.calls).toEqual([['cloud.free', { path: FILMY }]])
  })
  it('„nie ruszać” zatrzymuje także to', async () => {
    const t = setup({ keep: [FILMY] })
    expect(await t.relocate.free(S, t.node(FILMY))).toMatchObject({ ok: false, code: 'odmowa' })
    expect(t.calls).toEqual([])
  })
})
