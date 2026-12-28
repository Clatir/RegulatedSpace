/**
 * The parts of the main process that are built beside the window: the privileged helper (src/main/helper), the updates
 * (src/main/update), the scans (src/main/scan) and „Co zamula” (src/main/slow). This is the only place that names them.
 */
import type { RsApi } from '@shared/api'
import type { Identity } from '@shared/identity'
import { join } from 'node:path'
import { createBin } from './quarantine'
import { createClean } from './clean'
import { createHelper } from './helper'
import { createPrograms } from './programs'
import { createHistory } from './programs/history'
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
}

interface Feature {
  /** Called once when the program ends; a promise delays the end until it settles (a few seconds at most). */
  dispose?: () => void | Promise<void>
}

/** The same calls as `window.rs.helper`, `.updates` and `.scan`; `on…` returns the way to stop listening. */
export type HelperFeature = RsApi['helper'] & Feature
export type UpdatesFeature = RsApi['updates'] & Feature
export type ScanFeature = RsApi['scan'] & Feature
export type SlowFeature = RsApi['slow'] & Feature

export type BinFeature = RsApi['bin'] & Feature
export type CleanFeature = RsApi['clean'] & Feature
export type ProgramsFeature = RsApi['programs'] & Feature

export interface Features {
  helper: HelperFeature
  updates: UpdatesFeature
  scan: ScanFeature
  slow: SlowFeature
  bin: BinFeature
  programs: ProgramsFeature
  clean: CleanFeature
}

const dataFolders = (env: NodeJS.ProcessEnv): string[] => [env.LOCALAPPDATA, env.LOCALAPPDATA && `${env.LOCALAPPDATA}Low`, env.APPDATA, env.PROGRAMDATA].filter((x): x is string => !!x)

export function createFeatures(deps: FeatureDeps): Features {
  const helper = createHelper(deps, deps.windowHandle)
  // The scan thread asks for the quarantine's content when it starts, which is after both exist.
  let moved: () => { path: string; movedAt: number }[] = () => []
  const { engine, ...scan } = createScan(deps, helper.link, () => moved())
  const { moved: content, refresh: _refresh, putFor, ...bin } = createBin({ link: helper.link, engine, keep: () => deps.settings.get().keep, log: deps.log })
  moved = content
  const programs = createPrograms({
    link: helper.link,
    engine,
    history: createHistory({ file: join(deps.userData, 'usage.json'), log: deps.log }),
    settings: deps.settings,
    dataFolders: dataFolders(process.env),
    now: Date.now,
    log: deps.log
  })
  const env = (name: string, or: string): string => process.env[name] || or
  const home = env('USERPROFILE', 'C:\\Users\\Test')
  const clean = createClean({
    link: helper.link,
    engine,
    put: putFor,
    places: { USERPROFILE: home, LOCALAPPDATA: env('LOCALAPPDATA', `${home}\\AppData\\Local`), APPDATA: env('APPDATA', `${home}\\AppData\\Roaming`), PROGRAMDATA: env('PROGRAMDATA', 'C:\\ProgramData'), WINDIR: env('WINDIR', 'C:\\Windows') },
    now: Date.now,
    log: deps.log
  })
  return { helper, updates: registerUpdates(deps), scan, slow: createSlow(deps, helper.link), bin, programs, clean }
}
