/** What the machines with Windows run (scripts/windows-tests.mjs): everything, unless a working branch asks for a few tests. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const { options, wanted } = (await import(new URL('../../scripts/windows-tests.mjs', import.meta.url).href)) as {
  wanted: (message: string) => string | null
  options: (path: string, o: { part?: string; grep?: string | null }) => string[]
}

describe('the short run of a working branch', () => {
  it('without its line runs everything', () => {
    expect(wanted('Poprawka\n\nOpis: Testy-Windows: w środku zdania\n')).toBeNull()
    expect(wanted('Poprawka\n\nTesty-Windows:   \n')).toBeNull()
  })
  it('takes the words literally, one line or several', () => {
    const p = wanted('Poprawka\n\nTesty-Windows: prawa dołożone („Kontynuuj”)\nTesty-Windows: usługa (1.5) \n')!
    expect(new RegExp(p).test('system-zmiany › prawa dołożone („Kontynuuj”) do folderu')).toBe(true)
    expect(new RegExp(p).test('usługa (1.5) x')).toBe(true)
    expect(new RegExp(p).test('usługa 1x5')).toBe(false)
  })
  it('a part keeps the whole area between the machines; a short run is not cut', () => {
    expect(options('tests/windows/quarantine', { part: '2/2' })).toContain('--shard=2/2')
    expect(options('tests/windows/quarantine', { part: '1/2', grep: 'x' })).toEqual(['test', '-c', 'playwright.windows.config.ts', 'tests/windows/quarantine', '--grep', 'x'])
  })
})

it('only the light run may be short: a pull request and main never', () => {
  const file = (name: string): string => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8')
  expect(file('ci.yml')).not.toContain('krotki')
  expect(file('windows-robocze.yml')).toContain('krotki: true')
  expect(file('obszary-windows.yml')).toMatch(/krotki:[\s\S]*?default: false/)
  expect(file('obszary-windows.yml')).not.toMatch(/shell: bash\n\s+run: node scripts\/windows-tests/)
  const parts = [...file('obszary-windows.yml').matchAll(/obszar: quarantine, .*czesc: (\d)\/(\d)/g)].map((m) => `${m[1]}/${m[2]}`)
  expect(parts).toEqual(['1/2', '2/2'])
})
