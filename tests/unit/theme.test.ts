// adapted from RD tests/unit/theme.test.ts @ 36452d6
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrast, cssVarOf, THEME_TOKENS, type ThemeTokens } from '@shared/theme'

const css = readFileSync(new URL('../../src/renderer/styles/index.css', import.meta.url), 'utf8')

/** The custom properties of the block that begins with `head` (to its first closing brace). */
function block(head: string): Map<string, string> {
  const at = css.indexOf(head)
  expect(at, head).toBeGreaterThanOrEqual(0)
  const body = css.slice(at + head.length, css.indexOf('}', at))
  return new Map([...body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
}

const t = THEME_TOKENS

describe('wygląd 6a, tylko ciemny', () => {
  it('styl niesie dokładnie te same kolory co tokeny', () => {
    const vars = block('@theme static {')
    const colors = [...vars].filter(([name]) => name.startsWith('--color-'))
    expect(colors.length).toBe(Object.keys(t).length)
    for (const key of Object.keys(t) as (keyof ThemeTokens)[]) expect(vars.get(cssVarOf(key))?.toUpperCase(), key).toBe(t[key].toUpperCase())
  })

  it('nie ma jasnego motywu ani kolorów wpisanych poza tokenami', () => {
    expect(css).not.toContain('data-theme')
    expect(css).toContain('color-scheme: dark')
    const outside = css.slice(css.indexOf('}', css.indexOf('@theme static {')))
    expect(outside.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(/g) ?? []).toEqual([])
  })

  it('każdy tekst ma na każdym tle kontrast co najmniej 4,5 : 1', () => {
    const surfaces = [t.bg, t.panel, t.raised, t.hover, t.side, t.selected, t.accentSoft]
    const texts = [t.fg, t.fgStrong, t.muted, t.dim, t.accent, t.warn, t.danger]
    const bad = texts.flatMap((text) => surfaces.map((bg) => ({ text, bg, ratio: contrast(text, bg) }))).filter((p) => p.ratio < 4.5)
    expect(bad).toEqual([])
    expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5)
  })

  it('wyłączony przycisk jest czytelny: kolor tekstu, nie przezroczystość', () => {
    expect(css).not.toMatch(/:disabled[^}]*opacity/)
    for (const rule of css.match(/\.btn(-accent)?:disabled \{[^}]*\}/g) ?? []) expect(rule).toContain('color: var(--color-muted)')
  })

  it('każdy kolor rodzaju przyjmuje ciemny napis i odcina się od tła', () => {
    const kinds = (Object.keys(t) as (keyof ThemeTokens)[]).filter((k) => k.startsWith('kind'))
    expect(kinds.length).toBe(11)
    expect(new Set(kinds.map((k) => t[k])).size).toBe(kinds.length)
    for (const k of kinds) {
      expect(contrast(t.onAccent, t[k]), k).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t[k], t.bg), k).toBeGreaterThanOrEqual(3)
    }
  })

  it('kontrast liczony jak w WCAG: czerń i biel to 21 : 1', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
    expect(contrast('#FFFFFF', '#FFFFFF')).toBe(1)
  })

  it('główny proces i styl mają to samo tło okna', () => {
    expect(block('@theme static {').get('--color-bg')?.toUpperCase()).toBe(t.bg)
  })
})
