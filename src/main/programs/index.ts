/** `window.rs.programs`: installed programs, when they were last used, their own uninstallers and what these leave (D26–D31). */
import { randomBytes } from 'node:crypto'
import { lstat, readdir } from 'node:fs/promises'
import type { Outcome, Settings, VolumeInfo } from '@shared/api'
import { STOPPED } from '@shared/bin'
import { builtInNote } from '@shared/builtin'
import { type DataRoot, fold, type FolderAt, leftoversOf } from '@shared/leftovers'
import type { NetMeasured } from '@shared/net'
import { tooWide } from '@shared/owner'
import { isGame, type InstalledPart, type Leftover, type ProgramEntry, type ProgramRow, type ProgramsApi, type ProgramsList, type UninstallResult, type UninstallStep, type Unmeasured, type UsageCoverage, type UsageTrace } from '@shared/programs'
import type { CommandArgs, HelperEvent, HelperReply } from '@shared/protocol'
import { diskKey } from '@shared/scanFormat'
import { ambiguousNames, usageOf } from '@shared/usage'
import type { Busy } from '../features'
import type { ProgramFolders } from '@scan/owned'
import type { RemoteEngine } from '../scan/engine'
import type { createHistory } from './history'
import { createQueue, NOT_OPENED } from './queue'

/** An uninstaller waits for a person; the agent itself ends the waiting after an hour. */
const UNINSTALL_MS = 65 * 60_000
/** As for everything else that is measured: what a game leaves may have hundreds of thousands of files. */
const MEASURE_MS = 20 * 60_000
/** For how long the list read after an uninstaller is still the list of now for the page that asks next. */
const FRESH_MS = 60_000

/** One reading of the list of programs. */
interface Installed {
  entries: ProgramEntry[]
  hidden: InstalledPart[]
  blind: boolean
  gaps: string[]
}

/** Everything the helper was asked for. */
interface Asked extends Pick<Installed, 'entries' | 'gaps'> {
  traces: UsageTrace[]
  coverage: UsageCoverage[]
  /** The disks there are now, as the scans name them. */
  present: string[]
  historySince: number | null
  withoutHelper: boolean
  now: number
}

/** All the rows are made of: with it „Zostaw” and the months only count anew. */
interface Reading extends Asked {
  places: Awaited<ReturnType<RemoteEngine['places']>>
}

/** What is told of the folders of a program that is gone. */
type Left = Pick<UninstallResult, 'leftovers' | 'gaps' | 'unmeasured' | 'recheck' | 'stopped'>

export interface ProgramsDeps {
  link: {
    agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>
    service(cmd: string, args?: CommandArgs): Promise<HelperReply>
    onEvent(cb: (e: HelperEvent) => void): () => void
  }
  engine: Pick<RemoteEngine, 'places'>
  history: ReturnType<typeof createHistory>
  /** The folder of a program went with it. */
  removed(path: string): Promise<unknown>
  /** An uninstaller has worked: its program may have taken entries of the autostart, tasks and services along. */
  ended(): void
  settings: { get(): Settings; update(change: (now: Settings) => Partial<Settings>): Promise<Settings> }
  /** Where programs keep their data: AppData\Local, LocalLow, Roaming and ProgramData. */
  dataFolders: DataRoot[]
  /** The folder of this account. */
  profile: string | null
  now(): number
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** The folders one level below, each with what is one level below it; a folder that cannot be read is „empty”. */
export async function foldersOf(roots: readonly DataRoot[], installation: string | null): Promise<FolderAt[]> {
  const inside = async (path: string): Promise<string[]> => (await readdir(path, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => e.name)
  const out: FolderAt[] = []
  if (installation) {
    const at = installation.lastIndexOf('\\')
    if ((await inside(installation.slice(0, at + 1))).some((n) => n.toLowerCase() === installation.slice(at + 1).toLowerCase())) {
      const root = roots.find((r) => fold(installation).startsWith(`${fold(r.path)}\\`))
      out.push({ path: installation, inside: [], ...(root && { root }) })
    }
  }
  for (const root of roots) for (const name of await inside(root.path)) out.push({ path: `${root.path}\\${name}`, inside: await inside(`${root.path}\\${name}`), root })
  return out
}

/** One search for what a program left, and the way to end the waiting for it. */
interface Look {
  /** Resolves when it is given up. */
  given: Promise<null>
  giveUp(): void
}
function lookOf(): Look {
  let giveUp!: () => void
  const given = new Promise<null>((done) => (giveUp = () => done(null)))
  return { given, giveUp }
}

export function createPrograms(d: ProgramsDeps): ProgramsApi & { busy(): Busy | null; dispose(): void; folders(): Promise<ProgramFolders> } {
  /** As the newest reading gave them. */
  let folders: ProgramFolders | null = null
  let last: ProgramEntry[] = []
  let begun = 0
  let newest = 0
  /** Under way: whoever asks meanwhile gets the same answer. What an uninstaller has to be followed by never does. */
  let reading: Promise<Outcome<Installed>> | null = null
  let asking: Promise<Outcome<Asked>> | null = null
  /** Read after the last uninstaller, for the page that asks for the list next. */
  let fresh: { value: Installed; at: number } | null = null
  let raw: Reading | null = null
  let epoch = 0
  /** The program whose own uninstaller works now, or whose folders are measured. */
  let going: (UninstallStep & { name: string }) | null = null
  /** By program, those whose folders are looked for now: any of them can be given up, whatever the others do. */
  const looks = new Map<string, Look>()
  /** Programs whose uninstaller was opened here and about which there is still something to find out; as the list had them. */
  const open = new Map<string, ProgramEntry>()
  /** Those of them whose uninstaller nobody has seen the end of: it may take the entry away first and work on the folders for long. */
  const unended = new Set<string>()
  const steps = new Set<(step: UninstallStep) => void>()
  const said = (r: HelperReply, or: string): { ok: false; error: string; code?: string } => ({ ok: false, error: r.error ?? or, ...(r.lost === true ? { code: 'agent' } : r.code && { code: r.code }) })

  const step = (program: Pick<ProgramEntry, 'id' | 'name'>, at: UninstallStep['at']): void => {
    going = { id: program.id, name: program.name, at }
    for (const cb of steps) cb({ id: program.id, at })
  }
  const offStarted = d.link.onEvent((e) => {
    if (e.type === 'uninstall.started' && going?.at === 'przygotowanie' && e.program === going.id) step(going, 'deinstalator')
  })

  const installed = async (): Promise<Outcome<Installed>> => {
    const mine = ++begun
    const r = await d.link.agent('programs.list', {}, 120_000)
    if (!r.ok || !Array.isArray(r.entries)) return said(r, 'Nie udało się odczytać listy programów.')
    const hidden = Array.isArray(r.hidden) ? (r.hidden as InstalledPart[]) : []
    const entries = (r.entries as Omit<ProgramEntry, 'builtIn'>[]).map((e) => ({ ...e, builtIn: builtInNote(e.id) !== null }))
    // One that began earlier and took longer knows less.
    if (mine > newest) {
      newest = mine
      last = entries
      folders = { folders: [...entries, ...hidden].flatMap((e) => (e.folder ? [e.folder] : [])), whole: r.blind !== true }
    }
    return { ok: true, value: { entries, hidden, blind: r.blind === true, gaps: texts(r.gaps) } }
  }

  const shared = (): Promise<Outcome<Installed>> => {
    if (reading) return reading
    const mine = installed().finally(() => {
      if (reading === mine) reading = null
    })
    return (reading = mine)
  }

  /** An uninstaller has worked: nothing read or begun before says what is installed now. */
  const forget = (): void => {
    epoch++
    reading = null
    asking = null
    fresh = null
    raw = null
    d.ended()
  }

  const rowsOf = (r: Reading): ProgramsList => {
    const { months, keep } = d.settings.get().programs
    const o = { traces: r.traces, coverage: r.coverage, ambiguous: ambiguousNames(r.entries), now: r.now, months }
    const rows = r.entries.map((e, i): ProgramRow => {
      const use = usageOf(e, o)
      const at = e.folder ? r.places[i] : null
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
    return { rows, gaps: r.gaps, months, historySince: r.historySince, profile: d.profile, ...(r.withoutHelper && { withoutHelper: true }) }
  }

  const askAll = async (): Promise<Outcome<Asked>> => {
    const known = fresh && Math.abs(d.now() - fresh.at) < FRESH_MS ? fresh.value : null
    fresh = null
    const [programs, user, system, disks] = await Promise.all([known ? { ok: true as const, value: known } : shared(), d.link.agent('usage.user', {}, 120_000), d.link.service('usage.system'), d.link.agent('volumes')])
    if (!programs.ok) return programs
    const { entries } = programs.value
    const gaps = [...programs.value.gaps]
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
    // Without the list of disks nobody knows whose scan it is that lies under this letter.
    const present = disks.ok && Array.isArray(disks.volumes) ? (disks.volumes as VolumeInfo[]).map(diskKey) : []
    // Windows' own traces first: with the same date the source named on the page is theirs.
    return { ok: true, value: { entries, gaps, traces: [...traces, ...own.traces], coverage: [...own.windows, own.coverage], present, historySince: own.coverage.since, withoutHelper: !system.ok, now } }
  }

  const sharedAll = (): Promise<Outcome<Asked>> => {
    if (asking) return asking
    const mine = askAll().finally(() => {
      if (asking === mine) asking = null
    })
    return (asking = mine)
  }

  const list = async (): Promise<Outcome<ProgramsList>> => {
    const mine = epoch
    const r = await sharedAll()
    if (!r.ok) return r
    // Asked for each time: a scan may have ended while the helper was still reading.
    const places = await d.engine.places(r.value.entries.map((e) => e.folder ?? ''), r.value.present).catch((e: unknown) => {
      d.log('warn', 'rozmiary programów ze skanu są niedostępne', e)
      return r.value.entries.map(() => null)
    })
    const all = { ...r.value, places }
    if (mine === epoch) raw = all
    return { ok: true, value: rowsOf(all) }
  }

  /** null = nobody waits for it any more, so the helper does not go on either. */
  const measured = async (paths: string[], mine: Look): Promise<HelperReply | null> => {
    const measureId = randomBytes(16).toString('hex')
    const r = await Promise.race([d.link.agent('files.measure', { paths, measureId }, MEASURE_MS), mine.given])
    if (!r?.ok) void d.link.service('files.measureStop', { measureId })
    return r
  }

  const GIVEN_UP: Left = { leftovers: [], gaps: ['Szukanie pozostałych folderów zostało przerwane, więc nie wiadomo, czy coś zostało.'], recheck: true, stopped: true }

  const look = async (gone: ProgramEntry, mine: Look): Promise<Left> => {
    // Only „there is no such folder” counts: one that cannot be looked at may still be there.
    if (gone.folder && !tooWide(fold(gone.folder)) && (await lstat(gone.folder).then(() => false, (e: NodeJS.ErrnoException) => e.code === 'ENOENT'))) await d.removed(gone.folder)
    const left = await Promise.race([installed(), mine.given])
    if (!left) return GIVEN_UP
    // Without the list, or with a hole in it, nobody knows whose the folders are.
    if (!left.ok) return { leftovers: [], gaps: [`Nie udało się sprawdzić, czy coś zostało. ${left.error}`], recheck: true }
    fresh = { value: left.value, at: d.now() }
    if (left.value.blind) return { leftovers: [], gaps: [`Lista programów jest niepełna, więc nie wiadomo, do kogo należą pozostałe foldery. ${left.value.gaps.join(' ')}`], recheck: true }
    const found = leftoversOf(gone, left.value.entries, await foldersOf(d.dataFolders, gone.folder), left.value.hidden)
    if (!found.length) return { leftovers: [], gaps: [] }
    const r = await measured(found.map((f) => f.path), mine)
    if (!r?.ok || !Array.isArray(r.items)) {
      const why = r ? `Nie udało się zmierzyć pozostałych folderów. ${r.error ?? ''}`.trim() : 'Pomiar pozostałych folderów został przerwany, więc nie wiadomo, ile zajmują.'
      return { leftovers: [], unmeasured: found, gaps: [why], recheck: true, ...(!r && { stopped: true }) }
    }
    const items = r.items as (Omit<Leftover, 'why'> & NetMeasured & { error?: string })[]
    const out: Leftover[] = []
    const unmeasured: Unmeasured[] = []
    const gaps: string[] = []
    for (const f of found) {
      const m = items.find((x) => x.path === f.path)
      if (!m || m.error) unmeasured.push({ ...f, error: m?.error ?? 'Nie udało się go zmierzyć.' })
      else out.push({ ...f, path: m.path, bytes: m.bytes, files: m.files, record: m.record, seq: m.seq, ...(m.stamp && { stamp: m.stamp }) })
      if (m?.note) gaps.push(`${f.path}: ${m.note}`)
    }
    return { leftovers: out, gaps, ...(unmeasured.length && { unmeasured, recheck: true }) }
  }

  /** „Przerwij” counts from the first question on. */
  const watched = async <T>(id: string, work: (mine: Look) => Promise<T>): Promise<T> => {
    const mine = lookOf()
    looks.set(id, mine)
    try {
      return await work(mine)
    } finally {
      if (looks.get(id) === mine) looks.delete(id)
    }
  }
  const lookAfter = async (gone: ProgramEntry, mine: Look): Promise<Left> => {
    const left = await look(gone, mine)
    if (left.recheck) open.set(gone.id, gone)
    else open.delete(gone.id)
    return left
  }
  const leftoversAfter = (gone: ProgramEntry): Promise<Left> => watched(gone.id, (mine) => lookAfter(gone, mine))

  /** None of the folders is offered until somebody asks. On view until long after the uninstaller ended, so it says only what stays true. */
  const unendedOf = (program: ProgramEntry): Pick<UninstallResult, 'waited' | 'leftovers' | 'gaps' | 'recheck'> => ({
    waited: false,
    leftovers: [],
    gaps: [`RegulatedSpace przestał czekać na deinstalator programu „${program.name}”, więc nie sprawdził jeszcze folderów, które po nim zostały. Jeśli okno deinstalatora jest otwarte, najpierw w nim dokończ.`],
    recheck: true
  })

  const notOpened = (why: string): { ok: false; code: string; error: string } => ({ ok: false, code: NOT_OPENED, error: `${why} Deinstalator się nie otworzył, więc z tym programem nic się nie stało.` })

  const uninstall = async (id: string): Promise<Outcome<UninstallResult>> => {
    // The agent reads the entry itself before it starts anything, so here the list on view is enough.
    let program = last.find((e) => e.id === id)
    if (!program) {
      const now = await installed()
      if (!now.ok) return now.code === 'agent' ? notOpened(now.error) : now
      program = now.value.entries.find((e) => e.id === id)
    }
    if (!program) return { ok: false, code: 'brak', error: 'Tego programu już nie ma na liście zainstalowanych.' }
    step(program, 'przygotowanie')
    try {
      const r = await d.link.agent('programs.uninstall', { program: id }, UNINSTALL_MS)
      forget()
      if (!r.ok) {
        const no = said(r, 'Nie udało się uruchomić deinstalatora.')
        if (r.sent === false) return notOpened(no.error)
        if (no.code !== 'agent') return no
        open.set(id, program)
        unended.add(id)
        // It stays in the row of the queue, so only what will be true later as well.
        return { ...no, error: `${no.error} RegulatedSpace przestał czekać na deinstalator programu „${program.name}”, więc nie wie, czy skończył. Jeśli jego okno jest otwarte, dokończ w nim.` }
      }
      const gone = r.gone === true
      const unsure = r.waited === false
      // The uninstaller of a game often only passes the order to its library, which goes on in a window of its own.
      const launcher = r.launcher === true || (!gone && !unsure && isGame(program))
      // Also one that was given up: an uninstaller may take the program away a moment after its window is closed.
      open.set(id, program)
      unended.delete(id)
      if (!gone) {
        if (unsure) unended.add(id)
        return { ok: true, value: { gone, launcher, ...(unsure && { waited: false }), leftovers: [], gaps: [] } }
      }
      if (unsure) return { ok: true, value: { gone, launcher, ...unendedOf(program) } }
      step(program, 'foldery')
      return { ok: true, value: { gone, launcher, ...(await leftoversAfter(program)) } }
    } finally {
      going = null
    }
  }

  /** One name in the register instead of the whole list. */
  const listed = async (id: string): Promise<Outcome<boolean>> => {
    const r = await d.link.agent('programs.there', { program: id }, 120_000)
    if (r.ok && typeof r.there === 'boolean') return { ok: true, value: r.there }
    const now = await installed()
    return now.ok ? { ok: true, value: now.value.entries.some((e) => e.id === id) } : now
  }

  const leftovers = async (id: string): Promise<Outcome<UninstallResult>> => {
    const program = open.get(id)
    if (!program) return { ok: false, code: 'brak', error: 'RegulatedSpace nie odinstalowywał tego programu od ostatniego uruchomienia.' }
    return watched(id, async (mine) => {
      const there = await Promise.race([listed(id), mine.given])
      if (!there) return { ok: false, code: STOPPED, error: 'Sprawdzanie folderów zostało przerwane.' }
      if (!there.ok) return there
      if (there.value) return { ok: true, value: { gone: false, launcher: isGame(program), leftovers: [], gaps: [] } }
      forget()
      // Said once: whoever asks again does it knowing that.
      if (unended.delete(id)) return { ok: true, value: { gone: true, launcher: isGame(program), ...unendedOf(program) } }
      return { ok: true, value: { gone: true, launcher: isGame(program), ...(await lookAfter(program, mine)) } }
    })
  }

  const { busy: queued, ...queue } = createQueue({
    uninstall,
    leftovers,
    after: leftoversAfter,
    known: async (ids) => {
      if (ids.every((id) => last.some((e) => e.id === id))) return { ok: true, value: last }
      const r = await installed()
      return r.ok ? { ok: true, value: r.value.entries } : r
    },
    names: async () => {
      const r = await installed()
      return r.ok ? { ok: true, value: r.value.entries } : r
    },
    log: d.log
  })

  return {
    list,
    recount: async () => (raw ? { ok: true, value: rowsOf(raw) } : list()),
    folders: async () => {
      if (!folders) await shared()
      return folders ?? { folders: [], whole: false }
    },
    busy: () => queued() ?? (going && going.at !== 'foldery' ? { what: `Działa deinstalator programu „${going.name}”.`, loss: 'Deinstalator zostanie otwarty, ale program nie pokaże, co po nim zostało.' } : null),
    keep: async (id, reason) => {
      await d.settings.update((s) => {
        const { [id]: _was, ...rest } = s.programs.keep
        return { programs: { ...s.programs, keep: reason ? { ...rest, [id]: reason } : rest } }
      })
      return { ok: true, value: undefined }
    },
    ...queue,
    stopWaiting: async (id) => {
      const mine = looks.get(id)
      if (mine) return mine.giveUp()
      if (going?.id !== id || going.at === 'foldery') return
      const r = await d.link.agent('programs.uninstall.stop', { program: id })
      if (!r.ok) d.log('warn', 'nie udało się przerwać czekania na deinstalator', r.error)
    },
    onStep: (cb) => {
      steps.add(cb)
      return () => steps.delete(cb)
    },
    dispose: () => {
      offStarted()
      queue.dispose()
    },
    // The result is shown again also to a page loaded anew, which does not know what has been moved or removed since.
    queue: async () => {
      const rows = await queue.queue()
      if (rows.some((r) => r.state === 'trwa')) return rows
      const there = async <T extends { path: string }>(all: T[]): Promise<T[]> => {
        const missing = await Promise.all(all.map((l) => lstat(l.path).then(() => false, (e: NodeJS.ErrnoException) => e.code === 'ENOENT')))
        return all.filter((_l, i) => !missing[i])
      }
      return Promise.all(rows.map(async (r) => (r.result ? { ...r, result: { ...r.result, leftovers: await there(r.result.leftovers), ...(r.result.unmeasured && { unmeasured: await there(r.result.unmeasured) }) } } : r)))
    }
  }
}
