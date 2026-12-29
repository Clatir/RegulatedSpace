/** What the machines with Windows run (scripts/windows-tests.mjs): everything, unless a working branch asks for a few tests. */
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const { needed, options, wanted } = (await import(new URL('../../scripts/windows-tests.mjs', import.meta.url).href)) as {
  wanted: (message: string) => string | null
  needed: (sources: string[], o: { part?: string; grep: string | null }) => boolean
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
  it('gives up the machines without the named tests, and none in a full run', () => {
    const files = ["test('usługa zabita (x)', () => {})", "test('inne', () => {})"]
    expect(needed(files, { grep: null, part: '2/2' })).toBe(true)
    expect(needed(files, { grep: wanted('a\n\nTesty-Windows: usługa zabita (x)'), part: '1/2' })).toBe(true)
    expect(needed(files, { grep: wanted('a\n\nTesty-Windows: usługa zabita (x)'), part: '2/2' })).toBe(false)
    expect(needed(files, { grep: wanted('a\n\nTesty-Windows: czegoś takiego nie ma') })).toBe(false)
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
  // An area cut in parts has all of them, each with a report of its own: a missing one would pass as green.
  const areas = new Map<string, { part: number; of: number; report: string }[]>()
  for (const m of file('obszary-windows.yml').matchAll(/obszar: ([\w-]+), .*czesc: (\d)\/(\d), wynik: ([\w-]+)/g)) areas.set(m[1]!, [...(areas.get(m[1]!) ?? []), { part: +m[2]!, of: +m[3]!, report: m[4]! }])
  expect([...areas.keys()]).toContain('quarantine')
  for (const [area, parts] of areas) {
    expect(parts.map((p) => p.part)).toEqual(parts.map((_, i) => i + 1))
    expect(parts.map((p) => p.of)).toEqual(parts.map(() => parts.length))
    expect(parts.map((p) => p.report)).toEqual(parts.map((p) => `${area}-${p.part}`))
  }
})

it('no file of tests is left without a machine', () => {
  const root = new URL('../../', import.meta.url)
  const areas = new Set([...readFileSync(new URL('.github/workflows/obszary-windows.yml', root), 'utf8').matchAll(/\{ obszar: ([\w-]+),/g)].map((m) => m[1]!))
  const files = readdirSync(new URL('tests/windows/', root)).filter((f) => f.endsWith('.spec.ts'))
  expect(files.map((f) => [f, [...areas].filter((a) => f.startsWith(a)).length])).toEqual(files.map((f) => [f, 1]))
})

it('a step written by others is named by its full commit, so nobody can put another one in its place', () => {
  const dir = new URL('../../.github/workflows/', import.meta.url)
  const uses = readdirSync(dir).flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/uses: (\S+)/g)].map((m) => `${f}: ${m[1]}`))
  expect(uses.length).toBeGreaterThan(20)
  expect(uses.filter((u) => !/: \.\/|@[0-9a-f]{40}$/.test(u))).toEqual([])
})
