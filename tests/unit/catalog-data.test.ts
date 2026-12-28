/** The catalog as data: what must be true of every category, whoever adds the next one (D32–D37, spec 3 and 9). */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATALOG, categoryOf, ownersOf, programName } from '@shared/catalog'
import { TOKENS } from '@shared/catalog/types'
import { segmentsOf } from '@scan/catalog'
import { WORTH } from '@scan/places'

const HOME = 'C:\\Users\\Test'
const places = { LOCALAPPDATA: `${HOME}\\AppData\\Local`, APPDATA: `${HOME}\\AppData\\Roaming`, USERPROFILE: HOME, PROGRAMDATA: 'C:\\ProgramData', WINDIR: 'C:\\Windows', sid: 'S-1-5-21-1' }
const all = CATALOG.flatMap((c) => c.places.map((p) => ({ c, p, path: `C:\\${segmentsOf(p, places, 'C:\\')!.join('\\')}` })))

describe('cleaning catalog', () => {
  it('no place with a line of its own in „Do zrobienia” is also in the sum of the safe ones', () => {
    const safe = CATALOG.filter((c) => c.group === 'bezpieczne').flatMap((c) => c.places).filter((p) => p.startsWith('%WINDIR%') || p.startsWith('*:')).map((p) => p.replace('%WINDIR%', 'Windows').replace(/^\*:\\/, '').toLowerCase())
    expect(safe.length).toBeGreaterThan(0)
    for (const w of WORTH.map((x) => x.toLowerCase())) expect(safe.filter((p) => p === w || p.startsWith(`${w}\\`)), w).toEqual([])
  })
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
      if (c.group === 'bezpieczne') expect(c.sources, c.id).not.toEqual([])
      for (const { url } of c.sources) {
        expect(url, c.id).toMatch(makers)
        // A forum of the maker is not the maker; the blog of its engineers is.
        expect(url.replace('https://techcommunity.microsoft.com/blog/', ''), c.id).not.toMatch(/answers|\/thread\/|\/questions\/|community/)
      }
    }
  })

  it('keeps shaders, downloads and what signs the user out away from the safe group', () => {
    for (const { c, p } of all) {
      if (/shader|D3DSCache|DXCache|GLCache|Downloads/i.test(p)) expect(c.group, p).toBe('do-przejrzenia')
      if (/cookies|History|Visited Links|Login|Web Data|places\.sqlite/i.test(p)) expect(c, p).toMatchObject({ group: 'do-przejrzenia', sensitive: true })
    }
    for (const c of CATALOG.filter((x) => x.sensitive)) expect(c.group).toBe('do-przejrzenia')
  })

  it('says what the source and the program itself do say', () => {
    const c = (id: string) => categoryOf(id)!
    // A page about reading aloud said nothing of the stored pages.
    for (const id of ['edge-cache', 'edge-cookies']) expect(c(id).sources.map((s) => s.url)).toEqual(['https://support.microsoft.com/en-us/edge/view-and-delete-browser-history-in-microsoft-edge'])
    expect(c('temp').sources[0]!.url).toContain('/cleanmgr')
    // The previous versions go at once, so going back may reach further than one.
    expect(c('component-store').effect).toMatch(/cofnąć się dalej/)
    expect(c('component-store').sources).toHaveLength(2)
    // What the browser starts anew takes the old name, and ours comes back under another.
    for (const x of CATALOG.filter((x) => x.sensitive)) expect(x.back, x.id).toMatch(/tylko do czasu, aż uruchomisz przeglądarkę/)
    expect(c('browser-history').effect).toMatch(/lista pobranych plików/)
    expect(c('browser-history').effect).not.toMatch(/nie podpowie/)
    expect(c('spotify-cache').effect).toMatch(/ręcznie/)
  })

  it('knows whose every place is, and calls programs by their names', () => {
    for (const x of CATALOG.filter((x) => x.ownerOf)) {
      const each = x.places.map((p) => ownersOf(x, p))
      expect(each.every((o) => o.length === 1), x.id).toBe(true)
      expect([...new Set(each.flat())].sort()).toEqual([...x.owner].sort())
    }
    expect(ownersOf(categoryOf('browser-history')!, '%LOCALAPPDATA%\\Microsoft\\Edge\\User Data\\*\\History')).toEqual(['msedge'])
    expect(ownersOf(categoryOf('steam-cache')!, categoryOf('steam-cache')!.places[0]!)).toEqual(['steam', 'steamwebhelper'])
    for (const o of new Set(CATALOG.flatMap((x) => x.owner))) expect(programName(o), o).toMatch(/^[A-Z][a-z]+( [A-Z][A-Za-z]+)*$|^instalator |^okno /)
    expect(programName('Chrome')).toBe('Chrome')
  })

  it('lets only what the user downloaded be picked one by one', () => expect(CATALOG.filter((x) => x.pick).map((x) => x.id)).toEqual(['downloads']))

  it('never names a place that must stay', () => {
    const never = [
      // Whoever has a processor or a card of AMD may have a folder of the same name.
      /^C:\\AMD(\\|$)/i,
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
