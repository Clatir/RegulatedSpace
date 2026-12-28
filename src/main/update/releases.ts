// adapted from RD src/shared/update.ts @ 36452d6
/**
 * The releases on GitHub, the pure part: which of them count, their versions and checksums. A release counts only when it
 * is public, not a test version and has both the installer and SHA256SUMS.txt.
 */
import { z } from 'zod'

export const REPO = 'Clatir/RegulatedSpace'
export const GITHUB_API = 'https://api.github.com'
export const RELEASES_PAGE = `https://github.com/${REPO}/releases`
/** Where the files of the releases may come from; anything else in the answer is refused. */
export const DOWNLOAD_PREFIX = `https://github.com/${REPO}/releases/download/`
export const SETUP_ASSET = 'RegulatedSpace-Setup.exe'
export const CHECKSUMS_ASSET = 'SHA256SUMS.txt'

export interface ReleaseAsset {
  name: string
  size: number
  url: string
  /** sha256 hex reported by GitHub (the asset's "digest"), when present. */
  sha256: string | null
}

export interface ReleaseInfo {
  version: string
  notes: string
  setup: ReleaseAsset
  sums: ReleaseAsset
}

export interface Version {
  major: number
  minor: number
  patch: number
  pre: string[]
}

export function parseVersion(text: string): Version | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(text.trim())
  if (!m) return null
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ? m[4].split('.') : [] }
}

/** Semantic-version precedence: negative when a < b, 0 when equal, positive when a > b. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a)
  const y = parseVersion(b)
  if (!x || !y) throw new Error(`Nieprawidłowy numer wersji: ${!x ? a : b}`)
  for (const k of ['major', 'minor', 'patch'] as const) if (x[k] !== y[k]) return x[k] - y[k]
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i]
    const q = y.pre[i]
    if (p === undefined) return -1
    if (q === undefined) return 1
    if (p === q) continue
    const pn = /^\d+$/.test(p)
    const qn = /^\d+$/.test(q)
    if (pn && qn) return Number(p) - Number(q)
    if (pn !== qn) return pn ? -1 : 1
    return p < q ? -1 : 1
  }
  return 0
}

export const isNewerVersion = (candidate: string, current: string): boolean => compareVersions(candidate, current) > 0

const assetSchema = z.looseObject({
  name: z.string().min(1),
  size: z.number().nonnegative(),
  browser_download_url: z.string().min(1),
  digest: z.string().nullable().optional()
})

const releaseSchema = z.looseObject({
  tag_name: z.string().min(1),
  body: z.string().nullable().optional(),
  draft: z.boolean().optional(),
  prerelease: z.boolean().optional(),
  assets: z.array(assetSchema)
})

/** The usable releases of the list, newest first. */
export function parseReleases(json: unknown): ReleaseInfo[] {
  if (!Array.isArray(json)) throw new Error('GitHub odpowiedział inaczej niż zwykle (brak listy wydań).')
  const out: ReleaseInfo[] = []
  for (const item of json) {
    const r = releaseSchema.safeParse(item)
    if (!r.success || r.data.draft || r.data.prerelease) continue
    const v = parseVersion(r.data.tag_name)
    if (!v || v.pre.length) continue
    const asset = (name: string): ReleaseAsset | null => {
      const a = r.data.assets.find((x) => x.name === name)
      if (!a) return null
      return { name: a.name, size: a.size, url: a.browser_download_url, sha256: a.digest && /^sha256:[0-9a-f]{64}$/i.test(a.digest) ? a.digest.slice(7).toLowerCase() : null }
    }
    const setup = asset(SETUP_ASSET)
    const sums = asset(CHECKSUMS_ASSET)
    if (!setup || !sums) continue
    // The number written anew: it names a folder on the disk, so nothing of the answer's own text gets into a path.
    out.push({ version: `${v.major}.${v.minor}.${v.patch}`, notes: (r.data.body ?? '').replace(/\r\n/g, '\n').trim(), setup, sums })
  }
  return out.sort((a, b) => compareVersions(b.version, a.version))
}

/** Parse `sha256sum` output ("<hex>  <name>" or "<hex> *<name>"). */
export function parseChecksums(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/.exec(line.trim())
    if (m) out.set(m[2] as string, (m[1] as string).toLowerCase())
  }
  return out
}

/** The sum of the installer: SHA256SUMS.txt must name it, and GitHub's own digest, when given, must agree. */
export function expectedSha256(asset: ReleaseAsset, sums: Map<string, string>): string {
  const fromSums = sums.get(asset.name)
  if (!fromSums) throw new Error(`Wydanie nie zawiera sumy kontrolnej pliku ${asset.name}, więc program go nie pobierze.`)
  if (asset.sha256 && fromSums !== asset.sha256) throw new Error('Sumy kontrolne wydania się nie zgadzają, więc program go nie pobierze.')
  return fromSums
}
