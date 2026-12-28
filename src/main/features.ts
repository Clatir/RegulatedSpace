/**
 * The three parts of the main process that are built beside the window: the privileged helper (src/main/helper), the
 * updates (src/main/update) and the scans (src/main/scan). This is the only place that names them. Until a part is
 * wired in here, it answers „niedostępne” and never invents data.
 */
import type { HelperStatus, Outcome, RsApi, UpdateStatus } from '@shared/api'
import type { Identity } from '@shared/identity'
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
}

interface Feature {
  /** Called once when the program ends; a promise delays the end until it settles (a few seconds at most). */
  dispose?: () => void | Promise<void>
}

/** The same calls as `window.rs.helper`, `.updates` and `.scan`; `on…` returns the way to stop listening. */
export type HelperFeature = RsApi['helper'] & Feature
export type UpdatesFeature = RsApi['updates'] & Feature
export type ScanFeature = RsApi['scan'] & Feature

export interface Features {
  helper: HelperFeature
  updates: UpdatesFeature
  scan: ScanFeature
}

const NO_HELPER = 'Ta wersja programu nie ma jeszcze pomocnika.'
const NO_UPDATES = 'Aktualizacje nie są dostępne w tej wersji programu.'
const NO_SCAN = 'Skanowanie nie jest dostępne w tej wersji programu.'

const never = (): (() => void) => () => undefined
const refused = <T = undefined>(error: string): Promise<Outcome<T>> => Promise.resolve({ ok: false, error })
const rejected = (): Promise<never> => Promise.reject(new Error(NO_SCAN))

export function unavailableHelper(): HelperFeature {
  const status: HelperStatus = { agent: 'unavailable', helper: null, note: NO_HELPER }
  return {
    status: () => Promise.resolve(status),
    install: () => refused(NO_HELPER),
    remove: () => refused(NO_HELPER),
    onStatus: never
  }
}

export function unavailableUpdates(settings: SettingsStore): UpdatesFeature {
  const status = (): UpdateStatus => (settings.get().updates.enabled ? { state: 'failed', error: NO_UPDATES } : { state: 'off', checkedAt: null })
  const now = (): Promise<UpdateStatus> => Promise.resolve(status())
  return {
    status: now,
    check: now,
    download: now,
    install: () => refused(NO_UPDATES),
    onStatus: (cb) => settings.onChange(() => cb(status()))
  }
}

export function unavailableScan(): ScanFeature {
  return {
    volumes: () => refused(NO_SCAN),
    start: () => refused(NO_SCAN),
    cancel: () => Promise.resolve(),
    progress: () => Promise.resolve(null),
    onProgress: never,
    list: () => Promise.resolve([]),
    remove: () => Promise.resolve(),
    overview: rejected,
    children: rejected,
    trail: rejected,
    map: rejected,
    largest: rejected,
    kinds: rejected,
    cloud: rejected,
    names: rejected,
    growth: rejected,
    reveal: () => refused(NO_SCAN),
    keep: () => refused(NO_SCAN)
  }
}

export function createFeatures(deps: FeatureDeps): Features {
  return {
    helper: unavailableHelper(),
    updates: unavailableUpdates(deps.settings),
    scan: unavailableScan()
  }
}
