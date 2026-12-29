/** What „Diagnoza” says about Windows' own settings (D54): only what was read, and two devices of one name told apart. */
import { describe, expect, it } from 'vitest'
import { hibernationLoss, namedDevices, noModeWords, otherModeWords, planEffect } from '../../src/renderer/features/slow/words'
import { BALANCED_PLAN } from '../../src/shared/system'

describe('words', () => {
  const plain = (s: string): string => s.replace(/\u00a0/g, ' ')

  it('the question about hibernation says only what is known', () => {
    const h = { on: true, possible: true, fileBytes: 6.4 * 1024 ** 3, fastStart: true, file: 'pelny' as const }
    expect(plain(hibernationLoss(h))).toMatch(/zwolni się 6,4 GB\. Zniknie też szybkie uruchamianie:/)
    expect(hibernationLoss({ ...h, fileBytes: null })).toContain('ile zajmuje, nie wiadomo')
    expect(hibernationLoss({ ...h, fastStart: null })).toContain('szybkie uruchamianie, jeśli jest włączone:')
    expect(hibernationLoss({ ...h, fastStart: false })).toContain('jest już wyłączone')
    expect(hibernationLoss(h)).toContain('Komputera nie da się też wtedy hibernować')
    // The small file is only for the fast startup: the computer cannot be hibernated as it is.
    expect(hibernationLoss({ ...h, file: 'maly' })).toMatch(/Samej hibernacji i tak nie ma/)
    expect(hibernationLoss({ ...h, file: 'maly' })).not.toContain('nie da się też wtedy')
    expect(hibernationLoss({ ...h, file: null })).toContain('Jeśli komputer da się teraz hibernować')
  })

  it('devices of one name are told apart, and one of its own name is left alone', () => {
    const d = (id: string, name: string, model: string | null = null) => ({ id, name, model, armed: true })
    expect(namedDevices([d('1', 'Mysz', 'Mysz A'), d('2', 'Mysz', 'Mysz B'), d('3', 'Klawiatura'), d('4', 'Klawiatura'), d('5', 'Karta', 'Karta')]).map((x) => [x.label, x.twin])).toEqual([
      ['Mysz (Mysz A)', false],
      ['Mysz (Mysz B)', false],
      ['Klawiatura, 1 z 2', true],
      ['Klawiatura, 2 z 2', true],
      ['Karta', false]
    ])
  })

  it('why there is no mode, and which of the two is changed', () => {
    const plan = (id: string, name: string, active: boolean) => ({ id, name, active })
    expect(noModeWords({ plans: [plan(BALANCED_PLAN, 'Zrównoważony', false), plan('x', 'Szybki', true)] })).toContain('tylko z planem „Zrównoważony”. Najpierw włącz')
    expect(noModeWords({ plans: [plan('x', 'Szybki', true)] })).toBe('Tryb zasilania nie działa z planem „Szybki”.')
    expect(noModeWords({ plans: [plan(BALANCED_PLAN, 'Zrównoważony', true)] })).toContain('Ten Windows nie ma trybu')
    expect(noModeWords({ plans: null })).toContain('Ten Windows nie ma trybu')
    expect(otherModeWords({ now: 'wydajny', choices: [], source: null, other: null })).toBeNull()
    expect(otherModeWords({ now: 'wydajny', choices: [], source: 'prad', other: null })).toBe('Komputer działa teraz z prądu, więc zmienisz tryb dla prądu.')
    expect(planEffect('nieznany')).toContain('To plan producenta')
  })
})
