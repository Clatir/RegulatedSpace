/**
 * Kinds of files as the documents describe them (T109): first the place – Windows, games, programs, code – then the extension,
 * every byte in exactly one kind. No document lists the places or the extensions, so only what nobody would dispute is here;
 * null = the documents do not say.
 *
 * Settled after the first comparison, where the documents are silent or say otherwise:
 *  - a virtual disk is one in the folders of programs and games too. T109 says „the place first”; the engine makes this exception
 *    on purpose, and spec 12 (4) wants virtual machines on the list of old files,
 *  - the few bytes a folder without a place of its own takes belong to `inne` or to the only kind that lies in it.
 */
import type { KindId } from '@shared/api'
import { F } from '@shared/scanFormat'
import { above, has, isFile, type Disk, type Thing } from './dysk'

const EXTENSIONS: [KindId, string[]][] = [
  ['filmy', ['mp4', 'mkv', 'avi', 'mov']],
  ['zdjecia', ['jpg', 'png', 'gif', 'webp']],
  ['muzyka', ['mp3', 'flac', 'wav']],
  ['dokumenty', ['docx', 'xlsx', 'pdf', 'txt']],
  ['archiwa', ['zip', '7z', 'rar']],
  ['maszyny', ['vdi', 'vmdk', 'vhdx']],
  ['inne', ['xyz']]
]

/** Folders of games, by the end of the path that names one game. */
const GAME = [/\\steamapps\\common\\[^\\]+$/, /^c:\\xboxgames\\[^\\]+$/, /^c:\\riot games\\[^\\]+$/, /^c:\\program files\\epic games\\[^\\]+$/]

const named = (t: Thing, names: readonly string[]): boolean => names.includes(t.name.toLowerCase())
/** T165: a repository by its own folder, or by the file that a second working copy has instead; a project by its packages. */
export const marksRepository = (t: Thing): boolean => named(t, ['.git', '.hg', '.svn'])
export const marksProject = (t: Thing): boolean => t.dir && named(t, ['node_modules', '.venv', '__pycache__'])
/** A folder is code when it is a repository or holds the packages of one. */
export const isCode = (t: Thing): boolean => t.dir && t.inside.some((c) => marksRepository(c) || marksProject(c))

export function placeKind(t: Thing): KindId | null {
  const line = above(t)
  const paths = line.map((x) => x.path.toLowerCase())
  if (paths.includes('c:\\$recycle.bin')) return 'kosz'
  if (paths.some((p) => ['c:\\windows', 'c:\\pagefile.sys', 'c:\\hiberfil.sys', 'c:\\swapfile.sys', 'c:\\system volume information'].includes(p))) return 'system'
  if (paths.some((p) => GAME.some((g) => g.test(p)))) return 'gry'
  if (paths.some((p) => ['c:\\program files', 'c:\\program files (x86)'].includes(p))) return 'programy'
  if (line.some(isCode)) return 'kod'
  return null
}

export function kindOf(t: Thing): KindId | null {
  const place = placeKind(t)
  if (t.dir) return place ?? 'inne'
  const ext = /[^.]\.([^.]+)$/.exec(t.name)?.[1]?.toLowerCase()
  const byExt = ext === undefined ? 'inne' : (EXTENSIONS.find(([, list]) => list.includes(ext))?.[0] ?? null)
  if (byExt === 'maszyny' && place !== 'system' && place !== 'kosz') return byExt
  return place ?? byExt
}

/**
 * Bytes and files of every kind; another name of a file has no bytes and is no second file. `free` = what folders without a
 * place take by themselves.
 */
export function kindTotals(d: Disk): { kinds: Partial<Record<KindId, { alloc: number; files: number }>>; free: number } {
  const out: Partial<Record<KindId, { alloc: number; files: number }>> = {}
  let free = 0
  for (const t of d.all) {
    if (has(t, F.LINK)) continue
    if (t.dir && !placeKind(t)) {
      free += t.alloc
      continue
    }
    const k = kindOf(t)
    if (!k) throw new Error(`Dokumenty nie mówią, jaki to rodzaj: ${t.path}`)
    const row = (out[k] ??= { alloc: 0, files: 0 })
    row.alloc += t.alloc
    if (isFile(t)) row.files++
  }
  return { kinds: out, free }
}
