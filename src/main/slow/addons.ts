/**
 * The add-ons of browsers, read from the files of their profiles (D18). Nothing is written and no browser is asked. The
 * formats are the browsers' own and change without notice, so what cannot be read becomes a gap, never an empty list.
 */
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AddonEntry } from '@shared/slow'

export interface Addons {
  entries: AddonEntry[]
  /** Sentences about what could not be read. */
  gaps: string[]
}

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const missing = (e: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')
const readJson = async (file: string): Promise<Json> => obj(JSON.parse((await readFile(file, 'utf8')).replace(/^\ufeff/, '')))

const CHROMIUM = [
  { where: 'chrome', name: 'Chrome', dir: ['Google', 'Chrome', 'User Data'] },
  { where: 'edge', name: 'Edge', dir: ['Microsoft', 'Edge', 'User Data'] }
] as const
/** What such an entry says about being changed here. */
const IN_BROWSER = { changeable: 'nie', why: 'Ten dodatek włącza się i wyłącza tylko w przeglądarce.', protected: null, changeId: null } as const
/** Parts of the browser itself: Chromium's ManifestLocation COMPONENT and EXTERNAL_COMPONENT. */
const BUILT_IN = new Set([5, 10])

/** „__MSG_appName__” is the name's place in the add-on's own translations. */
async function named(raw: string, manifest: Json, folder: string | null): Promise<string | null> {
  const key = /^__MSG_(.+)__$/.exec(raw)?.[1]
  if (!key) return raw
  if (!folder) return null
  for (const locale of ['pl', text(manifest.default_locale), 'en']) {
    if (!locale || !/^[A-Za-z0-9_-]+$/.test(locale)) continue
    try {
      const messages = await readJson(join(folder, '_locales', locale, 'messages.json'))
      const found = Object.keys(messages).find((k) => k.toLowerCase() === key.toLowerCase())
      const message = found && text(obj(messages[found]).message)
      if (message) return message
    } catch {
      // No such translation: the next one.
    }
  }
  return null
}

async function chromium(local: string, b: (typeof CHROMIUM)[number], out: Addons): Promise<void> {
  const root = join(local, ...b.dir)
  let state: Json
  try {
    state = await readJson(join(root, 'Local State'))
  } catch (e) {
    // The browser was never used on this account.
    if (!missing(e)) out.gaps.push(`Nie udało się odczytać profili przeglądarki ${b.name}.`)
    return
  }
  const profiles = Object.entries(obj(obj(state.profile).info_cache)).filter(([dir]) => !/[\\/]|\.\./.test(dir))
  for (const [dir, info] of profiles) {
    const profile = text(obj(info).name) ?? dir
    const settings: Json = {}
    let read = false
    for (const file of ['Preferences', 'Secure Preferences']) {
      try {
        Object.assign(settings, obj(obj((await readJson(join(root, dir, file))).extensions).settings))
        read = true
      } catch (e) {
        if (!missing(e)) out.gaps.push(`Nie udało się odczytać dodatków przeglądarki ${b.name} w profilu „${profile}”.`)
      }
    }
    if (!read) continue
    for (const [id, raw] of Object.entries(settings)) {
      const s = obj(raw)
      if (!/^[a-p]{32}$/.test(id) || BUILT_IN.has(Number(s.location))) continue
      let manifest = obj(s.manifest)
      const path = text(s.path)
      // A path of its own means an add-on loaded by a developer; otherwise it is relative to the profile.
      const folder = path && /^[a-p]{32}[\\/][^\\/]+$/.test(path) ? join(root, dir, 'Extensions', ...path.split(/[\\/]/)) : null
      if (!text(manifest.name) && folder) manifest = await readJson(join(folder, 'manifest.json')).catch(() => ({}))
      if (manifest.theme) continue
      const rawName = text(manifest.name)
      // An entry of an add-on that was removed keeps only its id.
      if (!rawName) continue
      const reasons = s.disable_reasons
      const off = Array.isArray(reasons) ? reasons.length > 0 : typeof reasons === 'number' ? reasons !== 0 : null
      const enabled = typeof s.state === 'number' ? s.state === 1 : off === null ? null : !off
      out.entries.push({ id: `${b.where}:${dir}:${id}`, where: b.where, profile, name: (await named(rawName, manifest, folder)) ?? id, version: text(manifest.version), enabled, program: null, ...IN_BROWSER })
    }
  }
}

async function firefox(roaming: string, out: Addons): Promise<void> {
  const root = join(roaming, 'Mozilla', 'Firefox', 'Profiles')
  let dirs: string[]
  try {
    dirs = await readdir(root)
  } catch (e) {
    if (!missing(e)) out.gaps.push('Nie udało się odczytać profili Firefoksa.')
    return
  }
  for (const dir of dirs) {
    const profile = dir.replace(/^[^.]+\./, '')
    try {
      const { addons } = await readJson(join(root, dir, 'extensions.json'))
      if (!Array.isArray(addons)) throw new Error('addons')
      for (const raw of addons) {
        const a = obj(raw)
        const id = text(a.id)
        // `app-system-defaults`, `app-builtin`: parts of Firefox itself.
        if (!id || a.type !== 'extension' || /^app-(system|builtin)/.test(String(a.location))) continue
        out.entries.push({ id: `firefox:${dir}:${id}`, where: 'firefox', profile, name: text(obj(a.defaultLocale).name) ?? id, version: text(a.version), enabled: typeof a.active === 'boolean' ? a.active : null, program: null, ...IN_BROWSER })
      }
    } catch (e) {
      if (!missing(e)) out.gaps.push(`Nie udało się odczytać dodatków Firefoksa w profilu „${profile}”.`)
    }
  }
}

export async function browserAddons(places: { local: string; roaming: string }): Promise<Addons> {
  const out: Addons = { entries: [], gaps: [] }
  for (const b of CHROMIUM) await chromium(places.local, b, out)
  await firefox(places.roaming, out)
  out.gaps = [...new Set(out.gaps)]
  out.entries.sort((a, b) => a.where.localeCompare(b.where) || a.name.localeCompare(b.name, 'pl'))
  return out
}
