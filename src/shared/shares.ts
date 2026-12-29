/** What the letters of network disks stand for (`share`, `own` and `ownFolder` of `volumes`): the same files may be seen under two of them, or on an ordinary disk as well. */
import type { SilentVolume, VolumeInfo } from './protocol'

export interface NetLetter {
  letter: string
  /** null = Windows does not say. */
  share: string | null
  /** The server is this very computer; null = not known. */
  own: boolean | null
  /** Of a share of this computer: the folder it shows; null = not known, or it is not one. */
  folder: string | null
  /** It does not answer now. */
  silent: boolean
}

/** The network letters in a reply to `volumes`; null = the agent did not say. */
export function netLetters(r: { ok: boolean; volumes?: unknown; silent?: unknown }): NetLetter[] | null {
  if (!r.ok || !Array.isArray(r.volumes)) return null
  const row = (v: Pick<VolumeInfo, 'path' | 'share' | 'own' | 'ownFolder'>, silent: boolean): NetLetter => ({ letter: v.path[0]!.toUpperCase(), share: v.share ?? null, own: v.own ?? null, folder: v.ownFolder ?? null, silent })
  const quiet = Array.isArray(r.silent) ? (r.silent as SilentVolume[]) : []
  return [...(r.volumes as VolumeInfo[]).filter((v) => v.kind === 'network').map((v) => row(v, false)), ...quiet.filter((v) => v.share !== undefined).map((v) => row(v, true))]
}

/** A letter of which nobody could say what it stands for. */
export const unsaid = (letter: string): NetLetter => ({ letter, share: null, own: null, folder: null, silent: false })

export const letterOf = (path: string): string => (/^[a-z]:/i.test(path) ? path[0]!.toUpperCase() : '')

const low = (share: string): string => share.toLowerCase().replace(/\\+$/, '')
export const sameShare = (a: string, b: string): boolean => low(a) === low(b)

const names = (path: string): string[] => path.toLowerCase().split('\\').filter(Boolean)
const begins = (all: readonly string[], part: readonly string[]): boolean => part.length <= all.length && part.every((n, k) => n === all[k])

/** Where a place under this letter lies on an ordinary disk of this computer; null = not known, or on another computer. */
export const behind = (path: string, at: Pick<NetLetter, 'folder'> | undefined): string | null => (at?.folder ? `${at.folder.replace(/\\+$/, '')}\\${path.slice(3)}`.replace(/\\+$/, '') : null)

/**
 * Whether `path` under the letter `at` may be this place of an ordinary disk, or one of the two may hold the other. Without the
 * folder that is shared only the ends of the paths can be compared, and a doubt says yes.
 */
function mayBe(path: string, at: NetLetter, place: string): boolean {
  const [, shared, ...below] = names(at.share ?? '')
  const inShare = [...below, ...names(path.slice(3))]
  const whole = /^([a-z])\$$/.exec(shared ?? '')?.[1]
  const [disk, ...k] = names(place)
  if (whole) return disk === `${whole}:` && (begins(inShare, k) || begins(k, inShare))
  if (!k.length) return true
  // The place or a folder above it: `place` ends where the shared folder and some of the way below it end.
  const ends = (way: readonly string[]): boolean => way.some((_, n) => n < k.length && begins(way, k.slice(k.length - n - 1)))
  if (ends(inShare) || (shared && ends([shared, ...inShare]))) return true
  // Something inside the place.
  return k.some((_, n) => begins(k.slice(n), inShare))
}
/** The same of a mark under the letter `at` and a thing of an ordinary disk. All of a share is looked for by its name; where Windows does not say even that, such a mark stops nothing here. */
function mayBeMarked(kept: string, at: NetLetter, path: string): boolean {
  const [, shared, ...below] = names(at.share ?? '')
  if (!below.length && !names(kept.slice(3)).length && !/^[a-z]\$$/.test(shared ?? '')) return !!shared && names(path).slice(1).includes(shared)
  return mayBe(kept, at, path)
}
/**
 * Which place marked „nie ruszać” under another letter is this very one, holds it or lies in it, seen through a share of this
 * computer; null = none. Where Windows does not say which folder is shared, one that may be it counts.
 */
export function keptElsewhere(path: string, letters: readonly NetLetter[], keep: readonly string[]): string | null {
  const net = (p: string): NetLetter | undefined => letters.find((l) => l.letter === letterOf(p))
  const at = net(path)
  const real = at ? behind(path, at) : path
  const is = (kept: string): boolean => {
    const its = net(kept)
    // Under one letter the helper compares them like any other paths.
    if (letterOf(kept) === letterOf(path) || (!at && !its)) return false
    const place = its ? behind(kept, its) : kept
    if (real !== null && place !== null) return begins(names(real), names(place)) || begins(names(place), names(real))
    // One of them is on another computer; a letter of which not even that is known may show the same server.
    if (at?.own === false || (its?.own === false && at?.own !== null)) return false
    return real === null ? mayBe(path, at!, place ?? kept) : mayBeMarked(kept, its!, real)
  }
  return keep.find(is) ?? null
}
/** Whether a mark lies on a disk none of these paths is on: only then may it be the same place seen through a share. */
export const marksElsewhere = (paths: readonly string[], keep: readonly string[]): boolean => {
  const here = new Set(paths.map(letterOf))
  return keep.some((k) => !here.has(letterOf(k)))
}
export const keptWords = (kept: string): string => `To może być to samo miejsce, które oznaczono „nie ruszać”: ${kept}.`

const holds = (outer: string, inner: string): boolean => sameShare(outer, inner) || low(inner).startsWith(`${low(outer)}\\`)

/**
 * The letters that show nothing of their own when disks are counted together: a share of this computer (null: its files are on an
 * ordinary disk), or a folder that another letter shows as well (that letter). `scannedAt`: when, null = never; only a letter with
 * a scan can stand for another. The one that shows more wins, of two that show the same the one with the newer scan.
 */
export function repeated(letters: readonly NetLetter[], scannedAt: (letter: string) => number | null): Map<string, string | null> {
  const out = new Map<string, string | null>()
  const at = new Map(letters.map((l) => [l, scannedAt(l.letter)]))
  const better = (a: NetLetter, b: NetLetter): boolean => (sameShare(a.share!, b.share!) ? (at.get(a) ?? -1) > (at.get(b) ?? -1) : holds(a.share!, b.share!))
  const able = letters.filter((l) => !l.own && l.share && at.get(l) !== null)
  for (const l of letters) {
    if (l.own) out.set(l.letter, null)
    if (l.own || !l.share) continue
    const best = able.filter((o) => holds(o.share!, l.share!)).reduce<NetLetter | null>((a, b) => (!a || better(b, a) ? b : a), null)
    if (best && best !== l) out.set(l.letter, best.letter)
  }
  return out
}

type OwnShare = Partial<Pick<NetLetter, 'share' | 'folder'>>
/** Whether the files of a share of this computer are in a sum of these ordinary disks; null = Windows does not say on which disk they are. */
export function ownCounted({ share, folder }: OwnShare, scanned: readonly string[]): boolean | null {
  if (!scanned.length) return false
  const disk = letterOf(folder ?? '') || /^([a-z])\$$/.exec(names(share ?? '')[1] ?? '')?.[1]
  return disk ? scanned.includes(disk.toUpperCase()) : null
}
export function ownWords(share: OwnShare, scanned: readonly string[]): string {
  const counted = ownCounted(share, scanned)
  if (counted) return 'Te same pliki są policzone na jego zwykłym dysku.'
  return counted === null ? 'Jeśli dysk, na którym ten folder leży, nie ma skanu, te pliki nie są policzone.' : 'Dysk, na którym ten folder leży, nie ma skanu, więc te pliki nie są policzone.'
}

/** Of these letters those that may show some of the same files: the server is one, or nobody can tell that it is not. */
export function mayOverlap(letters: readonly NetLetter[]): string[] {
  const host = (l: NetLetter): { name: string; ip: boolean } | null => {
    if (!l.share) return null
    const name = low(l.share).split('\\')[2] ?? ''
    const ip = /^[\d.]+$|\.ipv6-literal\.net$/.test(name)
    return { name: ip ? name : name.split('.')[0]!, ip }
  }
  const one = (a: NetLetter, b: NetLetter): boolean => {
    const [x, y] = [host(a), host(b)]
    return !x || !y || x.ip !== y.ip || x.name === y.name
  }
  return letters.filter((l) => letters.some((o) => o !== l && one(l, o))).map((l) => l.letter)
}

const listed = (letters: readonly string[]): string => `${letters.slice(0, -1).map((l) => `${l}:`).join(', ')} i ${letters.at(-1)}:`
export const overlapWords = (letters: readonly string[]): string | null => (letters.length > 1 ? `Dyski sieciowe ${listed(letters)} mogą częściowo pokazywać te same pliki. Takie pliki są tu wtedy policzone więcej niż raz.` : null)
/** Why this disk is not counted with the others; `other` as in `repeated`. */
export const repeatWords = (other: string | null): string => (other ? `pokazuje te same pliki co dysk ${other}:` : 'to folder tego komputera')
