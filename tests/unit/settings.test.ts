import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CH } from '@shared/channels'
import { registerSettings } from '../../src/main/ipc/settings'
import { DEFAULT_SETTINGS, SettingsStore } from '../../src/main/settings'

let dir = ''
let logged: string[] = []
const store = () => new SettingsStore(join(dir, 'settings.json'), (level, message) => logged.push(`${level} ${message}`))
const onDisk = () => JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')) as unknown

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'rs-settings-'))
  logged = []
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('ustawienia', () => {
  it('bez pliku dają wartości domyślne (aktualizacje włączone, pusta lista) i niczego nie zapisują', () => {
    expect(store().get()).toEqual({ updates: { enabled: true }, keep: [], recording: DEFAULT_SETTINGS.recording, frames: { enabled: true }, zoom: 1, programs: DEFAULT_SETTINGS.programs })
    expect(readdirSync(dir)).toEqual([])
    expect(logged).toEqual([])
  })

  it('zapis zostaje po ponownym odczycie, bez plików tymczasowych', async () => {
    const s = store()
    await s.set({ updates: { enabled: false } })
    await s.set({ keep: ['C:\\Users\\Test\\Wideo'] })
    expect(store().get()).toEqual({ updates: { enabled: false }, keep: ['C:\\Users\\Test\\Wideo'], recording: DEFAULT_SETTINGS.recording, frames: { enabled: true }, zoom: 1, programs: DEFAULT_SETTINGS.programs })
    expect(readdirSync(dir)).toEqual(['settings.json'])
  })

  it('dwa zapisy naraz nie gubią się nawzajem', async () => {
    const s = store()
    await Promise.all([s.set({ updates: { enabled: false } }), s.set({ keep: ['D:\\Archiwum'] })])
    expect(onDisk()).toEqual({ updates: { enabled: false }, keep: ['D:\\Archiwum'], recording: DEFAULT_SETTINGS.recording, frames: { enabled: true }, zoom: 1, programs: DEFAULT_SETTINGS.programs })
  })

  it('zmiana z funkcji widzi wynik poprzedniej zmiany', async () => {
    const s = store()
    await Promise.all([s.update((now) => ({ keep: [...now.keep, 'D:\\A'] })), s.update((now) => ({ keep: [...now.keep, 'D:\\B'] }))])
    expect(s.get().keep).toEqual(['D:\\A', 'D:\\B'])
  })

  it('powiadamia o zmianie po zapisie i przestaje po odpięciu', async () => {
    const s = store()
    const seen: boolean[] = []
    const off = s.onChange((v) => seen.push(v.updates.enabled))
    await s.set({ updates: { enabled: false } })
    off()
    await s.set({ updates: { enabled: true } })
    expect(seen).toEqual([false])
  })

  it('znacznik BOM z notatnika to nie uszkodzenie', () => {
    writeFileSync(join(dir, 'settings.json'), '\uFEFF{"keep":["D:\\\\Zdjęcia"]}')
    expect(store().get()).toEqual({ ...DEFAULT_SETTINGS, keep: ['D:\\Zdjęcia'] })
    expect(readdirSync(dir)).toEqual(['settings.json'])
  })

  it('uszkodzony plik nie zatrzymuje startu: wartości domyślne, a stary plik zostaje obok', () => {
    writeFileSync(join(dir, 'settings.json'), '{"keep": [')
    expect(store().get()).toEqual({ ...DEFAULT_SETTINGS, updates: { enabled: false }, problem: 'damaged' })
    expect(readFileSync(join(dir, 'settings.uszkodzone.json'), 'utf8')).toBe('{"keep": [')
    expect(logged.join('\n')).toContain('warn')
  })

  it('„Zostaw” ma tylko znane powody, a zły zapis nie kasuje reszty', () => {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ updates: { enabled: false }, programs: { months: 6, keep: { 'hkcu:X': 'bo tak' } } }))
    expect(store().get()).toMatchObject({ updates: { enabled: false }, programs: { months: 6, keep: {} } })
  })
  it('zła jedna część nie kasuje drugiej: lista „nie ruszać” zostaje', () => {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ updates: { enabled: 'tak' }, keep: ['D:\\Ważne', 7, ''] }))
    expect(store().get()).toEqual({ updates: { enabled: false }, keep: ['D:\\Ważne'], recording: DEFAULT_SETTINGS.recording, frames: { enabled: true }, zoom: 1, programs: DEFAULT_SETTINGS.programs, problem: 'damaged' })
    expect(readdirSync(dir)).toContain('settings.uszkodzone.json')
  })

  it('plik, którego nie da się odczytać, nie jest nadpisywany', async () => {
    // A folder in the file's place: reading fails with something else than „no such file”.
    mkdirSync(join(dir, 'settings.json'))
    const s = store()
    const unknown = { ...DEFAULT_SETTINGS, updates: { enabled: false }, problem: 'unreadable' }
    expect(s.get()).toEqual(unknown)
    await expect(s.set({ updates: { enabled: true } })).rejects.toThrow('Nie można odczytać pliku ustawień')
    expect(s.get()).toEqual(unknown)
    // Once it reads, what it holds is back and the change joins it.
    rmSync(join(dir, 'settings.json'), { recursive: true })
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ updates: { enabled: false }, keep: ['D:\\Ważne'] }))
    expect(await s.set({ updates: { enabled: true } })).toEqual({ updates: { enabled: true }, keep: ['D:\\Ważne'], recording: DEFAULT_SETTINGS.recording, frames: { enabled: true }, zoom: 1, programs: DEFAULT_SETTINGS.programs })
  })

  it('utracona odpowiedź o sieci to brak sieci, a brak części w pliku to wartość domyślna', async () => {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ keep: [7] }))
    expect(store().get()).toMatchObject({ updates: { enabled: true }, problem: 'damaged' })
    // A part from a newer version of the program is not damage.
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ updates: { enabled: true }, keep: [], nowe: 1 }))
    expect(store().get().problem).toBeUndefined()
    // The list stays marked as incomplete after a later change, but the mark never gets into the file.
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ updates: 1, keep: ['D:\\A'] }))
    const s = store()
    expect(await s.set({ updates: { enabled: true } })).toMatchObject({ updates: { enabled: true }, problem: 'damaged' })
    expect(onDisk()).toEqual({ updates: { enabled: true }, keep: ['D:\\A'], recording: DEFAULT_SETTINGS.recording, frames: { enabled: true }, zoom: 1, programs: DEFAULT_SETTINGS.programs })
    expect(store().get().problem).toBeUndefined()
  })

  it('ustawienia nowszej wersji przeżywają powrót do starszej i nie są uszkodzeniem', async () => {
    const newer = { updates: { enabled: false, channel: 'x' }, keep: ['D:\\A'], recording: DEFAULT_SETTINGS.recording, programs: { ...DEFAULT_SETTINGS.programs, order: 'rozmiar' }, przyszle: { days: 180 } }
    writeFileSync(join(dir, 'settings.json'), JSON.stringify(newer))
    const s = store()
    expect(s.get()).toEqual({ updates: { enabled: false }, keep: ['D:\\A'], recording: DEFAULT_SETTINGS.recording, frames: { enabled: true }, zoom: 1, programs: DEFAULT_SETTINGS.programs })
    await s.set({ updates: { enabled: true }, keep: [] })
    expect(onDisk()).toEqual({ frames: { enabled: true }, zoom: 1, ...newer, updates: { enabled: true, channel: 'x' }, keep: [] })
    expect(readdirSync(dir)).toEqual(['settings.json'])
    expect(logged).toEqual([])
  })

  it('dwa usunięcia z „nie ruszać” naraz nie przywracają się nawzajem, a cofnięcie wraca na swoje miejsce', async () => {
    const s = store()
    await s.set({ keep: ['D:\\A', 'D:\\B', 'D:\\C'] })
    const calls = new Map<string, (...args: never[]) => unknown>()
    registerSettings({ handle: ((name: string, _schema: unknown, run: (...args: never[]) => unknown) => void calls.set(name, run)) as never, send: () => undefined, settings: s })
    const keep = calls.get(CH.settingsKeep) as unknown as (path: string, on: boolean, at: number | null) => Promise<unknown>
    await Promise.all([keep('D:\\A', false, null), keep('D:\\B', false, null)])
    expect(s.get().keep).toEqual(['D:\\C'])
    await keep('D:\\A', true, 0)
    await keep('D:\\A', true, 0)
    expect(s.get().keep).toEqual(['D:\\A', 'D:\\C'])
  })

  it('koniec programu czeka na zapis ostatnich zmian, także tej, która się nie uda', async () => {
    const s = store()
    void s.set({ keep: ['D:\\A'] })
    s.set({ keep: 'C:\\' } as never).catch(() => undefined)
    void s.set({ updates: { enabled: false } })
    await s.flush()
    expect(onDisk()).toMatchObject({ keep: ['D:\\A'], updates: { enabled: false } })
  })

  it('odrzuca zmianę o złym kształcie', async () => {
    const s = store()
    await expect(s.set({ keep: 'C:\\' } as never)).rejects.toThrow('Nieprawidłowe ustawienia')
    await expect(s.set({ inne: true } as never)).rejects.toThrow('Nieprawidłowe ustawienia')
    expect(readdirSync(dir)).toEqual([])
  })
})
