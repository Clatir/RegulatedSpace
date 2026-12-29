/** PresentMon (D55) comes from the network once, at build time, and only the file whose sum is written in the repository. */
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

interface Pinned {
  version: string
  file: string
  url: string
  sha256: string
}
const { PRESENTMON, fetched, trouble } = (await import(new URL('../../scripts/presentmon.mjs', import.meta.url).href)) as {
  PRESENTMON: Pinned
  trouble: (path: string, sha256?: string) => string | null
  fetched: (dir: string, o: { pinned: Pinned; get: (url: string) => Promise<Buffer>; wait?: number }) => Promise<string>
}

let dir = ''
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-presentmon-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const good = Buffer.from('dobry plik')
const pinned: Pinned = { version: '1.0', file: 'PresentMon-1.0-x64.exe', url: 'https://example.invalid/p.exe', sha256: createHash('sha256').update(good).digest('hex') }

describe('the pinned file', () => {
  it('names one version everywhere and a whole sum', () => {
    expect(PRESENTMON.file).toBe(`PresentMon-${PRESENTMON.version}-x64.exe`)
    expect(PRESENTMON.url).toBe(`https://github.com/GameTechDev/PresentMon/releases/download/v${PRESENTMON.version}/${PRESENTMON.file}`)
    expect(PRESENTMON.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('is downloaded once and then taken from the disk', async () => {
    let asked = 0
    const get = (url: string): Promise<Buffer> => {
      expect(url).toBe(pinned.url)
      asked++
      return Promise.resolve(good)
    }
    const at = await fetched(dir, { pinned, get })
    expect(readFileSync(at)).toEqual(good)
    expect(await fetched(dir, { pinned, get })).toBe(at)
    expect(asked).toBe(1)
  })

  it('with another sum stops the build, names both sums and leaves no file behind', async () => {
    const bad = Buffer.from('podmieniony plik')
    const sum = createHash('sha256').update(bad).digest('hex')
    await expect(fetched(dir, { pinned, get: () => Promise.resolve(bad) })).rejects.toThrow(new RegExp(`${sum}[\\s\\S]*${pinned.sha256}|${pinned.sha256}[\\s\\S]*${sum}`))
    expect(readdirSync(dir)).toEqual([])
  })

  it('a damaged file on the disk is downloaded anew, never used', async () => {
    writeFileSync(join(dir, pinned.file), 'uszkodzony')
    expect(readFileSync(await fetched(dir, { pinned, get: () => Promise.resolve(good) }))).toEqual(good)
  })

  it('without the network the build stops after a few tries', async () => {
    let asked = 0
    const get = (): Promise<Buffer> => (asked++, Promise.reject(new Error('brak sieci')))
    await expect(fetched(dir, { pinned, get, wait: 0 })).rejects.toThrow('brak sieci')
    expect(asked).toBe(3)
    expect(existsSync(join(dir, pinned.file))).toBe(false)
  })

  it('trouble says what is wrong in a sentence', () => {
    expect(trouble(join(dir, 'nie-ma.exe'), pinned.sha256)).toContain('Brak pliku')
    writeFileSync(join(dir, 'a.exe'), 'inny')
    expect(trouble(join(dir, 'a.exe'), pinned.sha256)).toContain(pinned.sha256)
    writeFileSync(join(dir, 'a.exe'), good)
    expect(trouble(join(dir, 'a.exe'), pinned.sha256)).toBeNull()
  })
})
