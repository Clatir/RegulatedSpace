/**
 * Folders an uninstalled program left behind (D28): a pure decision over a fresh list of folders. A folder is proposed only
 * when its name is the program's own and nothing that is still installed could be using it.
 */
import type { InstalledPart, ProgramEntry } from './programs'

/** A folder of Windows where programs keep data. A person may have moved it, so its path says nothing of what it is. */
export interface DataRoot {
  path: string
  /** AppData is of one account, ProgramData of everyone. */
  whose: 'konto' | 'wszyscy'
}

export interface FolderAt {
  path: string
  /** The one it lies in, at any depth; absent = none of them. */
  root?: DataRoot
  /** The folders inside it, one level; empty when they were not asked for. */
  inside: string[]
}

export interface LeftoverPath {
  path: string
  why: string
  /** The profile of a browser: passwords, history and bookmarks are inside (D59). */
  personal?: 'przegladarka'
}

export const fold = (s: string): string => s.toLowerCase().replace(/\//g, '\\').replace(/\\+$/, '')
export const last = (path: string): string => path.slice(path.lastIndexOf('\\') + 1)

/**
 * „Edytor Pro 3.1 (x64)” → „edytorpro”: what differs between the name on the list and the name of a folder. A bare number
 * stays: „Gra 3” and „Gra 4” are two games, and the folder of one may hold its saves.
 */
export const simple = (name: string): string => bare(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const bare = (name: string): string =>
  name
    .replace(/[(\[].*?[)\]]/g, ' ')
    .replace(/[™®©]/g, ' ')
    .replace(/\b(x64|x86|64-bit|32-bit|wersja|version)\b/gi, ' ')
    .replace(/(?:^|\s)(?:v\d+(?:\.\d+)*|\d+(?:\.\d+)+)(?=\s|$)/gi, ' ')
/** The name from each of its words on, in the words of `simple`; „MyUnity” has two of them. */
const fromWords = (name: string): string[] => {
  const words = bare(name).replace(/(\p{Ll})(?=\p{Lu})/gu, '$1 ').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  return words.map((_, i) => words.slice(i).join(''))
}
const withoutForm = (name: string): string => name.replace(/\b(inc|llc|ltd|gmbh|corp|corporation|s\.?a|sp\. z o\.?o|co|limited|software|foundation|technologies)\b\.?/gi, ' ').replace(/,/g, ' ')
export const makerName = (name: string): string => simple(withoutForm(name))

/** Names many programs share: a folder called so says nothing of its owner. */
const COMMON = new Set(['microsoft', 'windows', 'google', 'apple', 'adobe', 'intel', 'nvidia', 'amd', 'packages', 'programs', 'temp', 'cache', 'common', 'commonfiles', 'data', 'games', 'gry', 'update', 'updater', 'launcher', 'setup', 'installer', 'local', 'roaming', 'default', 'user', 'users', 'public', 'steam', 'epic', 'java', 'python', 'node', 'npm', 'programy', 'aplikacje', 'apps', 'tools', 'narzedzia', 'narzędzia', 'software', 'files', 'userdata', 'mozilla', 'jetbrains', 'autodesk', 'valve', 'electronicarts', 'eagames', 'ubisoft', 'epicgames', 'gog', 'riotgames'])
export const usable = (n: string): boolean => n.length >= 4 && !COMMON.has(n.replace(/\d+$/, ''))

export type Named = Pick<ProgramEntry, 'name' | 'publisher' | 'folder'>

export function namesOf(p: Named): Set<string> {
  const out = new Set<string>()
  const maker = p.publisher ? makerName(p.publisher) : ''
  const whole = simple(p.name)
  out.add(whole)
  if (maker && whole.startsWith(maker) && whole.length > maker.length) out.add(whole.slice(maker.length))
  if (p.folder) out.add(simple(last(fold(p.folder))))
  return out
}

/** The name of the folder says the same as the name of the program: „Edytor” for „Edytor Grafiki”, but not „Praca” for „Edytor”. */
function fits(folder: string, p: Named): boolean {
  const at = simple(last(fold(folder)))
  const whole = simple(p.name)
  return usable(at) && (whole.includes(at) || (whole.length >= 4 && at.includes(whole)))
}
/**
 * Browsers by the folder of their maker below AppData (D59). `name` fits both the program on the list and its folder there, in
 * the words of `simple`; its group is the edition, each with a profile of its own. All the editions of Firefox share one. „Chrome
 * SxS” is the folder of Canary (Chromium, docs/user_data_dir.md) and „Opera Developer” is named in Opera's own blog (Japan, July
 * 2014). Opera says nowhere what the folder of „Opera beta” is called.
 */
const BROWSERS: readonly { maker: string; folder: string; name: RegExp }[] = [
  { maker: 'google', folder: 'google', name: /^(?:google)?chrome(beta|dev|canary|sxs)?$/ },
  { maker: 'microsoft', folder: 'microsoft', name: /^(?:microsoft)?edge(beta|dev)?$/ },
  { maker: 'mozilla', folder: 'mozilla', name: /^(?:mozilla)?firefox|^nightly$/ },
  { maker: 'brave', folder: 'bravesoftware', name: /^brave(?:browser)?(beta|dev|nightly)?$/ },
  { maker: 'opera', folder: 'operasoftware', name: /^opera(gx|crypto|air|developer)?(?:stable)?$/ }
]
/** The browser and its edition, for two names to be compared; null = not a browser of the list. */
const browserOf = (name: string, where: (b: (typeof BROWSERS)[number]) => boolean = () => true): string | null => {
  for (const b of BROWSERS) {
    const found = where(b) ? b.name.exec(simple(name)) : null
    if (found) return `${b.folder}\\${(found[1] ?? '').replace('sxs', 'canary')}`
  }
  return null
}
const browserAt = (path: string, root: DataRoot | undefined): string | null => {
  if (root?.whose !== 'konto') return null
  const [maker, folder, ...deeper] = path.slice(root.path.length + 1).split('\\')
  if (!maker || deeper.length) return null
  // The only one without a folder of its maker around it.
  if (!folder) return simple(maker) === 'vivaldi' ? 'vivaldi' : null
  return browserOf(folder, (b) => b.folder === simple(maker))
}
/** Whether a browser of the list keeps its profile in this very folder. */
export const browserProfile = (path: string, root: DataRoot | undefined): boolean => browserAt(path, root) !== null

/** In a shared folder of Windows itself nothing is anybody's by its name alone. */
const NEVER = new Set(['microsoft', 'windows'])

const IN_MAKERS = 'Leży w folderze wydawcy i nazywa się tak samo jak program.'
/**
 * `gone`: the program as the list had it before; `left`: what is installed now; `folders`: the folder of the installation
 * if it is still there, and everything one level below AppData and ProgramData; `hidden`: installed without a row on the list.
 */
export function leftoversOf(gone: ProgramEntry, left: readonly ProgramEntry[], folders: readonly FolderAt[], hidden: readonly InstalledPart[] = []): LeftoverPath[] {
  const at = gone.folder && fits(gone.folder, gone) ? gone.folder : null
  const mine = new Set([...namesOf({ ...gone, folder: at })].filter(usable))
  const maker = gone.publisher ? makerName(gone.publisher) : ''
  const others: (Named & { executables?: string[] })[] = [...left, ...hidden]
  const theirs = others.flatMap((p) => [...namesOf(p), ...fromWords(p.name), ...(p.folder ? fromWords(last(p.folder.replace(/\//g, '\\').replace(/\\+$/, ''))) : [])])
  const makers = others.map((p) => (p.publisher ? makerName(p.publisher) : '')).filter(Boolean)
  const makerWords = others.flatMap((p) => (p.publisher ? fromWords(withoutForm(p.publisher)) : []))
  /** The maker of something installed has the name, in full or from one of its words on. */
  const ofMaker = (name: string): boolean => makers.concat(makerWords).some((m) => m.startsWith(name))
  /**
   * „Acrobat” is the folder of „Adobe Acrobat Reader DC” too, whatever its entry says of its maker: one company signs itself in
   * several ways, and some entries name nobody. In doubt the folder is not shown, but „Plex” has nothing to do with „Perplexity”.
   */
  const taken = (name: string): boolean => theirs.some((n) => n.startsWith(name))
  /** The folder of a maker may be another program's as well when that one has the name of the maker, longer or shorter, or in its own. */
  const makerStays = (name: string): boolean => taken(name) || ofMaker(name) || makers.some((m) => m.length >= 4 && name.startsWith(m))
  const used = others.flatMap((p) => [p.folder, ...(p.executables ?? [])]).filter((x): x is string => !!x && x.includes('\\')).map(fold)
  /** Something installed lives in it, or it lies inside something installed. */
  const inUse = (path: string): boolean => {
    const at = fold(path)
    return used.some((u) => u === at || u.startsWith(`${at}\\`) || at.startsWith(`${u}\\`))
  }
  const browser = browserOf(gone.name, (b) => maker.startsWith(b.maker))
  const browsers = new Set(others.map((p) => browserOf(p.name)))
  /** Windows lists what is installed for everyone and for this account; another account may have a copy of its own. */
  const everybodys = (root: DataRoot | undefined): boolean => /^(hkcu|store):/i.test(gone.id) && root?.whose === 'wszyscy'
  const out: LeftoverPath[] = []
  const add = (path: string, why: string, root: DataRoot | undefined): void => {
    if (inUse(path) || out.some((o) => fold(path) === fold(o.path) || fold(path).startsWith(`${fold(o.path)}\\`))) return
    // The window says what the profile of a browser holds.
    if (browserProfile(path, root)) out.push({ path, why, personal: 'przegladarka' })
    else out.push({ path, why: [why, root && 'Mogą tu być Twoje zapisy i ustawienia.', everybodys(root) && 'Mogą z tego korzystać inne konta tego komputera.'].filter(Boolean).join(' ') })
  }
  for (const f of folders) {
    if (gone.folder && fold(f.path) === fold(gone.folder)) {
      // An entry may name any folder, also one with a person's own files.
      if (at) add(f.path, `Tu był zainstalowany.${f.root ? '' : ' Mogą tu być też Twoje pliki, jeśli program trzymał je u siebie.'}`, f.root)
      continue
    }
    const name = simple(last(f.path))
    if (mine.has(name) && !taken(name) && !ofMaker(name)) add(f.path, 'Nazywa się tak samo jak program.', f.root)
    // While anything of the same maker is installed, or many programs share the name, what lies there may be somebody else's.
    else if (maker && usable(maker) && name === maker && !makerStays(name)) {
      for (const inside of f.inside) {
        const own = simple(inside)
        if (mine.has(own) && !taken(own)) add(`${f.path}\\${inside}`, IN_MAKERS, f.root)
      }
    } else if (!NEVER.has(name)) {
      for (const inside of f.inside) {
        const path = `${f.path}\\${inside}`
        const whose = browserAt(path, f.root)
        // Known to be that browser's and no other's, so a name that only holds its name does not count: „Chrome Remote Desktop”.
        if (whose) {
          if (whose === browser && !browsers.has(whose)) add(path, 'To folder tej przeglądarki.', f.root)
          continue
        }
        // Many programs share the folder around it, so its maker having others installed says nothing (D59): only its own name does.
        const own = simple(inside)
        if (name === maker && COMMON.has(maker) && mine.has(own) && !taken(own) && !everybodys(f.root)) add(path, IN_MAKERS, f.root)
      }
    }
  }
  return out
}
