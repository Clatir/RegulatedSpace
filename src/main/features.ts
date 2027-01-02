/**
 * The parts of the main process that are built beside the window: the privileged helper (src/main/helper), the updates
 * (src/main/update), the scans (src/main/scan) and „Co zamula” (src/main/slow). This is the only place that names them.
 */
import { powerSaveBlocker } from 'electron'
import type { RsApi } from '@shared/api'
import type { AwayPlace } from '@shared/bin'
import type { Identity } from '@shared/identity'
import type { DataRoot } from '@shared/leftovers'
import { join } from 'node:path'
import { createAwake } from './awake'
import { createBin, type Bin } from './quarantine'
import { createNetBooks } from './quarantine/netBooks'
import { createDoubles } from './doubles'
import { createClean } from './clean'
import { diskAt } from './clean/disks'
import { createHelper } from './helper'
import { createPrograms } from './programs'
import { createRelocate } from './relocate'
import { createHistory, createRemoved } from './programs/history'
import { createScan } from './scan/feature'
import { createSlow } from './slow'
import { registerUpdates } from './update'
import type { LogLevel } from './log'
import type { SettingsStore } from './settings'

/** What a part may use of the program around it. */
export interface FeatureDeps {
  identity: Identity
  /** The folder of app data. */
  userData: string
  /** resources\helper of the installation, build\helper in the repository. */
  helperDir: string
  /** rs-agent.exe; RS_AGENT_PATH (a stand-in in tests) is obeyed only by a program that is not installed. */
  agentPath: string
  settings: SettingsStore
  log: (level: LogLevel, message: string, detail?: unknown) => void
  /** Closes the program (before the installer of an update starts). */
  quit: () => void
  /** The program's window as Windows knows it, so that the consent window opens in front of it. */
  windowHandle: () => string | null
  /** Windows' own window for choosing a folder. */
  pickFolder: () => Promise<string | null>
}

/** Something the end of the program would cut short. */
export interface Busy {
  /** „Trwa skan dysku C:.” */
  what: string
  /** What becomes of it: „Skan zostanie przerwany.” */
  loss: string
}

interface Feature {
  busy?: () => Busy | null
  /** Called once when the program ends; a promise delays the end until it settles (a few seconds at most). */
  dispose?: () => void | Promise<void>
}

/** The same calls as `window.rs.helper`, `.updates` and `.scan`; `on…` returns the way to stop listening. */
export type HelperFeature = RsApi['helper'] & Feature
export type UpdatesFeature = RsApi['updates'] & Feature
export type ScanFeature = RsApi['scan'] & Feature
export type SlowFeature = RsApi['slow'] & Feature

export type BinFeature = Omit<RsApi['bin'], 'onChange'> & Pick<Bin, 'onChange'> & Feature
export type DoublesFeature = RsApi['doubles'] & Feature
export type CleanFeature = RsApi['clean'] & Feature
export type FilesFeature = RsApi['files'] & Feature
export type ProgramsFeature = RsApi['programs'] & Feature

export interface Features {
  helper: HelperFeature
  updates: UpdatesFeature
  scan: ScanFeature
  slow: SlowFeature
  bin: BinFeature
  doubles: DoublesFeature
  programs: ProgramsFeature
  clean: CleanFeature
  files: FilesFeature
}

const dataFolders = (env: NodeJS.ProcessEnv): DataRoot[] => [
  ...[env.LOCALAPPDATA, env.LOCALAPPDATA && `${env.LOCALAPPDATA}Low`, env.APPDATA].flatMap((path) => (path ? [{ path, whose: 'konto' as const }] : [])),
  ...(env.PROGRAMDATA ? [{ path: env.PROGRAMDATA, whose: 'wszyscy' as const }] : [])
]

export function createFeatures(deps: FeatureDeps): Features {
  const helper = createHelper(deps, deps.windowHandle)
  // The scan thread asks for the quarantine's content when it starts, which is after both exist.
  let moved: () => AwayPlace[] = () => []
  const removed = createRemoved({ file: join(deps.userData, 'removed.json'), log: deps.log })
  const awake = createAwake(powerSaveBlocker)
  const { engine, ...scan } = createScan(deps, helper.link, () => [...moved(), ...removed.list()], () => folders(), awake)
  const { moved: content, onStop, noErase, together, ...bin } = createBin({ link: helper.link, books: createNetBooks({ journal: join(deps.userData, 'net-journal.json'), bins: join(deps.userData, 'net-bins.json'), purges: join(deps.userData, 'net-purges.json'), moves: join(deps.userData, 'net-moves.json'), log: deps.log }), engine: { ...engine, bin: (list) => engine.bin([...list, ...removed.list()]) }, settings: () => deps.settings.get(), awake, log: deps.log })
  moved = content
  const gone = async (paths: string[]): Promise<void> => {
    const now = await helper.link.agent('volumes')
    for (const path of paths) await removed.add(path, Date.now(), diskAt(path, now))
    // It is written down already, so the next start of the scan thread marks it.
    await engine.bin([...moved(), ...removed.list()]).catch(() => undefined)
  }
  const { folders, ...programs } = createPrograms({
    link: helper.link,
    engine,
    removed: (path) => gone([path]),
    ended: () => forget(),
    history: createHistory({ file: join(deps.userData, 'usage.json'), log: deps.log }),
    settings: deps.settings,
    dataFolders: dataFolders(process.env),
    profile: process.env.USERPROFILE ?? null,
    now: Date.now,
    log: deps.log
  })
  const env = (name: string, or: string): string => process.env[name] || or
  const home = env('USERPROFILE', 'C:\\Users\\Test')
  const clean = createClean({
    link: helper.link,
    engine,
    together,
    noErase,
    onStop,
    settings: () => deps.settings.get(),
    removed: gone,
    places: { USERPROFILE: home, LOCALAPPDATA: env('LOCALAPPDATA', `${home}\\AppData\\Local`), APPDATA: env('APPDATA', `${home}\\AppData\\Roaming`), PROGRAMDATA: env('PROGRAMDATA', 'C:\\ProgramData'), WINDIR: env('WINDIR', 'C:\\Windows') },
    now: Date.now,
    awake,
    log: deps.log
  })
  const { trust: _, ...files } = createRelocate({ link: helper.link, engine, settings: () => deps.settings.get(), put: bin.putMeasured, stopPut: bin.stop, bin: bin.list, programs: folders, pick: deps.pickFolder, awake, pause: () => new Promise((r) => setTimeout(r, 1000)), log: deps.log })
  const looking = createDoubles({ link: helper.link, engine, programs: folders, together, noErase, away: () => [...moved(), ...removed.list()], keep: () => deps.settings.get().keep, log: deps.log })
  // Whole files of many gigabytes may be read through the night.
  const doubles = { ...looking, find: (o: Parameters<typeof looking.find>[0]) => awake(() => looking.find(o)) }
  const { forget, ...slow } = createSlow(deps, helper.link)
  const updates = registerUpdates({ ...deps, busy: () => busyNow({ scan, slow, bin, doubles, programs, clean, files }) })
  return { helper, updates, scan, slow, bin, doubles, programs, clean, files }
}

/** Everything that is going on right now. */
export const busyNow = (parts: Partial<Record<keyof Features, Feature>>): Busy[] =>
  Object.values(parts).flatMap((part) => part.busy?.() ?? [])
