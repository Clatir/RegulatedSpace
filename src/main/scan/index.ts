/** `window.rs.scan`: the disks, a scan from start to history, and questions about its result. */
import { randomUUID } from 'node:crypto'
import { lstat, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Outcome, RsApi, ScanProgress, ScanSummary, Settings, SilentVolume, VolumeInfo } from '@shared/api'
import type { HelperEvent, HelperReply, ScanEvent } from '@shared/protocol'
import { errorSentence as text } from '@shared/systemErrors'
import type { Busy } from '../features'
import type { ProgramFolders } from '@scan/owned'
import type { RemoteEngine } from './engine'
import type { UsageLog } from './usage'
import { AT_ONCE, together } from './turns'

export interface ScanDeps {
  dir: string
  engine: RemoteEngine
  helper: {
    /** A command of the user's own agent. */
    agent(cmd: string, args?: Record<string, unknown>): Promise<HelperReply>
    /** A command of the service, passed on by the agent. */
    service(cmd: string, args?: Record<string, unknown>): Promise<HelperReply>
    onEvent(cb: (e: HelperEvent) => void): () => void
    /** The agent ended: whatever it was doing will not end by itself. */
    onGone(cb: () => void): () => void
  }
  settings: { get(): Settings; update(change: (now: Settings) => Partial<Settings>): Promise<Settings> }
  shell: { showItemInFolder(path: string): void; openPath(path: string): Promise<string> }
  programFolders(): Promise<ProgramFolders>
  /** Keeps the computer from falling asleep until the work is done. */
  awake<T>(work: () => Promise<T>): Promise<T>
  progress(p: ScanProgress[]): void
  usage?: UsageLog
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
  /** Without any sign of life for so long the service is asked whether it still works. */
  silentMs?: number
}

export type ScanHandlers = Omit<RsApi['scan'], 'onProgress'> & {
  busy(): Busy | null
  /** Resolves when no result is being written down any more. */
  written(): Promise<void>
}

const fail = (error: string, code?: string): { ok: false; error: string; code?: string } => (code ? { ok: false, error, code } : { ok: false, error })
const STOPPED = fail('Skan przerwany.', 'przerwane')
const said = (r: HelperReply, or: string): { ok: false; error: string; code?: string } => fail(r.error ?? or, r.code)

interface Going {
  progress: ScanProgress
  cancelled: boolean
  cancel: () => void
  /** Set while the disk is being read and its result saved. */
  volume: VolumeInfo | null
  saving: boolean
  /** Its result is being taken over: there is nothing left to stop. */
  taken: boolean
}

export function registerScan(d: ScanDeps): ScanHandlers {
  /** By the path of the disk, in the order they were asked for. */
  const all = new Map<string, Going>()
  let silent: SilentVolume[] = []
  /** Those who wait until something about the others changes. */
  let waiting: (() => void)[] = []

  const now = (): ScanProgress[] => [...all.values()].map((g) => g.progress)
  const show = (g: Going, phase: ScanProgress['phase'], done = 0, total = 0, ready?: string): void => {
    // A helper that waits for a dead server may go on for a minute: what it says then is no news for one who has called it off.
    g.progress = g.cancelled ? { volume: g.progress.volume, phase: 'cancelling', done: 0, total: 0 } : { volume: g.progress.volume, phase, done, total, ...(ready && { ready }) }
    d.progress(now())
  }
  const change = (): Promise<void> => new Promise((r) => waiting.push(r))
  const changed = (): void => {
    const those = waiting
    waiting = []
    for (const go of those) go()
  }
  /** What is written to the disk of Windows, or removed from it, waits while its own files are being counted. */
  const calm = (g: Going | null): boolean => ![...all.values()].some((o) => o !== g && o.volume?.system && !o.saving)
  const others = (g: Going): Going[] => [...all.values()].filter((o) => o !== g)

  /** Its place among the others; false = called off meanwhile. */
  const turn = async (g: Going, v: VolumeInfo): Promise<boolean> => {
    for (;;) {
      if (g.cancelled) return false
      const working = others(g).filter((o) => o.volume)
      // What is being saved goes to the disk of Windows, whose own scan needs it at rest.
      if (working.length < AT_ONCE && working.every((o) => together(o.volume!, v) && !(v.system && o.saving))) break
      if (g.progress.phase !== 'waiting') show(g, 'waiting')
      await change()
    }
    g.volume = v
    return true
  }

  const volumes = async (): Promise<Outcome<VolumeInfo[]>> => {
    const r = await d.helper.agent('volumes')
    if (r.ok) silent = Array.isArray(r.silent) ? (r.silent as SilentVolume[]) : []
    if (!r.ok || !Array.isArray(r.volumes)) return said(r, 'Nie udało się odczytać listy dysków.')
    const list = r.volumes as VolumeInfo[]
    if (d.usage && calm(null)) void d.usage.note(list).catch((e: unknown) => d.log('warn', 'nie zapisano zajętości dysków', e))
    return { ok: true, value: list }
  }

  /** The numbers of the scans somebody here waits for, or has waited for. */
  const mine = new Set<string>()
  /** Starts the service has not answered yet: a number nobody here knows may be of one of them. */
  let asked = 0
  /**
   * The answer to a start came too late, or never, and the service would now read a whole disk for nobody and refuse the next
   * scan of it. Its number is in the first thing that scan says of itself.
   */
  const callOffLost = (): void => {
    const off = d.helper.onEvent((e) => {
      if (asked || !e.type.startsWith('scan.') || typeof e.scanId !== 'string' || mine.has(e.scanId)) return
      mine.add(e.scanId)
      off()
      d.log('info', 'przerywam skan, którego start nie dostał odpowiedzi na czas')
      if (e.type === 'scan.progress') void d.helper.service('scan.cancel', { scanId: e.scanId }).catch(() => undefined)
      else if (e.type === 'scan.done') void d.helper.service('scan.release', { scanId: e.scanId }).catch(() => undefined)
    })
  }

  /** Runs one scan of the helper to its end: the file it wrote, or why there is none. */
  const run = async (g: Going, v: VolumeInfo, out: string): Promise<Outcome<{ file: string; scanId: string }>> => {
    const mft = v.method === 'mft'
    const send = (cmd: string, args: Record<string, unknown>): Promise<HelperReply> => (mft ? d.helper.service(cmd, args) : d.helper.agent(cmd, args))
    const early: ScanEvent[] = []
    let scanId: string | null = null
    let finish: (r: Outcome<{ file: string; scanId: string }>) => void = () => undefined
    const over = new Promise<Outcome<{ file: string; scanId: string }>>((resolve) => (finish = resolve))
    let lastSign = Date.now()
    /** The agent takes the number from here: a start answered too late can still be called off. */
    const own = randomUUID()
    mine.add(own)

    const write = async (): Promise<void> => {
      while (!g.cancelled && !calm(g)) await change()
      if (g.cancelled) return
      g.saving = true
      changed()
      await send('walk.write', { scanId }).then(
        (r) => !r.ok && finish(said(r, 'Nie udało się zapisać wyniku skanu.')),
        (x: unknown) => finish(fail(text(x)))
      )
    }
    const take = (e: ScanEvent): void => {
      if (e.scanId !== scanId) return
      lastSign = Date.now()
      if (e.type === 'scan.progress') {
        show(g, e.phase, e.done, e.total)
        if (g.cancelled && !told) cancel()
        // The list is whole; its agent writes it down when it is told to.
        if (!mft && e.phase === 'waiting') void write()
      }
      else if (e.type === 'scan.done') finish({ ok: true, value: { file: e.file, scanId: e.scanId } })
      else if (e.type === 'scan.cancelled') finish(fail('Skan przerwany.', 'przerwane'))
      else finish(fail(e.error, e.code))
    }
    const offEvent = d.helper.onEvent((e) => {
      if (!e.type.startsWith('scan.')) return
      if (scanId === null) early.push(e as ScanEvent)
      else take(e as ScanEvent)
    })
    const offGone = d.helper.onGone(() => finish(fail('Program pomocniczy przestał działać w trakcie skanu.')))
    const quiet = d.silentMs ?? 60_000
    const watch = setInterval(() => {
      if (scanId === null || Date.now() - lastSign < quiet) return
      lastSign = Date.now()
      if (!mft) return
      d.helper.service('hello').then(
        (r) => !r.ok && finish(said(r, 'Pomocnik przestał działać w trakcie skanu.')),
        () => finish(fail('Pomocnik przestał działać w trakcie skanu.'))
      )
    }, Math.min(quiet, 5000))
    /** Whether the helper knows that it is called off, as far as anybody can tell. */
    let told = false
    const cancel = (): void => {
      const id = scanId ?? (mft ? null : own)
      if (!id) return
      told = true
      send(mft ? 'scan.cancel' : 'walk.cancel', { scanId: id }).then(
        (r) => void (told = r.ok),
        () => void (told = false)
      )
    }
    g.cancel = cancel
    try {
      if (mft) asked++
      const r = await send(mft ? 'scan.start' : 'walk.start', mft ? { letter: v.letter } : { path: v.path, out, scanId: own }).finally(() => mft && asked--)
      if (!r.ok || typeof r.scanId !== 'string') {
        if (!mft) cancel()
        else if (r.lost) callOffLost()
        return said(r, 'Skan nie ruszył.')
      }
      scanId = r.scanId
      mine.add(scanId)
      lastSign = Date.now()
      if (g.cancelled) cancel()
      for (const e of early) take(e)
      return await over
    } finally {
      clearInterval(watch)
      offEvent()
      offGone()
    }
  }

  /** From its turn to the saved result; null = the helper has no place for it yet. */
  const work = async (g: Going, v: VolumeInfo, id: string, out: string): Promise<Outcome<ScanSummary> | null> => {
    show(g, 'starting')
    const r = await run(g, v, out)
    // The helper may take fewer at once than this program would: one of ours that ends makes room.
    // Only one that asks the same helper: a walk may take hours and holds no place in the service.
    if (!r.ok) return r.code === 'zajete' && !g.cancelled && others(g).some((o) => o.volume?.method === v.method) ? null : r
    const result = r.value
    const release = async (): Promise<void> => {
      if (v.method === 'mft') await d.helper.service('scan.release', { scanId: result.scanId }).catch(() => undefined)
      else await rm(out, { force: true }).catch(() => undefined)
    }
    // Taking it over writes to the disk of Windows, and that one may still be being read.
    if (!calm(g)) show(g, 'waiting')
    while (!g.cancelled && !calm(g)) await change()
    if (g.cancelled) {
      void (async () => {
        while (!calm(null)) await change()
        await release()
      })()
      return STOPPED
    }
    g.saving = g.taken = true
    changed()
    show(g, 'saving')
    let released: Promise<void> | null = null
    let summary: ScanSummary | null = await d.engine.take(id, result.file).finally(() => void (released = release()))
    // Shown from here on; packing it and writing it down takes as long again.
    show(g, 'saving', 0, 0, id)
    summary = await d.engine.save(id)
    if (summary?.unsaved) {
      // The helper's file gives back more than the kept one needs.
      await released
      summary = await d.engine.save(id)
    }
    if (!summary) return fail('Ten skan został usunięty z historii, zanim skończył się jego zapis.', 'usuniety')
    d.log('info', `skan ${v.letter ?? 'sieć'}: ${summary.files} plików, ${Math.round((summary.finishedAt - summary.startedAt) / 1000)} s, ${summary.balance.complete ? 'pełny' : 'niepełny'}`)
    if (summary.unsaved) d.log('warn', `wynik skanu nie został zapisany. ${summary.unsaved}`)
    return { ok: true, value: summary }
  }

  const start = async (volumePath: string): Promise<Outcome<ScanSummary>> => {
    const key = volumePath.toLowerCase()
    if (all.has(key)) return fail('Skan tego dysku już trwa.', 'zajete')
    const g: Going = { progress: { volume: volumePath, phase: 'starting', done: 0, total: 0 }, cancelled: false, cancel: () => undefined, volume: null, saving: false, taken: false }
    all.set(key, g)
    d.progress(now())
    const id = randomUUID()
    const out = join(d.dir, `${id}.rss`)
    try {
      const list = await volumes()
      if (g.cancelled) return STOPPED
      if (!list.ok) return list
      const v = list.value.find((x) => x.path.toLowerCase() === key)
      if (!v) return fail('Nie ma już takiego dysku.', 'brak')
      for (;;) {
        if (!(await turn(g, v))) return STOPPED
        const done = await d.awake(() => work(g, v, id, out))
        if (done) return done
        g.volume = null
        // Those with a result to save waited for this disk to be read; the rest would only be refused again.
        if (v.system) changed()
        g.cancel = () => undefined
        show(g, 'waiting')
        await change()
      }
    } catch (e) {
      d.log('error', 'skan nie powiódł się', e)
      return fail(text(e))
    } finally {
      await rm(out, { force: true }).catch(() => undefined)
      all.delete(key)
      changed()
      d.progress(now())
    }
  }

  const named = (path: string): string => path.replace(/^([A-Za-z]:)\\?$/, '$1')
  const disks = (of: Going[]): string => {
    const names = of.map((g) => named(g.progress.volume))
    return names.length === 1 ? `dysku ${names[0]}` : `dysków ${names.slice(0, -1).join(', ')} i ${names.at(-1)}`
  }

  return {
    volumes,
    silent: async () => silent,
    start,
    cancel: async (path) => {
      for (const [key, g] of all) {
        if ((path !== undefined && key !== path.toLowerCase()) || g.taken) continue
        g.cancelled = true
        show(g, 'cancelling')
        g.cancel()
      }
      changed()
    },
    progress: async () => now(),
    busy: () => {
      const written = [...all.values()].filter((g) => g.taken)
      const read = [...all.values()].filter((g) => !g.taken)
      const told = [
        read.length > 0 && { what: `Trwa skan ${disks(read)}.`, loss: read.length === 1 ? 'Skan zostanie przerwany, a jego wynik nie powstanie.' : 'Skany zostaną przerwane, a ich wyniki nie powstaną.' },
        written.length > 0 && { what: `Zapisuje się wynik skanu ${disks(written)}.`, loss: 'Gdy zapis nie zdąży się skończyć, tego wyniku nie będzie w historii.' }
      ].filter((x) => x !== false)
      return told.length ? { what: told.map((t) => t.what).join(' '), loss: told.map((t) => t.loss).join(' ') } : null
    },
    written: async () => {
      while ([...all.values()].some((g) => g.taken)) await change()
    },
    list: () => d.engine.list(),
    damaged: () => d.engine.damaged(),
    removeDamaged: () => d.engine.removeDamaged(),
    remove: (id) => d.engine.remove(id),
    overview: (id) => d.engine.overview(id),
    children: (id, node, o) => d.engine.children(id, node, o),
    trail: (id, node) => d.engine.trail(id, node),
    map: (id, node, w, h) => d.engine.map(id, node, w, h),
    largest: (id, o) => d.engine.largest(id, o),
    crowds: (id) => d.engine.crowds(id),
    search: (id, q) => d.engine.search(id, q),
    kinds: (id) => d.engine.kinds(id),
    usage: async (key) => d.usage?.of(key) ?? [],
    across: (ids) => d.engine.across(ids),
    cloud: (id) => d.engine.cloud(id),
    rows: (id, nodes) => d.engine.rows(id, nodes),
    names: (id, node) => d.engine.names(id, node),
    growth: (id, older) => d.engine.growth(id, older),
    old: async (id, o) => d.engine.old(id, { ...o, now: Date.now(), programs: await d.programFolders() }),

    reveal: async (id, node) => {
      const { path } = await d.engine.row(id, node)
      // The scan is a picture of the past: what lies there now decides, and only a real folder is opened, never run.
      const now = await lstat(path).catch(() => null)
      if (!now) return fail('Tego miejsca już nie ma na dysku albo nie masz do niego dostępu.', 'brak')
      if (now.isDirectory()) {
        const error = await d.shell.openPath(path)
        return error ? fail(error) : { ok: true, value: undefined }
      }
      d.shell.showItemInFolder(path)
      return { ok: true, value: undefined }
    },

    keep: async (id, node, on) => {
      const { path } = await d.engine.row(id, node)
      const list = d.settings.get().keep
      // „Data” and „data” may stand side by side (a folder of WSL): letter case matters only when both are there.
      const exact = (a: string): boolean => a === path
      const same = on || list.some(exact) ? exact : (a: string): boolean => a.toLowerCase() === path.toLowerCase()
      if (!on && !list.some(same)) {
        const above = list.find((a) => path.toLowerCase().startsWith(a.toLowerCase().replace(/\\?$/, '\\')))
        return above ? fail(`Oznaczony jest folder wyżej: ${above}. Zdejmij oznaczenie z niego.`) : { ok: true, value: undefined }
      }
      const now = await d.settings.update((s) => ({ keep: on ? (s.keep.some(same) ? s.keep : [...s.keep, path]) : s.keep.filter((a) => !same(a)) }))
      await d.engine.keep(now.keep)
      return { ok: true, value: undefined }
    }
  }
}
