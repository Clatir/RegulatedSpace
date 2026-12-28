/** Searching, ordering and what a page keeps over a restart. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { create } from 'zustand'
import { matches, nextOrder, ordered, type By } from '../../src/renderer/lib/lists'
import { isOrder, oneOf, remember } from '../../src/renderer/lib/remember'

describe('matches', () => {
  it('finds every word anywhere, without Polish marks and letter case', () => {
    expect(matches('Łódź – klient gier C:\\Gry\\lodz.exe', 'lodz KLIENT')).toBe(true)
    expect(matches('Łódź – klient gier', 'łódź')).toBe(true)
    expect(matches('Łódź – klient gier', 'klient poczty')).toBe(false)
    expect(matches('cokolwiek', '   ')).toBe(true)
  })
})

describe('ordered', () => {
  interface Row {
    n: string
    v: number | null
  }
  const by: Record<string, By<Row>> = { name: { by: (r) => r.n }, v: { by: (r) => r.v, desc: true } }
  const rows: Row[] = [
    { n: 'żaba', v: null },
    { n: 'plik 10', v: 3 },
    { n: 'plik 2', v: 3 },
    { n: 'ósemka', v: 9 }
  ]
  const names = (key: string, desc: boolean) => ordered(rows, { key, desc }, by).map((r) => r.n)

  it('puts what is not known last both ways, and equal rows by name', () => {
    expect(names('v', true)).toEqual(['ósemka', 'plik 2', 'plik 10', 'żaba'])
    expect(names('v', false)).toEqual(['plik 2', 'plik 10', 'ósemka', 'żaba'])
  })
  it('orders names as Polish does', () => {
    expect(names('name', false)).toEqual(['ósemka', 'plik 2', 'plik 10', 'żaba'])
    expect(names('name', true)).toEqual(['żaba', 'plik 10', 'plik 2', 'ósemka'])
  })
  it('a column first shows its natural end, a second click turns it round', () => {
    expect(nextOrder({ key: 'name', desc: false }, 'v', by)).toEqual({ key: 'v', desc: true })
    expect(nextOrder({ key: 'v', desc: true }, 'v', by)).toEqual({ key: 'v', desc: false })
  })
})

describe('remember', () => {
  const kept = new Map<string, string>()
  beforeEach(() => vi.stubGlobal('window', { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } }))
  afterEach(() => (vi.unstubAllGlobals(), kept.clear()))
  const page = () => {
    const store = create<{ view: string; order: { key: string; desc: boolean }; path: string }>(() => ({ view: 'a', order: { key: 'size', desc: true }, path: 'x' }))
    remember(store, 'p', { view: oneOf('a', 'b'), order: isOrder('size', 'name') })
    return store
  }

  it('brings back the set-up of the page and nothing else', () => {
    page().setState({ view: 'b', order: { key: 'name', desc: false }, path: 'C:\\Users\\Test' })
    expect(page().getState()).toEqual({ view: 'b', order: { key: 'name', desc: false }, path: 'x' })
    expect([...kept.values()].join()).not.toContain('Test')
  })
  it('drops what this version does not know, field by field', () => {
    kept.set('rs.p', '{"view":"mapa 3D","order":{"key":"name","desc":true}}')
    expect(page().getState()).toMatchObject({ view: 'a', order: { key: 'name', desc: true } })
    kept.set('rs.p', '{')
    expect(page().getState()).toMatchObject({ view: 'a', order: { key: 'size', desc: true } })
  })
  it('works without a storage', () => {
    vi.stubGlobal('window', {})
    const s = page()
    s.setState({ view: 'b' })
    expect(s.getState().view).toBe('b')
  })
})
