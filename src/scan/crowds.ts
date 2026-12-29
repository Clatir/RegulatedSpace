/**
 * Folders crowded with small files: caches, thumbnails, queues, whose thousands of files nobody can look through one by one.
 * Each is one place, never inside another, so their sums can be added up.
 */
import { quarantineFolder } from '@shared/quarantine'
import { F } from '@shared/scanFormat'
import { fold } from './tree'
import { isDir, nameOf, type Scan } from './scan'
import { childrenOf, type Tree } from './tree'

export const CROWD_FILES = 1000
/** The average of the folder, so that a few larger files do not hide a crowd. */
export const CROWD_AVERAGE = 1024 * 1024
/** Up to so many folders are places of their own („Cache” and „Code Cache”); more are one store spread over them. */
const APART = 4
/** The part of the files the folders inside must hold to speak for the whole. */
const MOST = 0.8
/** So many names of a folder say what the rest is like. */
const SAMPLE = 500

/** What lies in them belongs to different programs and people: never one place. */
const SHELF = [/^$/, /^users(\\[^\\]+(\\appdata(\\[^\\]+(\\(packages|programs))?)?)?)?$/, /^programdata$/, /^program files( \(x86\))?$/, /^windows$/]

export interface Crowd {
  id: number
  /** Files that lie on this disk; the rest of the folder's is only in the cloud. */
  here: number
  /** What rounding each file up to whole clusters takes. */
  lost: number
  /** Seconds UTC of the newest change inside. */
  newest: number
  /** Most of the names are numbers a program made up. */
  random: boolean
}

const HEX = /^(?=.*\d)(?=.*[a-f])[0-9a-f]{8,}$/i
const GUID = /^\{?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\}?/i
const CHROME = /^[a-z]{1,5}_[0-9a-f]{6,}$/i
export function madeUp(name: string): boolean {
  const bare = name.replace(/\.[^.]{1,8}$/, '')
  if (HEX.test(bare) || GUID.test(bare)) return true
  const tail = bare.slice(bare.indexOf('_') + 1)
  return CHROME.test(bare) && (bare.startsWith('f_') || (HEX.test(tail) && tail.length >= 12))
}

/** `moving`: copies of moves that are not over. No place may hold one: with it could go the only one that is left. */
export function findCrowds(s: Scan, t: Tree, moving: ReadonlySet<number>): Crowd[] {
  const found: number[] = []
  const holds = new Set<number>()
  for (const m of moving) for (let up = s.parent[m]!; up >= 0; up = s.parent[up]!) holds.add(up)
  const here = filesHere(s, t)
  const small = (i: number): boolean => t.alloc[i]! < here[i]! * CROWD_AVERAGE
  const visit = (i: number, path: string | null): void => {
    // The quarantine has a page of its own, and nothing in it can be removed from here.
    const kids = Array.from(childrenOf(t, i)).filter((c) => isDir(s, c) && here[c]! >= CROWD_FILES && !moving.has(c) && !(i === 0 && quarantineFolder(nameOf(s, c))))
    const shelf = path !== null && SHELF.some((r) => r.test(path))
    const held = kids.reduce((sum, c) => sum + here[c]!, 0)
    if (!shelf && !holds.has(i) && small(i) && (kids.length > APART || held < MOST * here[i]!)) return void found.push(i)
    // The words of a path matter only near the root, where the shelves are.
    for (const c of kids) visit(c, shelf ? `${path ? `${path}\\` : ''}${fold(nameOf(s, c))}` : null)
  }
  if (here[0]! >= CROWD_FILES) visit(0, '')
  return found.map((id) => measure(s, t, id, here[id]!)).sort((a, b) => t.alloc[b.id]! - t.alloc[a.id]! || a.id - b.id)
}

/** As the count of files of the tree, without those only in the cloud: they take no place and would lower every average. */
function filesHere(s: Scan, t: Tree): Uint32Array {
  const here = t.files.slice()
  const away = new Uint32Array(s.n)
  for (let k = s.n - 1; k >= 0; k--) {
    const i = t.order[k]!
    if (!isDir(s, i)) away[i] = s.flags[i]! & F.RECALL && !(s.flags[i]! & F.LINK) ? 1 : 0
    here[i]! -= away[i]!
    if (i !== 0) away[s.parent[i]!]! += away[i]!
  }
  return here
}

function measure(s: Scan, t: Tree, id: number, here: number): Crowd {
  let lost = 0
  let newest = 0
  let seen = 0
  let random = 0
  const step = Math.max(1, Math.floor(here / SAMPLE))
  const stack = [id]
  while (stack.length) {
    const i = stack.pop()!
    if (isDir(s, i)) {
      for (const c of childrenOf(t, i)) stack.push(c)
      continue
    }
    if (s.mtime[i]! > newest) newest = s.mtime[i]!
    if (s.flags[i]! & (F.LINK | F.RECALL)) continue
    // Shorter on the disk than its length: compressed, sparse or kept in the file table. Nothing is lost there.
    if (s.alloc[i]! > s.size[i]!) lost += s.alloc[i]! - s.size[i]!
    if (seen++ % step === 0 && madeUp(nameOf(s, i))) random++
  }
  return { id, here, lost, newest, random: random * 2 > Math.ceil(seen / step) }
}
