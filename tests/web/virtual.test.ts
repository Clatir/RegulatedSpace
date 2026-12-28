import { describe, expect, it } from 'vitest'
import { MAX_SCROLL_PX, scrollToShow, spacerHeight, virtualRows } from '../../src/renderer/lib/virtual'

const ROW = 32
const VIEW = 640

/** The rows seen whole or in part at a scroll position, from the places they are drawn at. */
function onView(scrollTop: number, total: number): number[] {
  const v = virtualRows(scrollTop, VIEW, ROW, total)
  const seen: number[] = []
  for (let i = v.first; i < v.last; i++) {
    const top = v.top + (i - v.first) * ROW
    if (top + ROW > scrollTop && top < scrollTop + VIEW) seen.push(i)
  }
  return seen
}

const whole = (index: number, scrollTop: number, total: number): boolean => {
  const v = virtualRows(scrollTop, VIEW, ROW, total)
  if (index < v.first || index >= v.last) return false
  const top = v.top + (index - v.first) * ROW - scrollTop
  return top >= -0.001 && top + ROW <= VIEW + 0.001
}

describe('wiersze na widoku', () => {
  it('pusta lista nie rysuje nic', () => {
    expect(virtualRows(0, VIEW, ROW, 0)).toEqual({ first: 0, last: 0, top: 0 })
    expect(spacerHeight(ROW, 0)).toBe(0)
  })

  it('rysuje tylko okolicę widoku', () => {
    const v = virtualRows(32_000, VIEW, ROW, 100_000)
    expect(v.first).toBe(992)
    expect(v.last).toBe(1028)
    expect(v.top).toBe(992 * ROW)
    expect(spacerHeight(ROW, 100_000)).toBe(3_200_000)
  })

  it('krótka lista jest rysowana cała', () => {
    expect(virtualRows(0, VIEW, ROW, 3)).toEqual({ first: 0, last: 3, top: 0 })
  })

  it('przy setkach tysięcy i milionach wierszy wysokość ma granicę, a początek i koniec są osiągalne', () => {
    for (const total of [500_000, 5_000_000]) {
      expect(spacerHeight(ROW, total)).toBe(MAX_SCROLL_PX)
      expect(onView(0, total)[0]).toBe(0)
      expect(onView(MAX_SCROLL_PX - VIEW, total).at(-1)).toBe(total - 1)
    }
  })

  it.each([200, 100_000, 500_000])('przewinięcie do wiersza pokazuje go w całości (%d wierszy)', (total) => {
    let scroll = 0
    for (const index of [0, 19, 20, 57, total - 1, total - 2, total - 20, total - 21, total >> 1, 1, 0]) {
      scroll = scrollToShow(index, scroll, VIEW, ROW, total)
      expect(Number.isInteger(scroll), `wiersz ${index}`).toBe(true)
      expect(whole(index, scroll, total), `wiersz ${index} przy ${scroll}`).toBe(true)
    }
  })

  it('widoczny wiersz nie rusza przewinięcia', () => {
    expect(scrollToShow(25, 640, VIEW, ROW, 1000)).toBe(640)
  })
})
