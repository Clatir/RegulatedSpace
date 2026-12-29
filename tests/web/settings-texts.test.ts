import { describe, expect, it } from 'vitest'
import type { HelperStatus, UpdateStatus } from '@shared/api'
import { helperView, removedWords, updateView } from '../../src/renderer/features/settings/texts'

const plain = (s: string): string => s.replace(/\u00a0/g, ' ')
const at = new Date(2026, 11, 28, 14, 5).getTime()

describe('opis stanu aktualizacji – każdy stan', () => {
  const view = (s: UpdateStatus | null) => updateView(s)

  it('przed odpowiedzią i wyłączone nie dają przycisków pobierania', () => {
    expect(view(null)).toMatchObject({ text: 'Sprawdzam stan aktualizacji…', actions: [] })
    expect(view({ state: 'off', checkedAt: null })).toMatchObject({ actions: [] })
    expect(view({ state: 'off', checkedAt: null }).text).toContain('nie łączy się z siecią')
  })

  it('bezczynne: bez daty „jeszcze nie sprawdzano”, z datą – kiedy', () => {
    expect(view({ state: 'idle', checkedAt: null })).toMatchObject({ text: 'Jeszcze nie sprawdzano, czy jest nowsza wersja.', actions: ['check'] })
    expect(plain(view({ state: 'idle', checkedAt: at }).text)).toBe('Ostatnie sprawdzenie: 28.12.2026, 14:05.')
  })

  it('sprawdzanie ma pasek bez procentów i nie pozwala sprawdzać drugi raz', () => {
    expect(view({ state: 'checking', checkedAt: null })).toMatchObject({ progress: null, actions: [] })
  })

  it('najnowsza wersja', () => {
    expect(plain(view({ state: 'current', checkedAt: at }).text)).toBe('Masz najnowszą wersję. Sprawdzono 28.12.2026, 14:05.')
  })

  it('dostępna, pobierana i pobrana pokazują numer i opis zmian', () => {
    const base = { version: '0.2.0', notes: 'Nowy ekran.' }
    expect(view({ state: 'available', ...base, percent: null })).toMatchObject({ text: 'Jest nowsza wersja 0.2.0.', notes: 'Nowy ekran.', actions: ['download', 'check'] })
    expect(view({ state: 'downloading', ...base, percent: 42 })).toMatchObject({ text: 'Pobieram wersję 0.2.0: 42%.', progress: 42, actions: [] })
    expect(view({ state: 'downloading', ...base, percent: null })).toMatchObject({ text: 'Pobieram wersję 0.2.0…', progress: null })
    expect(view({ state: 'ready', ...base, percent: 100 })).toMatchObject({ actions: ['install'], notes: 'Nowy ekran.' })
  })

  it('błąd pokazuje zdanie i pozwala spróbować jeszcze raz', () => {
    expect(view({ state: 'failed', error: 'Brak połączenia.' })).toMatchObject({ text: 'Brak połączenia.', tone: 'error', actions: ['check'] })
  })
})

describe('opis stanu pomocnika', () => {
  const running = (state: 'missing' | 'outdated' | 'ready' | 'newer' | 'error', extra: Partial<{ installed: string; bundled: string; detail: string }> = {}): HelperStatus => ({
    agent: 'running',
    note: null,
    helper: { state, installed: extra.installed ?? null, bundled: extra.bundled ?? null, detail: extra.detail ?? null }
  })

  it.each([
    [running('missing'), 'Pomocnik nie jest zainstalowany.', ['install']],
    [running('ready', { installed: '3' }), 'Pomocnik jest zainstalowany, wersja 3.', ['remove']],
    [running('ready', { installed: '3', detail: 'Brakuje w nim programu mierzącego klatki gier.' }), 'Pomocnik jest zainstalowany, wersja 3. Brakuje w nim programu mierzącego klatki gier.', ['repair', 'remove']],
    [running('outdated', { installed: '2', bundled: '3' }), 'Zainstalowany pomocnik ma wersję 2, a program potrzebuje wersji 3.', ['update', 'remove']],
    [running('newer', { installed: '4', bundled: '3', detail: 'Jest już nowszy pomocnik. Zaktualizuj program na tym koncie.' }), 'Jest już nowszy pomocnik. Zaktualizuj program na tym koncie.', []],
    [running('newer', { installed: '4', bundled: '3' }), 'Na tym komputerze jest już nowszy pomocnik. Zaktualizuj program na tym koncie.', []],
    [running('error', { detail: 'Usługa nie odpowiada.' }), 'Pomocnik nie działa. Usługa nie odpowiada.', ['repair', 'remove']]
  ] as const)('%j', (status, text, actions) => expect(helperView(status)).toMatchObject({ text, actions }))

  it('bez danych mówi „nie wiadomo” i nie daje przycisków', () => {
    expect(helperView({ agent: 'running', helper: null, note: null })).toMatchObject({ text: 'Stan pomocnika: nie wiadomo.', actions: [] })
    expect(helperView(null)).toMatchObject({ actions: [] })
    expect(helperView({ agent: 'starting', helper: null, note: null })).toMatchObject({ text: 'Sprawdzam stan pomocnika…', actions: [] })
  })

  it('gdy agent nie działa, pokazuje powód od programu', () => {
    expect(helperView({ agent: 'unavailable', helper: null, note: 'Zdanie z powodem.' })).toMatchObject({ text: 'Zdanie z powodem.', tone: 'warn', actions: [] })
    expect(helperView({ agent: 'missing', helper: null, note: null }).text).toBe('Brakuje pliku rs-agent.exe. Zainstaluj program jeszcze raz.')
  })
})

describe('po usunięciu pomocnika', () => {
  it('mówi, co zostaje: policzone zmiany, niepoliczone i odłożony folder', () => {
    const folder = 'C:\\ProgramData\\RegulatedSpace.obcy-1a2b3c4d'
    expect(removedWords({ activeChanges: 0, left: [] })).toBe('Pomocnik został usunięty.')
    expect(removedWords({ activeChanges: 1, left: [] })).toMatch(/^Pomocnik został usunięty\. Zostaje w mocy 1\szmiana z „Co zamula”\.$/)
    expect(removedWords({ activeChanges: null, left: [folder] })).toBe(
      `Pomocnik został usunięty. Część zmian z „Co zamula” mogła zostać w mocy, ale ich zapisu nie da się odczytać. Na dysku zostaje odłożony folder: ${folder}.`
    )
  })
})
