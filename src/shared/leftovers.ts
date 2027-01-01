/**
 * Folders an uninstalled program left behind (D28): a pure decision over a fresh list of folders. A folder is proposed only
 * when its name is the program's own and nothing that is still installed could be using it.
 */
import type { InstalledPart, ProgramEntry } from './programs'

export interface FolderAt {
  path: string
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
export function simple(name: string): string {
  return name
    .toLowerCase()
    .replace(/[(\[].*?[)\]]/g, ' ')
    .replace(/[™®©]/g, ' ')
    .replace(/\b(x64|x86|64-bit|32-bit|wersja|version)\b/g, ' ')
    .replace(/(?:^|\s)(?:v\d+(?:\.\d+)*|\d+(?:\.\d+)+)(?=\s|$)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '')
}
export const makerName = (name: string): string => simple(name.replace(/\b(inc|llc|ltd|gmbh|corp|corporation|s\.?a|sp\. z o\.?o|co|limited|software|foundation|technologies)\b\.?/gi, ' ').replace(/,/g, ' '))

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
/** Where programs keep what belongs to the person as well as what does not. */
const holdsData = (path: string): boolean => /\\(appdata|programdata)\\/i.test(path)

/**
 * `gone`: the program as the list had it before; `left`: what is installed now; `folders`: the folder of the installation
 * if it is still there, and everything one level below AppData and ProgramData; `hidden`: installed without a row on the list.
 */
export function leftoversOf(gone: ProgramEntry, left: readonly ProgramEntry[], folders: readonly FolderAt[], hidden: readonly InstalledPart[] = []): LeftoverPath[] {
  const at = gone.folder && fits(gone.folder, gone) ? gone.folder : null
  const mine = new Set([...namesOf({ ...gone, folder: at })].filter(usable))
  const maker = gone.publisher ? makerName(gone.publisher) : ''
  const others: (Named & { executables?: string[] })[] = [...left, ...hidden]
  const theirs = new Set(others.flatMap((p) => [...namesOf(p)]))
  const makers = new Set(others.map((p) => (p.publisher ? makerName(p.publisher) : '')).filter(Boolean))
  const used = others.flatMap((p) => [p.folder, ...(p.executables ?? [])]).filter((x): x is string => !!x && x.includes('\\')).map(fold)
  /** Something installed lives in it, or it lies inside something installed. */
  const inUse = (path: string): boolean => {
    const at = fold(path)
    return used.some((u) => u === at || u.startsWith(`${at}\\`) || at.startsWith(`${u}\\`))
  }
  const out: LeftoverPath[] = []
  const add = (path: string, why: string): void => {
    if (!inUse(path) && !out.some((o) => fold(path) === fold(o.path) || fold(path).startsWith(`${fold(o.path)}\\`))) out.push({ path, why: holdsData(path) ? `${why} Mogą tu być Twoje zapisy i ustawienia.` : why })
  }
  for (const f of folders) {
    if (gone.folder && fold(f.path) === fold(gone.folder)) {
      // An entry may name any folder, also one with a person's own files.
      if (at) add(f.path, `Tu był zainstalowany.${holdsData(f.path) ? '' : ' Mogą tu być też Twoje pliki, jeśli program trzymał je u siebie.'}`)
      continue
    }
    const name = simple(last(f.path))
    if (mine.has(name) && !theirs.has(name) && !makers.has(name)) add(f.path, 'Nazywa się tak samo jak program.')
    // While anything of the same maker is installed, or many programs share the name, what lies there may be somebody else's.
    else if (maker && usable(maker) && name === maker && !makers.has(name)) {
      for (const inside of f.inside) {
        const own = simple(inside)
        if (mine.has(own) && !theirs.has(own)) add(`${f.path}\\${inside}`, `Leży w folderze wydawcy i nazywa się tak samo jak program.`)
      }
    }
  }
  return out
}
