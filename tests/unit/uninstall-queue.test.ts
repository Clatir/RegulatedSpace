/** The queue of uninstallers (D53): one at a time, and nothing that happens to one of them stops the rest. */
import { describe, expect, it, vi } from 'vitest'
import type { Outcome } from '@shared/api'
import type { Leftover, QueueRow, UninstallResult } from '@shared/programs'
import { createQueue } from '../../src/main/programs/queue'

const left = (path: string): Leftover => ({ path, why: 'Nazywa się jak program.', bytes: 4096, files: 2, record: 7, seq: 1 })
const gone = (...paths: string[]): Outcome<UninstallResult> => ({ ok: true, value: { gone: true, launcher: false, leftovers: paths.map(left), gaps: [] } })
const stays = (launcher = false): Outcome<UninstallResult> => ({ ok: true, value: { gone: false, launcher, leftovers: [], gaps: [] } })
const no = (code: string, error: string) => ({ ok: false as const, code, error })

const settled = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

/** Uninstallers that end when the test says so. */
function computer(ids: string[] = ['a', 'b', 'c', 'd', 'e']) {
  const listed = new Set(ids)
  const working = new Map<string, (r: Outcome<UninstallResult> | Error) => void>()
  const started: string[] = []
  const leftovers = vi.fn(async (_id: string): Promise<Outcome<UninstallResult>> => stays(true))
  const names = vi.fn(async (): Promise<Outcome<{ id: string; name: string }[]>> => ({ ok: true, value: [...listed].map((id) => ({ id, name: `Program ${id.toUpperCase()}` })) }))
  const q = createQueue({
    uninstall: (id) => {
      started.push(id)
      return new Promise((done, fail) => working.set(id, (r) => (r instanceof Error ? fail(r) : done(r))))
    },
    leftovers,
    names,
    log: () => undefined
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
  return { q, told, started, working, end, states, listed, leftovers, names }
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
    expect(await t.states()).toBe('a:trwa obcy:blad b:czeka')
    await t.end('a', gone())
    await t.end('b', gone())
    await all
    expect(t.started).toEqual(['a', 'b'])
    expect((await t.q.queue())[1]!.error).toBe('Tego programu już nie ma na liście zainstalowanych.')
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

  it('gra z biblioteki nie zatrzymuje kolejki, a usunięta tam w tym czasie pokazuje, co zostało', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a', 'b', 'c'])
    await settled()
    await t.end('a', stays(true))
    await t.end('b', stays(true))
    expect(await t.states()).toBe('a:biblioteka b:biblioteka c:trwa')
    t.leftovers.mockImplementation(async (id) => (id === 'a' ? gone('C:\\Gra') : stays(true)))
    await t.end('c', gone())
    expect(await all).toMatchObject({ ok: true, value: [{ state: 'odinstalowany', result: { leftovers: [{ path: 'C:\\Gra' }] } }, { state: 'biblioteka' }, { state: 'odinstalowany' }] })
  })

  it('program, który zniknął razem z innym, nie jest błędem', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a', 'b'])
    await settled()
    t.listed.delete('b')
    await t.end('a', gone())
    await t.end('b', no('brak', 'Tego programu już nie ma na liście zainstalowanych.'))
    expect(await all).toMatchObject({ ok: true, value: [{}, { state: 'odinstalowany', result: { gone: true, leftovers: [], gaps: [expect.stringContaining('Program B')] } }] })
    // The same answer with the program still on the list is what it says: there is no way to remove it.
    const c = t.q.uninstallMany(['c'])
    await settled()
    await t.end('c', no('brak', 'Ten program nie podaje, jak go odinstalować.'))
    expect(await c).toMatchObject({ ok: true, value: [{ state: 'blad', error: 'Ten program nie podaje, jak go odinstalować.' }] })
  })

  it('wynik czeka na okno, które się odświeżyło, dopóki ktoś go nie zamknie', async () => {
    const t = computer()
    const all = t.q.uninstallMany(['a'])
    await settled()
    await t.end('a', gone('C:\\Dane\\A'))
    await all
    expect(await t.q.queue()).toMatchObject([{ id: 'a', state: 'odinstalowany', result: { leftovers: [{ path: 'C:\\Dane\\A' }] } }])
    await t.q.stopQueue()
    expect(await t.q.queue()).toEqual([])
    expect(t.told.at(-1)).toEqual([])
  })

  it('oddaje kopie: strona nie zmieni kolejki', async () => {
    const t = computer()
    void t.q.uninstallMany(['a', 'b'])
    await settled()
    ;(await t.q.queue())[1]!.state = 'pominiety'
    expect(await t.states()).toBe('a:trwa b:czeka')
  })
})
