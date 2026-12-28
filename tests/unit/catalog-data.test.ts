/** The catalog as data: what must be true of every category, whoever adds the next one (D32–D37, spec 3 and 9). */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATALOG } from '@shared/catalog'
import { TOKENS } from '@shared/catalog/types'
import { segmentsOf } from '@scan/catalog'

const HOME = 'C:\\Users\\Test'
const places = { LOCALAPPDATA: `${HOME}\\AppData\\Local`, APPDATA: `${HOME}\\AppData\\Roaming`, USERPROFILE: HOME, PROGRAMDATA: 'C:\\ProgramData', WINDIR: 'C:\\Windows', sid: 'S-1-5-21-1' }
const all = CATALOG.flatMap((c) => c.places.map((p) => ({ c, p, path: `C:\\${segmentsOf(p, places, 'C:\\')!.join('\\')}` })))

describe('cleaning catalog', () => {
  it('has unique ids and says everything the screen shows', () => {
    expect(new Set(CATALOG.map((c) => c.id)).size).toBe(CATALOG.length)
    expect(new Set(CATALOG.map((c) => c.name)).size).toBe(CATALOG.length)
    for (const c of CATALOG) {
      expect(c.id).toMatch(/^[a-z0-9-]+$/)
      expect(c.places.length, c.id).toBeGreaterThan(0)
      for (const text of [c.name, c.family, c.effect, c.back]) expect(text.trim().length, c.id).toBeGreaterThanOrEqual(3)
      for (const text of [c.effect, c.back]) expect(text, c.id).toMatch(/\.$/)
      for (const o of c.owner) expect(o, c.id).not.toMatch(/\.exe$/i)
    }
  })

  it('asks only about owners the helper knows', () => {
    const helper = readFileSync('helper/src/Inventory/OpenPrograms.cs', 'utf8')
    const list = (name: string): string[] => [...new RegExp(`string\\[\\] ${name} =\\s*\\{([^}]*)\\}`).exec(helper)![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!)
    expect([...list('Owners'), ...list('OfWindows')].sort()).toEqual([...new Set(CATALOG.flatMap((c) => c.owner))].sort())
  })

  it('takes from the Windows folder only what the helper lets out of it', () => {
    const helper = readFileSync('helper/src/Common/WindowsPlaces.cs', 'utf8')
    const list = (name: string): string[] => [...new RegExp(`string\\[\\] ${name} =\\s*\\{([^}]*)\\}`).exec(helper)![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!.replaceAll('\\\\', '\\'))
    const mine = CATALOG.filter((c) => c.how === 'kwarantanna').flatMap((c) => c.places).filter((p) => p.startsWith('%WINDIR%\\')).map((p) => p.slice('%WINDIR%\\'.length))
    expect([...list('Folders').map((f) => `${f}\\*`), ...list('Files')].sort()).toEqual([...mine].sort())
    expect(list('Folders').join().toLowerCase()).not.toMatch(/winsxs|system32|installer|servicing|assembly/)
  })

  it('calls nothing safe without a source of the maker', () => {
    const makers = /^https:\/\/([a-z0-9-]+\.)*(microsoft\.com|google\.com|mozilla\.org|epicgames\.com|adobe\.com|spotify\.com)\//
    for (const c of CATALOG) {
      if (c.group === 'bezpieczne') expect(c.source, c.id).not.toBeNull()
      if (c.source) expect(c.source.url, c.id).toMatch(makers)
      // A forum of the maker is not the maker.
      if (c.source) expect(c.source.url, c.id).not.toMatch(/answers|\/thread\/|\/questions\/|community/)
    }
  })

  it('keeps shaders, downloads and what signs the user out away from the safe group', () => {
    for (const { c, p } of all) {
      if (/shader|D3DSCache|DXCache|GLCache|Downloads/i.test(p)) expect(c.group, p).toBe('do-przejrzenia')
      if (/cookies|History|Visited Links|Login|Web Data|places\.sqlite/i.test(p)) expect(c, p).toMatchObject({ group: 'do-przejrzenia', sensitive: true })
    }
    for (const c of CATALOG.filter((x) => x.sensitive)) expect(c.group).toBe('do-przejrzenia')
  })

  it('never names a place that must stay', () => {
    const never = [
      /\\Windows\\(Installer|Prefetch|System32|SysWOW64|servicing|Fonts|assembly|Boot)(\\|$)/i,
      /\\WinSxS\\/i,
      /\\Package Cache(\\|$)/i,
      /Login Data|logins\.json|key4\.db|places\.sqlite|Bookmarks/i,
      /OneDrive/i,
      /\\(npm-cache|\.nuget|\.gradle|\.cargo|pip|node_modules)(\\|$)/i,
      /\\(Documents|Pictures|Videos|Desktop|Saved Games)(\\|$)/i,
      /\\(Program Files( \(x86\))?|ProgramData|AppData\\(Local|Roaming|LocalLow)|Users)(\\\*)?$/i
    ]
    for (const { path } of all) for (const r of never) expect(path).not.toMatch(r)
  })

  it('leaves WinSxS, the previous Windows and the bin to Windows, and says that they do not come back', () => {
    for (const c of CATALOG) expect(c.undo, c.id).toBe(c.how === 'kwarantanna')
    expect(all.filter((x) => x.c.how !== 'kwarantanna').map((x) => x.path)).toEqual(['C:\\Windows\\WinSxS', 'C:\\Windows.old', 'C:\\$Recycle.Bin\\S-1-5-21-1\\$R*'])
  })

  it('gives every place to one category only, so that no file is counted twice', () => {
    const one = (a: string, b: string): boolean => {
      if (a === '*' || b === '*') return true
      const re = (x: string): RegExp => new RegExp(`^${x.split('*').map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i')
      return re(a).test(b) || re(b).test(a)
    }
    const clash = all.flatMap((x, i) => all.slice(i + 1).filter((y) => {
      if (x.c.id === y.c.id) return false
      const a = x.path.split('\\')
      const b = y.path.split('\\')
      return a.slice(0, Math.min(a.length, b.length)).every((s, k) => one(s, b[k]!))
    }).map((y) => `${x.p} (${x.c.id}) = ${y.p} (${y.c.id})`))
    expect(clash).toEqual([])
  })

  it('uses a drive token or a known folder at the start of every pattern', () => {
    for (const { p } of all) expect(TOKENS).toContain(/^%([A-Z]+)%\\/.exec(p)?.[1])
  })
})
