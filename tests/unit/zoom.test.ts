/** The size of the interface (D52): its steps, its keys, and that it holds in the window and in the settings. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '@shared/api'
import { type UnsavedZoom, ZOOMS, zoomStep, zoomWords } from '@shared/zoom'
import { DEFAULT_SETTINGS, SettingsStore } from '../../src/main/settings'
import { createZoom, zoomKey, type ZoomContents } from '../../src/main/windows/zoom'

const press = (key: string, code: string, o: Partial<Record<'control' | 'alt' | 'shift' | 'meta', boolean>> & { type?: string; modifiers?: string[] } = {}) => ({ type: 'keyDown', key, code, control: true, alt: false, shift: false, meta: false, isAutoRepeat: false, modifiers: [], ...o })

describe('stopnie', () => {
  it('idą po kolei w obie strony i kończą się na brzegach', () => {
    const up = [ZOOMS[0] as number]
    while (zoomStep(up.at(-1)!, 1) !== up.at(-1)) up.push(zoomStep(up.at(-1)!, 1))
    expect(up).toEqual([...ZOOMS])
    const down = [2]
    while (zoomStep(down.at(-1)!, -1) !== down.at(-1)) down.push(zoomStep(down.at(-1)!, -1))
    expect(down).toEqual([...ZOOMS].reverse())
    expect(zoomStep(1.75, 0)).toBe(1)
  })
  it('wartość spoza stopni trafia na najbliższy w tę stronę', () => {
    expect(zoomStep(1.3, 1)).toBe(1.5)
    expect(zoomStep(1.3, -1)).toBe(1.25)
    // As the number comes back from a file or a computation.
    expect(zoomStep(1.1000000001, 1)).toBe(1.25)
    expect(zoomStep(0.8999999999, -1)).toBe(0.8)
  })
  it('zapis w procentach', () => {
    expect(ZOOMS.map(zoomWords)).toEqual(['80%', '90%', '100%', '110%', '125%', '150%', '175%', '200%'])
  })
})

describe('klawisze', () => {
  it('Ctrl z plusem, minusem i zerem, także na klawiaturze numerycznej i bez Shifta', () => {
    expect(zoomKey(press('=', 'Equal'))).toBe(1)
    expect(zoomKey(press('+', 'Equal', { shift: true }))).toBe(1)
    expect(zoomKey(press('+', 'NumpadAdd'))).toBe(1)
    // The Polish typewriter layout has „+” of its own.
    expect(zoomKey(press('+', 'Minus'))).toBe(1)
    expect(zoomKey(press('-', 'Minus'))).toBe(-1)
    expect(zoomKey(press('-', 'NumpadSubtract'))).toBe(-1)
    expect(zoomKey(press('-', 'Slash'))).toBe(-1)
    expect(zoomKey(press('0', 'Digit0'))).toBe(0)
    expect(zoomKey(press('0', 'Numpad0'))).toBe(0)
  })
  it('nie zabiera żadnego znaku: AltGr to Ctrl+Alt', () => {
    for (const [key, code] of [['=', 'Equal'], ['+', 'Equal'], ['-', 'Minus'], ['–', 'Minus'], ['0', 'Digit0'], ['ó', 'KeyO']] as const) {
      expect(zoomKey(press(key, code, { alt: true }))).toBeNull()
      expect(zoomKey(press(key, code, { modifiers: ['control', 'altgr'] }))).toBeNull()
      expect(zoomKey(press(key, code, { control: false }))).toBeNull()
    }
    expect(zoomKey(press('=', 'Equal', { meta: true }))).toBeNull()
    expect(zoomKey(press('=', 'Equal', { type: 'keyUp' }))).toBeNull()
  })
  it('zostawia Ctrl+Insert klawiatury numerycznej i skrót nagrywania z Shiftem i zerem', () => {
    expect(zoomKey(press('Insert', 'Numpad0'))).toBeNull()
    expect(zoomKey(press(')', 'Digit0', { shift: true }))).toBeNull()
    expect(zoomKey(press('0', 'Numpad0', { shift: true }))).toBeNull()
    expect(zoomKey(press('1', 'Digit1'))).toBeNull()
  })
})

function program(zoom = 1, fails = false) {
  let settings: Settings = { ...DEFAULT_SETTINGS, zoom }
  const changed = new Set<(s: Settings) => void>()
  const told: Settings[] = []
  const store = {
    get: () => settings,
    update: vi.fn(async (change: (now: Settings) => Partial<Settings>) => {
      await Promise.resolve()
      if (fails) throw new Error('dysk pełny')
      settings = { ...settings, ...change(settings) }
      for (const cb of changed) cb(settings)
      return settings
    }),
    hold: (part: Partial<Settings>) => void (settings = { ...settings, ...part }),
    onChange: (cb: (s: Settings) => void) => (changed.add(cb), () => changed.delete(cb))
  }
  const z = createZoom({ settings: store, tell: (s) => told.push(s), log: () => undefined })
  const on = new Map<string, (...a: never[]) => void>()
  const factors: number[] = []
  const contents = { on: (name: string, cb: (...a: never[]) => void) => void on.set(name, cb), setZoomFactor: (f: number) => void factors.push(f), isDestroyed: () => false } as unknown as ZoomContents
  z.attach(contents)
  const key = (input: ReturnType<typeof press>): boolean => {
    let stopped = false
    on.get('before-input-event')!(...([{ preventDefault: () => (stopped = true) }, input] as never[]))
    return stopped
  }
  const quiet = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
  return { z, key, factors, told, store, quiet, on, settings: () => settings }
}

describe('okno', () => {
  it('klawisz zmienia wielkość i ją zapisuje; dwa szybkie naciśnięcia to dwa stopnie', async () => {
    const p = program()
    expect(p.z.factor()).toBe(1)
    expect(p.key(press('=', 'Equal'))).toBe(true)
    expect(p.key(press('=', 'Equal'))).toBe(true)
    await p.quiet()
    expect(p.settings().zoom).toBe(1.25)
    expect(p.factors.at(-1)).toBe(1.25)
    expect(p.z.factor()).toBe(1.25)
    p.key(press('0', 'Digit0'))
    await p.quiet()
    expect(p.settings().zoom).toBe(1)
  })
  it('przytrzymany klawisz to jeden stopień, a zwykłe pisanie przechodzi dalej', async () => {
    const p = program()
    expect(p.key({ ...press('=', 'Equal'), isAutoRepeat: true })).toBe(true)
    expect(p.key(press('=', 'Equal', { control: false }))).toBe(false)
    await p.quiet()
    expect(p.store.update).not.toHaveBeenCalled()
  })
  it('na brzegu niczego nie zapisuje', async () => {
    const p = program(2)
    p.key(press('=', 'Equal'))
    await p.quiet()
    expect(p.store.update).not.toHaveBeenCalled()
  })
  it('wybór w Ustawieniach działa od razu, a inna zmiana ustawień wielkości nie rusza', async () => {
    const p = program()
    await p.store.update(() => ({ zoom: 1.5 }))
    expect(p.factors).toEqual([1.5])
    await p.store.update(() => ({ keep: ['C:\\Users\\Test\\Wideo'] }))
    expect(p.factors).toEqual([1.5])
  })
  it('strona wczytana na nowo ma tę samą wielkość', () => {
    const p = program(1.75)
    p.on.get('did-navigate')!()
    expect(p.factors).toEqual([1.75])
  })
  it('gdy ustawień nie da się zapisać, wielkość i tak się zmienia, a okno wie, jaka jest', async () => {
    const p = program(1, true)
    p.key(press('=', 'Equal'))
    p.key(press('=', 'Equal'))
    await p.quiet()
    expect(p.factors.at(-1)).toBe(1.25)
    expect(p.told.at(-1)!.zoom).toBe(1.25)
  })
})

describe('gdy zapis się nie uda', () => {
  let dir: string
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-zoom-'))))
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  /** The settings of the program over a file whose folder can be taken away: then nothing can be written. */
  function real() {
    const place = join(dir, 'dane')
    const file = join(place, 'settings.json')
    const block = () => (rmSync(place, { recursive: true, force: true }), writeFileSync(place, ''))
    const free = () => (rmSync(place, { recursive: true, force: true }), mkdirSync(place))
    const store = new SettingsStore(file, () => undefined)
    const told: (Settings & UnsavedZoom)[] = []
    const factors: number[] = []
    let press_: (e: { preventDefault(): void }, i: unknown) => void = () => undefined
    const z = createZoom({ settings: store, tell: (s) => told.push(s), log: () => undefined })
    z.attach({ on: (name: string, cb: typeof press_) => void (name === 'before-input-event' && (press_ = cb)), setZoomFactor: (f: number) => void factors.push(f), isDestroyed: () => false } as unknown as ZoomContents)
    const plus = async () => {
      press_({ preventDefault: () => undefined }, press('=', 'Equal'))
      await vi.waitFor(() => expect(store.get().zoom).toBe(z.factor()))
      await store.flush()
      await new Promise((r) => setTimeout(r, 5))
    }
    return { store, told, factors, z, plus, block, free, saved: () => (JSON.parse(readFileSync(file, 'utf8')) as Settings).zoom }
  }

  it('okno się o tym dowiaduje, a zmiana czegoś innego nie cofa wielkości, tylko ją zapisuje', async () => {
    const p = real()
    p.block()
    await p.plus()
    expect(p.factors).toEqual([1.1])
    expect(p.told.map((s) => [s.zoom, s.zoomUnsaved])).toEqual([[1.1, true]])
    p.free()
    await p.store.set({ keep: ['C:\\Users\\Test\\Wideo'] })
    expect(p.factors).toEqual([1.1])
    expect(p.z.factor()).toBe(1.1)
    expect(p.saved()).toBe(1.1)
    // Kept now: the next change says nothing about it.
    await p.plus()
    expect(p.told).toHaveLength(1)
    expect(p.saved()).toBe(1.25)
  })

  it('powrót do zapisanej wielkości w Ustawieniach działa', async () => {
    const p = real()
    p.block()
    await p.plus()
    p.free()
    await p.store.set({ zoom: 1 })
    expect(p.factors).toEqual([1.1, 1])
    expect(p.saved()).toBe(1)
  })

  it('także gdy pliku ustawień przez chwilę nie dało się odczytać', async () => {
    mkdirSync(join(dir, 'dane', 'settings.json'), { recursive: true })
    const p = real()
    expect(p.store.get().problem).toBe('unreadable')
    await p.plus()
    await p.plus()
    expect(p.factors).toEqual([1.1, 1.25])
    p.free()
    await p.store.set({ keep: [] })
    expect(p.z.factor()).toBe(1.25)
    expect(p.saved()).toBe(1.25)
  })
})
