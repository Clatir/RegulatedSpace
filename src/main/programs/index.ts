/** `window.rs.programs`: installed programs, when they were last used, their own uninstallers and what these leave (D26–D31). */
import { lstat, readdir } from 'node:fs/promises'
import type { Outcome, Settings, VolumeInfo } from '@shared/api'
import { builtInNote } from '@shared/builtin'
import { fold, type FolderAt, leftoversOf } from '@shared/leftovers'
import type { NetMeasured } from '@shared/net'
import { tooWide } from '@shared/owner'
import { isGame, type InstalledPart, type Leftover, type ProgramEntry, type ProgramRow, type ProgramsApi, type ProgramsList, type UninstallResult, type UsageCoverage, type UsageTrace } from '@shared/programs'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import { diskKey } from '@shared/scanFormat'
import { ambiguousNames, usageOf } from '@shared/usage'
import type { Busy } from '../features'
import type { ProgramFolders } from '@scan/owned'
import type { RemoteEngine } from '../scan/engine'
import type { createHistory } from './history'
import { createQueue } from './queue'

/** An uninstaller waits for a person; the agent itself ends the waiting after an hour. */
const UNINSTALL_MS = 65 * 60_000

export interface ProgramsDeps {
  link: {
    agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>
    service(cmd: string, args?: CommandArgs): Promise<HelperReply>
  }
  engine: Pick<RemoteEngine, 'places'>
  history: ReturnType<typeof createHistory>
  /** The folder of a program went with it. */
  removed(path: string): Promise<unknown>
  settings: { get(): Settings; update(change: (now: Settings) => Partial<Settings>): Promise<Settings> }
  /** Where programs keep their data: AppData\Local, LocalLow, Roaming and ProgramData. */
  dataFolders: string[]
  /** The folder of this account. */
  profile: string | null
  now(): number
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** The folders one level below, each with what is one level below it; a folder that cannot be read is „empty”. */
export async function foldersOf(roots: readonly string[], installation: string | null): Promise<FolderAt[]> {
  const inside = async (path: string): Promise<string[]> => (await readdir(path, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => e.name)
  const out: FolderAt[] = []
  if (installation) {
    const at = installation.lastIndexOf('\\')
    if ((await inside(installation.slice(0, at + 1))).some((n) => n.toLowerCase() === installation.slice(at + 1).toLowerCase())) out.push({ path: installation, inside: [] })
  }
  for (const root of roots) for (const name of await inside(root)) out.push({ path: `${root}\\${name}`, inside: await inside(`${root}\\${name}`) })
  return out
}

export function createPrograms(d: ProgramsDeps): ProgramsApi & { busy(): Busy | null; dispose(): void; folders(): Promise<ProgramFolders> } {
  /** As the last reading gave them. */
  let folders: ProgramFolders | null = null
  /** The program whose own uninstaller works now. */
  let going: string | null = null
  /** Programs still listed whose removal goes on in the window of a library, or of an uninstaller nobody waits for; as the list had them. */
  const waiting = new Map<string, ProgramEntry>()
  const said = (r: HelperReply, or: string): { ok: false; error: string; code?: string } => ({ ok: false, error: r.error ?? or, ...(r.lost === true ? { code: 'agent' } : r.code && { code: r.code }) })

  const installed = async (): Promise<Outcome<{ entries: ProgramEntry[]; hidden: InstalledPart[]; blind: boolean; gaps: string[] }>> => {
    const r = await d.link.agent('programs.list', {}, 120_000)
    if (!r.ok || !Array.isArray(r.entries)) return said(r, 'Nie udało się odczytać listy programów.')
    const at = [...(r.entries as { folder: string | null }[]), ...(Array.isArray(r.hidden) ? (r.hidden as InstalledPart[]) : [])]
    folders = { folders: at.flatMap((e) => (e.folder ? [e.folder] : [])), whole: r.blind !== true }
    return { ok: true, value: { entries: (r.entries as Omit<ProgramEntry, 'builtIn'>[]).map((e) => ({ ...e, builtIn: builtInNote(e.id) !== null })), hidden: Array.isArray(r.hidden) ? (r.hidden as InstalledPart[]) : [], blind: r.blind === true, gaps: texts(r.gaps) } }
  }

  const list = async (): Promise<Outcome<ProgramsList>> => {
    const [programs, user, system, disks] = await Promise.all([installed(), d.link.agent('usage.user', {}, 120_000), d.link.service('usage.system'), d.link.agent('volumes')])
    if (!programs.ok) return programs
    const { entries, gaps } = programs.value
    const traces: UsageTrace[] = []
    const coverage: UsageCoverage[] = []
    for (const [r, what] of [[user, 'Nie udało się odczytać programów otwieranych z menu Start.'], [system, 'Bez pomocnika nie widać części śladów używania programów.']] as const) {
      if (!r.ok) {
        gaps.push(r.error ? `${what} ${r.error}` : what)
        continue
      }
      traces.push(...((r.traces as UsageTrace[]) ?? []))
      coverage.push(...((r.coverage as UsageCoverage[]) ?? []))
      gaps.push(...texts(r.gaps))
    }
    const now = d.now()
    const own = await d.history.take(traces, coverage, now)
    // Windows' own traces first: with the same date the source named on the page is theirs.
    const o = { traces: [...traces, ...own.traces], coverage: [...own.windows, own.coverage], ambiguous: ambiguousNames(entries), now, months: d.settings.get().programs.months }
    const keep = d.settings.get().programs.keep
    // Without the list of disks nobody knows whose scan it is that lies under this letter.
    const present = disks.ok && Array.isArray(disks.volumes) ? (disks.volumes as VolumeInfo[]).map(diskKey) : []
    const places = await d.engine.places(entries.map((e) => e.folder ?? ''), present).catch((e: unknown) => {
      d.log('warn', 'rozmiary programów ze skanu są niedostępne', e)
      return entries.map(() => null)
    })
    const rows = entries.map((e, i): ProgramRow => {
      const use = usageOf(e, o)
      const at = e.folder ? places[i] : null
      const reason = keep[e.id] ?? null
      return {
        ...e,
        lastUsed: use.lastUsed,
        state: reason && use.state !== 'uzywany' ? 'zostaw' : use.state,
        why: reason ? `Zostawiony przez Ciebie: ${reason}.` : (use.why ?? null),
        bytes: at?.bytes ?? null,
        scan: at ? { id: at.scanId, node: at.node, at: at.at } : null,
        keepReason: reason
      }
    })
    return { ok: true, value: { rows, gaps, months: o.months, historySince: own.coverage.since, profile: d.profile } }
  }

  const leftoversAfter = async (gone: ProgramEntry): Promise<{ leftovers: Leftover[]; gaps: string[] }> => {
    // Only „there is no such folder” counts: one that cannot be looked at may still be there.
    if (gone.folder && !tooWide(fold(gone.folder)) && (await lstat(gone.folder).then(() => false, (e: NodeJS.ErrnoException) => e.code === 'ENOENT'))) await d.removed(gone.folder)
    const left = await installed()
    // Without the list, or with a hole in it, nobody knows whose the folders are.
    if (!left.ok) return { leftovers: [], gaps: [`Nie udało się sprawdzić, czy coś zostało. ${left.error}`] }
    if (left.value.blind) return { leftovers: [], gaps: [`Lista programów jest niepełna, więc nie wiadomo, do kogo należą pozostałe foldery. ${left.value.gaps.join(' ')}`] }
    const found = leftoversOf(gone, left.value.entries, await foldersOf(d.dataFolders, gone.folder), left.value.hidden)
    if (!found.length) return { leftovers: [], gaps: [] }
    const r = await d.link.agent('files.measure', { paths: found.map((f) => f.path) }, 120_000)
    if (!r.ok || !Array.isArray(r.items)) return { leftovers: [], gaps: [`Nie udało się zmierzyć pozostałych folderów. ${r.error ?? ''}`.trim()] }
    const items = r.items as (Omit<Leftover, 'why'> & NetMeasured & { error?: string })[]
    const out: Leftover[] = []
    const gaps: string[] = []
    for (const f of found) {
      const m = items.find((x) => x.path === f.path)
      if (!m || m.error) gaps.push(`${f.path}: ${m?.error ?? 'nie udało się zmierzyć.'}`)
      else out.push({ path: m.path, why: f.why, bytes: m.bytes, files: m.files, record: m.record, seq: m.seq, ...(m.stamp && { stamp: m.stamp }) })
      if (m?.note) gaps.push(`${f.path}: ${m.note}`)
    }
    return { leftovers: out, gaps }
  }

  const uninstall = async (id: string): Promise<Outcome<UninstallResult>> => {
    const before = await installed()
    if (!before.ok) return before
    const program = before.value.entries.find((e) => e.id === id)
    if (!program) return { ok: false, code: 'brak', error: 'Tego programu już nie ma na liście zainstalowanych.' }
    going = program.name
    const r = await d.link.agent('programs.uninstall', { program: id }, UNINSTALL_MS).finally(() => (going = null))
    if (!r.ok) {
      const no = said(r, 'Nie udało się uruchomić deinstalatora.')
      return no.code === 'agent' ? { ...no, error: `${no.error} Nie wiadomo, czy deinstalator programu „${program.name}” się skończył. Jego okno może być nadal otwarte.` } : no
    }
    const gone = r.gone === true
    const open = r.waited === false
    // The uninstaller of a game often only passes the order to its library, which goes on in a window of its own.
    const launcher = r.launcher === true || (!gone && !open && isGame(program))
    if (!gone && (launcher || open)) waiting.set(id, program)
    const left = gone ? await leftoversAfter(program) : { leftovers: [], gaps: [] }
    if (gone && open) left.gaps.unshift(`Deinstalator programu „${program.name}” nadal działa, więc lista folderów może się jeszcze zmienić.`)
    return { ok: true, value: { gone, launcher, ...(open && { waited: false }), ...left } }
  }

  const leftovers = async (id: string): Promise<Outcome<UninstallResult>> => {
    const program = waiting.get(id)
    if (!program) return { ok: false, code: 'brak', error: 'RegulatedSpace nie odinstalowywał tego programu od ostatniego uruchomienia.' }
    const now = await installed()
    if (!now.ok) return now
    if (now.value.entries.some((e) => e.id === id)) return { ok: true, value: { gone: false, launcher: true, leftovers: [], gaps: [] } }
    waiting.delete(id)
    return { ok: true, value: { gone: true, launcher: true, ...(await leftoversAfter(program)) } }
  }

  const { busy: queued, ...queue } = createQueue({
    uninstall,
    leftovers,
    after: leftoversAfter,
    names: async () => {
      const r = await installed()
      return r.ok ? { ok: true, value: r.value.entries } : r
    },
    log: d.log
  })

  return {
    list,
    folders: async () => {
      if (!folders) await installed()
      return folders ?? { folders: [], whole: false }
    },
    busy: () => queued() ?? (going ? { what: `Działa deinstalator programu „${going}”.`, loss: 'Deinstalator zostanie otwarty, ale program nie pokaże, co po nim zostało.' } : null),
    keep: async (id, reason) => {
      await d.settings.update((s) => {
        const { [id]: _was, ...rest } = s.programs.keep
        return { programs: { ...s.programs, keep: reason ? { ...rest, [id]: reason } : rest } }
      })
      return { ok: true, value: undefined }
    },
    ...queue,
    // The result is shown again also to a page loaded anew, which does not know what has been moved or removed since.
    queue: async () => {
      const rows = await queue.queue()
      if (rows.some((r) => r.state === 'trwa')) return rows
      const there = async (all: Leftover[]): Promise<Leftover[]> => {
        const missing = await Promise.all(all.map((l) => lstat(l.path).then(() => false, (e: NodeJS.ErrnoException) => e.code === 'ENOENT')))
        return all.filter((_l, i) => !missing[i])
      }
      return Promise.all(rows.map(async (r) => (r.result ? { ...r, result: { ...r.result, leftovers: await there(r.result.leftovers) } } : r)))
    }
  }
}
