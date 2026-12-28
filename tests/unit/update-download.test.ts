import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { downloadVerified, fetchText } from '../../src/main/update/download'
import { fakeRelease, type FakeRelease } from '../helpers/fakeRelease'

let root = ''
let rel: FakeRelease
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'rs-download-'))
  rel = await fakeRelease()
})
afterEach(async () => {
  await rel.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
})

const url = () => `${rel.base}/download/RegulatedSpace-Setup.exe`
const dest = () => join(root, 'v', 'setup.exe')
const get = (o: { stallMs?: number; signal?: AbortSignal; onProgress?: (n: number) => void } = {}, sha = rel.sha256) => downloadVerified(fetch, url(), dest(), sha, { size: rel.setup.length, ...o })
const ranges = () => rel.hits.map((h) => h.range)

describe('pobieranie', () => {
  it('plik pojawia się dopiero po zgodnej sumie, z postępem po drodze', async () => {
    const seen: number[] = []
    await get({ onProgress: (n) => seen.push(n) })
    expect(readFileSync(dest()).equals(rel.setup)).toBe(true)
    expect(existsSync(`${dest()}.part`)).toBe(false)
    expect(seen.at(-1)).toBe(rel.setup.length)
  })

  it('zła suma: plik usunięty, bez drugiej próby', async () => {
    await expect(get({}, '0'.repeat(64))).rejects.toThrow('inną sumę kontrolną')
    expect(existsSync(dest())).toBe(false)
    expect(existsSync(`${dest()}.part`)).toBe(false)
    expect(rel.hits).toHaveLength(1)
  })

  it('zerwane połączenie: następna próba pobiera tylko resztę', async () => {
    rel.fault = { cutAt: 100_000 }
    await expect(get()).rejects.toThrow()
    const kept = statSync(`${dest()}.part`).size
    expect(kept).toBeGreaterThan(0)
    rel.fault = {}
    await get()
    expect(readFileSync(dest()).equals(rel.setup)).toBe(true)
    expect(ranges()).toEqual([null, `bytes=${kept}-`])
  })

  it('serwer bez wznawiania: od nowa', async () => {
    rel.fault = { cutAt: 100_000 }
    await expect(get()).rejects.toThrow()
    rel.fault = { noRange: true }
    await get()
    expect(readFileSync(dest()).equals(rel.setup)).toBe(true)
  })

  it('początek z innego pliku: suma się nie zgadza, więc jeszcze raz od początku', async () => {
    await get()
    rmSync(dest())
    writeFileSync(`${dest()}.part`, Buffer.alloc(50_000, 1))
    await get()
    expect(readFileSync(dest()).equals(rel.setup)).toBe(true)
    expect(ranges()).toEqual([null, 'bytes=50000-', null])
  })

  it('serwer wysyła więcej, niż zapowiada wydanie: przerwane i usunięte', async () => {
    rel.fault = { other: Buffer.alloc(rel.setup.length * 3) }
    await expect(get()).rejects.toThrow('większy plik')
    expect(existsSync(`${dest()}.part`)).toBe(false)
  })

  it('serwer milknie: koniec po czasie; wyłącznik: koniec od razu', async () => {
    rel.fault = { hangAt: 1000 }
    await expect(get({ stallMs: 300 })).rejects.toThrow('przestał wysyłać')
    const ctrl = new AbortController()
    const p = get({ signal: ctrl.signal, onProgress: () => ctrl.abort() })
    await expect(p).rejects.toThrow('Przerwano')
    await expect(get({ signal: ctrl.signal })).rejects.toThrow()
  })

  it('tekst: limit czasu i wyłącznik działają także, gdy fetch nie reaguje na przerwanie', async () => {
    const deaf = () => new Promise<Response>(() => undefined)
    await expect(fetchText(deaf, 'http://x', { timeoutMs: 50 })).rejects.toThrow('nie odpowiedział')
    const ctrl = new AbortController()
    setTimeout(() => ctrl.abort(), 20)
    await expect(fetchText(deaf, 'http://x', { signal: ctrl.signal })).rejects.toThrow('Przerwano')
  })
})
