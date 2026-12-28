/** The parts of the main process that run without Electron: the gate of the window's calls, the window's place. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { minimumSize, windowBounds } from '@shared/bounds'
import { CH } from '@shared/channels'
import type { ScanFeature } from '../../src/main/features'
import { createHandle } from '../../src/main/ipc/handle'
import { registerScan } from '../../src/main/ipc/scan'
import { readPlace, writePlace } from '../../src/main/windowPlace'
import { keepOnPage } from '../../src/main/windows/navigation'

let dir = ''
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-main-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function fakeIpc(ours = true) {
  const handlers = new Map<string, (e: unknown, ...args: unknown[]) => Promise<unknown>>()
  const logged: string[] = []
  const details: unknown[] = []
  const handle = createHandle({
    ipcMain: { handle: (channel: string, fn: never) => void handlers.set(channel, fn) },
    isOurs: () => ours,
    log: (m, detail) => (logged.push(m), void details.push(detail))
  })
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
  return { handle, call, logged, details }
}

describe('brama poleceń okna', () => {
  it('przyjmuje tylko własne okno i argumenty o oczekiwanym kształcie', async () => {
    const run = vi.fn((n: number) => n + 1)
    const good = fakeIpc()
    good.handle(CH.scanRemove, z.tuple([z.number()]), run)
    expect(await good.call(CH.scanRemove, 1)).toBe(2)
    await expect(good.call(CH.scanRemove, '1')).rejects.toThrow('Nieprawidłowe polecenie.')
    await expect(good.call(CH.scanRemove, 1, 2)).rejects.toThrow('Nieprawidłowe polecenie.')
    const foreign = fakeIpc(false)
    foreign.handle(CH.scanRemove, z.tuple([z.number()]), run)
    await expect(foreign.call(CH.scanRemove, 1)).rejects.toThrow('spoza okna programu')
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('odmowa trafia do logu z kodem, a bez ścieżek i nazw plików', async () => {
    const ipc = fakeIpc()
    const no = { ok: false, code: 'zajete', error: 'Nie można usunąć C:\\Users\\Test\\Mój list.docx\nani \\\\serwer\\zdjęcia' }
    ipc.handle(CH.scanStart, z.tuple([]), () => no)
    expect(await ipc.call(CH.scanStart)).toBe(no)
    expect(ipc.logged).toEqual([`odmowa ${CH.scanStart} (zajete): Nie można usunąć [ścieżka]\nani [ścieżka]`])
  })

  it('błąd systemu dochodzi do okna po polsku, a do logu taki, jaki był', async () => {
    const ipc = fakeIpc()
    ipc.handle(CH.scanList, z.tuple([]), () => {
      throw Object.assign(new Error('EBUSY: resource busy or locked, open C:\\Users\\Test\\x'), { code: 'EBUSY' })
    })
    await expect(ipc.call(CH.scanList)).rejects.toThrow(/^Plik jest zajęty przez inny program\.$/)
    expect(ipc.logged).toEqual([`błąd wywołania ${CH.scanList}`])
    const detail = ipc.details[0] as Error
    expect(detail.stack).toMatch(/^Error: EBUSY: resource busy or locked, open \[ścieżka\]\n\s+at /)
  })

  it('skan nie dostaje identyfikatora ze ścieżką ani prośby o więcej niż 500 wierszy', async () => {
    const ipc = fakeIpc()
    const children = vi.fn(async () => ({ rows: [], total: 0 }))
    registerScan({ handle: ipc.handle, send: () => undefined, scan: { children, onProgress: () => () => undefined } as unknown as ScanFeature })
    const o = { sort: 'alloc', desc: true, offset: 0, limit: 500 }
    await ipc.call(CH.scanChildren, 'a1b2', 0, o)
    for (const bad of [['../x', 0, o], ['..', 0, o], ['a\\b', 0, o], ['a1', -1, o], ['a1', 0, { ...o, limit: 501 }], ['a1', 0, { ...o, sort: 'path' }]])
      await expect(ipc.call(CH.scanChildren, ...bad), JSON.stringify(bad)).rejects.toThrow('Nieprawidłowe polecenie.')
    expect(children).toHaveBeenCalledTimes(1)
  })
})

describe('położenie okna', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 }

  it('wraca tam, gdzie było, a z odłączonego monitora – na widoczny ekran', () => {
    expect(windowBounds({ x: 100, y: 50, width: 1100, height: 700 }, [screen], screen)).toEqual({ x: 100, y: 50, width: 1100, height: 700 })
    expect(windowBounds({ x: 4000, y: 50, width: 1100, height: 700 }, [screen], screen)).toEqual({ width: 1100, height: 700 })
    expect(windowBounds(null, [screen], screen)).toEqual({ width: 1280, height: 800 })
  })

  it('na małym ekranie minimum to cały obszar roboczy', () => {
    expect(minimumSize(screen)).toEqual({ width: 960, height: 640 })
    expect(minimumSize({ x: 0, y: 0, width: 800, height: 560 })).toEqual({ width: 800, height: 560 })
  })

  it('plik położenia: zapis i odczyt, uszkodzony albo dziwny to brak położenia', () => {
    const file = join(dir, 'window.json')
    expect(readPlace(file)).toBeNull()
    const place = { x: 1, y: 2, width: 1000, height: 700, maximized: true }
    writePlace(file, place)
    expect(readPlace(file)).toEqual(place)
    for (const text of ['{', '{"x":1}', JSON.stringify({ ...place, width: 5 })]) {
      writeFileSync(file, text)
      expect(readPlace(file)).toBeNull()
    }
  })
})

describe('okno zostaje na swojej stronie', () => {
  function contents(devUrl: string | null) {
    let navigate: (e: { preventDefault: () => void }, url: string) => void = () => undefined
    let open: () => { action: string } = () => ({ action: 'allow' })
    keepOnPage({ setWindowOpenHandler: (fn: never) => void (open = fn), on: ((_: string, fn: never) => void (navigate = fn)) as never }, devUrl)
    const blocked = (url: string) => {
      const preventDefault = vi.fn()
      navigate({ preventDefault }, url)
      return preventDefault.mock.calls.length === 1
    }
    return { blocked, open: () => open().action }
  }

  it('bez serwera deweloperskiego blokuje każdą nawigację i każde nowe okno', () => {
    const c = contents(null)
    expect(c.open()).toBe('deny')
    for (const url of ['https://example.invalid/', 'file:///C:/x.html', 'http://localhost:5173/']) expect(c.blocked(url), url).toBe(true)
  })

  it('w uruchomieniu deweloperskim przepuszcza tylko adres serwera', () => {
    const c = contents('http://localhost:5173/')
    expect(c.blocked('http://localhost:5173/index.html')).toBe(false)
    expect(c.blocked('http://localhost:51730/')).toBe(true)
  })
})
