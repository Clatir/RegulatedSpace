/**
 * The things of a cleaning as they are on the disk now, asked in parts: how far it is can be told, a failed part takes only
 * its own things away, and the files of one database are found by the list of their folder, not by asking about each name.
 */
import { randomBytes } from 'node:crypto'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { NetMeasured } from '@shared/net'
import type { PutItem } from '@shared/quarantine'

/** `files.measure` takes so many paths, and so many folders beside them. */
const MOST = 200
const LEAST = 25
/** After a slower part comes a smaller one, or the number on the screen would stand still. */
const SLOW_MS = 4000
const QUICK_MS = 1000
/** How long the helper counts one part; what it has not finished by then stays, with that reason. The rest of the time is for the answer. */
const SECONDS = 600
const PART_MS = (SECONDS + 60) * 1000
/** After so many failed parts in a row nobody is there to answer the next one. */
const GIVE_UP = 2
/** SQLite keeps what it has not written into a database yet in these files beside it. */
const SIDES = ['-wal', '-shm', '-journal']
/** NTFS has no longer names, so there is no such file and the helper would refuse to look for it. */
const LONGEST = 255

export type Measured = PutItem & NetMeasured & { dir?: boolean; newest?: number; code?: string; error?: string }

/** The files that go together or not at all. `paths` grows by what lies beside them. */
export interface Together {
  id: string
  asked: Set<string>
  paths: string[]
  pattern: number
  /** The database whose files these are; null = a thing of its own. */
  main: string | null
  /** Why nobody knows what else belongs here. */
  unsure?: string
}

interface Beside {
  path: string
  names?: string[]
  code?: string
  error?: string
}

export const nameOf = (path: string): string => path.slice(path.lastIndexOf('\\') + 1)
const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('\\'))
const low = (s: string): string => s.toLowerCase()

export interface Meter {
  /** `told`: how many of the asked things are done. `lost`: the paths of failed parts. */
  run(sets: readonly Together[], going: () => boolean, told: (done: number) => void): Promise<{ measured: Map<string, Measured>; lost: Map<string, string> }>
  /** The helper gives up what it is counting for the run that goes on. */
  stop(): void
}

export function createMeter(link: { agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>; service(cmd: string, args?: CommandArgs): Promise<HelperReply> }): Meter {
  let current: string | null = null

  const run: Meter['run'] = async (sets, going, told) => {
    const measureId = randomBytes(16).toString('hex')
    current = measureId
    const measured = new Map<string, Measured>()
    const lost = new Map<string, string>()
    const queue: { path: string; set: Together }[] = sets.flatMap((set) => set.paths.map((path) => ({ path, set })))
    /** The folders nobody has listed yet, each with the databases in it. */
    const folders = new Map<string, Together[]>()
    for (const s of sets) {
      if (!s.main) continue
      const key = low(folderOf(s.main))
      const mine = folders.get(key)
      if (mine) mine.push(s)
      else folders.set(key, [s])
    }
    const add = (set: Together, name: string): void => {
      const path = `${folderOf(set.main!)}\\${name}`
      if (set.paths.some((p) => low(p) === low(path))) return
      set.paths.push(path)
      queue.push({ path, set })
    }
    const listed = (key: string, r: Beside | undefined): void => {
      const names = new Map((r?.names ?? []).map((n) => [low(n), n]))
      for (const set of folders.get(key)!) {
        const mine = SIDES.map((s) => nameOf(set.main!) + s)
        // A helper from before this question says nothing of it, so each name is asked about.
        if (!r) mine.filter((n) => n.length <= LONGEST).forEach((n) => add(set, n))
        else if (r.names) mine.forEach((n) => names.has(low(n)) && add(set, names.get(low(n))!))
        // „brak”: the folder is gone, and so is everything in it.
        else if (r.code !== 'brak') set.unsure = r.error ?? ''
      }
      folders.delete(key)
    }

    let size = MOST
    let done = 0
    let failed = 0
    let why = ''
    told(0)
    for (let at = 0; at < queue.length && going(); ) {
      const part = queue.slice(at, at + size)
      at += part.length
      const wanted = new Map<string, string>()
      for (const { path, set } of part) if (set.main && folders.has(low(folderOf(set.main)))) wanted.set(low(folderOf(set.main)), path)
      const since = performance.now()
      const r = failed < GIVE_UP ? await link.agent('files.measure', { paths: part.map((p) => p.path), ...(wanted.size && { beside: [...wanted.values()] }), measureId, seconds: SECONDS }, PART_MS) : null
      if (!going()) break
      const items = r?.ok && Array.isArray(r.items) ? (r.items as Measured[]) : null
      if (items) {
        failed = 0
        for (const m of items) measured.set(m.path, m)
        const beside = Array.isArray(r!.beside) ? new Map((r!.beside as Beside[]).map((b) => [b.path, b])) : null
        for (const [key, path] of wanted) listed(key, beside ? (beside.get(path) ?? { path, error: '' }) : undefined)
      } else {
        failed++
        // Never asked again: the helper may still be at it.
        if (r) why = r.error ?? ''
        for (const { path } of part) lost.set(path, why)
        for (const key of wanted.keys()) listed(key, { path: '', error: why })
      }
      const took = performance.now() - since
      size = took > SLOW_MS ? Math.max(LEAST, Math.floor(size / 2)) : took < QUICK_MS ? Math.min(MOST, size * 2) : size
      done += part.reduce((a, p) => a + (p.set.asked.has(p.path) ? 1 : 0), 0)
      told(done)
    }
    if (current === measureId) current = null
    return { measured, lost }
  }

  return {
    run,
    stop: () => {
      if (current) void link.service('files.measureStop', { measureId: current })
      current = null
    }
  }
}
