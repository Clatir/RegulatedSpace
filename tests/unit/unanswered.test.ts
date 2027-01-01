/** How the things of a part without an answer are told apart (src/main/quarantine/unanswered.ts). */
import { describe, expect, it } from 'vitest'
import type { HelperReply } from '@shared/protocol'
import type { JournalEntry, PutItem, QuarantineItem } from '@shared/quarantine'
import { began, foundBack, foundThere, unanswered } from '../../src/main/quarantine/unanswered'

const put = (path: string): PutItem => ({ path, record: 0, seq: 0, bytes: 1, files: 1 })
const lies = (id: string, path: string, more: Partial<QuarantineItem> = {}): QuarantineItem => ({ id, path, dir: false, bytes: 1, files: 1, movedAt: Date.now() + 1, expired: false, reason: '', ...more })
const line = (path: string, more: Partial<JournalEntry> = {}): JournalEntry => ({ id: path, at: Date.now() + 5, what: 'przywrocenie', summary: '', path, files: 1, bytes: 1, ok: true, undo: null, ...more })
const none = new Set<string>()

describe('a part without an answer', () => {
  it('is none where the command was refused or never sent', () => {
    const no = (o: Partial<HelperReply>): HelperReply => ({ re: 1, ok: false, error: 'Nie.', ...o }) as HelperReply
    expect([no({}), no({ code: 'blad' }), no({ code: 'blad', lost: true })].map(unanswered)).toEqual([true, true, true])
    expect([no({ code: 'zajete' }), no({ code: 'odmowa' }), no({ code: 'blad', sent: false }), no({ code: 'blad', lost: true, sent: false })].map(unanswered)).toEqual([false, false, false, false])
  })

  it('has on each share only what lies on that share, whatever its letter', () => {
    const shares: Record<string, string> = { M: '\\\\serwer\\filmy', N: '\\\\serwer\\dane', P: '\\\\serwer\\dane' }
    const at = (path: string): string => shares[path[0]!]!
    const [m, n] = [put('M:\\film\\a.mkv'), put('N:\\film\\a.mkv')]
    const found = (q: QuarantineItem) => [...foundThere([m!, n!], [q], none, began(), at)].map(([i, x]) => [i.path, x.id])
    expect(found(lies('siec-1', 'P:\\film\\a.mkv', { share: '\\\\SERWER\\dane' }))).toEqual([[n!.path, 'siec-1']])
    expect(found(lies('siec-1', 'P:\\film\\a.mkv'))).toEqual([[n!.path, 'siec-1']])
    // The letter is that of another share by now.
    expect(found(lies('siec-1', 'M:\\film\\a.mkv', { share: '\\\\serwer\\dane' }))).toEqual([[n!.path, 'siec-1']])
  })

  it('takes two seconds of a rounded clock only for network disks', () => {
    const a = put('Z:\\a')
    const before = (share?: () => string) => foundThere([a], [lies('q1', a.path, { movedAt: Date.now() - 1000 })], none, began(), share).size
    expect([before(), before(() => '\\\\serwer\\dane')]).toEqual([0, 1])
  })

  it('on the way back leaves out the places of the parts before, and a line that names its thing speaks for itself', () => {
    const since = began()
    const from = (): string => 'C:\\a.txt'
    const both = [line('C:\\a (przywrócone).txt'), line('C:\\a.txt')]
    expect([...foundBack(['2'], both, from, since, ['C:\\A.txt'])]).toEqual([['2', 'C:\\a (przywrócone).txt']])
    expect([...foundBack(['2'], both, from, since, [])]).toEqual([['2', 'C:\\a.txt']])
    expect([...foundBack(['1', '2'], [line('D:\\x.txt', { item: '2' }), line('C:\\a.txt', { item: 'inna' })], from, since, [])]).toEqual([['2', 'D:\\x.txt']])
  })

  it('of two thousand things is looked through in a moment', () => {
    const names = Array.from({ length: 2000 }, (_, i) => `C:\\Users\\Test\\AppData\\Local\\Temp\\bardzo długa nazwa folderu\\${i}`)
    const since = began()
    const t = performance.now()
    // Nothing agrees, which is the longest way.
    expect(foundBack(names.map((_, i) => `${i}`).reverse(), names.map((n) => line(`${n}.tmp`)), (id) => `${names[+id]!}.x`, since, []).size).toBe(0)
    expect(foundThere(names.map((n) => put(`${n}.x`)), names.map((n, i) => lies(`q${i}`, `${n}.tmp`)), none, since).size).toBe(0)
    expect(performance.now() - t).toBeLessThan(500)
  })
})
