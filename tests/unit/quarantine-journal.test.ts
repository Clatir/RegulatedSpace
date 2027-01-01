/** What the journal of the quarantine says of a thing, and what a removal that was broken off has still to be told of (docs/kontrakty.md 6). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { able, Tool, type Answer } from './quarantine-tool'

let tool: Tool
beforeAll(() => {
  if (able) tool = new Tool()
}, 180_000)
afterAll(() => tool?.remove())

type Sum = { files: number; bytes: number; names?: number }
const line = (what: string, more: object = {}): string => JSON.stringify({ id: 'x', at: 1, what, summary: '', path: 'C:\\Users\\Test\\Folder', files: 10, bytes: 1000, ok: true, item: 'a', ...more })
const moved = line('przeniesienie')
const partly = (stayed?: Sum | null): string => line('usuniecie', { ok: false, ...(stayed !== undefined && { stayed }) })
const told = (lines: string[], o: { item?: string; first?: Sum; now?: Sum | null } = {}): Answer => tool.ask({ of: 'told', item: 'a', first: { files: 10, bytes: 1000, names: 10 }, ...o, lines })[0]!

describe.skipIf(!able)('the journal of the quarantine', () => {
  it('a thing lies there until a line says that all of it went back or is gone', () => {
    expect(told([moved])).toMatchObject({ lies: true, ended: false, kept: true, path: 'C:\\Users\\Test\\Folder' })
    expect(told([moved, partly({ files: 3, bytes: 300 })])).toMatchObject({ lies: true, ended: false, kept: true })
    for (const end of ['przywrocenie', 'usuniecie']) expect(told([moved, partly({ files: 3, bytes: 300 }), line(end)]), end).toMatchObject({ lies: false, ended: true, kept: false })
    // The older half of the journal was dropped, or it is a thing of nobody.
    expect(told([line('przywrocenie')])).toMatchObject({ lies: false, ended: true, path: null })
    expect(told([moved], { item: 'b' })).toMatchObject({ lies: false, ended: false, kept: false, path: null })
    expect(told(['{"id":"urwane","what":"przen', '{}', 'nic', moved])).toMatchObject({ lies: true })
  })

  it('a removal that was cut off gets one line: what is gone is what there was less what is left', () => {
    expect(told([moved], { now: { files: 4, bytes: 250 } })).toMatchObject({ owes: true, gone: { files: 6, bytes: 750 } })
    // It had begun, so it has its line also when nothing went.
    expect(told([moved], { now: { files: 10, bytes: 1000, names: 10 } })).toMatchObject({ owes: true, gone: { files: 0, bytes: 0, nothing: true } })
    expect(told([moved], { now: null })).toMatchObject({ owes: true, gone: null })
    // Another name of a file elsewhere has gone, so the file counts here now.
    expect(told([moved], { now: { files: 11, bytes: 900 } })).toMatchObject({ owes: true, gone: { files: 0, bytes: 100 } })
    // Once it is there, only what went after it is missing.
    const after = [moved, partly({ files: 4, bytes: 250 })]
    expect(told(after, { now: { files: 4, bytes: 250 } })).toMatchObject({ owes: false })
    expect(told(after, { now: { files: 1, bytes: 50 } })).toMatchObject({ owes: true, gone: { files: 3, bytes: 200 } })
    expect(told([...after, partly({ files: 1, bytes: 50 })], { now: { files: 1, bytes: 50 } })).toMatchObject({ owes: false })
    expect(told(after, { now: null })).toMatchObject({ owes: false })
  })

  it('a file counts once however many names it has, so that names went is told by their own number', () => {
    const first = { files: 3, bytes: 300, names: 20_003 }
    expect(told([moved], { first, now: { files: 3, bytes: 300, names: 3 } })).toMatchObject({ owes: true, gone: { files: 0, bytes: 0, names: 20_000, nothing: false, onlyNames: true } })
    expect(told([moved], { first, now: first })).toMatchObject({ owes: true, gone: { nothing: true, onlyNames: false } })
    expect(told([moved], { first, now: { files: 2, bytes: 200, names: 2 } })).toMatchObject({ gone: { files: 1, bytes: 100, nothing: false, onlyNames: false } })
    // The second time as well, and only once.
    const after = [moved, partly({ files: 3, bytes: 300, names: 9000 })]
    expect(told(after, { first, now: { files: 3, bytes: 300, names: 3 } })).toMatchObject({ owes: true, gone: { names: 8997, onlyNames: true } })
    expect(told(after, { first, now: { files: 3, bytes: 300, names: 9000 } })).toMatchObject({ owes: false })
    // The first names were in another thing that went whole: the files count here since then, and some of them are gone with their names.
    expect(told([moved], { first: { files: 0, bytes: 0, names: 1000 }, now: { files: 600, bytes: 600, names: 600 } })).toMatchObject({ owes: true, gone: { names: 400, nothing: false, onlyNames: true } })
    // The mark of an older version does not say how many names there were: the same numbers then mean nothing.
    expect(told([moved], { first: { files: 3, bytes: 300 }, now: { files: 3, bytes: 300, names: 3 } })).toMatchObject({ owes: true, gone: null })
  })

  it('what there was before the last thing that happened to it is not guessed', () => {
    expect(told([moved])).toMatchObject({ rest: { files: 10, bytes: 1000 } })
    expect(told([moved, partly({ files: 4, bytes: 250 })])).toMatchObject({ rest: { files: 4, bytes: 250 } })
    // A line of an older version has the numbers of the whole thing and not what stayed; nor can anybody say it when it could not be counted.
    for (const unknown of [partly(), partly(null)]) expect(told([moved, unknown], { now: { files: 4, bytes: 250 } }), unknown).toMatchObject({ rest: null, owes: false })
  })

  it('a thing that lies on no connected disk is missing only when the journal knows its end', () => {
    const absent = (lines: string[] | null, more: object = {}): Answer => tool.ask({ of: 'absent', item: 'a', lines, ...more })[0]!
    for (const end of ['przywrocenie', 'usuniecie']) expect(absent([moved, line(end)]), end).toEqual({ code: 'brak', text: 'Nie ma tej rzeczy w kwarantannie.' })
    for (const lies of [[moved], [moved, partly({ files: 3, bytes: 300 })]]) {
      const { code, text } = absent(lies)
      // „brak” tells the window that it is gone.
      expect(code).toBe('blad')
      expect(text).toBe('Ta rzecz leży w kwarantannie na dysku, który nie jest teraz podłączony albo nie daje się odczytać (miał literę C:). Podłącz go i spróbuj jeszcze raz.')
    }
    expect(absent([moved], { others: true }).text).toBe('Ta rzecz leży w kwarantannie na dysku, który nie jest teraz podłączony albo nie daje się odczytać. Podłącz go i spróbuj jeszcze raz.')
    // The journal is shortened, damaged or from before the program was installed anew.
    expect(absent([moved], { item: 'b' })).toMatchObject({ code: 'nie-wiadomo', text: expect.stringMatching(/^Nie wiadomo, gdzie jest ta rzecz: .*dziennik nic o niej nie mówi\. /) })
    expect(absent(null)).toMatchObject({ code: 'nie-wiadomo', text: expect.stringMatching(/^Nie wiadomo, gdzie jest ta rzecz: .*dziennika nie da się teraz odczytać\. /) })
  })

  it('a cleaning of Windows is told as it ended', () => {
    const cleaned = (kind: string, exit: number, letters = ['C']): Answer => tool.ask({ of: 'cleaned', kind, exit, letters })[0]!
    const [ok, unexpected, still] = [0, 1, 68]
    expect(cleaned('recycle-bin', ok!)).toMatchObject({ text: 'Opróżniono Kosz na dysku C:', ok: true })
    expect(cleaned('recycle-bin', ok!, ['C', 'D'])).toMatchObject({ asked: 'Opróżnienie Kosza na dyskach C:, D:, bez cofnięcia', text: 'Opróżniono Kosz na dyskach C:, D:' })
    expect(cleaned('windows-old', ok!)).toMatchObject({ text: 'Usunięto poprzedniego Windowsa z dysku C:' })
    expect(cleaned('component-cleanup', ok!)).toMatchObject({ text: 'Posprzątano zastąpione wersje składników Windowsa na dysku C:' })
    expect(cleaned('recycle-bin', unexpected!, ['C', 'D'])).toMatchObject({ text: 'Opróżnianie Kosza na dyskach C:, D: nie udało się w całości', ok: false })
    for (const kind of ['windows-old', 'component-cleanup']) expect(cleaned(kind, still!), kind).toMatchObject({ text: expect.stringMatching(/ (na|z) dysku C: \(Windows jeszcze pracował, gdy program przestał czekać\)$/), ok: true })
  })
})
