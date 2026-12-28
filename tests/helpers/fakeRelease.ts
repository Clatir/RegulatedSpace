// adapted from RD tests/fixtures/fakeRelease.ts @ 36452d6
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

const SETUP = 'RegulatedSpace-Setup.exe'
const SUMS = 'SHA256SUMS.txt'

export interface FakeRelease {
  /** The base of the stand-in for GitHub's API. */
  base: string
  setup: Buffer
  sha256: string
  /** Every request: its path and the headers that matter. */
  hits: Array<{ url: string; range: string | null; agent: string | null }>
  /** What the server does wrong; changed by a test at any time. */
  fault: { status?: number; cutAt?: number; hangAt?: number; wrongSum?: boolean; noSum?: boolean; noRange?: boolean; other?: Buffer; foreign?: boolean }
  releases: unknown[] | null
  close: () => Promise<void>
}

/** One release served over HTTP on this computer, with a real installer's file or made-up bytes. */
export async function fakeRelease(version = '0.1.1', setup: Buffer = Buffer.from(Uint8Array.from({ length: 300_000 }, (_, i) => (i * 7) % 251))): Promise<FakeRelease> {
  const sha256 = createHash('sha256').update(setup).digest('hex')
  const server = createServer((req, res) => {
    const url = req.url ?? '/'
    const range = req.headers.range ?? null
    r.hits.push({ url, range, agent: req.headers['user-agent'] ?? null })
    const { fault } = r
    if (url.startsWith('/repos/Clatir/RegulatedSpace/releases')) {
      if (fault.status) return void res.writeHead(fault.status).end('{}')
      const asset = (name: string, size: number) => ({ name, size, browser_download_url: `${fault.foreign ? 'https://example.com' : r.base}/download/${name}` })
      const release = { tag_name: `v${version}`, draft: false, prerelease: false, name: `RegulatedSpace ${version}`, body: `Zmiany w ${version}`, html_url: 'https://example.com/', assets: [asset(SETUP, setup.length), asset(SUMS, 100)] }
      return void res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(r.releases ?? [release]))
    }
    if (url === `/download/${SUMS}`) return void res.end(fault.noSum ? '' : `${fault.wrongSum ? '0'.repeat(64) : sha256}  ${SETUP}\n`)
    if (url !== `/download/${SETUP}`) return void res.writeHead(404).end()
    const body = fault.other ?? setup
    const from = range && !fault.noRange ? Number(/^bytes=(\d+)-$/.exec(range)?.[1] ?? 0) : 0
    const rest = body.subarray(from)
    res.writeHead(from ? 206 : 200, { 'Content-Length': String(rest.length), ...(from ? { 'Content-Range': `bytes ${from}-${body.length - 1}/${body.length}` } : {}) })
    if (fault.cutAt != null) return void res.write(rest.subarray(0, fault.cutAt), () => setTimeout(() => res.destroy(), 100))
    if (fault.hangAt != null) return void res.write(rest.subarray(0, fault.hangAt))
    res.end(rest)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const r: FakeRelease = {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    setup,
    sha256,
    hits: [],
    fault: {},
    releases: null,
    close: async () => {
      server.closeAllConnections()
      await new Promise<void>((done) => server.close(() => done()))
    }
  }
  return r
}
