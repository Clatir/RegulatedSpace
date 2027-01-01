/** What the journal of the quarantine says of a thing, and what a removal that was broken off has still to be told of (docs/kontrakty.md 6). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { able, Tool, type Answer } from './quarantine-tool'

let tool: Tool
beforeAll(() => {
  if (able) tool = new Tool()
}, 180_000)
afterAll(() => tool?.remove())

type Sum = { files: number; bytes: number }
const line = (what: string, more: object = {}): string => JSON.stringify({ id: 'x', at: 1, what, summary: '', path: 'C:\\Users\\Test\\Folder', files: 10, bytes: 1000, ok: true, item: 'a', ...more })
const moved = line('przeniesienie')
const partly = (stayed?: Sum | null): string => line('usuniecie', { ok: false, ...(stayed !== undefined && { stayed }) })
const told = (lines: string[], o: { item?: string; first?: Sum; now?: Sum | null } = {}): Answer => tool.ask({ of: 'told', item: 'a', first: { files: 10, bytes: 1000 }, ...o, lines })[0]!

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
    expect(told([moved], { now: { files: 10, bytes: 1000 } })).toMatchObject({ owes: true, gone: { files: 0, bytes: 0 } })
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

  it('what there was before the last thing that happened to it is not guessed', () => {
    expect(told([moved])).toMatchObject({ rest: { files: 10, bytes: 1000 } })
    expect(told([moved, partly({ files: 4, bytes: 250 })])).toMatchObject({ rest: { files: 4, bytes: 250 } })
    // A line of an older version has the numbers of the whole thing and not what stayed; nor can anybody say it when it could not be counted.
    for (const unknown of [partly(), partly(null)]) expect(told([moved, unknown], { now: { files: 4, bytes: 250 } }), unknown).toMatchObject({ rest: null, owes: false })
  })
})
