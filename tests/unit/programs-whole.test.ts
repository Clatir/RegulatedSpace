// @vitest-environment jsdom
/** What the person sees after an uninstall: the page (store.ts) and its window with the real main process behind them (src/main/programs). */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '@shared/api'
import type { ProgramEntry, QueueRow, UninstallResult } from '@shared/programs'
import type { HelperReply } from '@shared/protocol'
import { createPrograms } from '../../src/main/programs'
import { createHistory } from '../../src/main/programs/history'

const ok = (r: Record<string, unknown> = {}): HelperReply => ({ re: 1, ok: true, ...r })
const entry = (id: string, name = id): ProgramEntry => ({ id, name, publisher: 'Firma', version: '1', source: 'windows', installedAt: null, folder: `C:\\Programy\\${id}`, executables: [], claimedBytes: null, canUninstall: true, essential: null, builtIn: false })
interface State {
  data: { rows: { id: string }[] } | null
  queueResult: QueueRow[] | null
  finished: { program: { id: string }; result: UninstallResult } | null
  checking: { id: string } | null
  stayed: { id: string }[]
}
/** The page belongs to another project of TypeScript, so here are only the parts of it that are looked at. */
interface Page {
  loadPrograms(): void
  checkFolders(id: string, name: string): void
  stopChecking(): void
  closeResult(): void
  uninstallMany(rows: unknown[]): Promise<void>
  usePrograms: { getState(): State }
}
const page = <T>(path: string): Promise<T> => import(/* @vite-ignore */ resolve('src/renderer', path)) as Promise<T>
const browser = globalThis as unknown as { document: { body: { innerHTML: string; textContent: string }; querySelector(s: string): never }; window: { dispatchEvent(e: Event): void }; IS_REACT_ACT_ENVIRONMENT: boolean; rs: unknown }
browser.IS_REACT_ACT_ENVIRONMENT = true
const wait = (ms = 40) => act(async () => new Promise((r) => setTimeout(r, ms)))

let dir: string
let root: Root | null = null
beforeEach(() => {
  vi.resetModules()
  dir = mkdtempSync(join(tmpdir(), 'rs-kolejka-'))
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  // `keepFocus` still watches the page: it has to see it go before the document does.
  browser.document.body.innerHTML = ''
  await wait()
  rmSync(dir, { recursive: true, force: true })
})

const NAMES = ['Edytor', 'Kosmos', 'Notatnik', 'Malarz']
/**
 * Each program has one folder of data. `script`: what its uninstaller does to the list and answers. `slow`: the folders of these
 * are measured until `measured` is called.
 */
async function world(script: (program: string, there: Map<string, ProgramEntry>) => Record<string, unknown>, slow: string[] = [], more: ProgramEntry[] = []) {
  const there = new Map([...NAMES.map((id) => entry(id)), ...more].map((e) => [e.id, e]))
  for (const n of NAMES) mkdirSync(join(dir, 'dane', n), { recursive: true })
  const pending = new Map<string, () => void>()
  const asked: string[] = []
  const settings = { keep: [], programs: { months: 6, keep: {} } } as unknown as Settings
  const api = createPrograms({
    link: {
      agent: async (cmd, args = {}) => {
        if (cmd === 'programs.list') return ok({ entries: [...there.values()], gaps: [] })
        if (cmd === 'usage.user') return ok({ traces: [], coverage: [], gaps: [] })
        if (cmd === 'programs.there') return ok({ there: there.has(args.program as string) })
        if (cmd === 'files.measure') {
          const paths = args.paths as string[]
          const name = NAMES.find((n) => paths[0]!.endsWith(n))!
          asked.push(name)
          const answer = ok({ items: paths.map((path) => ({ path, dir: true, record: 7, seq: 1, bytes: 4096, files: 2 })) })
          return slow.includes(name) ? new Promise((r) => pending.set(name, () => r(answer))) : answer
        }
        if (cmd !== 'programs.uninstall') return ok({ volumes: [] })
        return ok({ launcher: false, waited: true, ...script(args.program as string, there) })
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
  browser.rs = { programs: api }
  const store = await page<Page>('features/programs/store.ts')
  const { FinishedDialog } = await page<{ FinishedDialog: () => null }>('features/programs/Dialogs.tsx')
  const { useToasts } = await page<{ useToasts: { getState(): { toasts: { text: string }[] } } }>('store/toasts.ts')
  const { useNav } = await page<{ useNav: { setState(s: { page: string }): void } }>('store/nav.ts')
  const { useApp } = await page<{ useApp: { setState(s: unknown): void } }>('store/app.ts')
  useNav.setState({ page: 'programs' })
  useApp.setState({ settings })
  browser.document.body.innerHTML = '<main></main>'
  root = createRoot(browser.document.querySelector('main'))
  await act(async () => root!.render(createElement(FinishedDialog)))
  store.loadPrograms()
  await wait()
  const now = store.usePrograms.getState
  return {
    api, there, asked, now,
    /** An id, what became of it, how many folders it left; `?` = they are still to be looked for. */
    rows: () => now().queueResult?.map((r) => `${r.id} ${r.state} ${r.result?.leftovers.length ?? 0}${r.result?.recheck ? '?' : ''}`),
    /** The window of one program. */
    single: () => now().finished && `${now().finished!.program.id} ${now().finished!.result.leftovers.length}${now().finished!.result.recheck ? '?' : ''}`,
    checking: () => now().checking?.id ?? null,
    words: () => browser.document.body.textContent,
    toasts: () => useToasts.getState().toasts.map((t) => t.text),
    queue: async (...ids: string[]) => {
      await act(async () => void store.uninstallMany(ids.map((id) => now().data!.rows.find((r) => r.id === id))))
      await wait(150)
    },
    measured: async (id: string) => {
      await act(async () => pending.get(id)!())
      await wait(100)
    },
    close: async () => {
      await act(async () => store.closeResult())
      await wait(100)
    },
    /** Back from the window of another program. */
    focus: async (ms = 150) => {
      await act(async () => browser.window.dispatchEvent(new Event('focus')))
      await wait(ms)
    },
    stop: async () => {
      await act(async () => store.stopChecking())
      await wait(100)
    },
    check: async (id: string) => {
      await act(async () => void store.checkFolders(id, id))
      await wait(100)
    }
  }
}
/** The first one is given up and goes only while the next one is being removed. */
const late = (then: (there: Map<string, ProgramEntry>) => void = () => undefined) => (p: string, there: Map<string, ProgramEntry>) => {
  if (p === 'Edytor') return { gone: false }
  there.delete('Edytor')
  then(there)
  return { gone: there.delete(p) }
}

it('zainstalowany od nowa w trakcie kolejki zostaje w wyniku zainstalowany i nie wywołuje komunikatu o błędzie', async () => {
  const t = await world(late((there) => there.set('Edytor 2', entry('Edytor 2', 'Edytor'))))
  await t.queue('Edytor', 'Kosmos')
  expect(t.rows()).toEqual(['Edytor zostal 0', 'Kosmos odinstalowany 1'])
  expect(t.toasts()).toEqual([])
  expect(t.now().stayed).toEqual([])
  expect((await t.api.queue()).map((r) => r.state)).toEqual(['zostal', 'odinstalowany'])
})

it('druga kopia, która była od początku, nie robi z odinstalowanego programu zainstalowanego od nowa', async () => {
  const t = await world(late(), [], [entry('Edytor 32', 'Edytor')])
  await t.queue('Edytor', 'Kosmos')
  expect(t.rows()).toEqual([expect.stringMatching(/^Edytor odinstalowany/), 'Kosmos odinstalowany 1'])
  expect((await t.api.queue()).map((r) => r.state)).toEqual(['odinstalowany', 'odinstalowany'])
  expect(t.toasts()).toEqual([])
})

it('wynik jest od razu, a foldery programu, który zniknął w trakcie, są do niego dopisane; „Przerwij” zostawia je do sprawdzenia', async () => {
  const t = await world(late(), ['Edytor'])
  await t.queue('Edytor', 'Kosmos')
  expect(t.api.busy()).toBeNull()
  expect(t.rows()).toEqual(['Edytor odinstalowany 0?', 'Kosmos odinstalowany 1'])
  expect(t.checking()).toBe('Edytor')
  await t.stop()
  expect(t.checking()).toBeNull()
  expect(t.rows()).toEqual(['Edytor odinstalowany 0?', 'Kosmos odinstalowany 1'])
  await t.check('Edytor')
  await t.measured('Edytor')
  expect(t.rows()).toEqual(['Edytor odinstalowany 1', 'Kosmos odinstalowany 1'])
})

describe('foldery należą do programu, a nie do okna, które jest otwarte', () => {
  it('zmierzone po końcu następnej kolejki pokazują się po zamknięciu jej wyniku', async () => {
    const t = await world(late(), ['Edytor'])
    await t.queue('Edytor', 'Kosmos')
    await t.close()
    await t.queue('Notatnik', 'Malarz')
    await t.measured('Edytor')
    expect(t.rows()).toEqual(['Notatnik odinstalowany 1', 'Malarz odinstalowany 1'])
    expect(t.words()).not.toContain('Edytor')
    await t.close()
    expect(t.single()).toBe('Edytor 1')
    expect(t.words()).toContain('Odinstalowano „Edytor”')
    await t.close()
    expect(t.now()).toMatchObject({ finished: null, queueResult: null })
  })

  it('program z drugiej kolejki, który czekał na swoją kolej, jest sprawdzony zaraz po poprzednim', async () => {
    const t = await world((p, there) => {
      if (p === 'Edytor' || p === 'Malarz') return { gone: false }
      there.delete(p === 'Kosmos' ? 'Edytor' : 'Malarz')
      return { gone: there.delete(p) }
    }, ['Edytor'])
    await t.queue('Edytor', 'Kosmos')
    await t.close()
    await t.queue('Malarz', 'Notatnik')
    expect(t.rows()).toEqual(['Malarz odinstalowany 0?', 'Notatnik odinstalowany 1'])
    expect(t.words()).toContain('Trwa sprawdzanie folderów po „Edytor”. Pozostałe poczekają, aż to się skończy.')
    await t.measured('Edytor')
    expect(t.asked).toEqual(['Kosmos', 'Edytor', 'Notatnik', 'Malarz'])
    expect(t.rows()).toEqual(['Malarz odinstalowany 1', 'Notatnik odinstalowany 1'])
    await t.close()
    expect(t.single()).toBe('Edytor 1')
  })

  it('przerwane, gdy na ekranie jest wynik innej kolejki, czekają z przyciskiem „Sprawdź foldery”', async () => {
    const t = await world(late(), ['Edytor'])
    await t.queue('Edytor', 'Kosmos')
    await t.close()
    await t.queue('Notatnik', 'Malarz')
    await t.stop()
    await t.close()
    expect(t.single()).toBe('Edytor 0?')
    expect(t.words()).toContain('Sprawdź foldery')
  })
})

describe('kilka programów, które zniknęły przed powrotem do okna', () => {
  const both = async (slow: string[]) => {
    const t = await world(() => ({ gone: false }), slow)
    await t.queue('Edytor', 'Kosmos')
    expect(t.rows()).toEqual(['Edytor zostal 0', 'Kosmos zostal 0'])
    t.there.delete('Edytor')
    t.there.delete('Kosmos')
    return t
  }

  it('zmierzony jest w wyniku od razu, choć następny mierzy się jeszcze długo', async () => {
    const t = await both(['Kosmos'])
    await t.focus()
    expect(t.rows()).toEqual(['Edytor odinstalowany 1', 'Kosmos odinstalowany 0?'])
    expect(t.checking()).toBe('Kosmos')
    await t.measured('Kosmos')
    expect(t.rows()).toEqual(['Edytor odinstalowany 1', 'Kosmos odinstalowany 1'])
    expect(t.asked).toEqual(['Edytor', 'Kosmos'])
  })

  it('drugi, który zniknął, gdy pierwszy się mierzy, jest w wyniku od razu po powrocie do okna', async () => {
    const t = await both(['Edytor'])
    t.there.set('Kosmos', entry('Kosmos'))
    await t.focus(1200)
    expect(t.rows()).toEqual(['Edytor odinstalowany 0?', 'Kosmos zostal 0'])
    t.there.delete('Kosmos')
    await t.focus()
    expect(t.rows()).toEqual(['Edytor odinstalowany 0?', 'Kosmos odinstalowany 0?'])
    await t.measured('Edytor')
    expect(t.rows()).toEqual(['Edytor odinstalowany 1', 'Kosmos odinstalowany 1'])
  })

  it('gdy już pierwszy mierzy się długo, wynik i tak mówi, że nie ma obu, a pomiar da się przerwać', async () => {
    const t = await both(['Edytor'])
    await t.focus(1800)
    expect(t.rows()).toEqual(['Edytor odinstalowany 0?', 'Kosmos odinstalowany 0?'])
    expect(t.checking()).toBe('Edytor')
    await t.stop()
    expect(t.rows()).toEqual(['Edytor odinstalowany 0?', 'Kosmos odinstalowany 1'])
  })
})
