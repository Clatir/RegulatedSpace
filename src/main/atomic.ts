// adapted from RD src/main/datastore/atomic.ts @ 36452d6
import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { basename, dirname, join } from 'node:path'

const RETRYABLE = new Set(['EPERM', 'EBUSY', 'EACCES'])

/** An fs operation that may fail for a moment on Windows while an antivirus or the indexer holds the file. */
async function withRetry<T>(op: () => Promise<T>, attempts = 8): Promise<T> {
  let delay = 15
  for (let i = 0; ; i++) {
    try {
      return await op()
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (i >= attempts - 1 || !code || !RETRYABLE.has(code)) throw e
      await new Promise((r) => setTimeout(r, delay))
      delay = Math.min(delay * 2, 500)
    }
  }
}

/** The same for the scan thread and for the start of the program, which have nothing else to do meanwhile: about 2 s at most. */
export function retriedSync<T>(op: () => T, attempts = 8): T {
  for (let delay = 15, i = 0; ; i++, delay = Math.min(delay * 2, 500)) {
    try {
      return op()
    } catch (e) {
      if (i >= attempts - 1 || !RETRYABLE.has((e as NodeJS.ErrnoException).code ?? '')) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delay)
    }
  }
}

/**
 * Write to a temp file in the same folder, fsync, then rename over the target: a crash leaves the old file or the new one,
 * never a cut one.
 */
export async function writeFileAtomic(target: string, data: string): Promise<void> {
  await fs.mkdir(dirname(target), { recursive: true })
  const tmp = join(dirname(target), `.${basename(target)}.tmp-${randomBytes(4).toString('hex')}`)
  try {
    const handle = await fs.open(tmp, 'w')
    try {
      await handle.writeFile(data)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await withRetry(() => fs.rename(tmp, target)).catch(async (e: unknown) => {
      const there = await fs.stat(target).catch(() => null)
      if (there && !(there.mode & 0o200)) throw Object.assign(new Error(`Plik ${basename(target)} jest tylko do odczytu, więc nie da się go zapisać. Odznacz „Tylko do odczytu” w jego właściwościach.`), { cause: e })
      throw e
    })
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => undefined)
    throw e
  }
}
