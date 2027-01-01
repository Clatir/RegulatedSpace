// @vitest-environment jsdom
/** The end of a queue as the person sees it: the page (store.ts) with the real main process behind it (src/main/programs). */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Settings } from '@shared/api'
import type { ProgramEntry, QueueRow } from '@shared/programs'
import type { HelperReply } from '@shared/protocol'
import { createPrograms } from '../../src/main/programs'
import { createHistory } from '../../src/main/programs/history'

const ok = (r: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: true, ...r })
const entry = (id: string, name = id): ProgramEntry => ({ id, name, publisher: 'Firma', version: '1', source: 'windows', installedAt: null, folder: `C:\\Programy\\${id}`, executables: [], claimedBytes: null, canUninstall: true, essential: null, builtIn: false })
/** The page belongs to another project of TypeScript, so here are only the parts of it that are looked at. */
interface Page {
  loadPrograms(): void
  checkFolders(id: string, name: string): Promise<unknown>
  usePrograms: { getState(): { queueResult: QueueRow[] | null; checking: unknown; stayed: unknown[] } }
}
const page = <T>(path: string): Promise<T> => import(/* @vite-ignore */ resolve('src/renderer', path)) as Promise<T>
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms))

let dir: string
beforeEach(() => {
  vi.resetModules()
  dir = mkdtempSync(join(tmpdir(), 'rs-kolejka-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const items = (paths: string[]) => paths.map((path) => ({ path, dir: true, record: 7, seq: 1, bytes: 4096, files: 2 }))

/** „Edytor” goes from the list only while the uninstaller of „Kosmos” works; `then` = what comes with that. */
async function queue(there: Map<string, ProgramEntry>, then: () => void, measure: (paths: string[]) => HelperReply | Promise<HelperReply> = (paths) => ok({ items: items(paths) })) {
  mkdirSync(join(dir, 'dane', 'Edytor'), { recursive: true })
  const settings = { programs: { months: 6, keep: {} } } as unknown as Settings
  const api = createPrograms({
    link: {
      agent: async (cmd, args = {}) => {
        if (cmd === 'programs.list') return ok({ entries: [...there.values()], gaps: [] })
        if (cmd === 'usage.user') return ok({ traces: [], coverage: [], gaps: [] })
        if (cmd === 'programs.there') return ok({ there: there.has(args.program as string) })
        if (cmd === 'files.measure') return measure(args.paths as string[])
        if (cmd !== 'programs.uninstall') return ok({ volumes: [] })
        if (args.program === 'Edytor') return ok({ gone: false, launcher: false, waited: true })
        there.delete('Edytor')
        then()
        return ok({ gone: there.delete('Kosmos'), launcher: false, waited: true })
      },
      service: async () => ok({ traces: [], coverage: [], gaps: [] }),
      onEvent: () => () => undefined
    },
    engine: { places: async (paths) => paths.map(() => null) },
    history: createHistory({ file: join(dir, 'usage.json'), log: () => undefined }),
    settings: { get: () => settings, update: async () => settings },
    dataFolders: [{ path: join(dir, 'dane'), whose: 'konto' }],
    profile: null,
    removed: async () => undefined,
    ended: () => undefined,
    now: Date.now,
    log: () => undefined
  })
  Object.assign(globalThis, { rs: { programs: api } })
  const { loadPrograms, checkFolders, usePrograms } = await page<Page>('features/programs/store.ts')
  const { useToasts } = await page<{ useToasts: { getState(): { toasts: unknown[] } } }>('store/toasts.ts')
  const { useNav } = await page<{ useNav: { setState(s: { page: string }): void } }>('store/nav.ts')
  useNav.setState({ page: 'programs' })
  loadPrograms()
  await wait()
  const r = await Promise.race([api.uninstallMany(['Edytor', 'Kosmos']), wait(500).then(() => null)])
  await wait(100)
  const shown = () => usePrograms.getState().queueResult?.map((x) => ({ id: x.id, state: x.state, folders: x.result?.leftovers.length ?? 0 }))
  return { api, checkFolders, ended: r !== null, shown, programs: usePrograms, toasts: () => useToasts.getState().toasts }
}
const two = () => new Map(['Edytor', 'Kosmos'].map((id) => [id, entry(id)]))

it('zainstalowany od nowa w trakcie kolejki zostaje w wyniku zainstalowany i nie wywołuje komunikatu o błędzie', async () => {
  const there = two()
  const t = await queue(there, () => there.set('Edytor 2', entry('Edytor 2', 'Edytor')))
  expect(t.shown()).toEqual([{ id: 'Edytor', state: 'zostal', folders: 0 }, { id: 'Kosmos', state: 'odinstalowany', folders: 0 }])
  expect(t.toasts()).toEqual([])
  expect(t.programs.getState().stayed).toEqual([])
  expect((await t.api.queue()).map((r) => r.state)).toEqual(['zostal', 'odinstalowany'])
})

it('druga kopia, która była od początku, nie robi z odinstalowanego programu zainstalowanego od nowa', async () => {
  const there = two().set('Edytor 32', entry('Edytor 32', 'Edytor'))
  const t = await queue(there, () => undefined)
  expect(t.shown()).toMatchObject([{ id: 'Edytor', state: 'odinstalowany' }, { id: 'Kosmos', state: 'odinstalowany' }])
  expect((await t.api.queue()).map((r) => r.state)).toEqual(['odinstalowany', 'odinstalowany'])
  expect(t.toasts()).toEqual([])
})

it('wynik jest od razu, a foldery programu, który zniknął w trakcie, są do niego dopisane; „Przerwij” zostawia je do sprawdzenia', async () => {
  let measured!: () => void
  const t = await queue(two(), () => undefined, (paths) => new Promise((r) => (measured = () => r(ok({ items: items(paths) })))))
  expect(t.ended).toBe(true)
  expect(t.api.busy()).toBeNull()
  expect(t.shown()).toEqual([{ id: 'Edytor', state: 'odinstalowany', folders: 0 }, { id: 'Kosmos', state: 'odinstalowany', folders: 0 }])
  expect(t.programs.getState().checking).toMatchObject({ id: 'Edytor' })
  await t.api.stopWaiting('Edytor')
  await wait()
  expect(t.programs.getState()).toMatchObject({ checking: null, queueResult: [{ id: 'Edytor', result: { recheck: true } }, { id: 'Kosmos' }] })
  const again = t.checkFolders('Edytor', 'Edytor')
  await wait()
  measured()
  await again
  expect(t.shown()![0]).toEqual({ id: 'Edytor', state: 'odinstalowany', folders: 1 })
})
