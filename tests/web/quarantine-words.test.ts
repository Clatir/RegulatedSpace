/** What the page „Kwarantanna” says about time, order and the journal. */
import { describe, expect, it } from 'vitest'
import { QUARANTINE_DAYS, type JournalEntry, type QuarantineItem } from '@shared/quarantine'
import { BIN_ORDER, findInQuarantine, journalRoom, journalUndo, journalWhat, leftWords, progressWords, returnWords, sortQuarantine, totalsOf } from '../../src/renderer/features/quarantine/words'

const DAY = 24 * 60 * 60_000
const NOW = 100 * DAY
const item = (id: string, days: number, o: Partial<QuarantineItem> = {}): QuarantineItem => ({ id, path: `C:\\${id}`, dir: false, bytes: 10, files: 1, movedAt: NOW - days * DAY, expired: days >= QUARANTINE_DAYS, reason: '', ...o })

describe('leftWords', () => {
  it('counts the days that are left', () => {
    expect(leftWords(item('a', 0), NOW)).toBe('zostało 14\u00a0dni')
    expect(leftWords(item('a', 12.5), NOW)).toBe('zostały 2\u00a0dni')
    expect(leftWords(item('a', 13.5), NOW)).toBe('został 1\u00a0dzień')
  })
  it('says what the service says about the end of the time', () => {
    expect(leftWords(item('a', 20), NOW)).toBe('gotowe do usunięcia')
    expect(leftWords(item('a', 20, { expired: false }), NOW)).toBe('został 1\u00a0dzień')
  })
})

describe('the list of the quarantine', () => {
  it('has what is ready on top, then what ends first', () => {
    expect(sortQuarantine([item('new', 1), item('ready-new', 15), item('soon', 10), item('ready-old', 30)]).map((i) => i.id)).toEqual(['ready-old', 'ready-new', 'soon', 'new'])
  })
  it('adds up files and bytes', () => expect(totalsOf([item('a', 1, { bytes: 5, files: 2 }), item('b', 1)])).toEqual({ files: 3, bytes: 15 }))
})

describe('what comes back after a removal for good', () => {
  const GB = 1024 ** 3
  const own = item('a', 20, { bytes: 4 * GB })
  const shared = item('b', 20, { bytes: 5 * GB, shared: true })
  it('is said only when a file has a name outside the quarantine', () => expect(returnWords([own])).toBeNull())
  it('promises the rest and names what nobody knows', () => {
    expect(returnWords([own, shared])).toBe('Wróci 4,0\u00a0GB. Reszta to 1\u00a0pozycja, 5,0\u00a0GB: tam są pliki, które mają też inne nazwy, więc nie wiadomo, ile miejsca wróci.')
    expect(returnWords([shared, { ...shared, id: 'c' }])).toBe('Są tu pliki, które mają też inne nazwy, więc nie wiadomo, ile miejsca wróci.')
  })
})

const entry = (o: Partial<JournalEntry>): JournalEntry => ({ id: 'j', at: 0, what: 'przeniesienie', summary: '', path: null, files: 1, bytes: 1024, ok: true, undo: null, ...o })

describe('the journal', () => {
  it('writes a size only where the entry is about space', () => {
    expect(journalRoom(entry({}))).toBe('1,0\u00a0KB')
    // Its server has a bin of its own.
    expect(journalRoom(entry({ what: 'usuniecie', mayStay: true }))).toBe('nie wiadomo')
    expect(journalWhat(entry({ what: 'usuniecie', of: { id: 'siec-1', movedAt: 1 } }))).toBe('Usunięcie z kwarantanny')
    expect(journalWhat(entry({ what: 'usuniecie' }))).toBe('Usunięcie trwałe')
    expect(journalRoom(entry({ what: 'zmiana', files: 0, bytes: 0 }))).toBe('nie dotyczy')
    expect(journalRoom(entry({ what: 'odinstalowanie', files: 0, bytes: 0 }))).toBe('nie wiadomo')
  })
  it('says whether and where something can be taken back', () => {
    expect(journalUndo(entry({ undo: { kind: 'kwarantanna', id: 'q1' } }), new Set(['q1']))).toBe('tak, z kwarantanny')
    expect(journalUndo(entry({ undo: { kind: 'kwarantanna', id: 'q1' } }), new Set())).toBe('już nie')
    expect(journalUndo(entry({ undo: { kind: 'kwarantanna', id: 'q1' } }), null)).toBe('nie wiadomo')
    expect(journalUndo(entry({ what: 'zmiana', undo: { kind: 'zmiana', id: 'c1' } }), null)).toBe('tak, w „Co zamula”')
    expect(journalUndo(entry({ what: 'usuniecie' }), null)).toBe('nie')
  })
})

describe('what is under way', () => {
  it('counts files where it can, says when only Windows can say no, and never counts what nobody knows', () => {
    const at = (what: Parameters<typeof progressWords>[0]['what'], o = {}) => progressWords({ what, done: 0, total: 0, ...o })
    expect(at('usuwanie', { done: 1, total: 2, files: { done: 25, total: 100 } })).toEqual({ text: 'Usuwam trwale: 25 z 100\u00a0plików', share: 25, stops: true })
    expect(at('przeniesienie', { done: 2, total: 8 })).toEqual({ text: 'Przenoszę do kwarantanny: 2 z 8', share: 25, stops: true })
    expect(at('przeniesienie', { total: 1 })).toEqual({ text: 'Przenoszę do kwarantanny…', share: null, stops: false })
    expect(at('zgoda', { total: 9 })).toMatchObject({ share: null, stops: false })
    expect(at('kolejka', { files: { done: 0, total: 9 } })).toEqual({ text: 'Zgoda jest. Czekam, aż skończy się inna praca w kwarantannie…', share: null, stops: true })
    // Nothing goes yet, so there are no files to count: the things that were looked at are.
    expect(at('sprawdzanie', { done: 750, total: 3000, files: { done: 0, total: 300_000 } })).toEqual({ text: 'Zgoda jest. Sprawdzam, czy nic się nie zmieniło: 750 z 3\u00a0000', share: 25, stops: true })
    expect(at('sprawdzanie', { total: 1, files: { done: 0, total: 9 } })).toEqual({ text: 'Zgoda jest. Sprawdzam, czy nic się nie zmieniło…', share: null, stops: true })
    // One huge file: nothing to count, and still something to stop.
    expect(at('usuwanie', { total: 1 })).toMatchObject({ share: null, stops: true })
    expect(at('usuwanie', { total: 5, far: true })).toEqual({ text: 'Usuwam z dysku sieciowego…', share: null, stops: false })
  })
})

describe('finding and ordering what lies there', () => {
  const at = (path: string, bytes: number, movedAt: number, expired = false, reason = 'Usunięte z ekranu „Dysk”') => ({ id: path, path, dir: false, files: 1, bytes, movedAt, expired, reason }) as QuarantineItem
  const all = [at('C:\\Zdjęcia\\lot.mp4', 40, 3), at('C:\\Gry\\a.pak', 900, 9, true), at('C:\\Temp\\b.tmp', 5, 2, false, 'Czyszczenie: Pliki tymczasowe'), at('C:\\Temp\\c.tmp', 7, 5, true)]
  const paths = (items: readonly QuarantineItem[]) => items.map((i) => i.path.slice(-5))
  it('the usual order has what is ready first and in both the longest waiting on top; a header turns it', () => {
    expect(paths(sortQuarantine(all))).toEqual(['c.tmp', 'a.pak', 'b.tmp', 't.mp4'])
    expect(paths(sortQuarantine(all, { ...BIN_ORDER, desc: true }))).toEqual(['t.mp4', 'b.tmp', 'a.pak', 'c.tmp'])
    expect(paths(sortQuarantine(all, { key: 'bytes', desc: true }))).toEqual(['a.pak', 't.mp4', 'c.tmp', 'b.tmp'])
  })
  it('finds by the place and by the reason, without Polish letters too', () => {
    expect(paths(findInQuarantine(all, 'zdjecia'))).toEqual(['t.mp4'])
    expect(paths(findInQuarantine(all, 'tymczasowe temp'))).toEqual(['b.tmp'])
    expect(findInQuarantine(all, '  ')).toBe(all)
  })
})
