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
  progress(p: ScanProgress[]): void
  usage?: UsageLog
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
  /** Without any sign of life for so long the service is asked whether it still works. */
  silentMs?: number
}

export type ScanHandlers = Omit<RsApi['scan'], 'onProgress'> & { busy(): Busy | null }

const fail = (error: string, code?: string): { ok: false; error: string; code?: string } => (code ? { ok: false, error, code } : { ok: false, error })
const said = (r: HelperReply, or: string): { ok: false; error: string; code?: string } => fail(r.error ?? or, r.code)

interface Going {
  progress: ScanProgress
  cancelled: boolean
  cancel: () => void
  /** Set while the disk is being read and its result saved. */
  volume: VolumeInfo | null
  saving: boolean
}

export function registerScan(d: ScanDeps): ScanHandlers {
  /** By the path of the disk, in the order they were asked for. */
  const all = new Map<string, Going>()
  let silent: SilentVolume[] = []
  /** Those who wait until something about the others changes. */
  let waiting: (() => void)[] = []

  const now = (): ScanProgress[] => [...all.values()].map((g) => g.progress)
  const show = (g: Going, phase: ScanProgress['phase'], done = 0, total = 0): void => {
    g.progress = { volume: g.progress.volume, phase, done, total }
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
    const cancel = (): void => {
      const id = scanId ?? (mft ? null : own)
      if (id) void send(mft ? 'scan.cancel' : 'walk.cancel', { scanId: id }).catch(() => undefined)
    }
    g.cancel = cancel
    try {
      const r = await send(mft ? 'scan.start' : 'walk.start', mft ? { letter: v.letter } : { path: v.path, out, scanId: own })
      if (!r.ok || typeof r.scanId !== 'string') {
        if (!mft) cancel()
        return said(r, 'Skan nie ruszył.')
      }
      scanId = r.scanId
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

  const start = async (volumePath: string): Promise<Outcome<ScanSummary>> => {
    const key = volumePath.toLowerCase()
    if (all.has(key)) return fail('Skan tego dysku już trwa.', 'zajete')
    const g: Going = { progress: { volume: volumePath, phase: 'starting', done: 0, total: 0 }, cancelled: false, cancel: () => undefined, volume: null, saving: false }
    all.set(key, g)
    d.progress(now())
    const stopped = fail('Skan przerwany.', 'przerwane')
    const id = randomUUID()
    const out = join(d.dir, `${id}.rss`)
    try {
      const list = await volumes()
      if (g.cancelled) return stopped
      if (!list.ok) return list
      const v = list.value.find((x) => x.path.toLowerCase() === key)
      if (!v) return fail('Nie ma już takiego dysku.', 'brak')
      let r: Awaited<ReturnType<typeof run>>
      for (;;) {
        if (!(await turn(g, v))) return stopped
        show(g, 'starting')
        r = await run(g, v, out)
        // The helper may take fewer at once than this program would: one of ours that ends makes room.
        // Only one that asks the same helper: a walk may take hours and holds no place in the service.
        if (r.ok || r.code !== 'zajete' || g.cancelled || !others(g).some((o) => o.volume?.method === v.method)) break
        g.volume = null
        // Those with a result to save waited for this disk to be read; the rest would only be refused again.
        if (v.system) changed()
        g.cancel = () => undefined
        show(g, 'waiting')
        await change()
      }
      if (!r.ok) return r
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
        return stopped
      }
      g.saving = true
      changed()
      show(g, 'saving')
      let summary = await d.engine.take(id, result.file).finally(release)
      // The helper's file has just given back more than the kept one needs.
      if (summary.unsaved) summary = await d.engine.save(id)
      d.log('info', `skan ${v.letter ?? 'sieć'}: ${summary.files} plików, ${Math.round((summary.finishedAt - summary.startedAt) / 1000)} s, ${summary.balance.complete ? 'pełny' : 'niepełny'}`)
      if (summary.unsaved) d.log('warn', `wynik skanu nie został zapisany. ${summary.unsaved}`)
      return { ok: true, value: summary }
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

  return {
    volumes,
    silent: async () => silent,
    start,
    cancel: async (path) => {
      for (const [key, g] of all) {
        if (path !== undefined && key !== path.toLowerCase()) continue
        g.cancelled = true
        g.cancel()
      }
      changed()
    },
    progress: async () => now(),
    busy: () => {
      const disks = [...all.values()].map((g) => named(g.progress.volume))
      if (!disks.length) return null
      return disks.length === 1
        ? { what: `Trwa skan dysku ${disks[0]}.`, loss: 'Skan zostanie przerwany, a jego wynik nie powstanie.' }
        : { what: `Trwa skan dysków ${disks.slice(0, -1).join(', ')} i ${disks.at(-1)}.`, loss: 'Skany zostaną przerwane, a ich wyniki nie powstaną.' }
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
