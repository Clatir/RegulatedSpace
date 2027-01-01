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
  data: { rows: { id: string; name: string }[] } | null
  queue: QueueRow[]
  uninstalling: { id: string } | null
  queueResult: QueueRow[] | null
  lastQueue: QueueRow[] | null
  finished: { program: { id: string }; result: UninstallResult } | null
  checking: { id: string } | null
  waiting: { id: string }[]
  stayed: { id: string }[]
}
/** The page belongs to another project of TypeScript, so here are only the parts of it that are looked at. */
interface Page {
  loadPrograms(): void
  reloadPrograms(): Promise<void>
  uninstall(row: unknown): Promise<void>
  showLastQueue(): void
  forgetLeftovers(paths: string[]): void
  checkFolders(id: string, name: string): void
  stopChecking(): void
  closeResult(): void
  uninstallMany(rows: unknown[]): Promise<void>
  usePrograms: { getState(): State; setState(s: Partial<State>): void; subscribe(f: () => void): () => void }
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
const RUNS = Number(process.env.RS_RUNS ?? 60)
type Answer = Record<string, unknown>
/**
 * Each program has one folder of data. `script`: what its uninstaller does to the list and answers. `slow`: the folders of these
 * are measured until `measured` is called.
 */
async function world(script: (program: string, there: Map<string, ProgramEntry>) => Answer | Promise<Answer>, slow: string[] = [], more: ProgramEntry[] = []) {
  const there = new Map([...NAMES.map((id) => entry(id)), ...more].map((e) => [e.id, e]))
  for (const n of NAMES) mkdirSync(join(dir, 'dane', n), { recursive: true })
  const pending = new Map<string, () => void>()
  /** The measurement that is given up does not wait for anybody. */
  const measures = new Map<unknown, string>()
  const asked: string[] = []
  /** `dead`: there is no helper to send a command to. `hidden`: the list does not show these, although they are there. */
  const state = { dead: false, listFails: false, hidden: new Set<string>(), calls: 0 }
  const settings = { keep: [], programs: { months: 6, keep: {} } } as unknown as Settings
  const api = createPrograms({
    link: {
      agent: async (cmd, args = {}) => {
        state.calls++
        if (state.dead) return { re: 0, ok: false, code: 'blad', error: 'Program pomocniczy rs-agent.exe nie działa.', lost: true, sent: false }
        if (cmd === 'programs.list') return state.listFails ? { re: 1, ok: false, code: 'blad', error: 'Lista się nie czyta.' } : ok({ entries: [...there.values()].filter((e) => !state.hidden.has(e.id)), gaps: [] })
        if (cmd === 'usage.user') return ok({ traces: [], coverage: [], gaps: [] })
        if (cmd === 'programs.there') return ok({ there: there.has(args.program as string) })
        if (cmd === 'files.measure') {
          const paths = args.paths as string[]
          const name = /[^\\/]+$/.exec(paths[0]!)![0]
          asked.push(name)
          const answer = ok({ items: paths.map((path) => ({ path, dir: true, record: 7, seq: 1, bytes: 4096, files: 2 })) })
          if (!slow.includes(name)) return answer
          measures.set(args.measureId, name)
          return new Promise((r) => pending.set(name, () => (pending.delete(name), r(answer))))
        }
        if (cmd !== 'programs.uninstall') return ok({ volumes: [] })
        return ok({ launcher: false, waited: true, ...(await script(args.program as string, there)) })
      },
      service: async (cmd, args = {}) => {
        if (cmd === 'files.measureStop') pending.delete(measures.get(args.measureId)!)
        return ok({ traces: [], coverage: [], gaps: [] })
      },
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
  /** What the page waits for. */
  let waits = 0
  const counted = (k: keyof typeof api) => (...args: never[]) => {
    const r: unknown = (api[k] as (...a: never[]) => unknown)(...args)
    if (r instanceof Promise) {
      waits++
      void r.catch(() => undefined).finally(() => waits--)
    }
    return r
  }
  browser.rs = { programs: new Proxy(api, { get: (_all, k) => counted(k as keyof typeof api) }) }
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
  const now = store.usePrograms.getState
  store.loadPrograms()
  // A busy computer takes longer over the first list than any time chosen here.
  await act(async () => vi.waitFor(() => expect(now().data).not.toBeNull(), { timeout: 4000, interval: 5 }))
  const row = (id: string) => now().data!.rows.find((r) => r.id === id)
  /** On a busy computer longer than `ms`: until the page waits only for what is being measured, or for an uninstaller that is not to end. */
  const does = async (what: () => unknown, ms = 100) => {
    await act(async () => void what())
    await wait(ms)
    const end = Date.now() + 1000
    await act(async () => {
      for (let still = 0; still < 3 && Date.now() < end; still = waits === pending.size ? still + 1 : 0) await new Promise((r) => setImmediate(r))
    })
  }
  /** Done with no regard to the clock: until the page waits only for what is being measured. */
  const settles = async (what: () => unknown) => {
    await act(async () => {
      void what()
      for (let still = 0; still < 3; still = waits === pending.size ? still + 1 : 0) await new Promise((r) => setImmediate(r))
    })
  }
  return {
    api, store, there, asked, now, state, pending, row, does, settles,
    /** An id, what became of it, how many folders it left; `?` = they are still to be looked for. */
    rows: () => now().queueResult?.map((r) => `${r.id} ${r.state} ${r.result?.leftovers.length ?? 0}${r.result?.recheck ? '?' : ''}`),
    /** The window of one program. */
    single: () => now().finished && `${now().finished!.program.id} ${now().finished!.result.leftovers.length}${now().finished!.result.recheck ? '?' : ''}`,
    checking: () => now().checking?.id ?? null,
    words: () => browser.document.body.textContent,
    toasts: () => useToasts.getState().toasts.map((t) => t.text),
    queue: (...ids: string[]) => does(() => store.uninstallMany(ids.map(row)), 150),
    alone: (id: string) => does(() => store.uninstall(row(id)), 150),
    measured: (id: string) => does(pending.get(id)!),
    close: () => does(store.closeResult),
    last: () => does(store.showLastQueue),
    /** Back from the window of another program. */
    focus: (ms = 150) => does(() => browser.window.dispatchEvent(new Event('focus')), ms),
    stop: () => does(store.stopChecking),
    check: (id: string) => does(() => store.checkFolders(id, id))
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

describe('odinstalowany osobno', () => {
  /** „Notatnik” works until `end` is called; the others go at once. */
  const working = async (first: (p: string, there: Map<string, ProgramEntry>) => Answer = (p, there) => ({ gone: there.delete(p) }), slow: string[] = []) => {
    let end!: () => void
    const t = await world((p, there) => (p === 'Notatnik' ? new Promise((r) => (end = () => r({ gone: there.delete(p) }))) : first(p, there)), slow)
    return { ...t, end: () => t.does(end, 150) }
  }

  it('w trakcie którego otwarto ostatni wynik, pokazuje swoje foldery po jego zamknięciu', async () => {
    const t = await working()
    await t.queue('Edytor', 'Kosmos')
    await t.close()
    await t.alone('Notatnik')
    await t.last()
    await t.end()
    expect(t.rows()).toEqual(['Edytor odinstalowany 1', 'Kosmos odinstalowany 1'])
    expect(t.single()).toBeNull()
    await t.close()
    expect(t.single()).toBe('Notatnik 1')
    await t.close()
    expect(t.single()).toBeNull()
  })

  it('a został w kolejce: jej ostatni wynik mówi już, że go nie ma, także po odświeżeniu okna', async () => {
    let tries = 0
    const t = await world((p, there) => (p === 'Edytor' && !tries++ ? { gone: false } : { gone: there.delete(p) }))
    await t.queue('Edytor', 'Kosmos')
    expect(t.rows()).toEqual(['Edytor zostal 0', 'Kosmos odinstalowany 1'])
    await t.close()
    await t.alone('Edytor')
    expect(t.single()).toBe('Edytor 1')
    await t.close()
    await t.last()
    expect(t.rows()).toEqual(['Edytor odinstalowany 1', 'Kosmos odinstalowany 1'])
    expect((await t.api.queue()).map((r) => r.state)).toEqual(['odinstalowany', 'odinstalowany'])
  })

  it('zniknął chwilę po deinstalatorze: otwarte okno mówi to od razu i ma „Przerwij”, a dziura w liście to cofa', async () => {
    const t = await world(() => ({ gone: false }), ['Edytor'])
    await t.alone('Edytor')
    expect(t.words()).toContain('„Edytor” nadal jest zainstalowany')
    t.state.hidden.add('Edytor')
    await t.does(t.store.reloadPrograms)
    expect(t.words()).toContain('„Edytor” nadal jest zainstalowany')
    t.state.hidden.clear()
    t.there.delete('Edytor')
    await t.does(t.store.reloadPrograms)
    expect(t.single()).toBe('Edytor 0?')
    expect(t.words()).toContain('Odinstalowano „Edytor”')
    expect(t.words()).toContain('Przerwij')
    await t.measured('Edytor')
    expect(t.single()).toBe('Edytor 1')
  })

  it('foldery zabrane w ostatnim wyniku nie wracają w oknie, które czekało na swoją kolej', async () => {
    const t = await working((p, there) => late()(p, there), ['Edytor'])
    await t.queue('Edytor', 'Kosmos')
    await t.close()
    await t.alone('Notatnik')
    await t.measured('Edytor')
    await t.last()
    await t.does(() => t.store.forgetLeftovers(t.now().queueResult!.flatMap((r) => r.result!.leftovers.map((l) => l.path))))
    await t.close()
    await t.end()
    expect(t.single()).toBe('Notatnik 1')
    await t.close()
    expect(t.single()).toBeNull()
  })
})

it('bez odpowiedzi o programie, którego nie ma na liście, pyta o niego znowu: dziura w liście się cofa, a foldery nie giną', async () => {
  const t = await world(() => ({ gone: false }))
  const { leftovers } = t.api
  await t.queue('Edytor', 'Kosmos')
  // „Edytor” is missing only on the list, „Kosmos” is really gone, and then the helper stops.
  t.state.hidden.add('Edytor')
  t.there.delete('Kosmos')
  t.api.leftovers = async () => ({ ok: false, error: 'Program pomocniczy nie działa.' })
  await t.does(t.store.reloadPrograms)
  expect(t.rows()).toEqual(['Edytor odinstalowany 0?', 'Kosmos odinstalowany 0?'])
  expect(t.toasts()).toHaveLength(2)
  await t.focus()
  await t.does(t.store.reloadPrograms)
  expect(t.toasts()).toHaveLength(2)
  t.api.leftovers = leftovers
  await t.focus()
  expect(t.rows()).toEqual(['Edytor zostal 0', 'Kosmos odinstalowany 1'])
  expect(t.now().stayed.map((p) => p.id)).toEqual(['Edytor'])
})

it('pominięty w drugiej kolejce jest dalej sprawdzany, bo nic się z nim nie stało', async () => {
  const t = await world((p) => ({ gone: false, waited: p !== 'Kosmos' }))
  await t.alone('Notatnik')
  await t.close()
  await t.queue('Kosmos', 'Notatnik')
  expect(t.rows()).toEqual(['Kosmos zostal 0', 'Notatnik pominiety 0'])
  t.there.delete('Notatnik')
  await t.focus()
  expect(t.rows()).toEqual(['Kosmos zostal 0', 'Notatnik odinstalowany 1'])
})

it('bez pomocnika deinstalator się nie otwiera, a wynik mówi, że z programami nic się nie stało', async () => {
  const t = await world((p, there) => ((t.state.dead = true), { gone: there.delete(p) }))
  await t.queue('Edytor', 'Kosmos', 'Malarz')
  const untouched = 'Program pomocniczy rs-agent.exe nie działa. Deinstalator się nie otworzył, więc z tym programem nic się nie stało.'
  expect(t.now().queueResult!.slice(1)).toMatchObject([{ state: 'blad', error: untouched }, { state: 'pominiety', error: 'Program pomocniczy nie działał, więc kolejka się zatrzymała. Z tym programem nic się nie stało.' }])
  await t.close()
  await t.alone('Kosmos')
  expect(t.toasts().at(-1)).toBe(`Nie udało się odinstalować „Kosmos”. ${untouched}`)
  expect(t.now()).toMatchObject({ waiting: [], stayed: [], finished: null })
})

/** The same numbers for the same seed. */
const numbers = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)

it('w żadnej kolejności zdarzeń foldery nie giną, a ostatni wynik zgadza się z tym, co jest na komputerze', async () => {
  let random = numbers(0)
  const one = <T>(all: T[]): T => all[Math.floor(random() * all.length)]!
  const late = new Set<string>()
  const ours = new Set<string>()
  const slow: string[] = []
  const t = await world((p, there) => {
    ours.add(p)
    const x = random()
    if (x < 0.4) return { gone: there.delete(p) }
    if (x < 0.9) late.add(p)
    // The helper is lost while the uninstaller works.
    if (x > 0.85 && x < 0.95) return { ok: false, code: 'blad', error: 'Program pomocniczy przestał działać.', lost: true }
    return { gone: false, waited: x >= 0.5 }
  }, slow)
  let queues = 0
  /** Seen in a window with its folders, or with the button that looks for them. */
  const seen = new Set<string>()
  t.store.usePrograms.subscribe(() => {
    const { queueResult, finished } = t.now()
    for (const { id, result } of queueResult ?? (finished ? [{ id: finished.program.id, result: finished.result }] : [])) if (result?.gone && (result.leftovers.length || result.recheck)) seen.add(id)
  })
  const back = () => browser.window.dispatchEvent(new Event('focus'))
  for (let run = 1; run <= RUNS; run++) {
    random = numbers(run * 7919)
    for (let k = 0; k < 5; k++) random()
    // Programs of their own, so that nothing is known of them from the run before.
    const names = NAMES.map((n) => `${n} ${String.fromCharCode(97 + Math.floor(run / 26), 97 + (run % 26))}`)
    for (const all of [late, ours, seen, t.there]) all.clear()
    slow.splice(0, slow.length, ...names.filter(() => random() < 0.5))
    rmSync(join(dir, 'dane'), { recursive: true, force: true })
    for (const n of names) {
      t.there.set(n, entry(n))
      mkdirSync(join(dir, 'dane', n), { recursive: true })
    }
    t.store.usePrograms.setState({ waiting: [], stayed: [], lastQueue: null })
    await t.settles(t.store.reloadPrograms)
    const log: string[] = []
    const step = (name: string, what: () => unknown) => (log.push(name), t.settles(what))
    for (let k = 0; k < 24; k++) {
      const s = t.now()
      const open = s.queueResult !== null || s.finished !== null
      if (late.size && random() < 0.35) {
        const p = one([...late])
        late.delete(p)
        t.there.delete(p)
        log.push(`znika ${p}`)
      }
      if (random() < 0.1) log.push(`pomocnika nie ma: ${(t.state.dead = !t.state.dead)}`)
      if (random() < 0.1) log.push(`lista się nie czyta: ${(t.state.listFails = !t.state.listFails)}`)
      // Not one that the queue is to look up yet.
      const p = one(names)
      if (random() < 0.1 && !s.queue.some((r) => r.id === p)) {
        if (!t.state.hidden.delete(p)) t.state.hidden.add(p)
        log.push(`dziura w liście ${p}: ${t.state.hidden.has(p)}`)
      }
      const free = s.data!.rows.map((r) => r.id).filter((id) => t.there.has(id) && !t.state.hidden.has(id))
      const x = random()
      if (x < 0.2) await step('powrót', back)
      else if (x < 0.35 && open) await step('zamknij', t.store.closeResult)
      else if (x < 0.5 && t.pending.size) {
        const p = one([...t.pending.keys()])
        await step(`zmierzony ${p}`, t.pending.get(p)!)
      } else if (x < 0.56 && s.checking) await step(`przerwij ${s.checking.id}`, t.store.stopChecking)
      else if (x < 0.62) await step('odczyt', t.store.reloadPrograms)
      else if (x < 0.68 && s.lastQueue && !open) await step('ostatni wynik', t.store.showLastQueue)
      else if (x < 0.74 && open && !s.checking) {
        const p = (s.queueResult ?? [{ id: s.finished!.program.id, result: s.finished!.result }]).find((r) => r.result?.recheck)
        if (p) await step(`sprawdź ${p.id}`, () => t.store.checkFolders(p.id, p.id))
      } else if (x < 0.88 && !open && !s.uninstalling) {
        const some = free.filter(() => random() < 0.6)
        if (some.length > 1) {
          await step(`kolejka ${some.join(', ')}`, () => t.store.uninstallMany(some.map(t.row)))
          expect(t.now().queue.length + (t.now().queueResult?.length ?? 0), log.join(' > ')).toBe(some.length)
          queues++
        }
      } else if (!open && !s.uninstalling && free.length) {
        const p = one(free)
        await step(`osobno ${p}`, () => t.store.uninstall(t.row(p)))
      }
    }
    // The end: all that was to go is gone, all is measured, and the person comes back and closes every window.
    Object.assign(t.state, { dead: false, listFails: false })
    t.state.hidden.clear()
    for (const p of late) t.there.delete(p)
    const followed = () => [...t.now().waiting, ...t.now().stayed].map((p) => p.id)
    const quiet = () => !t.pending.size && !t.now().checking && !t.now().uninstalling && !t.now().finished && !t.now().queueResult && followed().every((id) => t.there.has(id))
    for (let k = 0, still = 0; k < 60 && still < 3; k++) {
      await t.settles(back)
      for (const measured of [...t.pending.values()]) await t.settles(measured)
      await t.settles(t.store.closeResult)
      still = quiet() ? still + 1 : 0
    }
    const { calls } = t.state
    await t.settles(() => undefined)
    const states = (rows: QueueRow[] | null) => rows?.map((r) => `${r.id}: ${r.state === 'odinstalowany' ? 'nie ma' : 'jest'}`)
    const what = `przebieg ${run}: ${log.join(' > ')}`
    expect(quiet() && t.state.calls === calls, `koniec, ${what}`).toBe(true)
    expect([...ours].filter((p) => !t.there.has(p) && !seen.has(p)), `niepokazane, ${what}`).toEqual([])
    const { lastQueue } = t.now()
    expect(states(lastQueue), what).toEqual(lastQueue?.map((r) => `${r.id}: ${t.there.has(r.id) ? 'jest' : 'nie ma'}`))
    if (lastQueue) expect(states(await t.api.queue()), `proces główny, ${what}`).toEqual(states(lastQueue))
  }
  // Or it has looked at nothing.
  expect(queues).toBeGreaterThan(RUNS / 2)
}, 60_000)
