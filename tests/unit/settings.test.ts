import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
    expect(store().get()).toEqual({ updates: { enabled: true }, keep: [], recording: DEFAULT_SETTINGS.recording, programs: DEFAULT_SETTINGS.programs })
    expect(readdirSync(dir)).toEqual([])
    expect(logged).toEqual([])
  })

  it('zapis zostaje po ponownym odczycie, bez plików tymczasowych', async () => {
    const s = store()
    await s.set({ updates: { enabled: false } })
    await s.set({ keep: ['C:\\Users\\Test\\Wideo'] })
    expect(store().get()).toEqual({ updates: { enabled: false }, keep: ['C:\\Users\\Test\\Wideo'], recording: DEFAULT_SETTINGS.recording, programs: DEFAULT_SETTINGS.programs })
    expect(readdirSync(dir)).toEqual(['settings.json'])
  })

  it('dwa zapisy naraz nie gubią się nawzajem', async () => {
    const s = store()
    await Promise.all([s.set({ updates: { enabled: false } }), s.set({ keep: ['D:\\Archiwum'] })])
    expect(onDisk()).toEqual({ updates: { enabled: false }, keep: ['D:\\Archiwum'], recording: DEFAULT_SETTINGS.recording, programs: DEFAULT_SETTINGS.programs })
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

  it('uszkodzony plik nie zatrzymuje startu: wartości domyślne, a stary plik zostaje obok', () => {
    writeFileSync(join(dir, 'settings.json'), '{"keep": [')
    expect(store().get()).toEqual(DEFAULT_SETTINGS)
    expect(readFileSync(join(dir, 'settings.uszkodzone.json'), 'utf8')).toBe('{"keep": [')
    expect(logged.join('\n')).toContain('warn')
  })

  it('„Zostaw” ma tylko znane powody, a zły zapis nie kasuje reszty', () => {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ updates: { enabled: false }, programs: { months: 6, keep: { 'hkcu:X': 'bo tak' } } }))
    expect(store().get()).toMatchObject({ updates: { enabled: false }, programs: { months: 6, keep: {} } })
  })
  it('zła jedna część nie kasuje drugiej: lista „nie ruszać” zostaje', () => {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ updates: { enabled: 'tak' }, keep: ['D:\\Ważne', 7, ''] }))
    expect(store().get()).toEqual({ updates: { enabled: true }, keep: ['D:\\Ważne'], recording: DEFAULT_SETTINGS.recording, programs: DEFAULT_SETTINGS.programs })
    expect(readdirSync(dir)).toContain('settings.uszkodzone.json')
  })

  it('plik, którego nie da się odczytać, nie jest nadpisywany', async () => {
    // A folder in the file's place: reading fails with something else than „no such file”.
    mkdirSync(join(dir, 'settings.json'))
    const s = store()
    expect(s.get()).toEqual(DEFAULT_SETTINGS)
    await expect(s.set({ updates: { enabled: false } })).rejects.toThrow('Nie można odczytać pliku ustawień')
    expect(s.get()).toEqual(DEFAULT_SETTINGS)
  })

  it('odrzuca zmianę o złym kształcie', async () => {
    const s = store()
    await expect(s.set({ keep: 'C:\\' } as never)).rejects.toThrow('Nieprawidłowe ustawienia')
    await expect(s.set({ inne: true } as never)).rejects.toThrow('Nieprawidłowe ustawienia')
    expect(readdirSync(dir)).toEqual([])
  })
})
