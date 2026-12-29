import { describe, expect, it } from 'vitest'
import { bootEffect } from '@shared/effect'
import type { BootRow } from '@shared/slow'

const HOUR = 3600_000
const boot = (hour: number, seconds: number | null, kind: BootRow['kind'] = 'pelny'): BootRow => ({ at: hour * HOUR, ms: seconds === null ? null : seconds * 1000, mainMs: null, kind })
const change = (id: string, hour: number) => ({ id, at: hour * HOUR })

describe('the effect of a change on the start of Windows', () => {
  it('a service that only starts otherwise waits for a full start: with the fast one it goes on as it was', () => {
    const fast = [boot(10, 20, 'szybki'), boot(20, 20, 'szybki'), boot(40, 20, 'szybki'), boot(50, 20, 'szybki')]
    const waits = { ...change('a', 35), atRestart: true as const }
    expect(bootEffect('a', [change('a', 35)], fast).verdict).toBe('bez-zmian')
    expect(bootEffect('a', [waits], fast)).toMatchObject({ verdict: 'za-malo', after: null })
    expect(bootEffect('a', [waits], [...fast, boot(60, 40), boot(70, 12, 'szybki'), boot(80, 12, 'szybki')])).toMatchObject({ kind: 'szybki', verdict: 'lepiej', after: { ms: 12_000, count: 2 } })
  })
  it('compares typical starts before and after', () => {
    const r = bootEffect('a', [change('a', 35)], [boot(10, 60), boot(20, 90), boot(30, 62), boot(40, 40), boot(50, 44)])
    expect(r).toEqual({ kind: 'pelny', before: { ms: 62_000, count: 3 }, after: { ms: 42_000, count: 2 }, verdict: 'lepiej', together: [] })
  })

  it('says nothing about help after one start', () => {
    expect(bootEffect('a', [change('a', 35)], [boot(10, 60), boot(20, 60), boot(40, 20)])).toMatchObject({ verdict: 'za-malo', after: { count: 1 } })
    expect(bootEffect('a', [change('a', 35)], [])).toMatchObject({ kind: null, verdict: 'za-malo' })
    expect(bootEffect('brak', [], [boot(1, 1)])).toMatchObject({ verdict: 'za-malo' })
  })

  it('does not call the usual spread a success or a failure', () => {
    const before = [boot(10, 60), boot(20, 62), boot(30, 61)]
    expect(bootEffect('a', [change('a', 35)], [...before, boot(40, 59), boot(50, 60)]).verdict).toBe('bez-zmian')
    expect(bootEffect('a', [change('a', 35)], [...before, boot(40, 30), boot(50, 63)]).verdict).toBe('bez-zmian')
    expect(bootEffect('a', [change('a', 35)], [...before, boot(40, 80), boot(50, 85)]).verdict).toBe('gorzej')
  })

  it('never compares a fast start with a full one, and skips starts without a measurement', () => {
    const r = bootEffect('a', [change('a', 35)], [boot(10, 60), boot(20, 60), boot(40, 12, 'szybki'), boot(50, 12, 'szybki'), boot(55, null)])
    expect(r).toMatchObject({ verdict: 'za-malo' })
    expect(bootEffect('a', [change('a', 35)], [boot(5, 20, 'szybki'), boot(6, 20, 'szybki'), boot(20, 60), boot(40, 12, 'szybki'), boot(50, 12, 'szybki')])).toMatchObject({ kind: 'szybki', verdict: 'lepiej' })
  })

  it('names the changes made together and stops at the next one', () => {
    const changes = [change('a', 25), change('b', 26), change('c', 45)]
    const boots = [boot(10, 60), boot(20, 60), boot(30, 50), boot(40, 50), boot(50, 20), boot(60, 20)]
    expect(bootEffect('a', changes, boots)).toMatchObject({ before: { ms: 60_000, count: 2 }, after: { ms: 50_000, count: 2 }, together: ['b'] })
    expect(bootEffect('c', changes, boots)).toMatchObject({ before: { ms: 50_000, count: 2 }, after: { ms: 20_000, count: 2 }, together: [] })
  })
})
