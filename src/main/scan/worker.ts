/** The scan thread: opened scans live here, so that sums over millions of files never stop the window. */
import { parentPort, workerData } from 'node:worker_threads'
import { ScanEngine, type EngineCall, type EngineReply } from './engine'

const engine = new ScanEngine((workerData as { dir: string }).dir)

parentPort!.on('message', (m: EngineCall) => {
  let reply: EngineReply
  try {
    const value = (engine[m.method] as (...a: unknown[]) => unknown).apply(engine, m.args)
    reply = { id: m.id, ok: true, value }
  } catch (e) {
    reply = { id: m.id, ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  parentPort!.postMessage(reply)
})
