// @vitest-environment jsdom
/** „Duplikaty” on the page: what is chosen belongs to one answer, and Delete never takes a thing chosen somewhere else. */
import { act, createElement as h, Fragment } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Settings } from '@shared/api'
import type { DoubleFile, DoublesFound } from '@shared/doubles'
import { DoublesDialog } from '../../src/renderer/features/doubles/DoublesDialog'
import { DoublesView } from '../../src/renderer/features/doubles/DoublesView'
import { askDoubles, choose, findDoubles, useDoubles } from '../../src/renderer/features/doubles/store'
import { diskKey } from '../../src/renderer/features/scan/disks'
import { DiskPage } from '../../src/renderer/features/scan/DiskPage'
import { reloadScans, reloadVolumes, select, setView, useDisk } from '../../src/renderer/features/scan/store'
import { useApp } from '../../src/renderer/store/app'
import { useToasts } from '../../src/renderer/store/toasts'
import { ScanView } from '@scan/view'
import { buildScan, type TestDir } from '../helpers/rsscan'

const GB = 1024 ** 3
const world = globalThis as unknown as Record<string, unknown>
world.IS_REACT_ACT_ENVIRONMENT = true
world.ResizeObserver = class {
  observe(): void {}
  disconnect(): void {}
}
world.matchMedia = () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })

const scanOf = (letter: string, tree: TestDir, kind: 'internal' | 'network' = 'internal', id = letter, finishedAt = 2): ScanView =>
  new ScanView(id, buildScan({ tree, header: { volume: { letter, path: `${letter}:\\`, label: '', fs: 'NTFS', serial: letter, clusterBytes: 4096, totalBytes: 500 * GB, kind, system: false }, startedAt: 1, finishedAt } }))
const file = (id: number, path: string, o: Partial<DoubleFile> = {}): DoubleFile => ({ id, scanId: 'C', node: id, path, alloc: 4 * GB, mtime: 1000, ctime: 1000, kind: 'filmy', keep: false, byHand: null, shared: false, away: false, ...o })
const answer = (run: number, scan: string, files: DoubleFile[], o: Partial<DoublesFound> = {}): DoublesFound => ({ run, groups: files.length ? [{ id: 1, size: 4 * GB, files }] : [], compared: files.length, left: { away: 0, owned: 0, cloud: 0, small: 0 }, unread: [], unreadTotal: 0, programsKnown: true, scans: [{ id: scan, path: `${scan}:\\`, finishedAt: 2 }], ...o })

const C = scanOf('C', { Zdjecia: { 'oryginal.mp4': 4 * GB }, Pobrane: { 'kopia.mp4': 4 * GB } })
const D = scanOf('D', { Inne: { 'zupelnie inny.iso': 9 * GB } })
let views: ScanView[] = []
const by = (id: string): ScanView => views.find((v) => v.id === id)!
const nodeOf = (v: ScanView, name: string) => v.search({ text: name, offset: 0, limit: 1 }).rows[0]!
const off = () => (): void => undefined
/** Every question that a test does not answer fails, as it does without a helper. */
const rest = (known: Record<string, unknown> = {}): object => new Proxy(known, { get: (t, k) => t[String(k)] ?? (String(k).startsWith('on') ? off : async () => ({ ok: false, error: 'brak' })) })

let last: DoublesFound | null = null
let root: Root
let host: HTMLElement
const settle = (ms = 30): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))))
const at = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`)
const click = (el: HTMLElement | null): Promise<void> => act(async () => el!.click())

beforeEach(() => {
  last = null
  views = [C, D]
  const volumes = [C, D].map((v) => ({ ...v.summary().volume, usedBytes: 1, freeBytes: 1, method: 'mft', drives: [0] }))
  world.rs = rest({
    doubles: rest({ last: async () => last, progress: async () => null }),
    bin: rest({ list: async () => ({ ok: true, value: { items: [], gaps: [] } }) }),
    scan: rest({
      volumes: async () => ({ ok: true, value: volumes }),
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
      across: async () => ({ scans: [C.summary(), D.summary()], kinds: [], largest: [{ scanId: 'D', row: nodeOf(D, 'zupelnie') }, { scanId: 'C', row: nodeOf(C, 'oryginal') }] })
    }),
    programs: rest(),
    settings: rest(),
    helper: rest(),
    app: rest(),
    slow: rest(),
    updates: rest()
  })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  useDoubles.setState({ found: null, chosen: new Set(), searching: false, progress: null, asking: null, step: { at: 'ask' }, hidden: false, unasked: false, leftOpen: false })
  useDisk.setState({ removal: null, all: false, volumes: null, scans: null })
  useApp.setState({ settings: null })
  useToasts.setState({ toasts: [] })
})

/** The whole page of the disk C: with the duplicates on view. */
const openPage = async (): Promise<void> => {
  await act(async () => root.render(h(Fragment, null, h(DiskPage), h(DoublesDialog))))
  await act(async () => void (await Promise.all([reloadVolumes(), reloadScans()])))
  await act(async () => useDisk.setState({ disk: diskKey(C.summary().volume), view: 'doubles' }))
  await settle(60)
}

describe('what is chosen among duplicates', () => {
  it('nothing chosen in the old list while a new search goes on comes over to the new one', async () => {
    let finish: () => void = () => undefined
    ;(window.rs.doubles as { find: unknown }).find = () => new Promise((r) => (finish = () => r({ ok: true, value: (last = answer(2, 'C', [file(1, 'C:\\nowy-WAZNY'), file(2, 'C:\\nowy-B')])) })))
    useDoubles.setState({ found: (last = answer(1, 'C', [file(1, 'C:\\stary-A'), file(2, 'C:\\stary-B')])), chosen: new Set([1]) })
    const run = findDoubles(['C'])
    choose([1], true)
    expect(useDoubles.getState().chosen.size).toBe(0)
    // Even what got in by another way is not carried over.
    useDoubles.setState({ chosen: new Set([1]) })
    finish()
    await run
    expect(useDoubles.getState()).toMatchObject({ found: { run: 2 }, chosen: new Set() })
  })

  const show = async (v: ScanView): Promise<void> => {
    await act(async () => root.render(h(DoublesView, { overview: v.overview(), scans: [v.summary()] })))
    await settle()
  }

  it('the question stays with what it was asked about when a newer scan comes, and does not open again by itself', async () => {
    last = answer(1, 'C', [file(1, 'C:\\a'), file(2, 'C:\\b')])
    await openPage()
    await act(async () => choose([1], true))
    await click(at('doubles-take'))
    expect(at('doubles-dialog')!.textContent).toMatch(/Usunąć 1\sduplikat\?/)
    views.push(scanOf('C', { a: { x: 5 } }, 'internal', 'C2', 100))
    await act(async () => reloadScans())
    await settle(60)
    expect(at('doubles-find')!.textContent).toBe('Szukaj duplikatów')
    expect(at('doubles-dialog')!.textContent).toContain('C:\\a')
    await click(Array.from(at('doubles-dialog')!.querySelectorAll('button')).find((b) => b.textContent === 'Anuluj')!)
    expect(at('doubles-dialog')).toBeNull()
  })

  it('a scan that ends while the files are moved takes away neither the button being pressed nor the warning after it', async () => {
    const why = 'Plik, który miał zostać, zmienił się albo zniknął: C:\\a'
    for (const scanned of [false, true]) {
      last = answer(1, 'C', [file(1, 'C:\\a'), file(2, 'C:\\b')])
      let finish: () => void = () => undefined
      ;(window.rs.doubles as { take: unknown }).take = () => new Promise((r) => (finish = () => r({ ok: true, value: { results: [{ path: 'C:\\b', id: 'q1' }], lost: [{ path: 'C:\\b', why }], removed: null, notRemoved: null } })))
      await openPage()
      await act(async () => choose([2], true))
      await click(at('doubles-take'))
      await click(at('doubles-move'))
      if (scanned) {
        // One that no test has opened: the page has nothing to show until it is read.
        views.push(scanOf('C', { a: { x: 5 } }, 'internal', 'C3', 100))
        await act(async () => reloadScans())
        await settle(60)
      }
      expect.soft([scanned, at('doubles-hide') !== null]).toEqual([scanned, true])
      await act(async () => finish())
      await settle()
      expect.soft([scanned, at('doubles-lost')?.textContent]).toEqual([scanned, expect.stringContaining(why)])
      await act(async () => useDoubles.setState({ asking: null, step: { at: 'ask' } }))
    }
  })

  it('the window of a long work can be hidden: the strip says how far it is, the search waits, and the end brings it back', async () => {
    last = answer(1, 'C', [file(1, 'C:\\a'), file(2, 'C:\\b')])
    let finish: (r: unknown) => void = () => undefined
    ;(window.rs.doubles as { take: unknown }).take = () => new Promise((r) => (finish = r))
    await openPage()
    await act(async () => choose([2], true))
    await click(at('doubles-take'))
    await click(at('doubles-move'))
    // Not „Przenoszę do kwarantanny” while only the ones that stay are looked at, and no search.
    await act(async () => useDoubles.setState({ progress: { phase: 'zostaja', done: 200, total: 450 } }))
    expect(at('doubles-checking')!.textContent!.replace(/\u00a0/g, ' ')).toBe('Sprawdzam pliki, które zostają: 200 z 450')
    expect(at('doubles-progress')).toBeNull()
    await click(at('doubles-hide'))
    expect(at('doubles-dialog')).toBeNull()
    expect(at('doubles-strip')!.textContent).toContain('Sprawdzam pliki, które zostają')
    expect((at('doubles-find') as HTMLButtonElement).disabled).toBe(true)
    await act(async () => finish({ ok: true, value: { results: [{ path: 'C:\\b', code: 'zmienione', error: 'Plik, który miał zostać, zmienił się albo zniknął: C:\\a.' }], lost: [], removed: null, notRemoved: null } }))
    await settle()
    expect(at('doubles-strip')).toBeNull()
    expect(at('doubles-refused')!.textContent).toContain('C:\\a')
    expect(document.activeElement?.tagName).not.toBe('BUTTON')
  })

  it('a „Nie” in the window of Windows is an answer, not a failure', async () => {
    last = answer(1, 'C', [file(1, 'C:\\a'), file(2, 'C:\\b')])
    for (const [code, red] of [['zgoda', false], ['blad', true]] as const) {
      ;(window.rs.doubles as { take: unknown }).take = async () => ({ ok: true, value: { results: [{ path: 'C:\\b', id: 'q1' }], lost: [], removed: null, notRemoved: 'Pliki wróciły na swoje miejsce.', code } })
      await openPage()
      await act(async () => choose([2], true))
      await click(at('doubles-take'))
      await click(at('doubles-erase'))
      await settle()
      expect(at('doubles-failed')!.classList.contains('text-danger'), code).toBe(red)
      await act(async () => useDoubles.setState({ asking: null, step: { at: 'ask' } }))
    }
  })

  it('a removal that broke off half-way does not ask „Usunąć?” above the word that a part is gone', async () => {
    last = answer(1, 'C', [file(1, 'C:\\a'), file(2, 'C:\\b')])
    ;(window.rs.doubles as { take: unknown }).take = async () => ({ ok: true, value: { results: [{ path: 'C:\\b', id: 'q1' }], lost: [], removed: null, notRemoved: 'Część plików jest już usunięta trwale.', code: 'czesciowo', unsure: true } })
    await openPage()
    await act(async () => choose([2], true))
    await click(at('doubles-take'))
    await click(at('doubles-erase'))
    await settle()
    expect(at('doubles-dialog')!.querySelector('h2')!.textContent).toBe('Sprawdź, co zostało usunięte')
    expect(at('doubles-not-removed')!.textContent).toBe('Część plików jest już usunięta trwale.')
    expect(at('doubles-dialog')!.textContent).not.toContain('wszystko da się przywrócić')
    await act(async () => useDoubles.setState({ asking: null, step: { at: 'ask' } }))
  })

  it('„nie ruszać” taken back while the duplicates are on view counts at once', async () => {
    const answerWith = (keep: boolean): DoublesFound => answer(1, 'C', [file(1, 'C:\\a', { keep }), file(2, 'C:\\b', { keep })])
    const settings = (keep: string[]): void => useApp.setState({ settings: { keep } as unknown as Settings })
    settings(['C:\\'])
    last = answerWith(true)
    await openPage()
    expect(at('doubles-sum')!.textContent).toMatch(/do odzyskania 0\sB/)
    last = answerWith(false)
    await act(async () => settings([]))
    await settle()
    expect(at('doubles-sum')!.textContent).toMatch(/do odzyskania 4,0\sGB/)
  })

  it('duplicates only on another disk are not „nie ma duplikatów”', async () => {
    const files = [file(1, 'D:\\1\\film.mp4', { scanId: 'D' }), file(2, 'D:\\2\\film.mp4', { scanId: 'D' })]
    const scans = [C, D].map((v) => ({ id: v.id, path: `${v.id}:\\`, finishedAt: 2 }))
    last = answer(1, 'C', files, { scans, compared: 5 })
    await show(C)
    expect(at('doubles-empty')!.textContent).toBe('Na dysku C: nie ma duplikatów. Takie same pliki są na: D:. Zobaczysz je po wybraniu tego dysku.')
    await act(async () => root.render(null))
    last = answer(1, 'C', files, { scans, compared: 5, unread: [{ path: 'C:\\x', error: 'Brak dostępu.' }], unreadTotal: 1 })
    await show(C)
    expect(at('doubles-empty')!.textContent).toBe('Wśród porównanych plików z dysku C: nie ma duplikatów. O reszcie nie wiadomo. Takie same pliki są na: D:. Zobaczysz je po wybraniu tego dysku.')
  })

  it('„Także na” names only the disks that are in the computer now', async () => {
    views = [C, D, scanOf('E', { a: { x: 5 } })]
    const volumes = window.rs.scan.volumes
    ;(window.rs.scan as { volumes: unknown }).volumes = async () => {
      const r = await volumes()
      // The disk E: of the history has the letter D: now.
      return r.ok ? { ...r, value: r.value.filter((v) => v.letter !== 'E') } : r
    }
    await openPage()
    expect(at('doubles-others')!.closest('label')!.textContent).toBe('Także na: D:')
    await act(async () => useDisk.setState({ volumes: useDisk.getState().volumes!.filter((v) => v.letter === 'C') }))
    expect(at('doubles-others')).toBeNull()
  })

  it('two copies marked „nie ruszać” promise nothing; a mark made on another page comes with the page and drops the choice', async () => {
    last = answer(1, 'C', [file(1, 'C:\\a'), file(2, 'C:\\b'), file(3, 'C:\\c')])
    useDoubles.setState({ found: last, chosen: new Set([1, 3]) })
    await show(C)
    expect(at('doubles-sum')!.textContent).toMatch(/do odzyskania 8,0\sGB/)
    await act(async () => root.render(null))
    last = answer(1, 'C', [file(1, 'C:\\a', { keep: true }), file(2, 'C:\\b', { keep: true }), file(3, 'C:\\c')])
    await show(C)
    expect(at('doubles-sum')!.textContent).toMatch(/do odzyskania 4,0\sGB/)
    expect(at('doubles-chosen')!.textContent).toMatch(/1\splik, 4,0\sGB/)
    await act(async () => root.render(null))
    last = answer(1, 'C', [file(1, 'C:\\a', { keep: true }), file(2, 'C:\\b', { keep: true })])
    await show(C)
    expect(at('doubles-sum')!.textContent).toMatch(/do odzyskania 0\sB/)
    expect(at('doubles-chosen')).toBeNull()
  })

  it('offers only the other disks that are connected now', async () => {
    const E = scanOf('E', { Kopie: { 'kopia.mp4': 4 * GB } })
    const listed = await window.rs.scan.volumes()
    if (!listed.ok) throw new Error(listed.error)
    const offered = async (): Promise<string | undefined> => {
      await act(async () => root.render(h(DoublesView, { overview: C.overview(), scans: [C, D, E].map((v) => v.summary()) })))
      await settle()
      return at('doubles-others')?.closest('label')?.textContent ?? undefined
    }
    await act(async () => useDisk.setState({ volumes: listed.value }))
    expect(await offered()).toBe('Także na: D:')
    await act(async () => useDisk.setState({ volumes: listed.value.slice(0, 1) }))
    expect(await offered()).toBeUndefined()
    // Nobody said yet what is connected.
    await act(async () => useDisk.setState({ volumes: null }))
    expect(await offered()).toBeUndefined()
  })

  it('„nie ma duplikatów” is said only when the files were compared', async () => {
    last = answer(1, 'C', [], { compared: 0, unread: [{ path: 'C:\\a', error: 'Brak dostępu.' }], unreadTotal: 1234 })
    useDoubles.setState({ found: last })
    await show(C)
    expect(host.textContent).not.toContain('Nie ma duplikatów')
    expect(host.textContent).toContain('Nie wiadomo, czy są duplikaty')
    await click(at('doubles-left'))
    expect(at('doubles-unread')!.textContent).toContain('Brak dostępu.')
  })

  it('says why „Zaznacz resztę” chose nothing when the copies lie on another disk only (K3)', async () => {
    last = { ...answer(1, 'C', []), groups: [1, 2].map((k) => ({ id: k, size: 4 * GB, files: [file(k * 10, `C:\\Filmy\\${k}.mkv`), file(k * 10 + 1, `D:\\Kopia\\${k}.mkv`)] })) }
    await show(C)
    await click(at('doubles-choose'))
    expect(at('doubles-passed')!.textContent!.replace(/\u00a0/g, ' ')).toBe('Nie zaznaczono: 2 kopie na innych dyskach. Na innym dysku może to być kopia zapasowa. Takie pliki zaznaczasz pojedynczo albo całym folderem: wybierz wiersz i kliknij „Zaznacz kopie z tego folderu”.')
  })

  it('says how many files „Zaznacz resztę” passed over and why, and takes the copies of one folder at a click', async () => {
    const own = { byHand: 'wlasne' as const, kind: 'zdjecia' as const }
    last = { ...answer(1, 'C', []), groups: [1, 2, 3].map((k) => ({ id: k, size: 4 * GB, files: [file(k * 10, `C:\\Zdjecia\\${k}.jpg`, own), file(k * 10 + 1, `C:\\Kopia\\${k}.jpg`, { ...own, ctime: 2000 })] })) }
    await show(C)
    await click(at('doubles-choose'))
    expect(at('doubles-passed')!.textContent!.replace(/\u00a0/g, ' ')).toBe('Nie zaznaczono: 3 dokumenty i zdjęcia. Takie pliki zaznaczasz pojedynczo albo całym folderem: wybierz wiersz i kliknij „Zaznacz kopie z tego folderu”.')
    expect(at('doubles-folder')).toBeNull()
    const rows = at('doubles-table')!.querySelectorAll<HTMLElement>('[data-testid="table-row"]')
    await click(rows[2]!)
    expect(at('doubles-folder')!.textContent!.replace(/\u00a0/g, ' ')).toBe('Zaznacz kopie z tego folderu: 3')
    expect(at('doubles-folder')!.title).toContain('C:\\Kopia')
    await click(at('doubles-folder'))
    expect([...useDoubles.getState().chosen].sort()).toEqual([11, 21, 31])
    expect(at('doubles-chosen')!.textContent).toMatch(/3\spliki/)
    // Everything there is to take from it is taken.
    expect((at('doubles-folder') as HTMLButtonElement | null)?.disabled ?? true).toBe(true)
  })

  it('an answer cut short says so, and does not say that there are no more duplicates', async () => {
    last = answer(1, 'C', [file(1, 'C:\\a'), file(2, 'C:\\b')], { compared: 2, unfinished: 1200 })
    await show(C)
    expect(at('doubles-unfinished')!.textContent!.replace(/\u00a0/g, ' ')).toContain('Szukanie przerwane: 1 200 plików nie porównano do końca, więc duplikatów może być więcej.')
    await click(at('doubles-left'))
    expect(at('doubles-left-dialog')!.textContent!.replace(/\u00a0/g, ' ')).toContain('bo szukanie przerwano1 200')
    await act(async () => root.render(null))
    last = answer(1, 'C', [file(1, 'D:\\a'), file(2, 'D:\\b')], { compared: 2, unfinished: 1200 })
    useDoubles.setState({ leftOpen: false })
    await show(C)
    expect(at('doubles-empty')!.textContent).toContain('O reszcie nie wiadomo.')
  })

  it('the checking before the reading is counted in files', async () => {
    await show(C)
    await act(async () => useDoubles.setState({ searching: true, progress: { phase: 'sprawdzanie', done: 200, total: 1450 } }))
    expect(at('doubles-progress')!.textContent!.replace(/\u00a0/g, ' ')).toContain('Sprawdzam pliki o takich samych początkach i końcach: 200 z 1 450')
  })

  it('says how a file is shown, and why it could not be', async () => {
    last = answer(1, 'C', [file(1, 'C:\\a'), file(2, 'C:\\b')])
    useDoubles.setState({ found: last })
    ;(window.rs.scan as { reveal: unknown }).reveal = async () => ({ ok: false, error: 'Tego pliku już tam nie ma.' })
    await show(C)
    expect(at('doubles-sum')!.textContent).toContain('Dwuklik albo Enter pokazuje plik w Eksploratorze.')
    const row = at('doubles-table')!.querySelectorAll<HTMLElement>('[data-testid="table-row"]')[1]!
    await act(async () => void row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await settle()
    expect(useToasts.getState().toasts.map((t) => t.text)).toEqual(['Tego pliku już tam nie ma.'])
  })

  it('a network disk has the search too, and the question before a removal for good says how many times Windows asks', async () => {
    const Z = scanOf('Z', { a: { x: 5 } }, 'network')
    views = [C, D, Z]
    await show(Z)
    expect(at('doubles-find')).not.toBeNull()
    expect(host.textContent).toContain('idą przez sieć')
    const note = async (files: DoubleFile[], net?: number): Promise<string> => {
      await act(async () => {
        askDoubles({ run: 1, files, bytes: GB, disk: 'Z:\\', net })
        root.render(h(DoublesDialog))
      })
      return document.body.textContent!
    }
    const [near, far] = [file(1, 'C:\\a'), file(2, 'Z:\\a', { scanId: 'Z' })]
    expect(await note([near, far], 1)).toContain('dwa razy')
    expect(await note([far], 1)).not.toContain('dwa razy')
    expect(await note([near])).not.toContain('dwa razy')
  })
  it('a disk of this computer without NTFS has none, and says why', async () => {
    const E = new ScanView('E', buildScan({ tree: { a: 5 }, header: { volume: { letter: 'E', path: 'E:\\', fs: 'exFAT' } } }))
    await show(E)
    expect(at('doubles-find')).toBeNull()
    expect(host.textContent).toContain('na dyskach NTFS w tym komputerze i na dyskach sieciowych')
  })
})

describe('Delete in a view with a cursor of its own', () => {
  const start = async (): Promise<void> => {
    await openPage()
    await act(async () => setView('folders'))
    await settle(60)
    await act(async () => select({ node: nodeOf(C, 'oryginal').id }))
  }
  const press = async (id: string, row: string): Promise<void> => {
    await click(Array.from(at(id)!.querySelectorAll<HTMLElement>('[data-testid="table-row"]')).find((r) => r.textContent!.includes(row))!)
    await act(async () => void at(id)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true })))
    await settle()
  }

  it('does not ask about a file selected before in another view', async () => {
    const [a, b] = [nodeOf(C, 'oryginal'), nodeOf(C, 'kopia')]
    last = answer(1, 'C', [file(1, a.path, { node: a.id }), file(2, b.path, { node: b.id })])
    useDoubles.setState({ found: last })
    await start()
    await act(async () => setView('doubles'))
    await settle(60)
    await press('doubles-table', 'kopia.mp4')
    expect(at('remove-dialog')).toBeNull()
    await act(async () => useDisk.setState({ all: true }))
    await settle(60)
    await press('all-largest', 'zupelnie inny.iso')
    expect(at('remove-dialog')).toBeNull()
  })
})
