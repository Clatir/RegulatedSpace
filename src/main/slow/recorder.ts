/** Recording before a stutter (D21): the agent keeps the last two minutes, the shortcut saves them and names the culprit. */
import { mkdir, readFile, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Outcome, Settings } from '@shared/api'
import type { HelperEvent, HelperReply } from '@shared/protocol'
import { formatDateTime } from '@shared/format'
import { findMoments, findStutters, sawAll } from '@shared/recording'
import type { Recording, RecorderState, SavedRecording } from '@shared/slow'
import type { Busy } from '../features'

export interface RecorderDeps {
  dir: string
  agent(cmd: string, args?: Record<string, unknown>): Promise<HelperReply>
  onGone(cb: () => void): () => void
  onEvent(cb: (e: HelperEvent) => void): () => void
  settings: { get(): Settings; onChange(cb: (s: Settings) => void): () => void }
  shortcuts: { register(accelerator: string, cb: () => void): boolean; unregister(accelerator: string): void }
  /** The game is on the screen: a sound is the only sign that does not cover it. */
  beep(): void
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
  now(): number
}

const secondsOf = (r: Recording): number => (r.samples.length ? Math.max(0, Math.round((r.markedAt - r.samples[0]!.t) / 1000)) : 0)

/** What the list says of a recording without opening it. */
const summary = (r: Recording): Pick<SavedRecording, 'moments' | 'seconds' | 'stutters'> => {
  const frames = findStutters(r)
  return { moments: findMoments(r), seconds: secondsOf(r), ...(frames && { stutters: frames.count || (sawAll(frames) ? 0 : null) }) }
}

const FILE = /^(\d{1,16})\.json$/

export function createRecorder(d: RecorderDeps) {
  const states = new Set<(s: RecorderState) => void>()
  const kept = new Set<(r: SavedRecording) => void>()
  let on = false
  let startedAt: number | null = null
  let held: string | null = null
  let note: string | null = null
  let frames: RecorderState['frames'] = { on: false, why: null }
  /** The one saving under way: a second press of the shortcut means the same moment. */
  let saving: Promise<Outcome<SavedRecording>> | null = null

  const state = (): RecorderState => ({ on, startedAt, shortcut: d.settings.get().recording.shortcut, shortcutFree: !on || held !== null, frames, note })
  const tell = (): void => states.forEach((cb) => cb(state()))

  const letGo = (): void => {
    if (held) d.shortcuts.unregister(held)
    held = null
  }
  const take = (): void => {
    letGo()
    const shortcut = d.settings.get().recording.shortcut
    try {
      if (d.shortcuts.register(shortcut, () => void mark().then((r) => !r.ok && unsaved(r.error)))) held = shortcut
    } catch (e) {
      d.log('warn', 'nie udało się włączyć skrótu nagrywania', e)
    }
  }

  /** Nobody looks at the window during a game: no sound now, and the reason waits here. */
  const unsaved = (why: string): void => {
    d.log('warn', `nagranie nie zostało zapisane: ${why}`)
    note = `Skrót o ${formatDateTime(d.now()).split(',')[1]!.trim()} nie zapisał nagrania. ${why}`
    tell()
  }

  const record = async (want: boolean): Promise<Outcome> => {
    if (want === on) return { ok: true, value: undefined }
    // Before the answer: the agent may tell of the frames at once.
    frames = { on: false, why: null }
    const r = await (want ? d.agent('rec.start', { frames: d.settings.get().frames.enabled }) : d.agent('rec.stop'))
    if (!r.ok) return { ok: false, error: r.error ?? 'Nie udało się zmienić nagrywania.', ...(r.code && { code: r.code }) }
    on = want
    startedAt = want ? d.now() : null
    note = null
    if (want) take()
    else letGo()
    tell()
    return { ok: true, value: undefined }
  }

  const save = async (): Promise<Outcome<SavedRecording>> => {
    if (!on) return { ok: false, error: 'Nagrywanie jest wyłączone.' }
    try {
      await mkdir(d.dir, { recursive: true })
    } catch (e) {
      d.log('error', 'nie udało się utworzyć folderu nagrań', e)
      return { ok: false, error: `Nie udało się utworzyć folderu nagrań: ${d.dir}` }
    }
    const id = String(d.now())
    const out = join(d.dir, `${id}.json`)
    const r = await d.agent('rec.mark', { out })
    if (!r.ok) return { ok: false, error: r.error ?? 'Nie udało się zapisać nagrania.', ...(r.code && { code: r.code }) }
    const read = await recording(id)
    if (!read.ok) return read
    if (!read.value.samples.length) {
      await rm(out, { force: true }).catch(() => undefined)
      return { ok: false, error: 'Nagrywanie dopiero się zaczęło, więc nie ma jeszcze czego zachować. Spróbuj za chwilę.' }
    }
    const saved: SavedRecording = { id, at: Number(id), ...summary(read.value) }
    d.beep()
    kept.forEach((cb) => cb(saved))
    return { ok: true, value: saved }
  }
  const mark = (): Promise<Outcome<SavedRecording>> => (saving ??= save().finally(() => (saving = null)))

  const recording = async (id: string): Promise<Outcome<Recording>> => {
    try {
      const r = JSON.parse(await readFile(join(d.dir, `${id}.json`), 'utf8')) as Recording
      if (r.format === 1 && Array.isArray(r.samples)) return { ok: true, value: r }
    } catch (e) {
      d.log('warn', `nie można odczytać nagrania ${id}`, e)
    }
    return { ok: false, error: 'Tego nagrania nie da się odczytać.' }
  }

  /** What the list said of each file last time: to read and count all of them anew takes long, and nothing in them changes. */
  const known = new Map<string, { of: string; saved: SavedRecording }>()
  const savedOf = async (id: string): Promise<SavedRecording> => {
    const file = await stat(join(d.dir, `${id}.json`)).catch(() => null)
    const of = file && `${file.size} ${file.mtimeMs}`
    const before = known.get(id)
    if (before && before.of === of) return before.saved
    const r = await recording(id)
    const saved: SavedRecording = { id, at: Number(id), ...(r.ok ? summary(r.value) : { moments: [], seconds: 0, unreadable: true as const }) }
    if (of && r.ok) known.set(id, { of, saved })
    return saved
  }

  const recordings = async (): Promise<SavedRecording[]> => {
    const names = await readdir(d.dir).catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return [] as string[]
      throw e
    })
    const out: SavedRecording[] = []
    for (const name of names) {
      const id = FILE.exec(name)?.[1]
      if (!id) continue
      out.push(await savedOf(id))
    }
    return out.sort((a, b) => b.at - a.at)
  }

  /** It ended without being asked to. */
  const broke = (why: string): void => {
    if (!on) return
    on = false
    startedAt = null
    frames = { on: false, why: null }
    note = why
    letGo()
    tell()
  }
  const offGone = d.onGone(() => broke('Nagrywanie przerwało się, bo program pomocniczy przestał działać. Włącz je jeszcze raz.'))
  const offEvent = d.onEvent((e) => {
    if (e.type === 'rec.failed') broke(`Nagrywanie przerwał błąd. Włącz je jeszcze raz. ${String(e.error ?? '')}`.trim())
    if (e.type !== 'rec.frames') return
    frames = { on: e.on === true, why: typeof e.why === 'string' ? e.why : null }
    tell()
  })
  const offSettings = d.settings.onChange(() => {
    if (on && held !== d.settings.get().recording.shortcut) take()
    tell()
  })

  return {
    busy: (): Busy | null => (on ? { what: 'Trwa nagrywanie zacięć.', loss: 'Nagrywanie się wyłączy. Zapisane nagrania zostaną.' } : null),
    recorder: async () => state(),
    record,
    mark,
    recording,
    recordings,
    removeRecording: async (id: string): Promise<void> => {
      await rm(join(d.dir, `${id}.json`), { force: true })
      known.delete(id)
    },
    onRecorder: (cb: (s: RecorderState) => void) => {
      states.add(cb)
      return () => void states.delete(cb)
    },
    onRecording: (cb: (r: SavedRecording) => void) => {
      kept.add(cb)
      return () => void kept.delete(cb)
    },
    dispose: async (): Promise<void> => {
      offGone()
      offEvent()
      offSettings()
      if (on) await record(false)
    }
  }
}
