import { describe, expect, it } from 'vitest'
import changelog from '../../CHANGELOG.md?raw'
import { version } from '../../package.json'
import { newer, newsOf, newsSince } from '../../src/renderer/features/news/changelog'

const text = '# Zmiany\n\n## 0.10.0\n\nWstęp\nw dwóch wierszach.\n\n- Pierwsza rzecz, która\n  ma dalszy ciąg.\n- Druga.\n\n## 0.2.0\n\n- Starsza.\n'

describe('„Co nowego”', () => {
  it('czyta wersje z dziennika zmian', () => {
    expect(newsOf(text)).toEqual([
      { version: '0.10.0', intro: 'Wstęp w dwóch wierszach.', points: ['Pierwsza rzecz, która ma dalszy ciąg.', 'Druga.'] },
      { version: '0.2.0', intro: '', points: ['Starsza.'] }
    ])
  })
  it('po aktualizacji pokazuje wszystkie ominięte wersje, a z ustawień tylko tę', () => {
    const all = newsOf(text)
    expect(newsSince(all, '0.10.0', '0.1.0').map((n) => n.version)).toEqual(['0.10.0', '0.2.0'])
    expect(newsSince(all, '0.10.0', '0.2.0').map((n) => n.version)).toEqual(['0.10.0'])
    expect(newsSince(all, '0.10.0', null).map((n) => n.version)).toEqual(['0.10.0'])
    expect(newer('0.10.0', '0.9.9')).toBe(true)
    expect(newer('0.2.0', '0.2.0')).toBe(false)
  })
  it('ta wersja programu ma swój opis', () => {
    expect(newsSince(newsOf(changelog), version, null)[0]?.points.length).toBeGreaterThan(0)
  })
})
