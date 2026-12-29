/** „Cofnij” of a move: it waits for its turn, is never dropped, and says what did not come back. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BinProgress } from '@shared/bin'

type Reply = { ok: true; value: { id: string; path?: string; renamed?: true; code?: string; error?: string }[] } | { ok: false; code?: string; error: string }
let answer: (ids: string[]) => Promise<Reply>
let listed: unknown
/** The second argument of each call: where the person was told that the things go. */
let told: ((string | null)[] | undefined)[] = []
let progress: (p: BinProgress | null) => void = () => undefined
;(globalThis as { window?: unknown }).window = {
  rs: { bin: { restore: (ids: string[], expect?: (string | null)[]) => (told.push(expect), answer(ids)), list: async () => listed, onChange: () => 0, onProgress: (cb: typeof progress) => void (progress = cb) } }
}
const { pressToast, useToasts } = await import('../../src/renderer/store/toasts')
const { removedWords, restore, restoreForeign, restoreInTurn, toastMoved, useBin } = await import('../../src/renderer/features/quarantine/store')

const texts = (): string[] => useToasts.getState().toasts.map((t) => t.text)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
beforeEach(() => {
  told = []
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
