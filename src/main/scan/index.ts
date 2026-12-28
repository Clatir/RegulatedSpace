/** `window.rs.scan`: the disks, a scan from start to history, and questions about its result. */
import { randomUUID } from 'node:crypto'
import { lstat, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Outcome, RsApi, ScanProgress, ScanSummary, Settings, SilentVolume, VolumeInfo } from '@shared/api'
import type { HelperEvent, HelperReply, ScanEvent } from '@shared/protocol'
import { errorSentence as text } from '@shared/systemErrors'
import type { Busy } from '../features'
import type { ProgramFolders } from '@scan/old'
import type { RemoteEngine } from './engine'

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
  progress(p: ScanProgress | null): void
  programFolders(): Promise<ProgramFolders>
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
  /** Without any sign of life for so long the service is asked whether it still works. */
  silentMs?: number
}

export type ScanHandlers = Omit<RsApi['scan'], 'onProgress'> & { busy(): Busy | null }

const fail = (error: string, code?: string): { ok: false; error: string; code?: string } => (code ? { ok: false, error, code } : { ok: false, error })
const said = (r: HelperReply, or: string): { ok: false; error: string; code?: string } => fail(r.error ?? or, r.code)

export function registerScan(d: ScanDeps): ScanHandlers {
  let current: { progress: ScanProgress; cancelled: boolean; cancel: () => void } | null = null
  let silent: SilentVolume[] = []

  const show = (p: ScanProgress | null): void => {
    if (current && p) current.progress = p
    d.progress(p)
  }

  const volumes = async (): Promise<Outcome<VolumeInfo[]>> => {
    const r = await d.helper.agent('volumes')
    if (r.ok) silent = Array.isArray(r.silent) ? (r.silent as SilentVolume[]) : []
    return r.ok && Array.isArray(r.volumes) ? { ok: true, value: r.volumes as VolumeInfo[] } : said(r, 'Nie udało się odczytać listy dysków.')
  }

  /** Runs one scan of the helper to its end: the file it wrote, or why there is none. */
  const run = async (v: VolumeInfo, out: string): Promise<Outcome<{ file: string; scanId: string }>> => {
    const mft = v.method === 'mft'
    const send = (cmd: string, args: Record<string, unknown>): Promise<HelperReply> => (mft ? d.helper.service(cmd, args) : d.helper.agent(cmd, args))
    const early: ScanEvent[] = []
    let scanId: string | null = null
    let finish: (r: Outcome<{ file: string; scanId: string }>) => void = () => undefined
    const over = new Promise<Outcome<{ file: string; scanId: string }>>((resolve) => (finish = resolve))
    let lastSign = Date.now()
    /** The agent takes the number from here: a start answered too late can still be called off. */
    const own = randomUUID()

    const take = (e: ScanEvent): void => {
      if (e.scanId !== scanId) return
      lastSign = Date.now()
      if (e.type === 'scan.progress') show({ volume: v.path, phase: e.phase, done: e.done, total: e.total })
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
    current!.cancel = cancel
    try {
      const r = await send(mft ? 'scan.start' : 'walk.start', mft ? { letter: v.letter } : { path: v.path, out, scanId: own })
      if (!r.ok || typeof r.scanId !== 'string') {
        if (!mft) cancel()
        return said(r, 'Skan nie ruszył.')
      }
      scanId = r.scanId
      lastSign = Date.now()
      if (current!.cancelled) cancel()
      for (const e of early) take(e)
      return await over
    } finally {
      clearInterval(watch)
      offEvent()
      offGone()
    }
  }

  const start = async (volumePath: string): Promise<Outcome<ScanSummary>> => {
    if (current) return fail('Trwa już inny skan.', 'zajete')
    current = { progress: { volume: volumePath, phase: 'reading', done: 0, total: 0 }, cancelled: false, cancel: () => undefined }
    const stopped = (): boolean => current!.cancelled
    show(current.progress)
    const id = randomUUID()
    const out = join(d.dir, `${id}.rss`)
    try {
      const list = await volumes()
      if (stopped()) return fail('Skan przerwany.', 'przerwane')
      if (!list.ok) return list
      const v = list.value.find((x) => x.path.toLowerCase() === volumePath.toLowerCase())
      if (!v) return fail('Nie ma już takiego dysku.', 'brak')
      const r = await run(v, out)
      if (!r.ok) return r
      const release = async (): Promise<void> => {
        if (v.method === 'mft') await d.helper.service('scan.release', { scanId: r.value.scanId }).catch(() => undefined)
        else await rm(out, { force: true }).catch(() => undefined)
      }
      if (stopped()) {
        await release()
        return fail('Skan przerwany.', 'przerwane')
      }
      show({ volume: v.path, phase: 'reading', done: 0, total: 0 })
      let summary = await d.engine.take(id, r.value.file).finally(release)
      // The helper's file has just given back more than the kept one needs.
      if (summary.unsaved) summary = await d.engine.save()
      d.log('info', `skan ${v.letter ?? 'sieć'}: ${summary.files} plików, ${Math.round((summary.finishedAt - summary.startedAt) / 1000)} s, ${summary.balance.complete ? 'pełny' : 'niepełny'}`)
      if (summary.unsaved) d.log('warn', `wynik skanu nie został zapisany. ${summary.unsaved}`)
      return { ok: true, value: summary }
    } catch (e) {
      d.log('error', 'skan nie powiódł się', e)
      return fail(text(e))
    } finally {
      await rm(out, { force: true }).catch(() => undefined)
      current = null
      show(null)
    }
  }

  return {
    volumes,
    silent: async () => silent,
    start,
    cancel: async () => {
      if (!current) return
      current.cancelled = true
      current.cancel()
    },
    progress: async () => current?.progress ?? null,
    busy: () => current && { what: `Trwa skan ${current.progress.volume.replace(/^([A-Za-z]:)\\?$/, 'dysku $1')}.`, loss: 'Skan zostanie przerwany, a jego wynik nie powstanie.' },
    list: () => d.engine.list(),
    damaged: () => d.engine.damaged(),
    removeDamaged: () => d.engine.removeDamaged(),
    remove: (id) => d.engine.remove(id),
    overview: (id) => d.engine.overview(id),
    children: (id, node, o) => d.engine.children(id, node, o),
    trail: (id, node) => d.engine.trail(id, node),
    map: (id, node, w, h) => d.engine.map(id, node, w, h),
    largest: (id, o) => d.engine.largest(id, o),
    kinds: (id) => d.engine.kinds(id),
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
