/** The queue of uninstallers (D53): one at a time, and nothing that happens to one of them stops the rest. */
import { createRequire } from 'node:module'
import { describe, expect, it, vi } from 'vitest'
import type { Outcome } from '@shared/api'
import { isOwn, OWN_KEY, type Leftover, type ProgramEntry, type QueueRow, type UninstallResult } from '@shared/programs'
import { createQueue } from '../../src/main/programs/queue'

const left = (path: string): Leftover => ({ path, why: 'Nazywa się jak program.', bytes: 4096, files: 2, record: 7, seq: 1 })
const gone = (...paths: string[]): Outcome<UninstallResult> => ({ ok: true, value: { gone: true, launcher: false, leftovers: paths.map(left), gaps: [] } })
const stays = (launcher = false): Outcome<UninstallResult> => ({ ok: true, value: { gone: false, launcher, leftovers: [], gaps: [] } })
const no = (code: string, error: string) => ({ ok: false as const, code, error })

const settled = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

const POLL = 5
const program = (id: string, source: ProgramEntry['source'] = 'windows'): ProgramEntry => ({ id, name: `Program ${id.toUpperCase()}`, publisher: null, version: null, source, installedAt: null, folder: `C:\\Programy\\${id}`, executables: [], claimedBytes: null, canUninstall: true, builtIn: false, essential: null })

/** Uninstallers that end when the test says so; `games` = which of them come from a library, and from which. */
function computer(ids: string[] = ['a', 'b', 'c', 'd', 'e'], games: Record<string, ProgramEntry['source']> = {}) {
  const listed = new Set(ids)
  const working = new Map<string, (r: Outcome<UninstallResult> | Error) => void>()
  const started: string[] = []
  const leftovers = vi.fn(async (id: string): Promise<Outcome<UninstallResult>> => (listed.has(id) ? stays(true) : gone(`C:\\Dane\\${id}`)))
  const after = vi.fn(async (p: ProgramEntry) => ({ leftovers: [left(`${p.folder} – dane`)], gaps: [] as string[] }))
  const names = vi.fn(async (): Promise<Outcome<ProgramEntry[]>> => ({ ok: true, value: [...listed].map((id) => program(id, games[id])) }))
  const q = createQueue({
    uninstall: (id) => {
      started.push(id)
      return new Promise((done, fail) => working.set(id, (r) => (r instanceof Error ? fail(r) : done(r))))
    },
    leftovers,
    after,
    known: names,
    names,
    log: () => undefined,
    pollMs: POLL
  })
  const told: QueueRow[][] = []
  q.onQueue((rows) => told.push(rows))
  const end = async (id: string, r: Outcome<UninstallResult> | Error): Promise<void> => {
    if (!(r instanceof Error) && r.ok && r.value.gone) listed.delete(id)
    const done = working.get(id)
    if (!done) throw new Error(`${id} nie działa`)
    working.delete(id)
    done(r)
    await settled()
  }
  const states = async (): Promise<string> => (await q.queue()).map((r) => `${r.id}:${r.state}`).join(' ')
  /** Long enough for the queue to have looked at the list again. */
  const looked = (): Promise<void> => new Promise((r) => setTimeout(r, POLL * 6))
  return { q, told, started, working, end, states, listed, leftovers, after, names, looked }
}

describe('kolejka odinstalowania', () => {
  it('uruchamia jeden deinstalator naraz, w wybranej kolejności, i mówi o każdym kroku', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['c', 'a', 'b'])
    await settled()
    expect(t.started).toEqual(['c'])
    expect(await t.states()).toBe('c:trwa a:czeka b:czeka')
    await t.end('c', gone('C:\\Dane\\C'))
    expect(t.started).toEqual(['c', 'a'])
    await t.end('a', gone())
    await t.end('b', gone())
    const r = await all
    expect(r).toMatchObject({ ok: true, value: [{ id: 'c', name: 'Program C', state: 'odinstalowany', result: { leftovers: [{ path: 'C:\\Dane\\C' }] } }, { id: 'a' }, { id: 'b' }] })
    // Until the end exactly one of them works: a page that asks in between never sees a queue that stands still.
    for (const rows of t.told.slice(0, -1)) expect(rows.filter((x) => x.state === 'trwa')).toHaveLength(1)
    expect(t.told.at(-1)!.map((x) => x.state)).toEqual(['odinstalowany', 'odinstalowany', 'odinstalowany'])
  })

  it('błąd, rezygnacja, program, który zostaje, i wyjątek nie zatrzymują reszty', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a', 'b', 'c', 'd', 'e'])
    await settled()
    await t.end('a', no('blad', 'Nie ma pliku, który odinstalowuje ten program.'))
    await t.end('b', stays())
    await t.end('c', no('zgoda', 'Nie wyrażono zgody w oknie Windowsa.'))
    await t.end('d', new Error('zerwane'))
    await t.end('e', gone())
    const r = await all
    if (!r.ok) throw new Error(r.error)
    expect(r.value.map((x) => x.state)).toEqual(['blad', 'zostal', 'zostal', 'blad', 'odinstalowany'])
    expect(r.value.map((x) => x.error)).toEqual(['Nie ma pliku, który odinstalowuje ten program.', undefined, 'Nie wyrażono zgody w oknie Windowsa.', expect.stringMatching(/\S/), undefined])
  })

  it('powtórzony program jest raz, a nieznany ma swoje zdanie i niczego nie uruchamia', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a', 'obcy', 'a', 'b', 'b'])
    await settled()
    expect(await t.states()).toBe('a:trwa b:czeka obcy:blad')
    await t.end('a', gone())
    await t.end('b', gone())
    await all
    expect(t.started).toEqual(['a', 'b'])
    expect((await t.q.queue())[2]!.error).toBe('Tego programu już nie ma na liście zainstalowanych.')
  })

  it('sami nieznani: od razu wynik', async () => {
    const t = computer()
    expect(await t.q.uninstallMany(['x'])).toMatchObject({ ok: true, value: [{ id: 'x', state: 'blad' }] })
    expect(t.started).toEqual([])
    expect(t.q.busy()).toBeNull()
  })

  it('bez listy programów nic nie rusza', async () => {
    const t = computer()
    t.names.mockResolvedValueOnce(no('blad', 'Lista programów Windowsa nie odpowiada.'))
    expect(await t.q.uninstallMany(['a'])).toEqual(no('blad', 'Lista programów Windowsa nie odpowiada.'))
    expect(await t.q.queue()).toEqual([])
    const again = t.q.uninstallMany(['a'])
    await settled()
    await t.end('a', gone())
    expect(await again).toMatchObject({ ok: true })
  })

  it('druga kolejka i zwykłe „Odinstaluj” w trakcie dostają zdanie, a nie drugi deinstalator', async () => {
    const t = computer()
    // Both in the same moment, before the list is read.
    const all = t.q.uninstallMany(['a', 'b'])
    expect(await t.q.uninstallMany(['c'])).toMatchObject({ ok: false, code: 'zajete', error: expect.stringMatching(/\.$/) })
    await settled()
    expect(await t.q.uninstallMany(['c'])).toMatchObject({ ok: false, code: 'zajete', error: expect.stringContaining('1 z 2') })
    expect(await t.q.uninstall('c')).toMatchObject({ ok: false, code: 'zajete', error: expect.stringContaining('„Program A”') })
    await t.end('a', gone())
    await t.end('b', gone())
    await all
    expect(t.started).toEqual(['a', 'b'])
    // And the other way round.
    const one = t.q.uninstall('c')
    expect(await t.q.uninstallMany(['d'])).toMatchObject({ ok: false, code: 'zajete' })
    expect(await t.q.uninstall('d')).toMatchObject({ ok: false, code: 'zajete' })
    await t.end('c', gone())
    expect(await one).toMatchObject({ ok: true, value: { gone: true } })
    const next = t.q.uninstall('d')
    await t.end('d', gone())
    expect(await next).toMatchObject({ ok: true })
  })

  it('„Zatrzymaj” zostawia ten, który działa, i pomija resztę', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a', 'b', 'c'])
    await settled()
    await t.q.stopQueue()
    expect(await t.states()).toBe('a:trwa b:pominiety c:pominiety')
    expect(t.told.at(-1)!.map((x) => x.state)).toEqual(['trwa', 'pominiety', 'pominiety'])
    await t.end('a', gone())
    expect(await all).toMatchObject({ ok: true, value: [{ state: 'odinstalowany' }, { state: 'pominiety' }, { state: 'pominiety' }] })
    expect(t.started).toEqual(['a'])
    // A stop belongs to its queue only.
    const next = t.q.uninstallMany(['b'])
    await settled()
    expect(t.started).toEqual(['a', 'b'])
    await t.end('b', gone())
    await next
  })

  it('zatrzymana przed pierwszym programem niczego nie uruchamia', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a', 'b'])
    await t.q.stopQueue()
    expect(await all).toMatchObject({ ok: true, value: [{ state: 'pominiety' }, { state: 'pominiety' }] })
    expect(t.started).toEqual([])
  })

  it('zamknięcie programu mówi, który działa i ile zostaje, a potem nic już nie rusza', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a', 'b', 'c'])
    await settled()
    expect(t.q.busy()).toEqual({ what: 'Trwa odinstalowanie programów po kolei: 1 z 3, „Program A”.', loss: expect.stringContaining('zostaną na komputerze: 2.') })
    await t.end('a', gone())
    await t.end('b', gone())
    expect(t.q.busy()!.what).toContain('3 z 3')
    expect(t.q.busy()!.loss).not.toContain('zostaną na komputerze')
    await t.end('c', gone())
    await all
    expect(t.q.busy()).toBeNull()
    const last = t.q.uninstallMany(['d', 'e'])
    await settled()
    t.q.dispose()
    await t.end('d', no('agent', 'Program pomocniczy rs-agent.exe przestał działać.'))
    await last
    expect(t.started).not.toContain('e')
  })

  it('gry z bibliotek idą na końcu i po jednej: następna rusza, gdy poprzednia zniknie z listy', async () => {
    const t = computer(['a', 'b', 'c', 'd'], { a: 'steam', c: 'ubisoft' })
    const all = t.q.uninstallMany(['a', 'b', 'c', 'd'])
    await settled()
    expect(await t.states()).toBe('b:trwa d:czeka a:czeka c:czeka')
    await t.end('b', gone())
    await t.end('d', gone())
    await t.end('a', stays(true))
    await t.looked()
    // The window of Steam is open: nothing else is started next to it.
    expect(t.started).toEqual(['b', 'd', 'a'])
    expect((await t.q.queue())[2]).toMatchObject({ id: 'a', source: 'steam', state: 'trwa', inLibrary: true })
    expect(t.told.at(-1)![2]).toMatchObject({ id: 'a', inLibrary: true })
    t.listed.delete('a')
    await t.looked()
    expect(t.started).toEqual(['b', 'd', 'a', 'c'])
    await t.end('c', stays(true))
    t.listed.delete('c')
    const r = await all
    expect(r).toMatchObject({ ok: true, value: [{ id: 'b' }, { id: 'd' }, { id: 'a', state: 'odinstalowany', result: { leftovers: [{ path: 'C:\\Dane\\a' }] } }, { id: 'c', state: 'odinstalowany' }] })
    if (r.ok) expect(r.value.some((x) => 'inLibrary' in x)).toBe(false)
    for (const rows of t.told.slice(0, -1)) expect(rows.filter((x) => x.state === 'trwa')).toHaveLength(1)
  })

  it('biblioteka otwarta na noc nie każe czytać listy programów co kilka sekund', async () => {
    vi.useFakeTimers()
    try {
      const leftovers = vi.fn(async () => stays(true))
      const q = createQueue({ uninstall: async () => stays(true), leftovers, after: vi.fn(), known: async () => ({ ok: true, value: [program('a', 'steam')] }), names: async () => ({ ok: true, value: [program('a', 'steam')] }), log: () => undefined })
      const all = q.uninstallMany(['a'])
      await vi.advanceTimersByTimeAsync(60_000)
      // Somebody who works in the window of the library does not wait for the queue.
      expect(leftovers.mock.calls.length).toBeGreaterThanOrEqual(9)
      await vi.advanceTimersByTimeAsync(3_600_000)
      expect(leftovers.mock.calls.length).toBeLessThan(150)
      await q.skipInQueue()
      await all
    } finally {
      vi.useRealTimers()
    }
  })

  it('„Dalej” nie czeka na bibliotekę, a gra usunięta tam później i tak pokazuje, co zostało', async () => {
    const t = computer(['a', 'b'], { a: 'steam', b: 'steam' })
    const all = t.q.uninstallMany(['a', 'b'])
    await settled()
    // Nothing waits in a library yet: the uninstaller that works is not passed over.
    await t.q.skipInQueue()
    expect(await t.states()).toBe('a:trwa b:czeka')
    await t.end('a', stays(true))
    await t.q.skipInQueue()
    await settled()
    expect(await t.states()).toBe('a:biblioteka b:trwa')
    await t.end('b', stays(true))
    t.listed.delete('a')
    await t.q.skipInQueue()
    expect(await all).toMatchObject({ ok: true, value: [{ id: 'a', state: 'biblioteka' }, { id: 'b', state: 'biblioteka' }] })
    await t.q.leftovers('a')
    expect({ ok: true, value: await t.q.queue() }).toMatchObject({ ok: true, value: [{ id: 'a', state: 'odinstalowany', result: { leftovers: [{ path: 'C:\\Dane\\a' }] } }, { id: 'b', state: 'biblioteka' }] })
  })

  it('„Zatrzymaj” przy otwartej bibliotece kończy od razu', async () => {
    const t = computer(['a', 'b'], { a: 'steam', b: 'steam' })
    const all = t.q.uninstallMany(['a', 'b'])
    await settled()
    await t.end('a', stays(true))
    await t.q.stopQueue()
    expect(await all).toMatchObject({ ok: true, value: [{ state: 'biblioteka' }, { state: 'pominiety' }] })
    expect(t.started).toEqual(['a'])
    // Stopped before the library was open, it does not begin to wait.
    const next = t.q.uninstallMany(['a', 'b'])
    await settled()
    await t.q.stopQueue()
    await t.end('a', stays(true))
    expect(await next).toMatchObject({ ok: true, value: [{ state: 'biblioteka' }, { state: 'pominiety' }] })
  })

  it('zamknięcie programu przy otwartej bibliotece mówi o jej oknie i niczego nie zostawia w tle', async () => {
    const t = computer(['a', 'b'], { a: 'steam', b: 'steam' })
    const all = t.q.uninstallMany(['a', 'b'])
    await settled()
    await t.end('a', stays(true))
    expect(t.q.busy()!.loss).toMatch(/^Okno biblioteki gier zostanie otwarte.*zostaną na komputerze: 1\.$/)
    t.q.dispose()
    await all
    expect(t.started).toEqual(['a'])
  })

  it('deinstalator, na który nie doczekano się końca, zatrzymuje resztę i jest nazwany', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a', 'b', 'c'])
    await settled()
    await t.end('a', { ok: true, value: { gone: false, launcher: false, waited: false, leftovers: [], gaps: [] } })
    const r = await all
    expect(t.started).toEqual(['a'])
    expect(r).toMatchObject({ ok: true, value: [{ state: 'zostal', error: expect.stringContaining('Nie wiadomo, czy jego deinstalator skończył'), result: { waited: false } }, { state: 'pominiety', error: expect.stringMatching(/przestał czekać na deinstalator programu „Program A”/) }, { state: 'pominiety', error: expect.stringMatching(/przestał czekać na deinstalator programu „Program A”/) }] })
    // Off the list already, but its window is still open: the next one would open next to it all the same.
    const more = t.q.uninstallMany(['b', 'c'])
    await settled()
    await t.end('b', { ok: true, value: { gone: true, launcher: false, waited: false, leftovers: [], gaps: [] } })
    expect(await more).toMatchObject({ ok: true, value: [{ state: 'odinstalowany' }, { state: 'pominiety', error: expect.stringContaining('„Program B”') }] })
    expect(t.started).toEqual(['a', 'b'])
  })

  it('awaria programu pomocniczego zatrzymuje resztę, zamiast kończyć ją błędem', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a', 'b', 'c'])
    await settled()
    await t.end('a', no('agent', 'Program pomocniczy rs-agent.exe przestał działać.'))
    expect(await all).toMatchObject({
      ok: true,
      value: [{ state: 'blad', error: 'Program pomocniczy rs-agent.exe przestał działać.' }, { state: 'pominiety', error: expect.stringMatching(/„Program A”.*nic się nie stało\.$/) }, { state: 'pominiety', error: expect.stringContaining('„Program A”') }]
    })
    expect(t.started).toEqual(['a'])
  })

  it('program, który zniknął razem z innym, nie jest błędem, a jego foldery są sprawdzone', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a', 'b'])
    await settled()
    t.listed.delete('b')
    await t.end('a', gone())
    await t.end('b', no('brak', 'Tego programu już nie ma na liście zainstalowanych.'))
    expect(await all).toMatchObject({ ok: true, value: [{}, { state: 'odinstalowany', error: expect.stringContaining('zanim przyszła jego kolej'), result: { gone: true, leftovers: [{ path: 'C:\\Programy\\b – dane' }], gaps: [] } }] })
    // As it was when the queue began: now nobody could say where it lay.
    expect(t.after).toHaveBeenCalledExactlyOnceWith(program('b'))
    // The same answer with the program still on the list is what it says: there is no way to remove it.
    const c = t.q.uninstallMany(['c'])
    await settled()
    await t.end('c', no('brak', 'Ten program nie podaje, jak go odinstalować.'))
    expect(await c).toMatchObject({ ok: true, value: [{ state: 'blad', error: 'Ten program nie podaje, jak go odinstalować.' }] })
  })

  it('RegulatedSpace nie odinstaluje się w środku własnej kolejki', async () => {
    const own = `hkcu:${OWN_KEY}`
    const t = computer(['a', own])
    expect(await t.q.uninstallMany(['a', own])).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('RegulatedSpace') })
    expect(await t.q.uninstallMany([own.toLowerCase()])).toMatchObject({ ok: false, code: 'odmowa' })
    expect(t.started).toEqual([])
    expect(await t.q.queue()).toEqual([])
  })

  it('własny wpis poznaje się po kluczu instalatora, a nie po nazwie', () => {
    const { nsis } = createRequire(import.meta.url)('../../electron-builder.cjs') as { nsis: { guid: string } }
    expect(OWN_KEY).toBe(nsis.guid)
    expect([`hkcu:${nsis.guid}`, `hklm64:${nsis.guid.toLowerCase()}`, 'hkcu:RegulatedSpace', `hkcu:${nsis.guid}-inny`, `store:${nsis.guid}`].map(isOwn)).toEqual([true, true, false, false, false])
  })

  it('gra usunięta po końcu kolejki jest dopisana do jej wyniku', async () => {
    const t = computer(['a'], { a: 'steam' })
    const all = t.q.uninstallMany(['a'])
    await settled()
    await t.end('a', stays(true))
    await t.q.skipInQueue()
    await all
    expect(await t.q.leftovers('a')).toMatchObject({ ok: true, value: { gone: false } })
    expect(await t.states()).toBe('a:biblioteka')
    t.listed.delete('a')
    await t.q.leftovers('a')
    expect(await t.q.queue()).toMatchObject([{ id: 'a', state: 'odinstalowany', result: { leftovers: [{ path: 'C:\\Dane\\a' }] } }])
  })

  it('kończy się z ostatnim deinstalatorem, choć foldery wcześniejszego programu trzeba długo mierzyć', async () => {
    const t = computer(['a', 'b', 'c'])
    const all = t.q.uninstallMany(['a', 'b', 'c'])
    await settled()
    // Its uninstaller says it has ended, and takes the program away while the next one works.
    await t.end('a', stays())
    await t.end('b', stays())
    t.listed.delete('a')
    let measured!: (r: Outcome<UninstallResult>) => void
    t.leftovers.mockImplementation(() => new Promise((r) => (measured = r)))
    await t.end('c', gone())
    expect(await all).toMatchObject({ ok: true, value: [{ id: 'a', state: 'zostal' }, { id: 'b', state: 'zostal' }, { id: 'c', state: 'odinstalowany' }] })
    expect(t.q.busy()).toBeNull()
    // The page asks for it once it has read the list, and what it learns is written into the result.
    const asked = t.q.leftovers('a')
    measured(gone('C:\\Dane\\a'))
    await asked
    expect(await t.q.queue()).toMatchObject([{ id: 'a', state: 'odinstalowany', result: { leftovers: [{ path: 'C:\\Dane\\a' }] } }, { id: 'b', state: 'zostal' }, { id: 'c', state: 'odinstalowany' }])
  })

  it.each([
    ['zainstalowany od nowa pod innym wpisem nie jest w wyniku odinstalowany', ['a', 'b'], 'zostal'],
    ['którego druga kopia była od początku, jest w wyniku odinstalowany', ['a', 'b', 'a-druga'], 'odinstalowany']
  ])('program, %s', async (_what, before, state) => {
    const t = computer(before)
    const copy = { ...program('a'), id: 'a-druga' }
    const list = (ids: string[]) => t.names.mockResolvedValue({ ok: true, value: ids.map((id) => (id === 'a-druga' ? copy : program(id))) })
    list(before)
    const all = t.q.uninstallMany(['a', 'b'])
    await settled()
    await t.end('a', stays())
    t.listed.delete('a')
    list(['b', 'a-druga'])
    await t.end('b', gone())
    await all
    await t.q.leftovers('a')
    expect(await t.q.queue()).toMatchObject([{ id: 'a', state }, { id: 'b', state: 'odinstalowany' }])
  })

  it('wynik zostaje do następnej kolejki', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a'])
    await settled()
    await t.end('a', gone('C:\\Dane\\A'))
    await all
    const kept = [{ id: 'a', state: 'odinstalowany', result: { leftovers: [{ path: 'C:\\Dane\\A' }] } }]
    await t.q.stopQueue()
    await t.q.skipInQueue()
    expect(await t.q.queue()).toMatchObject(kept)
    // One that could not begin takes nothing away and tells nothing.
    const told = t.told.length
    t.names.mockResolvedValueOnce(no('blad', 'Lista programów Windowsa nie odpowiada.'))
    await t.q.uninstallMany(['b'])
    expect(await t.q.queue()).toMatchObject(kept)
    expect(t.told).toHaveLength(told)
    const next = t.q.uninstallMany(['b'])
    await settled()
    expect(await t.states()).toBe('b:trwa')
    await t.end('b', gone())
    await next
  })

  it('oddaje kopie: strona nie zmieni kolejki', async () => {
    const t = computer()
    void t.q.uninstallMany(['a', 'b'])
    await settled()
    ;(await t.q.queue())[1]!.state = 'pominiety'
    expect(await t.states()).toBe('a:trwa b:czeka')
  })
})
