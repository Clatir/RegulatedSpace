/** Whose a folder is, among the programs installed now. Nothing certain = null, which the window calls „nie wiadomo”. */
import { fold, last, makerName, namesOf, simple, usable } from './leftovers'
import type { ProgramEntry } from './programs'

type Known = Pick<ProgramEntry, 'id' | 'name' | 'publisher' | 'folder' | 'executables'>

export interface Owner<T> {
  /** More than one only when the folder holds several programs. */
  programs: T[]
  /** A part of the program itself, what it keeps elsewhere, or a folder around it. */
  how: 'czesc' | 'dane' | 'wokol'
  why: string
}

/** More programs than these in one folder: it is a shelf, not something to uninstall. */
const MOST = 5
const PERSONAL = /^users\\[^\\]+(\\(downloads|documents|desktop|pictures|videos|music|onedrive[^\\]*|appdata(\\(local|roaming|locallow)(\\(programs|packages|temp))?)?))?$/
const SHELVES = new Set(['', 'users', 'windows', 'program files', 'program files (x86)', 'program files\\windowsapps', 'program files\\common files', 'program files (x86)\\common files', 'programdata'])
/** An entry of Windows' list may name any folder, also one with a person's own files. */
export const tooWide = (path: string): boolean => {
  const under = path.replace(/^[a-z]:\\?/, '')
  return SHELVES.has(under) || PERSONAL.test(under)
}
const DATA = /^[a-z]:\\(?:users\\[^\\]+\\appdata\\(?:local|roaming|locallow)|programdata)\\([^\\]+)(?:\\([^\\]+))?/
const PACKAGE = /^[a-z]:\\users\\[^\\]+\\appdata\\local\\packages\\([^\\]+)/
const inside = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}\\`)

/** `profile`: the folder of this account; null = nobody knows which one it is. */
export function createOwners<T extends Known>(programs: readonly T[], profile: string | null): (path: string) => Owner<T> | null {
  const home = profile ? fold(profile) : null
  const all = programs.map((p) => {
    const folder = p.folder ? fold(p.folder) : null
    const own = folder && !tooWide(folder) ? folder : null
    const names = new Set([...namesOf({ name: p.name, publisher: p.publisher, folder: own }), ...p.executables.map((e) => simple(last(fold(e)).replace(/\.exe$/, '')))].filter(usable))
    // „Chrome” of „Google Chrome” is told by its maker's folder around it, however common the word.
    const maker = p.publisher ? makerName(p.publisher) : ''
    const short = new Set(namesOf({ name: p.name, publisher: p.publisher, folder: null }))
    // Windows lists the programs of this account and those for everyone, never those of another account.
    const mine = /^(hkcu|store):/i.test(p.id)
    return { p, folder: own, names, maker, short, mine }
  })
  const one = (found: typeof all, why: string): Owner<T> | null => (found.length === 1 ? { programs: [found[0]!.p], how: 'dane', why } : null)

  return (raw) => {
    const path = fold(raw)
    let near: typeof all = []
    for (const a of all) {
      if (!a.folder || !inside(path, a.folder)) continue
      if (!near.length || a.folder.length > near[0]!.folder!.length) near = [a]
      else if (a.folder.length === near[0]!.folder!.length) near.push(a)
    }
    if (near.length && near.length <= MOST) return { programs: near.map((a) => a.p), how: 'czesc', why: 'Leży w folderze tego programu.' }

    const known = /^[a-z]:\\users\\/.test(path) && !(home && inside(path, home)) ? all.filter((a) => !a.mine) : all
    const family = PACKAGE.exec(path)?.[1]
    if (family) return one(known.filter((a) => a.p.id.toLowerCase() === `store:${family}`), 'To folder aplikacji ze Sklepu.')

    const [, first, second] = DATA.exec(path) ?? []
    if (first && !tooWide(path)) {
      const same = 'Folder z danymi nazywa się tak jak program.'
      const of = simple(first)
      if (second) {
        const within = simple(second)
        const byMaker = one(known.filter((a) => a.maker === of && (a.short.has(within) || a.names.has(within))), same)
        if (byMaker) return byMaker
      }
      // Named after a program and after the maker of another one: it may hold the data of both.
      const named = known.filter((a) => a.names.has(of))
      const byName = known.some((a) => a.maker === of && !named.includes(a)) ? null : one(named, same)
      if (byName) return byName
    }
    if (tooWide(path)) return null
    const held = all.filter((a) => a.folder && a.folder !== path && inside(a.folder, path))
    if (!held.length || held.length > MOST) return null
    return { programs: held.map((a) => a.p), how: 'wokol', why: held.length === 1 ? 'W tym folderze leży ten program.' : 'W tym folderze leżą te programy.' }
  }
}
