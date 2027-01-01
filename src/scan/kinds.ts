/** What kind of thing a file is (D13). The place decides first, then the extension; whatever neither knows is „inne”. */
import type { KindId } from '@shared/api'
import { serverFolder } from '@shared/net'
import { F } from '@shared/scanFormat'
import { endingAt, Endings } from './endings'
import { childNamed, childrenOf, findPath, fold, type Tree } from './tree'
import { isQuarantine, nameOf, type Scan } from './scan'

export const KIND_NAME: Record<KindId, string> = {
  gry: 'Gry',
  filmy: 'Filmy i nagrania',
  zdjecia: 'Zdjęcia i grafika',
  muzyka: 'Muzyka i dźwięk',
  programy: 'Programy',
  system: 'Windows i system',
  dokumenty: 'Dokumenty',
  kod: 'Kod i projekty',
  archiwa: 'Archiwa i instalatory',
  maszyny: 'Maszyny wirtualne',
  kosz: 'Kosz',
  kwarantanna: 'Kwarantanna',
  inne: 'Inne'
}

/** The order of the columns below; a node keeps the index of its kind. */
export const KINDS = Object.keys(KIND_NAME) as KindId[]
const K = Object.fromEntries(KINDS.map((k, i) => [k, i])) as Record<KindId, number>

const EXT: Partial<Record<KindId, string>> = {
  filmy: 'mp4 mkv avi mov wmv webm m4v mpg mpeg ts m2ts mts flv vob 3gp ogv',
  zdjecia: 'jpg jpeg png gif bmp tif tiff webp heic heif avif raw cr2 cr3 nef arw dng orf rw2 psd psb ai svg xcf blend',
  muzyka: 'mp3 flac wav aac m4a ogg oga opus wma aiff aif mid midi',
  dokumenty: 'pdf doc docx xls xlsx xlsm ppt pptx odt ods odp rtf txt md epub mobi csv one pst ost eml msg tex pages numbers key',
  archiwa: 'zip rar 7z tar gz tgz bz2 xz zst cab iso img msi msix msixbundle appx appxbundle msu wim esd',
  maszyny: 'vhd vhdx vmdk vdi qcow2 avhdx vmem vmrs vsv',
  kod: 'js mjs cjs jsx tsx py ipynb java class jar kt c h cpp hpp cc cs go rs php rb swift lua sql sh ps1 psm1 vue svelte css scss html htm json yaml yml toml pdb obj lib',
  programy: 'exe dll sys ocx'
}
const BY_EXT = new Map<string, number>()
for (const [kind, list] of Object.entries(EXT)) for (const e of list.split(' ')) BY_EXT.set(e, K[kind as KindId])

/** Folders right under the root of a disk. */
const ROOT: Record<string, KindId> = {
  windows: 'system',
  'windows.old': 'system',
  '$windows.~bt': 'system',
  '$windows.~ws': 'system',
  '$winreagent': 'system',
  '$sysreset': 'system',
  '$getcurrent': 'system',
  recovery: 'system',
  'system volume information': 'system',
  perflogs: 'system',
  boot: 'system',
  '$recycle.bin': 'kosz',
  'program files': 'programy',
  'program files (x86)': 'programy',
  programdata: 'programy',
  xboxgames: 'gry',
  steamlibrary: 'gry',
  'riot games': 'gry',
  'epic games': 'gry',
  'gog games': 'gry'
}
const ROOT_FILES = new Set(['pagefile.sys', 'swapfile.sys', 'hiberfil.sys', 'dumpstack.log', 'dumpstack.log.tmp', 'bootmgr', 'bootnxt', 'bootsect.bak'])

/** Where launchers keep games, below a known folder. */
const GAMES_UNDER_PROGRAMS = ['steam\\steamapps', 'epic games', 'gog galaxy\\games', 'ea games', 'electronic arts', 'origin games', 'ubisoft\\ubisoft game launcher\\games', 'rockstar games', 'riot games', 'battle.net\\games', 'modifiablewindowsapps']

/** A folder with one of these in it is code. In a second working copy that git itself made `.git` is a file. */
const REPOSITORY = new Set(['.git', '.hg', '.svn'])
const PROJECT = new Set(['node_modules', '.venv', '__pycache__'])
/** Folders of Windows and of programs: what lies in them came with a program, whoever has a repository around them. */
const OF_PROGRAMS = new Set(['windows', 'program files', 'program files (x86)', 'programdata', 'appdata'])
export const ofPrograms = (s: Scan, i: number): boolean => (s.flags[i]! & F.DIR) !== 0 && OF_PROGRAMS.has(fold(nameOf(s, i)))

/** Whether this node makes the folder it lies in one of code; the only definition, for the kinds here and for the cleaning. */
export function codeMark(s: Scan, i: number): 'repozytorium' | 'projekt' | null {
  const len = s.nameLen[i]!
  if (len < 3 || len > 12 || (len > 5 && len < 11)) return null
  // Every child of every folder comes here, and only names that begin so can be one.
  const first = s.names[s.nameAt[i]!]!
  if (first !== 46 && first !== 95 && (first | 32) !== 110) return null
  const name = fold(nameOf(s, i))
  return REPOSITORY.has(name) ? 'repozytorium' : s.flags[i]! & F.DIR && PROJECT.has(name) ? 'projekt' : null
}

export interface Kinds {
  /** The kind of every node; a folder of mixed content is `inne`. */
  kind: Uint8Array
  /** The kind of the whole subtree, or MIXED. */
  pure: Uint8Array
  /** The kind that comes from where the node lies, never from its extension; NO_PLACE = the place says nothing. */
  place: Uint8Array
}

export const MIXED = 255
export const NO_PLACE = 255

export function buildKinds(s: Scan, t: Tree): Kinds {
  const { n, flags, parent } = s
  const kind = new Uint8Array(n).fill(K.inne)
  // A folder with a kind of its own gives it to everything below, unless something below is known better.
  const own = new Uint8Array(n).fill(NO_PLACE)
  const set = (node: number, k: KindId) => {
    if (node > 0) own[node] = K[k]
  }
  const network = s.header.volume.kind === 'network'
  // On a server „Boot” or „Windows” may be anybody's folder, unless what it shares is the disk of a Windows.
  if (!network || findPath(s, t, `${s.header.volume.path}Windows\\System32`) > 0) {
    for (const c of childrenOf(t, 0)) {
      const name = fold(nameOf(s, c))
      if (flags[c]! & F.DIR) {
        const k = ROOT[name]
        if (k) set(c, k)
      } else if (ROOT_FILES.has(name)) set(c, 'system')
    }
    const root = s.header.volume.path
    for (const base of ['Program Files', 'Program Files (x86)']) for (const g of GAMES_UNDER_PROGRAMS) set(findPath(s, t, `${root}${base}\\${g}`), 'gry')
    const users = childNamed(s, t, 0, 'Users')
    if (users > 0) {
      for (const u of childrenOf(t, users)) {
        const data = childNamed(s, t, u, 'AppData')
        if (data > 0) set(data, 'programy')
      }
    }
  }
  const PLACE = NO_PLACE
  /** Whatever was put there: it is not in use any more, so it is no game and no machine. */
  const away = (k: number): boolean => k === K.kosz || k === K.kwarantanna
  const from = new Uint8Array(n).fill(PLACE)
  const endings = new Endings()
  /** By the number of an ending. */
  const byEnding: number[] = []
  // Names lie in the order of the nodes: read so, and not folder by folder, they come several times faster.
  for (let i = 0; i < n; i++) {
    if (flags[i]! & F.DIR) continue
    const ending = endings.of(s.names, endingAt(s, i), s.nameAt[i]! + s.nameLen[i]!)
    kind[i] = byEnding[ending] ??= BY_EXT.get(endings.text[ending]!) ?? K.inne
  }
  for (let k = 0; k < n; k++) {
    const i = t.order[k]!
    const up = i === 0 ? PLACE : from[parent[i]!]!
    let mine = own[i] !== PLACE ? own[i]! : up
    if (flags[i]! & F.DIR) {
      if (!away(mine) && isQuarantine(s, i)) mine = K.kwarantanna
      if (network && !away(mine)) {
        const servers = serverFolder(nameOf(s, i))
        if (servers) mine = servers === 'kosz' ? K.kosz : K.system
      }
      if (own[i] === PLACE && !away(mine) && s.nameLen[i]! === 9 && fold(nameOf(s, i)) === 'steamapps') mine = K.gry
      if (mine === PLACE || mine === K.programy) {
        for (let c = t.childStart[i]!; c < t.childStart[i + 1]!; c++) {
          if (codeMark(s, t.childIds[c]!)) {
            if (mine === PLACE) mine = K.kod
            break
          }
        }
      }
      kind[i] = mine === PLACE ? K.inne : mine
    } else {
      // A virtual disk is one wherever it lies: Docker and WSL keep theirs in AppData.
      const byExt = kind[i]!
      kind[i] = byExt === K.maszyny && mine !== K.system && !away(mine) ? byExt : mine !== PLACE ? mine : byExt
    }
    from[i] = mine
  }
  const pure = kind.slice()
  const seen = new Uint8Array(n).fill(MIXED)
  for (let k = n - 1; k >= 0; k--) {
    const i = t.order[k]!
    if (flags[i]! & F.DIR && seen[i] !== MIXED) {
      if (from[i] === PLACE && seen[i] !== MIXED - 1) kind[i] = seen[i]!
      pure[i] = seen[i] === kind[i] ? kind[i]! : MIXED
    } else pure[i] = kind[i]!
    if (k === 0) break
    const p = parent[i]!
    if (seen[p] === MIXED) seen[p] = pure[i] === MIXED ? MIXED - 1 : pure[i]!
    else if (seen[p] !== pure[i]) seen[p] = MIXED - 1
  }
  return { kind, pure, place: from }
}

/** The ending of a file's name in small letters; '' when there is none, or one too long to be a type of file. */
export function extOf(s: Scan, i: number): string {
  const at = endingAt(s, i)
  return String.fromCharCode(...s.names.subarray(at, s.nameAt[i]! + s.nameLen[i]!)).toLowerCase()
}
