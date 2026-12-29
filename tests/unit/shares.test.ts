/** Two letters for the same folder of a server, and a share of this very computer (src/shared/shares.ts). */
import { describe, expect, it } from 'vitest'
import { quarantineFolder } from '@shared/quarantine'
import { behind, keptElsewhere, mayOverlap, netLetters, overlapWords, ownCounted, repeated, type NetLetter } from '@shared/shares'

const at = (letter: string, share: string | null, own: boolean | null = false, silent = false, folder: string | null = null): NetLetter => ({ letter, share, own, folder, silent })
const of = (letters: NetLetter[], has: (letter: string) => boolean = () => true, when: Record<string, number> = {}) => [...repeated(letters, (l) => (has(l) ? (when[l] ?? 1) : null))]

describe('netLetters', () => {
  it('takes the network disks, those that answer and those that do not', () => {
    const volumes = [{ path: 'C:\\', kind: 'internal' }, { path: 'Z:\\', kind: 'network', share: '\\\\serwer\\dane', own: false }, { path: 'y:\\', kind: 'network', share: '\\\\ten\\filmy', own: true, ownFolder: 'D:\\Filmy' }]
    const silent = [{ path: 'D:\\', detail: '' }, { path: 'X:\\', detail: '', share: null, own: null }]
    expect(netLetters({ ok: true, volumes, silent })).toEqual([at('Z', '\\\\serwer\\dane'), at('Y', '\\\\ten\\filmy', true, false, 'D:\\Filmy'), at('X', null, null, true)])
    expect(netLetters({ ok: false })).toBeNull()
    expect(netLetters({ ok: true })).toBeNull()
  })
})

it('the quarantine of a network disk has its own folder, which is known by its name too', () => {
  expect(['$RegulatedSpace.Quarantine.siec', '$RegulatedSpace.Quarantine', '$RegulatedSpace.Quarantine.obcy-1', 'Quarantine'].map(quarantineFolder)).toEqual(['własny', 'własny', 'obcy', null])
})

describe('what counts once', () => {
  it('one share under two letters: the first; a folder inside a share: the whole share', () => {
    expect(of([at('Y', '\\\\serwer\\dane'), at('Z', '\\\\SERWER\\dane\\')])).toEqual([['Z', 'Y']])
    expect(of([at('Y', '\\\\serwer\\dane\\rok'), at('Z', '\\\\serwer\\dane')])).toEqual([['Y', 'Z']])
    expect(of([at('Y', '\\\\serwer\\dane2'), at('Z', '\\\\serwer\\dane')])).toEqual([])
  })
  it('of two letters of one share the one with the newer scan, of a folder and the whole share always the whole', () => {
    const two = [at('Y', '\\\\serwer\\dane'), at('Z', '\\\\serwer\\dane')]
    expect(of(two, undefined, { Y: 5, Z: 9 })).toEqual([['Y', 'Z']])
    expect(of(two, undefined, { Y: 9, Z: 5 })).toEqual([['Z', 'Y']])
    expect(of([at('Y', '\\\\serwer\\dane\\rok'), at('Z', '\\\\serwer\\dane')], undefined, { Y: 9, Z: 5 })).toEqual([['Y', 'Z']])
  })
  it('a letter without a scan covers nothing, and one that is covered needs none', () => {
    const two = [at('Y', '\\\\serwer\\dane\\rok'), at('Z', '\\\\serwer\\dane')]
    expect(of(two, (l) => l === 'Y')).toEqual([])
    expect(of(two, (l) => l === 'Z')).toEqual([['Y', 'Z']])
    expect(of([at('Y', '\\\\serwer\\dane'), at('Z', '\\\\serwer\\dane')], (l) => l === 'Z')).toEqual([['Y', 'Z']])
  })
  it('a share of this computer never, and an unknown address always', () => {
    expect(of([at('Z', '\\\\komputer\\dane', true)], () => false)).toEqual([['Z', null]])
    expect(of([at('Y', '\\\\komputer\\dane', true), at('Z', '\\\\komputer\\dane\\x', true)])).toEqual([['Y', null], ['Z', null]])
    expect(of([at('Y', null, null), at('Z', null, null)])).toEqual([])
  })
})

describe('a share of this computer', () => {
  it('is in the sum only when its own disk is, as far as Windows says which one that is', () => {
    const share = '\\\\komputer\\dane'
    expect(ownCounted({ share: '\\\\komputer\\d$\\Filmy' }, ['C', 'D'])).toBe(true)
    expect(ownCounted({ share: '\\\\komputer\\d$' }, ['C'])).toBe(false)
    expect(ownCounted({ share }, ['C'])).toBeNull()
    expect(ownCounted({ share }, [])).toBe(false)
    expect(['C', 'D'].map((disk) => ownCounted({ share, folder: 'D:\\Filmy' }, [disk]))).toEqual([false, true])
  })
  it('its places have ordinary paths too, when its folder is known', () => {
    expect(behind('Z:\\a\\b', at('Z', null, true, false, 'D:\\Filmy'))).toBe('D:\\Filmy\\a\\b')
    expect(behind('Z:\\', at('Z', null, true, false, 'D:\\Filmy'))).toBe('D:\\Filmy')
    expect(behind('Z:\\a', at('Z', null, true, false, 'D:\\'))).toBe('D:\\a')
    expect(behind('Z:\\a', at('Z', null, true))).toBeNull()
  })
  it('of two shares of this computer a mark under one counts under the other', () => {
    const two = [at('Y', '\\\\ten\\filmy', true, false, 'D:\\Dane\\Filmy'), at('Z', '\\\\ten\\dane', true, false, 'D:\\Dane')]
    expect(keptElsewhere('Z:\\Filmy\\a', two, ['Y:\\a'])).toBe('Y:\\a')
    expect(keptElsewhere('Y:\\a', two, ['Z:\\Filmy'])).toBe('Z:\\Filmy')
    expect(keptElsewhere('Y:\\a', two, ['Z:\\Muzyka'])).toBeNull()
    // A folder of the same name on another computer is another folder, whether the folder of the share is known or not.
    const nas = at('N', '\\\\nas\\dane')
    for (const own of [two[1]!, at('Z', '\\\\ten\\dane', true)]) {
      expect(keptElsewhere('Z:\\Filmy', [own, nas], ['N:\\Filmy']), String(own.folder)).toBeNull()
      expect(keptElsewhere('N:\\Filmy', [own, nas], ['Z:\\Filmy']), String(own.folder)).toBeNull()
    }
    expect(keptElsewhere('Z:\\Filmy', [at('Z', null, null), nas], ['N:\\Filmy'])).toBe('N:\\Filmy')
  })
  it('what is marked under its letter is found on the ordinary disk too', () => {
    const kept = (path: string, keep: string, share = '\\\\komputer\\dane', own: boolean | null = true) => keptElsewhere(path, [at('Z', share, own)], [keep])
    // The thing itself, the folder that holds it, and what lies in it.
    for (const path of ['C:\\Dane\\Filmy', 'D:\\x\\filmy', 'C:\\Dane\\Filmy\\a.mkv']) expect(kept(path, 'Z:\\Filmy'), path).toBe('Z:\\Filmy')
    expect(kept('C:\\Dane\\Filmy', 'Z:\\Filmy\\a.mkv')).toBe('Z:\\Filmy\\a.mkv')
    // The whole share: by its name, or by its letter where Windows says it.
    expect(kept('C:\\Dane\\x.txt', 'Z:\\')).toBe('Z:\\')
    expect(kept('C:\\Inne\\x.txt', 'Z:\\')).toBeNull()
    expect(kept('D:\\Inne\\x.txt', 'Z:\\', '\\\\komputer\\d$')).toBe('Z:\\')
    expect(kept('C:\\Inne\\x.txt', 'Z:\\', '\\\\komputer\\d$')).toBeNull()
    expect(kept('C:\\Muzyka', 'Z:\\Filmy')).toBeNull()
    expect(kept('C:\\Filmy', 'Z:\\Filmy', '\\\\serwer\\dane', false)).toBeNull()
    expect(kept('C:\\Filmy', 'Z:\\Filmy', undefined, null)).toBe('Z:\\Filmy')
    // A mark on an ordinary disk is no matter of this.
    expect(kept('C:\\Filmy', 'D:\\Filmy')).toBeNull()
  })
})

describe('what may be counted twice', () => {
  it('two different shares of one server, whatever way it is named, and what nobody can tell apart', () => {
    expect(mayOverlap([at('Y', '\\\\serwer\\dane'), at('Z', '\\\\serwer\\foto'), at('X', '\\\\nas\\foto')])).toEqual(['Y', 'Z'])
    expect(mayOverlap([at('Y', '\\\\serwer\\dane'), at('Z', '\\\\Serwer.firma.local\\foto')])).toEqual(['Y', 'Z'])
    expect(mayOverlap([at('Y', '\\\\serwer\\dane'), at('Z', '\\\\192.168.1.5\\foto')])).toEqual(['Y', 'Z'])
    expect(mayOverlap([at('Y', '\\\\serwer\\dane'), at('Z', null, null)])).toEqual(['Y', 'Z'])
    expect(mayOverlap([at('Y', '\\\\serwer\\dane'), at('Z', '\\\\nas\\dane')])).toEqual([])
    expect(mayOverlap([at('Y', '\\\\10.0.0.1\\dane'), at('Z', '\\\\10.0.0.2\\dane')])).toEqual([])
  })
  it('is said in one sentence', () => {
    expect(overlapWords(['Y', 'Z'])).toBe('Dyski sieciowe Y: i Z: mogą częściowo pokazywać te same pliki. Takie pliki są tu wtedy policzone więcej niż raz.')
    expect(overlapWords([])).toBeNull()
  })
})
