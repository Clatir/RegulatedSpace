// @vitest-environment jsdom
/** „Wszystkie dyski”: the sum is of the disks in the computer now, and a disk that got another letter counts once. */
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AcrossDisks, VolumeInfo } from '@shared/api'
import { ScanView } from '@scan/view'
import { DiskPage } from '../../src/renderer/features/scan/DiskPage'
import { reloadScans, reloadVolumes, setView, useDisk, type ViewId } from '../../src/renderer/features/scan/store'
import { buildScan, type TestDir } from '../helpers/rsscan'

const GB = 1024 ** 3
const DAY = 86_400_000
const world = globalThis as unknown as Record<string, unknown>
world.IS_REACT_ACT_ENVIRONMENT = true
world.ResizeObserver = class {
  observe(): void {}
  disconnect(): void {}
}
world.matchMedia = () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })

const off = () => (): void => undefined
/** Every question that a test does not answer fails, as it does without a helper. */
const rest = (known: Record<string, unknown> = {}): object => new Proxy(known, { get: (t, k) => t[String(k)] ?? (String(k).startsWith('on') ? off : async () => ({ ok: false, error: 'brak' })) })

let views: ScanView[]
let root: Root
let host: HTMLElement
let volumes: { ok: true; value: VolumeInfo[] } | { ok: false; error: string }
const by = (id: string): ScanView => views.find((v) => v.id === id)!
const disk = (letter: string, serial: string) => ({ letter, path: `${letter}:\\`, label: '', fs: 'NTFS', serial, clusterBytes: 4096, totalBytes: 500 * GB, kind: 'internal' as const, system: letter === 'C' })
const now = (letter: string, serial: string): VolumeInfo => ({ ...disk(letter, serial), usedBytes: 1, freeBytes: 1, method: 'mft', drives: [0] })
const put = (letter: string, serial: string, tree: TestDir, day: number): void =>
  void views.push(new ScanView(`${letter} ${day}`, buildScan({ tree, header: { volume: disk(letter, serial), startedAt: day * DAY, finishedAt: day * DAY } })))
let noneOfKind = false
const across = async (ids: string[]): Promise<AcrossDisks> => ({
  scans: ids.map((id) => by(id).summary()),
  kinds: [{ kind: 'inne', name: 'Inne', alloc: ids.map((id, i) => (noneOfKind && i ? 0 : by(id).summary().balance.files)) }],
  largest: ids.flatMap((scanId) => by(scanId).largest({ offset: 0, limit: 9 }).rows.map((row) => ({ scanId, row })))
})
const at = (test: string): HTMLElement | null => host.querySelector(`[data-testid="${test}"]`)
const plain = (el: HTMLElement | null): string => el!.textContent!.replaceAll('\u00a0', ' ')
const totals = (): string[] => Array.from(at('all-kinds')!.querySelectorAll<HTMLElement>('tbody td:last-child, tfoot td:last-child'), plain)
const settle = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 60))))
const show = async (): Promise<void> => {
  await act(async () => root.render(h(DiskPage)))
  // The page reads the lists only when it is opened for the first time.
  await act(async () => void (await Promise.all([reloadVolumes(), reloadScans()])))
  await settle()
}
const press = async (el: HTMLElement | null): Promise<void> => {
  await act(async () => el!.click())
  await settle()
}

beforeEach(() => {
  views = []
  noneOfKind = false
  world.rs = rest({
    scan: rest({
      volumes: async () => volumes,
      silent: async () => [],
      list: async () => views.map((v) => v.summary()),
      damaged: async () => [],
      progress: async () => [],
      overview: async (id: string) => by(id).overview(),
      kinds: async (id: string) => by(id).kindRows(),
      cloud: async () => [],
      usage: async () => [],
      trail: async (id: string, n: number) => by(id).trail(n),
      children: async (id: string, n: number, o: never) => by(id).children(n, o),
      largest: async (id: string, o: never) => by(id).largest(o),
      across
    }),
    ...Object.fromEntries(['doubles', 'bin', 'programs', 'settings', 'helper', 'app', 'slow', 'updates'].map((k) => [k, rest()]))
  })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  useDisk.setState({ all: false, volumes: null, scans: null, volumesError: null, disk: null, chosen: {} })
})

describe('the sum over all disks', () => {
  it('a disk scanned as D: and then as E: counts once; D: is said apart, with the day of its scan', async () => {
    put('D', 'TEN-SAM', { 'film.mkv': 10 * GB }, 20)
    put('E', 'TEN-SAM', { 'film.mkv': 10 * GB }, 50)
    volumes = { ok: true, value: [now('E', 'TEN-SAM')] }
    await show()
    await press(at('all-disks'))
    expect(totals()).toEqual(['10,0 GB', '10,0 GB'])
    expect(at('all-files-D')).toBeNull()
    expect(plain(at('all-largest')).match(/film\.mkv/g)).toHaveLength(1)
    expect(plain(at('view-all'))).toContain('Dwuklik albo Enter pokazuje plik w widoku „Foldery” jego dysku.')
    expect(plain(at('all-away'))).toMatch(/^Poza sumą i listą plików, teraz niepodłączone: D:, skan z .*1970, pliki 10,0 GB/)
    // Its own result is one click away.
    await press(at('all-away')!.querySelector('button'))
    expect(at('view-all')).toBeNull()
    expect(at('disk-D')!.querySelector('[aria-pressed="true"]')).not.toBeNull()
    expect(plain(at('sum-files'))).toContain('10,0 GB')
  })

  it('disks that are here add up, and nothing is said when none is missing', async () => {
    put('C', 'A', { a: 3 * GB }, 20)
    put('E', 'B', { b: 4 * GB }, 50)
    volumes = { ok: true, value: [now('C', 'A'), now('E', 'B')] }
    await show()
    await press(at('all-disks'))
    expect([plain(at('all-files-C')), plain(at('all-files-E')), ...totals()]).toEqual(['3,0 GB', '4,0 GB', '7,0 GB', '7,0 GB'])
    expect(at('all-away')).toBeNull()
  })

  describe('what is seen under several letters', () => {
    const net = (letter: string, share: string, own = false): VolumeInfo => ({ ...now(letter, ''), kind: 'network', fs: 'ext4', method: 'walk', drives: [], share, own })
    const putNet = (letter: string, tree: TestDir, day: number): void => void views.push(new ScanView(`${letter} ${day}`, buildScan({ tree, header: { source: 'walk', volume: { ...disk(letter, ''), kind: 'network' }, startedAt: day * DAY, finishedAt: day * DAY } })))
    it('a share of this computer stays out of the sum and of the list of files, and it is said why', async () => {
      put('C', 'A', { 'film.mkv': 3 * GB }, 20)
      putNet('Z', { 'film.mkv': 3 * GB }, 30)
      volumes = { ok: true, value: [now('C', 'A'), net('Z', '\\\\komputer\\dane', true)] }
      await show()
      await press(at('all-disks'))
      expect(totals()).toEqual(['3,0 GB', '3,0 GB'])
      expect(at('all-files-Z')).toBeNull()
      expect(plain(at('all-largest')).match(/film\.mkv/g)).toHaveLength(1)
      expect(plain(at('all-twice'))).toBe('Poza sumą i listą plików: Z:, bo to folder tego komputera. Jeśli dysk, na którym ten folder leży, nie ma skanu, te pliki nie są policzone.')
      // Its own result is one click away, and says the same.
      await press(at('all-twice')!.querySelector('button'))
      expect(at('view-all')).toBeNull()
      expect(plain(at('own-share'))).toBe('To folder tego komputera, udostępniony w sieci. Te same pliki są też na jego zwykłym dysku, więc usunięcie ich tutaj usuwa je i tam.')
      expect(plain(at('disk-Z'))).toContain('Folder tego komputera')
    })
    it('a share of a disk without a scan is not counted anywhere, and that is said', async () => {
      put('C', 'A', { a: 3 * GB }, 20)
      putNet('Z', { b: 4 * GB }, 30)
      const said = async (share: string): Promise<string> => {
        volumes = { ok: true, value: [now('C', 'A'), now('D', 'B'), net('Z', share, true)] }
        await show()
        if (!at('view-all')) await press(at('all-disks'))
        return plain(at('all-twice'))
      }
      expect(await said('\\\\komputer\\d$')).toBe('Poza sumą i listą plików: Z:, bo to folder tego komputera. Dysk, na którym ten folder leży, nie ma skanu, więc te pliki nie są policzone.')
      expect(await said('\\\\komputer\\c$')).toBe('Poza sumą i listą plików: Z:, bo to folder tego komputera. Te same pliki są policzone na jego zwykłym dysku.')
    })
    it('one share under two letters counts once, by the newer scan', async () => {
      put('C', 'A', { a: 3 * GB }, 20)
      putNet('Y', { b: 4 * GB }, 31)
      putNet('Z', { b: 9 * GB }, 30)
      volumes = { ok: true, value: [now('C', 'A'), net('Y', '\\\\serwer\\dane'), net('Z', '\\\\serwer\\dane')] }
      await show()
      await press(at('all-disks'))
      expect(totals()).toEqual(['7,0 GB', '7,0 GB'])
      expect(plain(at('all-twice'))).toBe('Poza sumą i listą plików: Z:, bo pokazuje te same pliki co dysk Y:.')
      expect(at('all-overlap')).toBeNull()
      expect(at('own-share')).toBeNull()
    })
    it('two shares of one server add up, with a word that they may overlap', async () => {
      putNet('Y', { a: 3 * GB }, 30)
      putNet('Z', { b: 4 * GB }, 31)
      volumes = { ok: true, value: [net('Y', '\\\\serwer\\dane'), net('Z', '\\\\serwer\\foto')] }
      await show()
      await press(at('all-disks'))
      expect(totals()).toEqual(['7,0 GB', '7,0 GB'])
      expect(plain(at('all-overlap'))).toBe('Dyski sieciowe Y: i Z: mogą częściowo pokazywać te same pliki. Takie pliki są tu wtedy policzone więcej niż raz.')
    })
  })

  it('a disk with nothing of a kind says 0 B: that is known, not missing', async () => {
    put('C', 'A', { a: 3 * GB }, 21)
    put('E', 'B', { b: 4 * GB }, 51)
    volumes = { ok: true, value: [now('C', 'A'), now('E', 'B')] }
    noneOfKind = true
    await show()
    await press(at('all-disks'))
    expect(Array.from(at('all-kinds')!.querySelectorAll<HTMLElement>('tbody tr:first-child td'), plain)).toEqual(['Inne', '3,0 GB', '0 B', '3,0 GB'])
  })

  it('there is no sum when no scan is of a disk that is here, or nobody knows which are', async () => {
    put('D', 'A', { a: 3 * GB }, 20)
    put('E', 'B', { b: 4 * GB }, 50)
    volumes = { ok: true, value: [now('C', 'C')] }
    await show()
    expect(at('disk-D')).not.toBeNull()
    expect(at('all-disks')).toBeNull()
    await act(async () => root.render(null))
    useDisk.setState({ volumes: null })
    volumes = { ok: false, error: 'Pomocnik milczy.' }
    await show()
    expect(plain(at('disk-D'))).toContain('Nie wiadomo, czy jest podłączony')
    expect(at('all-disks')).toBeNull()
  })
})

it('the bar under a result speaks of marking several only where several can be marked', async () => {
  put('C', 'A', { a: 3 * GB }, 20)
  volumes = { ok: true, value: [now('C', 'A')] }
  await show()
  const bar = async (view: ViewId): Promise<string> => {
    await act(async () => setView(view))
    await settle()
    return plain(at('details'))
  }
  for (const view of ['folders', 'largest', 'search'] as const) expect(await bar(view)).toBe('Zaznacz pozycję, żeby zobaczyć ścieżkę i działania. Kilka naraz: Ctrl albo Shift.')
  expect(await bar('kinds')).toBe('Zaznacz pozycję, żeby zobaczyć ścieżkę i działania.')
})
