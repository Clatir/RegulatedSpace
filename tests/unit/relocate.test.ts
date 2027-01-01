/** Moving to another disk and „only in the cloud”, against a stand-in agent and quarantine. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Settings } from '@shared/api'
import { isMovingCopy, MOVING_LENGTH, type Relocation } from '@shared/files'
import type { HelperEvent, HelperReply } from '@shared/protocol'
import type { PutItem, PutResult, QuarantineItem } from '@shared/quarantine'
import { createRelocate } from '../../src/main/relocate'
import { ScanEngine } from '../../src/main/scan/engine'
import { buildScan, type TestDir } from '../helpers/rsscan'

const MB = 1024 * 1024
const S = '11111111-2222-3333-4444-555555555555'
let dir = ''
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'rs-move-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const later = <T extends object>(o: T) => new Proxy({}, { get: (_, m) => async (...a: unknown[]) => (o[m as keyof T] as (...x: unknown[]) => unknown).apply(o, a) }) as never

function setup(o: { end?: (id: string) => HelperEvent; start?: HelperReply; put?: () => { ok: false; code?: string; error: string } | Omit<PutResult, 'path'> | null | Promise<Omit<PutResult, 'path'>>; stopPut?: () => void; bin?: Partial<QuarantineItem>[] | null; gaps?: string[]; programs?: string[]; blind?: boolean; left?: HelperReply; network?: boolean; tree?: TestDir; serverLinks?: 'unknown'; exfat?: boolean; netGaps?: string[]; keep?: string[]; problem?: Settings['problem']; measured?: HelperReply; volumes?: HelperReply; free?: HelperReply; silent?: boolean; results?: PutResult[] } = {}) {
  const file = join(dir, 'x.rss')
  writeFileSync(file, buildScan({ tree: o.tree ?? { filmy: { 'film.mp4': 5 * MB }, 'inny.iso': 3 * MB }, ...(o.network && { header: { ...(o.serverLinks && { serverLinks: o.serverLinks }), volume: { kind: 'network', letter: 'Z', path: 'Z:\\', fs: 'ext4' } } }) }))
  const engine = new ScanEngine(join(dir, 'scans'))
  engine.keep(o.keep ?? [])
  engine.take(S, file)
  if (o.exfat) {
    const items = engine.items.bind(engine)
    engine.items = (id, nodes) => items(id, nodes).map((i) => ({ ...i, record: 0, seq: 0 }))
  }
  const calls: [string, Record<string, unknown>, number?][] = []
  /** What the scan knows of a path; the service says the same as long as nobody touched it. */
  const seenBy = (path: string) => {
    const at = engine.places([path])[0]
    const i = at ? engine.items(S, [at.node])[0]! : { record: 900, seq: 1, bytes: MB, files: 2 }
    return { path, record: i.record, seq: i.seq, bytes: i.bytes, files: i.files }
  }
  const put: { items: PutItem[]; reason: string }[] = []
  let event: (e: HelperEvent) => void = () => undefined
  let gone: () => void = () => undefined
  const done = (id: string): HelperEvent => ({ type: 'move.done', moveId: id, path: o.network ? 'Z:\\filmy' : 'C:\\filmy', to: 'D:\\Archiwum\\filmy', record: 77, seq: 3, bytes: 4 * MB, files: 1, shared: false })
  const relocate = createRelocate({
    link: {
      agent: async (cmd, args = {}, ms) => {
        calls.push([cmd, args, ms])
        if (cmd === 'files.measure') return o.measured ?? { re: 1, ok: true, items: (args.paths as string[]).map((path) => ({ ...seenBy(path), dir: true, stamp: 's1' })) }
        if (cmd === 'volumes') return o.volumes ?? { re: 1, ok: true, volumes: [{ letter: 'Z', path: 'Z:\\', kind: 'network', share: '\\\\serwer\\dane', own: false }] }
        if (cmd === 'move.check') return o.start ?? { re: 1, ok: true, notes: ['Na nowym miejscu te pliki będą mogły otworzyć także inne konta tego komputera.'] }
        if (cmd === 'move.left') return o.left ?? { re: 1, ok: true, items: [] }
        if (cmd === 'cloud.free') return o.free ?? { re: 1, ok: true, freed: 3, already: 1, skipped: 0, unpinned: 2, bytes: MB, reasons: [] }
        if (cmd === 'move.cancel') {
          event(o.end?.(args.moveId as string) ?? { type: 'move.cancelled', moveId: args.moveId as string })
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
      if (o.results) return { ok: true, value: o.results }
      const r = await o.put?.()
      if (r && 'ok' in r) return r
      return { ok: true, value: items.map((i) => ({ path: i.path, ...(r ?? { id: 'q1' }) })) }
    },
    stopPut: async () => o.stopPut?.(),
    bin: async () => (o.bin === null ? { ok: false, error: 'Usługa nie odpowiada.' } : { ok: true, value: { items: (o.bin ?? []) as QuarantineItem[], gaps: [...(o.gaps ?? []), ...(o.netGaps ?? [])], ...(o.netGaps && { netGaps: o.netGaps }) } }),
    programs: async () => ({ folders: o.programs ?? [], whole: !o.blind }),
    pick: async () => 'D:\\Archiwum',
    awake: (work) => work(),
    pause: async () => undefined,
    log: () => undefined
  })
  const seen: (Relocation | null)[] = []
  relocate.onProgress((p) => seen.push(p))
  return { relocate, engine, calls, put, seen, seenBy, gone: () => gone(), node: (path: string) => engine.places([path])[0]!.node }
}
const FILMY = 'C:\\filmy'

describe('przenoszenie na inny dysk', () => {
  it('kopiuje pod własną nazwą, a oryginał oddaje kwarantannie z numerem z kopiowania', async () => {
    const t = setup()
    await t.relocate.pickFolder()
    const r = await t.relocate.move(S, t.node(FILMY), 'D:\\Archiwum')
    // The numbers of the service, as on the button and in the quarantine; the copying counts only the data of the files.
    const { record, seq, bytes, files } = t.seenBy(FILMY)
    expect(r).toEqual({ ok: true, value: { path: FILMY, to: 'D:\\Archiwum\\filmy', bytes, files, shared: false, original: 'bin', why: null } })
    expect(bytes).not.toBe(4 * MB)
    expect(t.calls.map((c) => c[0])).toEqual(['files.measure', 'move.start'])
    // Whatever the quarantine would refuse, it refuses before the copying.
    expect(t.calls[0]![1]).toEqual({ paths: [FILMY], leaving: true })
    expect(t.calls[1]!.slice(0, 2)).toEqual(['move.start', { path: FILMY, to: 'D:\\Archiwum\\filmy' }])
    // A disk that has to wake up answers after more than the usual half a minute, and the copying goes on without the window.
    expect(t.calls[1]![2]).toBeGreaterThanOrEqual(10 * 60_000)
    expect(t.put).toEqual([{ items: [{ path: FILMY, record, seq, bytes, files, stamp: 's1' }], reason: 'Przeniesione na inny dysk: D:\\Archiwum\\filmy' }])
    expect(t.seen).toContainEqual({ name: 'filmy', phase: 'copy', done: MB, total: 10 * MB })
    expect(t.seen.at(-1)).toBeNull()
    expect(t.relocate.busy()).toBeNull()
  })
  it('plik dopisany w trakcie i skopiowany od nowa: kwarantanna dostaje liczby po zmianie, ale tylko tej samej rzeczy', async () => {
    const { record, seq, bytes, files } = setup().seenBy(FILMY)
    const later = { path: FILMY, dir: true, record, seq, bytes: bytes + 4096, files, stamp: 's2' }
    for (const [fresh, stamp] of [[later, 's2'], [{ ...later, record: record + 1 }, 's1'], [{ ...later, stamp: undefined }, 's1'], [undefined, 's1']] as const) {
      const t = setup({ end: (id) => ({ type: 'move.done', moveId: id, path: FILMY, to: 'D:\\Archiwum\\filmy', record, seq, bytes: 1, files: 1, shared: false, ...(fresh && { fresh }) }) })
      await t.relocate.pickFolder()
      const r = await t.relocate.move(S, t.node(FILMY), 'D:\\Archiwum')
      const size = stamp === 's2' ? bytes + 4096 : bytes
      expect(t.put[0]!.items).toEqual([{ path: FILMY, record, seq, bytes: size, files, stamp }])
      expect(r).toMatchObject({ ok: true, value: { original: 'bin', bytes: size } })
    }
  })
  it('z dysku sieciowego idzie tak samo: oryginał z pieczęcią sprzed kopiowania, z numerami równymi zero', async () => {
    const t = setup({ network: true })
    t.relocate.trust('D:\\Archiwum')
    const { bytes, files } = t.seenBy('Z:\\filmy')
    expect(await t.relocate.move(S, t.node('Z:\\filmy'), 'D:\\Archiwum')).toMatchObject({ ok: true, value: { original: 'bin' } })
    expect(t.put[0]!.items).toEqual([{ path: 'Z:\\filmy', record: 0, seq: 0, bytes, files, stamp: 's1' }])
  })
  it('na dysku sieciowym numery nic nie mówią, więc inny rozmiar albo inna liczba plików to już nie to samo', async () => {
    for (const other of [{ bytes: MB }, { files: 9 }]) {
      const t = setup({ network: true, measured: { re: 1, ok: true, items: [{ path: 'Z:\\filmy', record: 0, seq: 0, bytes: 5 * MB, files: 1, stamp: 's1', ...other }] } })
      t.relocate.trust('D:\\Archiwum')
      expect(await t.relocate.move(S, t.node('Z:\\filmy'), 'D:\\Archiwum'), JSON.stringify(other)).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringContaining('Zeskanuj') })
      expect(t.calls.map((c) => c[0])).toEqual(['files.measure'])
    }
  })
  it('z udziału tego komputera nie idzie to, co na zwykłym dysku ma „nie ruszać”, i nic się nie kopiuje', async () => {
    const own = (own: boolean): HelperReply => ({ re: 1, ok: true, volumes: [{ letter: 'Z', path: 'Z:\\', kind: 'network', share: '\\\\komputer\\dane', own }] })
    for (const volumes of [own(true), { re: 1, ok: false, error: 'Brak odpowiedzi.' } as HelperReply]) {
      const t = setup({ network: true, keep: ['C:\\Dane\\filmy'], volumes })
      t.relocate.trust('D:\\Archiwum')
      expect(await t.relocate.move(S, t.node('Z:\\filmy'), 'D:\\Archiwum')).toEqual({ ok: false, code: 'odmowa', error: 'To może być to samo miejsce, które oznaczono „nie ruszać”: C:\\Dane\\filmy.' })
      expect(await t.relocate.free(S, t.node('Z:\\filmy'))).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('C:\\Dane\\filmy') })
      expect(t.calls.map((c) => c[0])).toEqual(['volumes', 'volumes'])
    }
    const other = setup({ network: true, keep: ['C:\\Dane\\filmy'], volumes: own(false) })
    other.relocate.trust('D:\\Archiwum')
    expect(await other.relocate.move(S, other.node('Z:\\filmy'), 'D:\\Archiwum')).toMatchObject({ ok: true })
  })
  it('„nie ruszać” pod literą udziału tego komputera chroni to samo miejsce na zwykłym dysku', async () => {
    const marked = async (own: boolean | null, path = 'Z:\\filmy') => {
      const t = setup({ keep: [path], volumes: { re: 1, ok: true, volumes: [{ letter: 'Z', path: 'Z:\\', kind: 'network', share: '\\\\komputer\\dane', own }] } })
      t.relocate.trust('D:\\Archiwum')
      return { moved: await t.relocate.move(S, t.node(FILMY), 'D:\\Archiwum'), freed: await t.relocate.free(S, t.node(FILMY)) }
    }
    const no = { ok: false, code: 'odmowa', error: 'To może być to samo miejsce, które oznaczono „nie ruszać”: Z:\\filmy.' }
    expect(await marked(true)).toEqual({ moved: no, freed: no })
    expect(await marked(false)).toMatchObject({ moved: { ok: true }, freed: { ok: true } })
    expect(await marked(true, 'Z:\\muzyka')).toMatchObject({ moved: { ok: true }, freed: { ok: true } })
  })
  it('lista dysków, która nie przyszła, zatrzymuje tylko to, co może być oznaczonym miejscem', async () => {
    const moved = async (keep: string) => {
      const t = setup({ keep: [keep], volumes: { re: 1, ok: false, error: 'Brak odpowiedzi.' } })
      t.relocate.trust('D:\\Archiwum')
      return t.relocate.move(S, t.node(FILMY), 'D:\\Archiwum')
    }
    expect(await moved('Z:\\muzyka')).toMatchObject({ ok: true })
    expect(await moved('Z:\\filmy')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('Z:\\filmy') })
  })
  it('gdy Windows podaje folder udziału, liczy się miejsce, a nie podobna nazwa', async () => {
    const moved = async (ownFolder: string) => {
      const t = setup({ network: true, keep: ['C:\\Dane\\filmy'], volumes: { re: 1, ok: true, volumes: [{ letter: 'Z', path: 'Z:\\', kind: 'network', share: '\\\\komputer\\dane', own: true, ownFolder }] } })
      t.relocate.trust('D:\\Archiwum')
      return t.relocate.move(S, t.node('Z:\\filmy'), 'D:\\Archiwum')
    }
    expect(await moved('C:\\Dane')).toMatchObject({ ok: false, code: 'odmowa' })
    expect(await moved('E:\\Dane')).toMatchObject({ ok: true })
  })
  it('folder, w którym leży kwarantanna udziału, zostaje na miejscu', async () => {
    const t = setup({ tree: { filmy: { 'film.mp4': 5 * MB, '$RegulatedSpace.Quarantine.siec': { '{1}': { item: MB } } } } })
    t.relocate.trust('D:\\Archiwum')
    expect(await t.relocate.move(S, t.node(FILMY), 'D:\\Archiwum')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('W środku leży kwarantanna tego programu.') })
    expect(t.calls).toEqual([])
  })
  it('o rzeczy bez numerów z dysku tego komputera (exFAT) mówią braki tego komputera, nie sieci', async () => {
    const zero: HelperReply = { re: 1, ok: true, items: [{ path: 'C:\\filmy', record: 0, seq: 0, bytes: 5 * MB, files: 1, stamp: 's1' }] }
    const original = async (o: Parameters<typeof setup>[0]) => {
      const t = setup({ exfat: true, measured: zero, results: [], ...o })
      t.relocate.trust('D:\\Archiwum')
      const r = await t.relocate.move(S, t.node(FILMY), 'D:\\Archiwum')
      return r.ok ? r.value.original : r.error
    }
    expect(await original({ gaps: ['Dysk E: nie odpowiada.'] })).toBe('unknown')
    expect(await original({ netGaps: ['Dysk Z: nie odpowiada.'] })).toBe('place')
  })
  it('cichy dysk sieciowy nie odbiera pewności co do rzeczy z dysku tego komputera, i odwrotnie', async () => {
    const failed = { results: [] }
    const original = async (o: Parameters<typeof setup>[0], path: string) => {
      const t = setup({ ...failed, ...o })
      t.relocate.trust('D:\\Archiwum')
      const r = await t.relocate.move(S, t.node(path), 'D:\\Archiwum')
      return r.ok && r.value.original
    }
    const lost = ['Dysk sieciowy Z: nie odpowiada.']
    expect(await original({ netGaps: lost }, FILMY)).toBe('place')
    expect(await original({ gaps: lost }, FILMY)).toBe('unknown')
    expect(await original({ network: true, netGaps: lost }, 'Z:\\filmy')).toBe('unknown')
    expect(await original({ network: true, gaps: ['Dysk D: nie odpowiada.'] }, 'Z:\\filmy')).toBe('place')
  })
  it('powód mieści się w tysiącu znaków, także przy bardzo długiej ścieżce', async () => {
    const long = `D:\\${`${'📁'.repeat(50)}\\`.repeat(12)}filmy`
    const t = setup({ end: (moveId) => ({ type: 'move.done', moveId, path: FILMY, to: long, record: 77, seq: 3, bytes: MB, files: 1, shared: false }) })
    t.relocate.trust('D:\\')
    expect(await t.relocate.move(S, t.node(FILMY), 'D:\\')).toMatchObject({ ok: true, value: { to: long, original: 'bin' } })
    const { reason } = t.put[0]!
    expect(reason.length).toBeLessThanOrEqual(1000)
    expect(reason).toMatch(/^Przeniesione na inny dysk: D:\\.*….*\\filmy$/u)
    // No half of a letter at the cut.
    expect(() => encodeURIComponent(reason)).not.toThrow()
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
  const moved = async (o: Parameters<typeof setup>[0]): Promise<unknown> => {
    const t = setup(o)
    t.relocate.trust('D:\\')
    return t.relocate.move(S, t.node(FILMY), 'D:\\')
  }
  it('gdy kwarantanna odmawia, oryginał jest na swoim miejscu', async () => {
    expect(await moved({ put: () => ({ code: 'odmowa', error: 'Plik jest otwarty w innym programie.' }) })).toMatchObject({ ok: true, value: { original: 'place', why: 'Plik jest otwarty w innym programie.' } })
    expect(await moved({ put: () => ({ code: 'uzywane', error: 'Inny program ma to otwarte.', detail: 'Edytor' }) })).toMatchObject({ ok: true, value: { original: 'place', why: 'Inny program ma to otwarte. Trzyma to program: Edytor.' } })
  })
  it('gdy kwarantanna nie znajduje oryginału, nie wiadomo, gdzie jest: „są teraz dwie” byłoby zmyślone', async () => {
    expect(await moved({ put: () => ({ code: 'brak', error: 'Nie ma takiego pliku ani folderu.' }) })).toMatchObject({ ok: true, value: { original: 'unknown', why: 'Nie ma takiego pliku ani folderu.' } })
  })
  it('gdy kwarantanna sama nie wie, czy go wzięła, to nie jest „na swoim miejscu”', async () => {
    const why = 'Usługa pomocnika przerwała połączenie. Nie wiadomo, czy ta rzecz jest już w kwarantannie, czy nadal na swoim miejscu.'
    expect(await moved({ put: () => ({ code: 'nie-wiadomo', error: why }) })).toMatchObject({ ok: true, value: { original: 'unknown', why } })
  })
  it('odpowiedź bez wyniku to nie „w kwarantannie”: pyta ją, co w niej leży', async () => {
    const there = { path: FILMY, movedAt: Date.now() + 1000 }
    for (const results of [[], [{ path: FILMY }]]) {
      expect(await moved({ results })).toMatchObject({ value: { original: 'place', why: expect.stringContaining('nie odpowiedziała') } })
      expect(await moved({ results, bin: [there] })).toMatchObject({ value: { original: 'bin', why: null } })
      expect(await moved({ results, bin: null })).toMatchObject({ value: { original: 'unknown' } })
    }
  })
  it('oryginał zmieniony w ostatniej chwili leży w kwarantannie, a nie na swoim miejscu', async () => {
    expect(await moved({ put: () => ({ id: 'q1', code: 'zmienione', error: 'Rzecz leży w kwarantannie.' }) })).toMatchObject({ ok: true, value: { original: 'changed', why: 'Rzecz leży w kwarantannie.' } })
  })
  it('bez wyniku kwarantanny pyta ją, co w niej leży, a gdy i tego nie wie, mówi „nie wiadomo”', async () => {
    const lost = { results: [] }
    const there = { path: 'c:\\FILMY', movedAt: Date.now() + 1000 }
    expect(await moved({ ...lost, bin: [there] })).toMatchObject({ value: { original: 'bin', why: null } })
    expect(await moved({ ...lost, bin: [{ path: 'C:\\inne', movedAt: there.movedAt }] })).toMatchObject({ value: { original: 'place' } })
    // The same name went there long ago; that one is not this one.
    expect(await moved({ ...lost, bin: [{ ...there, movedAt: 1 }] })).toMatchObject({ value: { original: 'place' } })
    expect(await moved({ ...lost, bin: null })).toMatchObject({ value: { original: 'unknown' } })
    expect(await moved({ ...lost, gaps: ['Dysk C: nie dał się odczytać.'] })).toMatchObject({ value: { original: 'unknown' } })
  })
  it('gdy kwarantanna nic nie wzięła, nikt nie pyta jej drugi raz: sama już to sprawdziła', async () => {
    const error = 'Usługa pomocnika nie była gotowa na czas.'
    expect(await moved({ put: () => ({ ok: false, code: 'blad', error }), bin: null })).toMatchObject({ value: { original: 'place', why: error } })
  })
  it('„Przerwij” w czasie oddawania oryginału kończy czekanie na kwarantannę, a nie cudzą pracę', async () => {
    const stops: string[] = []
    let asked = (): void => undefined
    let answer = (): void => undefined
    const at = new Promise<void>((r) => (asked = r))
    const why = 'Nie wiadomo, czy ta rzecz jest już w kwarantannie, czy nadal na swoim miejscu.'
    const t = setup({ put: () => (asked(), new Promise((r) => (answer = () => r({ code: 'nie-wiadomo', error: why })))), stopPut: () => (stops.push('kwarantanna'), answer()) })
    t.relocate.trust('D:\\')
    const move = t.relocate.move(S, t.node(FILMY), 'D:\\')
    await at
    await t.relocate.stop()
    expect(await move).toMatchObject({ ok: true, value: { original: 'unknown', why } })
    expect([stops, t.calls.filter((c) => c[0] === 'move.cancel')]).toEqual([['kwarantanna'], []])
    // While the files are on their way, the quarantine may be at something else.
    const copying = setup({ silent: true, stopPut: () => stops.push('cudza') })
    copying.relocate.trust('D:\\')
    const first = copying.relocate.move(S, copying.node(FILMY), 'D:\\')
    await new Promise((r) => setTimeout(r, 5))
    await copying.relocate.stop()
    expect(await first).toMatchObject({ code: 'przerwane' })
    expect(stops).toEqual(['kwarantanna'])
  })
  it('inna rzecz pod tą samą nazwą niż w skanie zostaje: użytkownik jej nie widział', async () => {
    for (const other of [{ record: 4242 }, { seq: 9 }]) {
      const t = setup()
      const measured = { re: 1, ok: true, items: [{ ...t.seenBy(FILMY), stamp: 's1', ...other }] }
      const u = setup({ measured })
      u.relocate.trust('D:\\')
      expect(await u.relocate.move(S, u.node(FILMY), 'D:\\')).toMatchObject({ ok: false, code: 'zmienione', error: expect.stringContaining('Zeskanuj dysk jeszcze raz') })
      expect(u.calls.map((c) => c[0])).toEqual(['files.measure'])
      expect(u.put).toEqual([])
    }
  })
  it('folder programu albo gry z listy „Programy”, jego środek i folder nad nim zostają', async () => {
    for (const folder of ['C:\\filmy', 'c:\\Filmy\\film.mp4', 'C:\\filmy\\Gra\\bin']) {
      const t = setup({ programs: ['D:\\Gry\\Zamek', folder] })
      t.relocate.trust('D:\\')
      for (const answer of [await t.relocate.move(S, t.node(FILMY), 'D:\\'), await t.relocate.check(S, t.node(FILMY), 'D:\\')]) expect(answer, folder).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('programu albo gry') })
      expect(t.calls).toEqual([])
    }
    const inside = setup({ programs: ['C:\\filmy'] })
    inside.relocate.trust('D:\\')
    expect(await inside.relocate.move(S, inside.node('C:\\filmy\\film.mp4'), 'D:\\')).toMatchObject({ ok: false, code: 'odmowa' })
    expect(await inside.relocate.move(S, inside.node('C:\\inny.iso'), 'D:\\')).toMatchObject({ ok: true })
  })
  it('przed startem oddaje to, co trzeba wiedzieć o nowym miejscu, i niczego nie zaczyna', async () => {
    const t = setup()
    expect(await t.relocate.check(S, t.node(FILMY), 'D:\\Archiwum')).toMatchObject({ ok: false, code: 'argument' })
    t.relocate.trust('D:\\Archiwum')
    expect(await t.relocate.check(S, t.node(FILMY), 'D:\\Archiwum')).toEqual({ ok: true, value: [expect.stringContaining('inne konta')] })
    expect(t.calls.map((c) => c.slice(0, 2))).toEqual([['move.check', { path: FILMY, to: 'D:\\Archiwum\\filmy' }]])
    // The server does not say where its folders lie; of a single file there is nothing to say.
    const links = setup({ network: true, serverLinks: 'unknown' })
    links.relocate.trust('D:\\')
    expect(await links.relocate.check(S, links.node('Z:\\filmy'), 'D:\\')).toEqual({ ok: true, value: ['Nie wiadomo, czy są tu skróty serwera do innych miejsc.', expect.stringContaining('inne konta')] })
    expect(await links.relocate.check(S, links.node('Z:\\inny.iso'), 'D:\\')).toEqual({ ok: true, value: [expect.stringContaining('inne konta')] })
    // A list with a hole in it: whether this is a game, nobody knows.
    const blind = setup({ blind: true })
    blind.relocate.trust('D:\\')
    expect(await blind.relocate.check(S, blind.node(FILMY), 'D:\\')).toMatchObject({ ok: true, value: [expect.stringContaining('nie wiadomo, czy to nie część'), expect.stringContaining('inne konta')] })
    const no = setup({ start: { re: 1, ok: false, code: 'odmowa', error: 'To ten sam dysk.' } })
    no.relocate.trust('D:\\')
    expect(await no.relocate.check(S, no.node(FILMY), 'D:\\')).toEqual({ ok: false, code: 'odmowa', error: 'To ten sam dysk.' })
  })
  it('bez znacznika sprzed kopiowania nie zaczyna: zmiana w trakcie przeszłaby niezauważona', async () => {
    for (const measured of [
      { re: 1, ok: false, code: 'blad', error: 'Usługa nie odpowiada.' },
      { re: 1, ok: true, items: [{ path: FILMY, code: 'odmowa', error: 'To folder programu.' }] },
      { re: 1, ok: true, items: [{ ...setup().seenBy(FILMY) }] }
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
    expect(await t.relocate.move(S, t.node(FILMY), 'D:\\')).toMatchObject({ ok: true, value: { original: 'bin', why: null } })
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
    const lost = await second
    expect(lost).toMatchObject({ ok: false, error: expect.stringContaining('Oryginał jest na swoim miejscu') })
    // It may have ended just after the copy got its name.
    expect(lost).toMatchObject({ error: expect.stringContaining('albo jest już gotowa w folderze docelowym') })
    // Nothing removes a copy without a click.
    expect(JSON.stringify(lost)).not.toMatch(/usunie|zniknie/)
    expect(t.put).toEqual([])
  })
  it('po „Przerwij” mówi, że kopia została, gdy nie dała się usunąć', async () => {
    const left = 'Przerwano. Oryginał leży tam, gdzie leżał. Nie cała kopia dała się usunąć, została: „D:\\~RegulatedSpace x.tmp”.'
    const t = setup({ silent: true, end: (moveId) => ({ type: 'move.cancelled', moveId, error: left }) })
    t.relocate.trust('D:\\')
    const first = t.relocate.move(S, t.node(FILMY), 'D:\\')
    await new Promise((r) => setTimeout(r, 5))
    await t.relocate.stop()
    expect(await first).toEqual({ ok: false, code: 'przerwane', error: left })
  })
  it('zamykanie w trakcie oddawania do kwarantanny mówi, że gotowa kopia zostaje', async () => {
    let release = (): void => undefined
    const t = setup({ put: () => (release(), { ok: false, code: 'zajete', error: 'Trwa już inna operacja.' }) })
    t.relocate.trust('D:\\')
    const putting = new Promise<void>((r) => (release = r))
    const move = t.relocate.move(S, t.node(FILMY), 'D:\\')
    expect(t.relocate.busy()?.loss).not.toContain('gotowa')
    await putting
    expect(t.relocate.busy()?.loss).toContain('Kopia jest już gotowa i zostanie')
    await t.relocate.stop()
    expect(await move).toMatchObject({ ok: true, value: { original: 'place' } })
  })
})

describe('kopia po przerwanym przenoszeniu', () => {
  const copy = 'D:\\~RegulatedSpace 0123.tmp'
  const left = { re: 1, ok: true, items: [{ id: '0123', path: copy, from: FILMY }] }
  it('jest pokazana z rozmiarem i niczego nie usuwa', async () => {
    const t = setup({ left })
    expect(await t.relocate.left()).toEqual({ ok: true, value: [{ id: '0123', path: copy, from: FILMY, bytes: MB, files: 2 }] })
    expect(t.put).toEqual([])
    // Without the service its size is unknown, and it is still there.
    const alone = setup({ left, measured: { re: 1, ok: false, code: 'blad', error: 'Usługa nie odpowiada.' } })
    expect(await alone.relocate.left()).toEqual({ ok: true, value: [{ id: '0123', path: copy, from: FILMY, bytes: null, files: null }] })
    // Written down by a version that did not keep where the original was.
    const older = setup({ left: { re: 1, ok: true, items: [{ id: '0123', path: copy, from: null }] } })
    expect(await older.relocate.left()).toMatchObject({ ok: true, value: [{ from: null }] })
    const none = setup()
    expect(await none.relocate.left()).toEqual({ ok: true, value: [] })
    expect(none.calls.map((c) => c[0])).toEqual(['move.left'])
  })
  it('skan zna ją po nazwie, którą nadaje jej pomocnik', () => {
    const code = readFileSync(new URL('../../helper/src/Files/MoveJournal.cs', import.meta.url), 'utf8')
    const [, start, end] = /const string Start = "([^"]+)", End = "([^"]+)";/.exec(code)!
    const name = `${start}${'0a'.repeat(16)}${end}`
    expect([isMovingCopy(name), name.length]).toEqual([true, MOVING_LENGTH])
    expect([isMovingCopy(`${name}x`), isMovingCopy('~RegulatedSpace notatki.tmp')]).toEqual([false, false])
  })
  it('po kliknięciu idzie do kwarantanny, z numerami z tej chwili', async () => {
    const t = setup({ left })
    expect(await t.relocate.putLeft('0123')).toEqual({ ok: true, value: undefined })
    expect(t.put).toEqual([{ items: [{ path: copy, record: 900, seq: 1, bytes: MB, files: 2, stamp: 's1' }], reason: `Kopia po przerwanym przenoszeniu. Zanim ją usuniesz, sprawdź, czy oryginał jest na swoim miejscu: ${FILMY}` }])
    const older = setup({ left: { re: 1, ok: true, items: [{ id: '0123', path: copy }] } })
    await older.relocate.putLeft('0123')
    expect(older.put[0]!.reason).toBe('Kopia po przerwanym przenoszeniu. Zanim ją usuniesz, sprawdź, czy oryginał jest na swoim miejscu.')
    expect(await t.relocate.putLeft('inna')).toMatchObject({ ok: false, code: 'brak' })
    const no = setup({ left, put: () => ({ code: 'uzywane', error: 'Plik jest otwarty w innym programie.' }) })
    expect(await no.relocate.putLeft('0123')).toEqual({ ok: false, code: 'uzywane', error: 'Plik jest otwarty w innym programie.' })
    const held = setup({ left, put: () => ({ code: 'uzywane', error: 'Inny program ma to otwarte.', detail: 'Edytor' }) })
    expect(await held.relocate.putLeft('0123')).toEqual({ ok: false, code: 'uzywane', error: 'Inny program ma to otwarte. Trzyma to program: Edytor.' })
    const silent = setup({ left, results: [] })
    expect(await silent.relocate.putLeft('0123')).toMatchObject({ ok: false, error: expect.stringContaining('Nie wiadomo') })
  })
  it('na serwerze bez litery zostaje na miejscu, bo kwarantanna jest tylko na podłączonych dyskach', async () => {
    const t = setup({ left: { re: 1, ok: true, items: [{ id: '0123', path: '\\\\serwer\\dane\\Filmy\\kopia.tmp', from: FILMY }] } })
    expect(await t.relocate.putLeft('0123')).toEqual({ ok: false, code: 'offline', error: 'Ten folder na serwerze nie ma teraz litery dysku. Podłącz go pod literę, a potem spróbuj ponownie. Kopia zostaje na miejscu.' })
    expect([t.put, t.calls.map((c) => c[0])]).toEqual([[], ['move.left']])
  })
})

describe('tylko w chmurze', () => {
  it('pyta agenta o ścieżkę ze skanu i oddaje jego liczby', async () => {
    const t = setup()
    expect(await t.relocate.free(S, t.node(FILMY))).toEqual({ ok: true, value: { freed: 3, already: 1, skipped: 0, unpinned: 2, bytes: MB, reasons: [] } })
    expect(t.calls.map((c) => c.slice(0, 2))).toEqual([['cloud.free', { path: FILMY }]])
  })
  it('„nie ruszać” zatrzymuje także to', async () => {
    const t = setup({ keep: [FILMY] })
    expect(await t.relocate.free(S, t.node(FILMY))).toMatchObject({ ok: false, code: 'odmowa' })
    expect(t.calls).toEqual([])
  })
})
