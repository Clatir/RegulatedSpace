import { describe, expect, it } from 'vitest'
import { updateFeed } from '../../src/main/update/feed'
import { compareVersions, expectedSha256, isNewerVersion, parseChecksums, parseReleases, SETUP_ASSET } from '../../src/main/update/releases'

const sum = 'a'.repeat(64)
const release = (tag: string, o: Record<string, unknown> = {}, names = [SETUP_ASSET, 'SHA256SUMS.txt']) => ({
  tag_name: tag,
  body: 'opis\r\nzmian\r\n',
  html_url: 'https://example.com/',
  assets: names.map((name) => ({ name, size: 10, browser_download_url: `https://example.com/${name}` })),
  ...o
})

describe('wydania z GitHuba', () => {
  it('od najnowszego; bez szkiców, wersji próbnych i wydań bez instalatora albo sum', () => {
    const list = parseReleases([
      release('v0.2.0'),
      release('v0.10.0'),
      release('v0.11.0', { draft: true }),
      release('v0.12.0', { prerelease: true }),
      release('v0.13.0-beta.1'),
      release('v0.14.0', {}, [SETUP_ASSET]),
      release('v0.15.0', {}, ['SHA256SUMS.txt']),
      release('nocne'),
      { cokolwiek: 1 }
    ])
    expect(list.map((r) => r.version)).toEqual(['0.10.0', '0.2.0'])
    expect(list[0]!.notes).toBe('opis\nzmian')
  })

  it('odpowiedź, która nie jest listą, to błąd, a nie „brak nowej wersji”', () => {
    expect(() => parseReleases({ message: 'Not Found' })).toThrow('brak listy wydań')
  })

  it('porównuje liczby, nie napisy', () => {
    expect(isNewerVersion('0.10.0', '0.9.9')).toBe(true)
    expect(isNewerVersion('0.1.0', '0.1.0')).toBe(false)
    expect(compareVersions('1.0.0-beta.1', '1.0.0')).toBeLessThan(0)
  })

  it('czyta sumy z Linuksa i z Windowsa; brak sumy albo niezgodna z GitHubem wstrzymuje pobranie', () => {
    const sums = parseChecksums(`${sum}  ${SETUP_ASSET}\r\n${sum.toUpperCase()} *inny plik.txt\r\n`)
    expect(sums.get('inny plik.txt')).toBe(sum)
    const asset = { name: SETUP_ASSET, size: 1, url: '', sha256: null }
    expect(expectedSha256(asset, sums)).toBe(sum)
    expect(expectedSha256({ ...asset, sha256: sum }, sums)).toBe(sum)
    expect(() => expectedSha256({ ...asset, sha256: 'b'.repeat(64) }, sums)).toThrow('się nie zgadzają')
    expect(() => expectedSha256({ ...asset, sha256: sum }, new Map())).toThrow('nie zawiera sumy')
  })
})

describe('serwer wydań w teście (RS_UPDATE_FEED)', () => {
  const local = 'http://127.0.0.1:8123'
  it('tylko tożsamość testowa albo CI i tylko ten komputer', () => {
    expect(updateFeed('test', { RS_UPDATE_FEED: `${local}/` })).toBe(local)
    expect(updateFeed('production', { RS_UPDATE_FEED: local, CI: 'true' })).toBe(local)
    expect(updateFeed('production', { RS_UPDATE_FEED: local })).toBeNull()
    expect(updateFeed('development', { RS_UPDATE_FEED: local })).toBeNull()
    for (const bad of ['https://example.com', 'http://127.0.0.1.example.com:80', 'http://127.0.0.1:80@example.com', 'http://localhost:80']) expect(updateFeed('test', { RS_UPDATE_FEED: bad })).toBeNull()
    expect(updateFeed('test', {})).toBeNull()
  })
})
