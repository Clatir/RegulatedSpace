// adapted from FI src/main/update/download.ts @ 61accf1
import { createHash, type Hash } from 'node:crypto'
import { once } from 'node:events'
import { createReadStream, createWriteStream, promises as fs } from 'node:fs'
import { dirname } from 'node:path'

/** fetch() of Electron's `net` module in the app (system proxy, Windows certificates); global fetch in tests. */
export type FetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<Response>

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

/** The file does not match the release. */
export class ChecksumError extends Error {}

export interface RequestOptions {
  headers?: Record<string, string>
  /** The switch of updates: aborts at once. */
  signal?: AbortSignal
  timeoutMs?: number
}

/**
 * The text at `url`. The time limit covers the body too: a server that sends headers and then stalls must not hang the
 * request (the race settles even when the fetch implementation ignores the abort).
 */
export async function fetchText(fetchFn: FetchLike, url: string, o: RequestOptions = {}): Promise<string> {
  const timeoutMs = o.timeoutMs ?? 20_000
  const ctrl = new AbortController()
  let fail: (e: Error) => void = () => undefined
  const ended = new Promise<never>((_, reject) => (fail = reject))
  // The reason first: the abort rejects the request with words of its own.
  const end = (message: string) => {
    fail(new Error(message))
    ctrl.abort()
  }
  const timer = setTimeout(() => end(`Serwer nie odpowiedział w ${Math.round(timeoutMs / 1000)} s.`), timeoutMs)
  const onAbort = () => end('Przerwano.')
  o.signal?.addEventListener('abort', onAbort, { once: true })
  const request = (async () => {
    o.signal?.throwIfAborted()
    const res = await fetchFn(url, { headers: o.headers, signal: ctrl.signal })
    if (!res.ok) throw new HttpError(res.status, `HTTP ${res.status} dla ${url}`)
    return res.text()
  })()
  try {
    return await Promise.race([request, ended])
  } finally {
    clearTimeout(timer)
    o.signal?.removeEventListener('abort', onAbort)
  }
}

async function hashInto(hash: Hash, path: string): Promise<number> {
  let bytes = 0
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer)
    bytes += (chunk as Buffer).byteLength
  }
  return bytes
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256')
  await hashInto(hash, path)
  return hash.digest('hex')
}

/** A fresh executable is often held for a moment by the antivirus scan: tried again for about `tries` × 0.4 s. */
export async function withRetry(what: () => Promise<void>, tries = 35): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      return await what()
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? ''
      if (i >= tries || !['EBUSY', 'EPERM', 'EACCES'].includes(code)) throw e
      await new Promise((r) => setTimeout(r, 400))
    }
  }
}

export interface DownloadOptions extends RequestOptions {
  /** Abort when no data arrives for this long. */
  stallMs?: number
  onProgress?: (received: number) => void
  /** The size the release gives: a server sending more is cut off. */
  size: number
}

/**
 * `url` into `dest`; the file appears under that name only when its sha256 matches. An interrupted download stays as
 * `dest.part` and the next try asks for the rest of it – the sum of the whole file decides, so a rest that belongs to
 * other content is caught and the file is fetched once more from its beginning. A file with a wrong sum is removed.
 */
export async function downloadVerified(fetchFn: FetchLike, url: string, dest: string, sha256: string, o: DownloadOptions): Promise<void> {
  const part = `${dest}.part`
  await fs.mkdir(dirname(dest), { recursive: true })
  for (;;) {
    const { resumed, actual } = await transfer(fetchFn, url, part, o)
    if (actual === sha256.toLowerCase()) break
    await fs.rm(part, { force: true })
    if (!resumed) throw new ChecksumError('Pobrany plik ma inną sumę kontrolną niż wydanie na GitHubie. Program go usunął i nie zainstaluje.')
  }
  await withRetry(() => fs.rename(part, dest))
}

async function transfer(fetchFn: FetchLike, url: string, part: string, o: DownloadOptions): Promise<{ resumed: boolean; actual: string }> {
  const stallMs = o.stallMs ?? 60_000
  const have = await fs.stat(part).then((s) => s.size, () => 0)
  const from = have > 0 && have < o.size ? have : 0
  const ctrl = new AbortController()
  let stalled = false
  let timer: ReturnType<typeof setTimeout> | undefined
  // Settles every wait below at once, also when the fetch implementation ignores the abort.
  let fail: (e: Error) => void = () => undefined
  const ended = new Promise<never>((_, reject) => (fail = reject))
  ended.catch(() => undefined)
  const end = () => {
    fail(new Error(stalled ? 'Pobieranie przerwane: serwer przestał wysyłać dane.' : 'Przerwano.'))
    ctrl.abort()
  }
  const touch = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      stalled = true
      end()
    }, stallMs)
  }
  o.signal?.addEventListener('abort', end, { once: true })
  touch()
  let out: ReturnType<typeof createWriteStream> | null = null
  try {
    o.signal?.throwIfAborted()
    const res = await Promise.race([fetchFn(url, { headers: { ...o.headers, ...(from ? { Range: `bytes=${from}-` } : {}) }, signal: ctrl.signal }), ended])
    if (!res.ok || !res.body) throw new HttpError(res.status, `HTTP ${res.status} przy pobieraniu ${url}`)
    const resumed = from > 0 && res.status === 206 && (res.headers.get('content-range') ?? '').startsWith(`bytes ${from}-`)
    if (res.status === 206 && !resumed) throw new Error('Serwer odesłał inny fragment pliku niż ten, o który prosił program.')
    const hash = createHash('sha256')
    let received = resumed ? await hashInto(hash, part) : 0
    out = createWriteStream(part, { flags: resumed ? 'a' : 'w' })
    const closed = once(out, 'close')
    closed.catch(() => undefined)
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await Promise.race([ended, reader.read()])
      if (done) break
      touch()
      hash.update(value)
      received += value.byteLength
      if (received > o.size) throw new ChecksumError('Serwer wysłał większy plik, niż zapowiada wydanie. Program go usunął i nie zainstaluje.')
      o.onProgress?.(received)
      if (out.destroyed) throw out.errored ?? new Error('Nie udało się zapisać pobieranego pliku.')
      if (!out.write(value)) await Promise.race([ended, once(out, 'drain')])
    }
    if (received < o.size) throw new Error('Pobieranie przerwane: połączenie skończyło się przed końcem pliku. (terminated)')
    out.end()
    await closed
    return { resumed, actual: hash.digest('hex') }
  } catch (e) {
    if (!ctrl.signal.aborted) ctrl.abort()
    if (out && !out.closed) {
      const closed = once(out, 'close').catch(() => undefined)
      // What has arrived is worth keeping for the next try: written out, not dropped.
      if (!out.destroyed) out.end()
      await closed
    }
    // 416: the rest asked for does not exist – this partial file is of no use.
    if (e instanceof ChecksumError || (e instanceof HttpError && e.status === 416)) await fs.rm(part, { force: true }).catch(() => undefined)
    throw e
  } finally {
    clearTimeout(timer)
    o.signal?.removeEventListener('abort', end)
  }
}
