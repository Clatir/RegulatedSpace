/** Windows' own settings this program can change and take back: power, refresh rate, hibernation, waking (docs/kontrakty.md 5). null = nie wiadomo. */

/** The power mode of Settings. */
export type PowerChoice = 'oszczedny' | 'zrownowazony' | 'wydajny'

export interface PowerPlan {
  /** The plan's GUID. */
  id: string
  name: string
  active: boolean
}

export interface RefreshDisplay {
  id: string
  /** `\\.\DISPLAY1`, as „Diagnoza” names it; Windows gives it anew, so nothing is remembered by it. */
  device: string
  name: string | null
  width: number
  height: number
  hz: number | null
  /** Every rate Windows lists at this very resolution, the highest first. */
  choices: number[]
  /** Windows itself moves between two frequencies. */
  dynamic: boolean
}

export interface WakeDevice {
  id: string
  name: string
  /** What the thing calls itself on its cable, when `name` is only its kind („HID-compliant mouse”); null = nothing more is known. */
  model: string | null
  /** May wake the computer now. */
  armed: boolean
}

export interface SystemSettings {
  /** A computer with Modern Standby has only one plan. */
  plans: PowerPlan[] | null
  /**
   * `now` null = Windows does not say; `choices` empty = this computer has no such switch with the plan it uses. Windows keeps one
   * mode for the mains and one for the battery: `source` is the one in use now, which is the one that is changed, `other` the mode
   * that waits; both null on a computer without a battery.
   */
  mode: { now: PowerChoice | null; choices: PowerChoice[]; source: 'prad' | 'bateria' | null; other: PowerChoice | null } | null
  displays: RefreshDisplay[] | null
  /**
   * `fileBytes`: hiberfil.sys on the disk now. `fastStart`: the fast startup, which hibernation carries. `file`: the small one is
   * only for the fast startup, so the computer cannot be hibernated with it; null = it is off, or Windows does not say.
   */
  hibernation: { on: boolean; possible: boolean; fileBytes: number | null; fastStart: boolean | null; file: 'pelny' | 'maly' | null } | null
  wake: WakeDevice[] | null
  /** Windows is still looking for the devices, which takes it long after its start: `system` with this number waits for them. */
  wakeReading: number | null
  gaps: string[]
}

/**
 * The service reads the value before by itself; a wish names only what is to be. `source` is `SystemSettings.mode.source` as it was
 * on view: when the computer has gone over to the other one since, the service answers `zmienione` and changes nothing.
 */
export type SystemWish = { what: 'plan'; plan: string } | { what: 'mode'; mode: PowerChoice; source: 'prad' | 'bateria' | null } | { what: 'hibernation'; on: boolean } | { what: 'wake'; device: string; on: false }

/** The new refresh rate is on trial: without `keepRefresh` the agent itself puts the old one back at `until`, even when the window is gone. */
export interface RefreshTrial {
  display: string
  hz: number
  before: number
  /** ms UTC */
  until: number
}
export const REFRESH_TRIAL_MS = 15_000
/** The changes of a monitor belong to the session of the user, so the window keeps their journal: their ids begin with this. */
export const DISPLAY_CHANGE = 'ekran-'

/** Windows says of one rate 59 once and 60 another time (59.94 Hz): `now` is still `meant`, and not `other`, when both are near. */
export const stillRate = (now: number, meant: number, other: number): boolean => now === meant || (Math.abs(now - meant) <= 1 && now !== other)

/** `Change.target` of each setting, as the service and the window's own journal write it. */
export const PLAN_TARGET = 'power:plan'
/** „Zrównoważony”, whatever its name is in this Windows: the only plan the power modes work with. */
export const BALANCED_PLAN = '381b4222-f694-41f0-9685-ff5bb260df2e'
export const HIBERNATION_TARGET = 'hibernation'
export const modeTarget = (source: 'prad' | 'bateria' | null): string => `power:mode:${source ?? 'prad'}`
export const wakeTarget = (device: string): string => `wake:${device}`
export const displayTarget = (display: string): string => `display:${display}`
