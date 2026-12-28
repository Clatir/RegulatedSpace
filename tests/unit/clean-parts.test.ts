/** The main process of cleaning: the numbers of the button, the programs that are open and the tools of Windows (D32–D36). */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CATALOG } from '@shared/catalog'
import type { CleanRow, RunningApp } from '@shared/clean'
import type { HelperReply } from '@shared/protocol'
import type { PutResult } from '@shared/quarantine'
import { createClean } from '../../src/main/clean'
import { ScanEngine } from '../../src/main/scan/engine'
import { buildScan } from '../helpers/rsscan'

const MB = 1024 * 1024
const S = '11111111-2222-3333-4444-555555555555'
const NOW = Date.now()
const OLD = Math.floor(NOW / 1000) - 40 * 86_400
let dir = ''
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'rs-clean-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const ok = (o: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: true, ...o })
const no = (code: HelperReply['code'], error: string): HelperReply => ({ re: 1, ok: false, code, error })
const HOME = 'C:\\Users\\Test'
const places = { USERPROFILE: HOME, LOCALAPPDATA: `${HOME}\\AppData\\Local`, APPDATA: `${HOME}\\AppData\\Roaming`, PROGRAMDATA: 'C:\\ProgramData', WINDIR: 'C:\\Windows' }

function setup(o: { scanned?: boolean; apps?: () => RunningApp[] | null; put?: (path: string) => PutResult | null; consent?: () => HelperReply; ticket?: HelperReply } = {}) {
  const engine = new ScanEngine(join(dir, 'scans'))
  const file = (mb: number) => ({ alloc: mb * MB, mtime: OLD })
  const save = (extra: Record<string, ReturnType<typeof file>> = {}): void => {
    writeFileSync(
      join(dir, 'x.rss'),
      buildScan({ tree: { Users: { Test: { AppData: { Local: { Temp: { a: file(3), b: file(2), ...extra }, Google: { Chrome: { 'User Data': { Default: { Cache: { Cache_Data: { x: file(7) } } } } } } } } } }, Windows: { WinSxS: { y: file(50) } } } })
    )
    engine.take(S, join(dir, 'x.rss'))
  }
  if (o.scanned !== false) save()
  const calls: string[] = []
  const clean = createClean({
    link: {
      agent: async (cmd, args) => {
        calls.push(cmd)
        if (cmd !== 'app.list') return ok()
        const apps = o.apps ? o.apps() : []
        return apps ? ok({ apps: apps.filter((a) => (args!.names as string[]).includes(a.name)) }) : no('blad', 'Agent nie działa.')
      },
      service: async (cmd, args) => (calls.push(`${cmd} ${String(args?.what)}`), o.ticket ?? ok({ ticketId: 't', summary: 'Sprzątanie składników Windowsa' })),
      consent: async (_id, summary) => (calls.push(`zgoda: ${summary}`), o.consent?.() ?? ok({ freed: 9 * MB }))
    },
    engine: { clean: async (...a: Parameters<ScanEngine['clean']>) => engine.clean(...a) } as never,
    put: async (reason, scanId, nodes) => {
      calls.push(reason)
      return { ok: true, value: engine.items(scanId, nodes).map((i) => o.put?.(i.path) ?? { path: i.path, id: `q${i.node}` }) }
    },
    places,
    now: () => NOW,
    log: () => undefined
  })
  const rows = async (): Promise<CleanRow[]> => {
    const r = await clean.list()
    if (!r.ok) throw new Error(r.error)
    return r.value.rows
  }
  const seen = async (...ids: string[]) => (await rows()).filter((r) => ids.includes(r.category.id)).map((r) => ({ id: r.category.id, files: r.files, bytes: r.bytes ?? 0 }))
  return { clean, calls, rows, seen, save }
}
const chrome = CATALOG.find((c) => c.places.some((p) => /Chrome.*Cache/.test(p)))!
const app = (o: Partial<RunningApp> = {}): RunningApp => ({ pid: 100, name: 'chrome', title: 'Strona', guarded: false, ...o })

describe('cleaning', () => {
  it('shows the numbers of the scan, and no number where only Windows knows it', async () => {
    const rows = await setup().rows()
    expect(rows).toHaveLength(CATALOG.length)
    expect(rows.find((r) => r.category.id === 'temp')).toMatchObject({ bytes: 5 * MB, files: 2, places: 2, why: null, running: [] })
    expect(rows.find((r) => r.category.id === chrome.id)).toMatchObject({ bytes: 7 * MB })
    expect(rows.find((r) => r.category.how === 'component-cleanup')).toMatchObject({ bytes: null, why: expect.stringContaining('dopiero po sprzątaniu') })
  })
  it('says „nie wiadomo” before the first scan', async () => {
    const t = setup({ scanned: false })
    expect((await t.rows()).every((r) => r.bytes === null && r.why === 'Potrzebny jest skan dysku.')).toBe(true)
    expect(await t.clean.list()).toMatchObject({ ok: true, value: { scannedAt: null } })
  })
  it('moves the chosen categories and nothing else', async () => {
    const t = setup()
    const r = await t.clean.run(await t.seen('temp'))
    expect(r).toEqual({ ok: true, value: [{ id: 'temp', moved: { files: 2, bytes: 5 * MB }, refused: [], skipped: null, freed: null }] })
    expect(t.calls.filter((c) => c.startsWith('Czyszczenie'))).toEqual(['Czyszczenie: Pliki tymczasowe'])
  })
  it('moves nothing at all when one number is no longer what the button said', async () => {
    const t = setup()
    const seen = await t.seen('temp', chrome.id)
    seen[1]!.bytes++
    expect(await t.clean.run(seen)).toMatchObject({ ok: false, code: 'zmienione' })
    expect(t.calls.filter((c) => c.startsWith('Czyszczenie'))).toEqual([])
    expect(await t.clean.run([{ id: 'nie-ma', files: 0, bytes: 0 }])).toMatchObject({ ok: false, code: 'argument' })
  })
  it('leaves the files of an open program alone, also when it was opened after the list', async () => {
    let apps: RunningApp[] | null = []
    const t = setup({ apps: () => apps })
    const seen = await t.seen('temp', chrome.id)
    apps = [app(), app({ pid: 101 })]
    const r = await t.clean.run(seen)
    expect(r).toMatchObject({ ok: true, value: expect.arrayContaining([expect.objectContaining({ id: chrome.id, moved: { files: 0, bytes: 0 }, skipped: 'Pominięte, bo otwarty jest program: chrome.' }), expect.objectContaining({ id: 'temp', skipped: null })]) })
    expect((await t.rows()).find((x) => x.category.id === chrome.id)!.running).toHaveLength(2)
    // Not knowing is not „closed”.
    apps = null
    expect((await t.rows()).find((x) => x.category.id === chrome.id)!.running).toBeNull()
    expect(await t.clean.run(await t.seen(chrome.id))).toMatchObject({ ok: true, value: [{ skipped: expect.stringContaining('nie udało się sprawdzić') }] })
  })
  it('tells what stayed and counts only what went', async () => {
    const t = setup({ put: (path) => (path.endsWith('\\a') ? { path, code: 'uzywane', error: 'Otwarty w innym programie.' } : null) })
    expect(await t.clean.run(await t.seen('temp'))).toMatchObject({ ok: true, value: [{ moved: { files: 1, bytes: 2 * MB }, refused: [{ code: 'uzywane' }] }] })
  })
  it('gives the store of components to Windows, last, after its consent', async () => {
    const store = CATALOG.find((c) => c.how === 'component-cleanup')!
    const t = setup()
    const seen = await t.seen(store.id, 'temp')
    expect(await t.clean.run([...seen].reverse())).toMatchObject({ ok: true, value: [{ id: 'temp' }, { id: store.id, freed: 9 * MB, skipped: null }] })
    expect(t.calls.slice(-2)).toEqual(['clean.ticket component-cleanup', 'zgoda: Sprzątanie składników Windowsa'])
    const refused = setup({ consent: () => no('zgoda', 'Okno zgody zostało odrzucone.') })
    expect(await refused.clean.run(await refused.seen(store.id))).toMatchObject({ ok: true, value: [{ freed: null, skipped: 'Okno zgody zostało odrzucone.' }] })
    const silent = setup({ consent: () => ok() })
    expect(await silent.clean.run(await silent.seen(store.id))).toMatchObject({ ok: true, value: [{ freed: null, skipped: null }] })
  })
})
