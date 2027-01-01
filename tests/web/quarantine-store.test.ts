/** „Cofnij” of a move: it waits for its turn, is never dropped, and says what did not come back. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BinContent, BinProgress, Purging } from '@shared/bin'
import type { Outcome } from '@shared/api'

type Reply = { ok: true; value: { id: string; path?: string; renamed?: true; code?: string; error?: string }[] } | { ok: false; code?: string; error: string }
let answer: (ids: string[]) => Promise<Reply>
let listed: unknown
/** The second argument of each call: where the person was told that the things go. */
let told: ((string | null)[] | undefined)[] = []
let progress: (p: BinProgress | null) => void = () => undefined
let changed: (now: Outcome<BinContent>) => void = () => undefined
let lists = 0
/** What each „Usuń trwale” was asked to do, and what it answers. */
let asked: { ids: string[]; seen: unknown }[] = []
let purged: () => Promise<Purging> = async () => ({ ok: false, error: '' })
;(globalThis as { window?: unknown }).window = {
  rs: { bin: { restore: (ids: string[], expect?: (string | null)[]) => (told.push(expect), answer(ids)), list: async () => (lists++, listed), purge: (ids: string[], seen: unknown) => (asked.push({ ids, seen }), purged()), onChange: (cb: typeof changed) => void (changed = cb), onProgress: (cb: typeof progress) => void (progress = cb) } }
}
const { pressToast, useToasts } = await import('../../src/renderer/store/toasts')
const { removedWords, restore, restoreForeign, restoreInTurn, toastMoved, useBin, listenToBin, reloadBin } = await import('../../src/renderer/features/quarantine/store')
const { apartFromLeft, askAgain, askPurge, closePurge, hidePurge, putBack, runPurge, usePurge } = await import('../../src/renderer/features/quarantine/purge')

const texts = (): string[] => useToasts.getState().toasts.map((t) => t.text)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
beforeEach(() => {
  told = []
  asked = []
  usePurge.setState({ purge: null })
  useToasts.setState({ toasts: [] })
  useBin.setState({ stayed: [], asks: [], items: null, progress: null })
  listed = { ok: true, value: { items: [], gaps: [] } }
})

describe('„Cofnij” of a move', () => {
  it('names the one thing that was moved', () => {
    toastMoved([{ path: 'C:\\x\\list.txt', id: 'q1' }], () => 4096)
    toastMoved([{ path: 'C:\\a', id: 'q2' }, { path: 'C:\\b', id: 'q3' }], () => 1024)
    expect(texts().map((t) => t.split('. ')[0])).toEqual(['Przeniesiono do kwarantanny: „list.txt”, 4,0\u00a0KB', 'Przeniesiono do kwarantanny: 2\u00a0pozycje, 2,0\u00a0KB'])
  })
  it('says that a place taken under another name does not come back, after a move and after a removal', () => {
    toastMoved([{ path: 'C:\\a', id: 'q1', shared: true }], () => 4096)
    for (const said of [texts()[0]!, removedWords({ files: 1, bytes: 4096 }, true)]) expect(said).toContain('które mają jeszcze inne nazwy, nie wróci')
    expect(removedWords({ files: 1, bytes: 4096 })).toBe('Usunięto trwale: 1\u00a0plik, 4,0\u00a0KB.')
    expect(removedWords({ files: 0, bytes: 0, places: 2 })).toBe('Usunięto trwale: 2\u00a0puste foldery. Miejsca od tego nie przybędzie.')
  })
  it('a thing of a network disk that came back under another letter has its name; only a taken one is said', async () => {
    listed = { ok: true, value: { items: [{ id: 'siec-1', path: 'Y:\\a.mkv' }, { id: 'q1', path: 'C:\\b.mkv' }], gaps: [] } }
    answer = async () => ({ ok: true, value: [{ id: 'siec-1', path: 'Z:\\a.mkv' }] })
    await restore(['siec-1'])
    answer = async () => ({ ok: true, value: [{ id: 'siec-1', path: 'Z:\\a (1).mkv', renamed: true }, { id: 'q1', path: 'C:\\b (1).mkv' }] })
    await restore(['siec-1', 'q1'])
    expect(texts()).toEqual(['Przywrócono: 1\u00a0pozycja.', 'Przywrócono: 2\u00a0pozycje. Stara nazwa była zajęta, więc pod nową: Z:\\a (1).mkv, C:\\b (1).mkv'])
  })
  it('what this computer did not move comes back only after a question of its own; the rest does not wait for it', async () => {
    const own = { id: 'siec-1', path: 'Z:\\a.mkv' }
    const other = { id: 'siec-2', path: 'Z:\\Wspólne\\start.exe', foreign: 'obca' }
    const asked: string[][] = []
    answer = async (ids) => (asked.push(ids), { ok: true, value: ids.map((id) => ({ id })) })
    listed = { ok: true, value: { items: [own, other], gaps: [] } }
    await restore(['siec-1', 'siec-2'])
    expect(asked).toEqual([['siec-1']])
    expect(useBin.getState().asks).toEqual([other])
    // Whoever laid it there changed the place while the question was on view.
    listed = { ok: true, value: { items: [{ ...other, path: 'Z:\\Inne\\start.exe' }], gaps: [] } }
    await restoreForeign([other] as never)
    expect(asked).toHaveLength(1)
    expect(texts().at(-1)).toContain('od pytania coś się w kwarantannie zmieniło: Z:\\Wspólne\\start.exe')
    listed = { ok: true, value: { items: [other], gaps: [] } }
    useBin.setState({ asks: [other] as never })
    await restoreForeign([other] as never)
    expect(asked).toEqual([['siec-1'], ['siec-2']])
    // The place of the list just read, and the one of the question.
    expect(told).toEqual([['Z:\\a.mkv'], ['Z:\\Wspólne\\start.exe']])
    expect(useBin.getState().asks).toEqual([])
    listed = { ok: false, error: 'Dysk nie odpowiada.' }
    await restoreForeign([other] as never)
    expect(asked).toHaveLength(2)
  })
  it('whose a thing is gets read again at the click: the page may be older than what others wrote on the share', async () => {
    const asked: string[][] = []
    answer = async (ids) => (asked.push(ids), { ok: true, value: ids.map((id) => ({ id })) })
    const own = { id: 'siec-1', path: 'Z:\\a.mkv' }
    const moved = { ...own, path: 'Z:\\Autostart\\a.exe', foreign: 'obca' }
    useBin.setState({ items: [own] as never })
    listed = { ok: true, value: { items: [moved], gaps: [] } }
    await restore(['siec-1', 'q1'])
    expect(asked).toEqual([['q1']])
    expect(useBin.getState().asks).toEqual([moved])
    // What nobody can see now has no known place to go to.
    useBin.setState({ asks: [], items: [own] as never })
    listed = { ok: false, error: 'Dysk nie odpowiada.' }
    await restore(['siec-1'])
    expect(asked).toHaveLength(1)
    expect(texts().at(-1)).toBe('Z dysku sieciowego nie wróciło: 1\u00a0pozycja. Dysk nie odpowiada.')
  })
  it('„Cofnij” of a move says where the things were taken from, and one that would go elsewhere is named', async () => {
    answer = async () => ({ ok: true, value: [{ id: 'q1' }, { id: 'siec-1', code: 'zmienione', error: 'Wróciłaby w inne miejsce.' }] })
    toastMoved([{ path: 'C:\\b.txt', id: 'q1' }, { path: 'Z:\\a.mkv', id: 'siec-1' }], () => 4096)
    pressToast(useToasts.getState().toasts[0]!.id)
    await wait(20)
    // The service has its own list, and nobody else writes it.
    expect(told).toEqual([[null, 'Z:\\a.mkv']])
    expect(texts()).toContain('Nie przywrócono Z:\\a.mkv. Wróciłaby w inne miejsce.')
  })
  it('of a server with a bin of its own nothing is said to be gone for good', () => {
    expect(removedWords({ files: 1, bytes: 4096, note: 'Serwer ma własny Kosz.' })).toBe('Usunięto: 1\u00a0plik, 4,0\u00a0KB. Serwer ma własny Kosz.')
  })
  it('pressed twice in a row brings back both', async () => {
    const asked: string[][] = []
    answer = async (ids) => (asked.push(ids), await wait(20), { ok: true, value: ids.map((id) => ({ id })) })
    toastMoved([{ path: 'C:\\a.txt', id: 'q1' }], () => 4096)
    toastMoved([{ path: 'C:\\b.txt', id: 'q2' }], () => 4096)
    for (const t of useToasts.getState().toasts) pressToast(t.id)
    await wait(80)
    expect(asked).toEqual([['q1'], ['q2']])
  })
  it('a second click of a button on the page is no second wish', async () => {
    let asked = 0
    answer = async (ids) => (asked++, await wait(20), { ok: true, value: ids.map((id) => ({ id })) })
    await Promise.all([restore(['q1']), restore(['q1'])])
    expect(asked).toBe(1)
  })
  it('waits while something else is at work there', async () => {
    let asked = 0
    answer = async (ids) => (++asked === 1 ? { ok: false, code: 'zajete', error: 'Trwa już inna operacja.' } : { ok: true, value: ids.map((id) => ({ id })) })
    progress({ what: 'przeniesienie', done: 0, total: 2 })
    const back = restoreInTurn(['q1'])
    await wait(400)
    expect(asked).toBe(1)
    progress(null)
    await back
    expect(texts()).toEqual(['Przywrócono: 1\u00a0pozycja.'])
  })
  it('waits for the end of a long cleaning, however many pauses it has', async () => {
    vi.useFakeTimers()
    try {
      let asked = 0
      answer = async (ids) => (++asked < 60 ? { ok: false, code: 'zajete', error: 'Trwa już inna operacja.' } : { ok: true, value: ids.map((id) => ({ id })) })
      const back = restoreInTurn(['q1'])
      await vi.advanceTimersByTimeAsync(60_000)
      await back
      expect(texts()).toEqual(['Przywrócono: 1\u00a0pozycja.'])
    } finally {
      vi.useRealTimers()
    }
  })
  it('stays to be pressed again when the helper does not answer', async () => {
    answer = async () => ({ ok: false, error: 'Program pomocniczy nie działa.' })
    toastMoved([{ path: 'C:\\a.txt', id: 'q1' }], () => 4096)
    pressToast(useToasts.getState().toasts[0]!.id)
    await wait(20)
    const [t] = useToasts.getState().toasts
    expect(t).toMatchObject({ kind: 'error', text: 'Program pomocniczy nie działa.', action: { label: 'Cofnij' } })
  })
  it('knows from where the things were, and which are not there any more', async () => {
    answer = async () => ({ ok: true, value: [{ id: 'q1', code: 'brak', error: 'Tej pozycji nie ma już w kwarantannie.' }, { id: 'q2', code: 'odmowa', error: 'Nie da się.' }] })
    toastMoved([{ path: 'C:\\a', id: 'q1' }, { path: 'C:\\b', id: 'q2' }], () => 1)
    pressToast(useToasts.getState().toasts[0]!.id)
    await wait(20)
    expect(useBin.getState().stayed).toEqual([{ path: 'C:\\a', error: 'Tej pozycji nie ma już w kwarantannie.', gone: true }, { path: 'C:\\b', error: 'Nie da się.', gone: false }])
  })
})

describe('a restoring nobody knows the end of', () => {
  const LOST = { id: 'q1', code: 'nie-wiadomo', error: 'Pomocnik przestał odpowiadać.' }
  const undo = async (results: { id: string; path?: string; code?: string; error?: string }[]): Promise<void> => {
    answer = async () => ({ ok: true, value: results })
    toastMoved([{ path: 'C:\\a', id: 'q1' }, { path: 'C:\\b', id: 'q2' }], () => 1)
    pressToast(useToasts.getState().toasts.findLast((t) => t.action)!.id)
    await wait(20)
  }
  it('is not told as a thing that lies in the quarantine, with the sentence of the program beside it', async () => {
    await undo([LOST, { id: 'q2', path: 'C:\\b' }])
    expect(useToasts.getState().toasts.at(-1)!.text).toBe('Nie wiadomo, czy wróciło: C:\\a. Pomocnik przestał odpowiadać.')
    await undo([LOST, { id: 'q2', code: 'pelny', error: 'Na dysku nie ma miejsca. Opróżnij Kosz tego dysku.' }])
    expect(useBin.getState().stayed).toEqual([{ path: 'C:\\a', error: 'Pomocnik przestał odpowiadać.', gone: false, unsure: true }, { path: 'C:\\b', error: 'Na dysku nie ma miejsca. Opróżnij Kosz tego dysku.', gone: false }])
  })
})

describe('the list in the window', () => {
  const item = (id: string, bytes = 4096) => ({ id, path: `C:\\${id}`, dir: false, files: 1, bytes, movedAt: 1, expired: false, reason: '' })
  it('takes what came with the change, and asks nobody a second time', async () => {
    listenToBin()
    lists = 0
    const seen: unknown[] = []
    const off = useBin.subscribe((s, was) => s.changes !== was.changes && seen.push(s.items?.map((i) => i.id)))
    changed({ ok: true, value: { items: [item('q1')], gaps: [] } })
    off()
    // Whoever counts by `changes` has the content of that very change.
    expect(seen).toEqual([['q1']])
    expect(lists).toBe(0)
  })
  it('a reading that failed keeps the last content and says so; whoever has to know gets nothing', async () => {
    listed = { ok: true, value: { items: [item('q1')], gaps: [] } }
    await reloadBin()
    listed = { ok: false, error: 'Usługa nie odpowiada.' }
    expect(await reloadBin()).toEqual({ items: null, gaps: [], error: 'Usługa nie odpowiada.' })
    expect(useBin.getState()).toMatchObject({ items: [{ id: 'q1' }], error: 'Usługa nie odpowiada.' })
    expect(useBin.getState().readAt).toBeGreaterThan(0)
  })
})

describe('„Usuń trwale” in its window', () => {
  const thing = (id: string, bytes = 1024) => ({ id, path: `C:\\${id}`, dir: false, files: 1, bytes, movedAt: 1, expired: false, reason: '' })
  const window_ = () => usePurge.getState().purge
  it('holds the service to the numbers of the button, and after „co innego” to the new ones, without what cannot go', async () => {
    listed = { ok: true, value: { items: [thing('q1'), thing('q2')], gaps: [] } }
    askPurge([thing('q1'), thing('q2')], 'Usunąć trwale?')
    purged = async () => ({ ok: false, code: 'zmienione', error: 'Na dysku jest teraz co innego.', now: { files: 3, bytes: 5000 }, left: [{ id: 'q2', path: 'C:\\q2', error: 'Ktoś ją zmienił.' }] })
    await runPurge()
    expect(window_()).toMatchObject({ going: false, sum: { files: 3, bytes: 5000 }, items: [{ id: 'q1' }], left: [{ id: 'q2', error: 'Ktoś ją zmienił.' }], why: { text: 'Na dysku jest teraz co innego.', calm: false } })
    purged = async () => ({ ok: true, value: { files: 3, bytes: 5000, left: [] } })
    await runPurge()
    expect(asked).toEqual([{ ids: ['q1', 'q2'], seen: { files: 2, bytes: 2048 } }, { ids: ['q1'], seen: { files: 3, bytes: 5000 } }])
    expect(window_()).toBeNull()
    expect(texts()).toEqual(['Usunięto trwale: 3\u00a0pliki, 4,9\u00a0KB.'])
  })
  it('after a folder went only in part, asks about what is left of it', async () => {
    listed = { ok: true, value: { items: [thing('q1', 5000)], gaps: [] } }
    askPurge([thing('q1', 5000)], 'Usunąć trwale?')
    purged = async () => {
      listed = { ok: true, value: { items: [{ ...thing('q1', 7), partial: true }], gaps: [] } }
      return { ok: false, code: 'czesciowo', error: 'Części rzeczy nie udało się usunąć.', left: [{ id: 'q1', path: 'C:\\q1', error: 'Plik jest używany.' }] }
    }
    await runPurge()
    expect(window_()).toMatchObject({ items: [{ id: 'q1', bytes: 7 }], sum: { files: 1, bytes: 7 }, left: [{ id: 'q1', error: 'Plik jest używany.' }] })
  })
  it('keeps the numbers the service has counted as long as the list says the same as before', async () => {
    listed = { ok: true, value: { items: [thing('q1')], gaps: [] } }
    askPurge([thing('q1')], 'Usunąć trwale?')
    purged = async () => ({ ok: false, code: 'zmienione', error: 'Na dysku jest teraz co innego.', now: { files: 3, bytes: 5000 }, left: [] })
    await runPurge()
    purged = async () => ({ ok: false, code: 'zgoda', error: 'Nie wyrażono zgody.' })
    await runPurge()
    expect(window_()).toMatchObject({ sum: { files: 3, bytes: 5000 } })
  })
  it('after a „Nie” the same question stays, and it is no error', async () => {
    listed = { ok: true, value: { items: [thing('q1')], gaps: [] } }
    askPurge([thing('q1')], 'Usunąć trwale?')
    purged = async () => ({ ok: false, code: 'zgoda', error: 'Nie wyrażono zgody.' })
    await runPurge()
    expect(window_()).toMatchObject({ items: [{ id: 'q1' }], sum: { files: 1, bytes: 1024 }, why: { calm: true } })
    purged = async () => ({ ok: true, value: { files: 1, bytes: 1024, left: [] } })
    await runPurge()
    expect(window_()).toBeNull()
  })
  it('hidden, it comes back by itself with what stayed, and a whole removal is only told', async () => {
    listed = { ok: true, value: { items: [thing('q2', 9)], gaps: [] } }
    let end: (r: Purging) => void = () => undefined
    purged = () => new Promise((done) => (end = done))
    askPurge([thing('q1'), thing('q2')], 'Usunąć trwale?')
    const first = runPurge()
    hidePurge()
    // Closing is only for a question; a second one waits.
    closePurge()
    askPurge([thing('q9')], 'Inne?')
    expect(window_()).toMatchObject({ going: true, hidden: true, items: [{ id: 'q1' }, { id: 'q2' }] })
    end({ ok: true, value: { files: 1, bytes: 1024, left: [{ id: 'q2', path: 'C:\\q2', error: 'Plik jest używany.' }] } })
    await first
    expect(window_()).toMatchObject({ title: 'Nie wszystko udało się usunąć', hidden: false, unasked: true, going: false, items: [{ id: 'q2', bytes: 9 }], sum: { files: 1, bytes: 9 }, gone: 'Usunięto trwale: 1\u00a0plik, 1,0\u00a0KB.' })
    expect(texts()).toEqual([])
    const second = runPurge()
    hidePurge()
    end({ ok: true, value: { files: 1, bytes: 9, left: [] } })
    await second
    expect(window_()).toBeNull()
    expect(useToasts.getState().toasts).toMatchObject([{ text: 'Usunięto trwale: 1\u00a0plik, 9\u00a0B.', stays: true }])
  })
  it('what was moved for a removal nobody answered can go back from there', async () => {
    const back: string[][] = []
    answer = async (ids) => (back.push(ids), { ok: true, value: ids.map((id) => ({ id })) })
    askAgain([{ id: 'q1', path: 'C:\\a', files: 1, bytes: 7 }], 'Nikt nie odpowiedział.')
    expect(window_()).toMatchObject({ waits: true, sum: { files: 1, bytes: 7 }, why: { text: 'Nikt nie odpowiedział.' } })
    putBack()
    await wait(20)
    expect(back).toEqual([['q1']])
    expect(window_()).toBeNull()
  })
  it('of another page’s removal only what lies in the quarantine comes here', async () => {
    listed = { ok: true, value: { items: [thing('q1', 5)], gaps: [] } }
    const rest = apartFromLeft([{ path: 'C:\\a', id: 'q1', code: 'przerwane', error: 'usuwanie zostało przerwane' }, { path: 'C:\\b', code: 'uzywane', error: 'Otwarty.' }, { path: 'C:\\c', id: 'q3', code: 'zmienione', error: 'Zmienił się.' }], 'Usunięto trwale: 1 plik.')
    expect(rest.map((r) => r.path)).toEqual(['C:\\b', 'C:\\c'])
    await wait(20)
    expect(window_()).toMatchObject({ title: 'Przerwano usuwanie', items: [{ id: 'q1', bytes: 5 }], gone: 'Usunięto trwale: 1 plik.' })
    expect(texts()).toEqual([])
    usePurge.setState({ purge: null })
    expect(apartFromLeft([], 'Usunięto trwale: 2 pliki.')).toEqual([])
    expect(texts()).toEqual(['Usunięto trwale: 2 pliki.'])
  })
})
