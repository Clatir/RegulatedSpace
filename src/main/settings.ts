/**
 * The settings of this computer (`settings.json` in the app data). A damaged file never stops the start: each part that
 * still reads is kept, the rest falls back to the default, and the damaged file is copied aside. A file that cannot be
 * read at all is never written over – „nie ruszać” lives in it. A lost answer about the network means no network: only
 * the user turns it on again.
 */
import { copyFileSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { z } from 'zod'
import type { Settings } from '@shared/api'
import { KEEP_REASONS } from '@shared/programs'
import { shortcutAllowed } from '@shared/shortcut'
import { ZOOMS } from '@shared/zoom'
import { DEFAULT_UNUSED_MONTHS } from '@shared/usage'
import { retriedSync, writeFileAtomic } from './atomic'
import type { LogLevel } from './log'

/** Free in Windows, in the games checked and on a Polish keyboard: AltGr is Ctrl+Alt, so no shortcut may have both. */
export const DEFAULT_SHORTCUT = 'Ctrl+Shift+F9'
export const DEFAULT_SETTINGS: Settings = { updates: { enabled: true }, keep: [], recording: { shortcut: DEFAULT_SHORTCUT }, frames: { enabled: true }, zoom: 1, programs: { months: DEFAULT_UNUSED_MONTHS, keep: {} } }

const UpdatesSchema = z.strictObject({ enabled: z.boolean() })
/** Two of the modifiers or one with F1–F24, never Ctrl+Alt alone (AltGr writes „ą” with it). */
const Shortcut = z.string().refine(shortcutAllowed)
const RecordingSchema = z.strictObject({ shortcut: Shortcut })
const FramesSchema = z.strictObject({ enabled: z.boolean() })
const Zoom = z.number().min(ZOOMS[0]).max(ZOOMS.at(-1)!)
/** 1–24 months on the slider (D26). */
const ProgramsSchema = z.strictObject({ months: z.number().int().min(1).max(24), keep: z.record(z.string().min(1).max(1024), z.enum(KEEP_REASONS)) })
export const KeptPath = z.string().min(1).max(32767)
export const SettingsPatch = z.strictObject({ updates: UpdatesSchema, keep: z.array(KeptPath), recording: RecordingSchema, frames: FramesSchema, zoom: Zoom, programs: ProgramsSchema }).partial()

type Log = (level: LogLevel, message: string, detail?: unknown) => void
type Listener = (s: Settings) => void

interface Read {
  value: Settings
  /** What a newer version of the program keeps in the file: not understood here, written back as it was. */
  foreign?: Foreign
  /** `unreadable`: the file exists but cannot be read now – nothing may be written over it. */
  problem?: Settings['problem']
}

type Fields = Record<string, unknown>
interface Foreign {
  /** Whole parts. */
  top: Fields
  /** Fields inside the parts this version knows. */
  inside: Record<string, Fields>
}

const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Divides the file into what this version knows and what it does not. */
function divide(raw: Fields): { known: Fields; foreign: Foreign } {
  const known: Fields = {}
  const foreign: Foreign = { top: {}, inside: {} }
  for (const [part, value] of Object.entries(raw)) {
    const schema = Object.hasOwn(SettingsPatch.shape, part) ? SettingsPatch.shape[part as keyof typeof SettingsPatch.shape].unwrap() : null
    if (!schema) foreign.top[part] = value
    else if (!(schema instanceof z.ZodObject) || !isObject(value)) known[part] = value
    else {
      const fields = Object.entries(value)
      known[part] = Object.fromEntries(fields.filter(([k]) => Object.hasOwn(schema.shape, k)))
      foreign.inside[part] = Object.fromEntries(fields.filter(([k]) => !Object.hasOwn(schema.shape, k)))
    }
  }
  return { known, foreign }
}

function joined(value: Settings, foreign: Foreign | undefined): Fields {
  const out: Fields = { ...foreign?.top, ...value }
  for (const [part, fields] of Object.entries(foreign?.inside ?? {})) if (isObject(out[part])) out[part] = { ...(out[part] as Fields), ...fields }
  return out
}

const OFFLINE: Settings = { ...DEFAULT_SETTINGS, updates: { enabled: false } }

function read(file: string, log: Log): Read {
  let text: string
  try {
    // Editors of text put a mark in front of the file; it is not a damage.
    text = retriedSync(() => readFileSync(file, 'utf8')).replace(/^\uFEFF/, '')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { value: DEFAULT_SETTINGS }
    log('warn', 'nie można odczytać ustawień', e)
    return { value: OFFLINE, problem: 'unreadable' }
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    raw = null
  }
  const { known: object, foreign } = divide(isObject(raw) ? raw : {})
  const whole = isObject(raw) ? SettingsPatch.safeParse(object) : null
  if (whole?.success) return { value: { ...DEFAULT_SETTINGS, ...whole.data }, foreign }

  // A part that is not there was never set; one that does not read is lost.
  const lost = (part: string, reads: boolean): boolean => !isObject(raw) || (part in object && !reads)
  const updates = UpdatesSchema.safeParse(object.updates)
  const keep = Array.isArray(object.keep) ? object.keep.filter((p): p is string => KeptPath.safeParse(p).success) : []
  const recording = RecordingSchema.safeParse(object.recording)
  const programs = ProgramsSchema.safeParse(object.programs)
  const frames = FramesSchema.safeParse(object.frames)
  const zoom = Zoom.safeParse(object.zoom)
  const updatesLost = lost('updates', updates.success)
  const damaged = updatesLost || lost('keep', Array.isArray(object.keep) && keep.length === object.keep.length) || lost('recording', recording.success) || lost('programs', programs.success) || lost('frames', frames.success) || lost('zoom', zoom.success)
  const aside = join(dirname(file), 'settings.uszkodzone.json')
  try {
    copyFileSync(file, aside)
  } catch (e) {
    log('warn', 'nie udało się odłożyć uszkodzonych ustawień', e)
  }
  log('warn', `ustawienia są uszkodzone – część wróciła do wartości domyślnych, poprzedni plik: ${aside}`)
  return {
    value: {
      updates: updates.success ? updates.data : updatesLost ? OFFLINE.updates : DEFAULT_SETTINGS.updates,
      keep,
      recording: recording.success ? recording.data : DEFAULT_SETTINGS.recording,
      frames: frames.success ? frames.data : DEFAULT_SETTINGS.frames,
      zoom: zoom.success ? zoom.data : DEFAULT_SETTINGS.zoom,
      programs: programs.success ? programs.data : DEFAULT_SETTINGS.programs
    },
    foreign,
    ...(damaged ? { problem: 'damaged' as const } : {})
  }
}

export class SettingsStore {
  private state: Read
  /** Holds although it could not be written; the next change that can be takes it along. */
  private held: Partial<Settings> = {}
  private readonly listeners = new Set<Listener>()
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly file: string,
    private readonly log: Log
  ) {
    this.state = read(file, log)
  }

  get(): Settings {
    const { value, problem } = this.state
    return problem ? { ...value, problem } : value
  }

  onChange(cb: Listener): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  /** Each part given replaces that part. */
  set(patch: Partial<Settings>): Promise<Settings> {
    return this.update(() => patch)
  }

  /** A change computed from the settings as they are when its turn comes – two changes never lose one another. */
  update(change: (now: Settings) => Partial<Settings>): Promise<Settings> {
    const next = this.queue.then(() => this.write(change))
    this.queue = next.catch(() => undefined)
    return next
  }

  /** A part that goes on for this run although writing it failed, so that `get` says what is in force. */
  hold(part: Partial<Settings>): void {
    this.held = { ...this.held, ...part }
    this.state = this.with(this.state)
  }

  private with(state: Read): Read {
    return { ...state, value: { ...state.value, ...this.held } }
  }

  /** Every change asked for so far is on the disk, or its failure has been told to whoever asked. */
  async flush(): Promise<void> {
    for (let last: unknown; last !== this.queue; await this.queue) last = this.queue
  }

  private async write(change: (now: Settings) => Partial<Settings>): Promise<Settings> {
    if (this.state.problem === 'unreadable') this.state = this.with(read(this.file, this.log))
    if (this.state.problem === 'unreadable') throw new Error(`Nie można odczytać pliku ustawień ${this.file}, więc zmiana nie została zapisana.`)
    const patch = SettingsPatch.safeParse(change(this.state.value))
    if (!patch.success) throw new Error('Nieprawidłowe ustawienia – nic nie zostało zapisane.')
    const value = { ...this.state.value, ...patch.data }
    await writeFileAtomic(this.file, `${JSON.stringify(joined(value, this.state.foreign), null, 2)}\n`)
    // What a damaged file lost stays lost until the next start, also after this write.
    this.state = { ...this.state, value }
    this.held = {}
    const now = this.get()
    for (const cb of this.listeners) cb(now)
    return now
  }
}
