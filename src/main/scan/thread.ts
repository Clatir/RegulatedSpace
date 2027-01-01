/** The main process's end of the scan thread. A thread that ended (out of memory) starts again with the next question. */
import { Worker } from 'node:worker_threads'
import type { AwayPlace } from '@shared/bin'
import type { EngineCall, EngineReply, RemoteEngine } from './engine'

const METHODS: (keyof RemoteEngine)[] = ['take', 'save', 'list', 'damaged', 'removeDamaged', 'remove', 'keep', 'bin', 'overview', 'children', 'trail', 'map', 'largest', 'crowds', 'search', 'doubles', 'across', 'kinds', 'cloud', 'names', 'growth', 'old', 'clean', 'crowdCategories', 'items', 'places', 'row', 'rows']

export interface EngineThread {
  engine: RemoteEngine
  stop(): Promise<void>
}

export function startEngine(o: { file: string; dir: string; keep: () => string[]; bin?: () => AwayPlace[]; log: (msg: string, e?: unknown) => void }): EngineThread {
  let worker: Worker | null = null
  let clean = true
  let nextId = 1
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()

  const ended = (w: Worker, why: string): void => {
    if (worker !== w) return
    worker = null
    for (const p of pending.values()) p.reject(new Error(why))
    pending.clear()
  }

  const running = (): Worker => {
    if (worker) return worker
    // A disk of 5 million files needs about 1 GB; the default limit of a thread is lower.
    const w = new Worker(o.file, { workerData: { dir: o.dir, clean }, resourceLimits: { maxOldGenerationSizeMb: 4096 } })
    worker = w
    clean = false
    w.on('message', (m: EngineReply) => {
      const p = pending.get(m.id)
      pending.delete(m.id)
      if (m.ok) p?.resolve(m.value)
      else p?.reject(new Error(m.error))
    })
    w.on('error', (e) => {
      o.log('wątek skanu przestał działać', e)
      ended(w, 'Nie udało się odczytać skanu.')
    })
    w.on('exit', () => ended(w, 'Nie udało się odczytać skanu.'))
    send(w, 'keep', [o.keep()]).catch(() => undefined)
    if (o.bin) send(w, 'bin', [o.bin()]).catch(() => undefined)
    return w
  }

  const send = (w: Worker, method: keyof RemoteEngine, args: unknown[]): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const id = nextId++
      pending.set(id, { resolve, reject })
      w.postMessage({ id, method, args } satisfies EngineCall)
    })

  const engine = Object.fromEntries(METHODS.map((m) => [m, (...args: unknown[]) => send(running(), m, args)])) as unknown as RemoteEngine
  return {
    engine,
    stop: async () => {
      await worker?.terminate()
    }
  }
}

/** The newest scan of the disk of Windows: the other disks may be gone by now. Whoever asks for it next hears what is wrong with it. */
export async function openWindowsDisk(engine: Pick<RemoteEngine, 'list' | 'overview'>): Promise<void> {
  try {
    const last = (await engine.list()).find((s) => s.volume.system)
    if (last) await engine.overview(last.id)
  } catch {
    // Nobody has asked yet.
  }
}
