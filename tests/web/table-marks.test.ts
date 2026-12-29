// @vitest-environment jsdom
/** Several rows of a table chosen at once, with the mouse and with the keyboard, as Windows does it. */
import { act, createElement as h, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { tracks, VirtualTable, type VirtualTableProps } from '../../src/renderer/components/VirtualTable'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let host: HTMLElement
let marked: number[] = []

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  marked = []
})
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})

/** The owner of the marks as a page is: a toggle on no marks takes the chosen row along. */
function Table() {
  const [selected, setSelected] = useState(0)
  const [marks, setMarks] = useState<number[]>([])
  marked = marks
  const props: VirtualTableProps<number> = {
    label: 'Liczby',
    columns: [{ id: 'box', header: '', width: '40px', cell: (n) => h('input', { type: 'checkbox', checked: marks.includes(n), readOnly: true }) }, { id: 'n', header: 'N', width: '1fr', cell: (n) => String(n) }],
    total: 20,
    rowAt: (i) => i,
    selected,
    onSelect: setSelected,
    marks: {
      any: marks.length > 0,
      has: (i) => marks.includes(i),
      toggle: (i) =>
        setMarks((now) => {
          if (!now.length) return i === selected ? [i] : [selected, i]
          return now.includes(i) ? now.filter((x) => x !== i) : [...now, i]
        }),
      range: (a, b) => setMarks(Array.from({ length: Math.abs(b - a) + 1 }, (_, k) => Math.min(a, b) + k)),
      clear: () => setMarks([])
    }
  }
  return h(VirtualTable<number>, props)
}

const grid = () => host.querySelector<HTMLElement>('[role="grid"]')!
const rows = () => Array.from(host.querySelectorAll<HTMLElement>('[data-testid="table-row"]'))
const click = (i: number, init: MouseEventInit = {}) => act(() => void rows()[i]!.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init })))
const key = (name: string, init: KeyboardEventInit = {}) => act(() => void grid().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })))
const selectedRows = () => rows().flatMap((r, i) => (r.getAttribute('aria-selected') === 'true' ? [i] : []))
const sorted = () => [...marked].sort((a, b) => a - b)

describe('several rows at once', () => {
  beforeEach(() => act(() => root.render(h(Table))))

  it('says so to a screen reader', () => expect(grid().getAttribute('aria-multiselectable')).toBe('true'))

  it('adds and drops with Ctrl and the mouse, the chosen row included', () => {
    click(1)
    click(3, { ctrlKey: true })
    click(5, { ctrlKey: true })
    expect(sorted()).toEqual([1, 3, 5])
    expect(selectedRows()).toEqual([1, 3, 5])
    click(3, { ctrlKey: true })
    expect(sorted()).toEqual([1, 5])
    click(2)
    expect(marked).toEqual([])
    expect(selectedRows()).toEqual([2])
  })

  it('takes a range with Shift', () => {
    click(2)
    click(5, { shiftKey: true })
    expect(sorted()).toEqual([2, 3, 4, 5])
    click(0, { shiftKey: true })
    expect(sorted()).toEqual([0, 1, 2])
  })

  it('a click on the box of a row is where a range starts', () => {
    const box = (i: number, init: MouseEventInit = {}) => act(() => void rows()[i]!.querySelector('input')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init })))
    click(5)
    box(5)
    expect(sorted()).toEqual([5])
    click(7, { shiftKey: true })
    expect(sorted()).toEqual([5, 6, 7])
    box(9)
    box(11, { shiftKey: true })
    expect(sorted()).toEqual([9, 10, 11])
  })

  it('works from the keyboard', () => {
    click(1)
    key('ArrowDown', { shiftKey: true })
    key('ArrowDown', { shiftKey: true })
    expect(sorted()).toEqual([1, 2, 3])
    key('ArrowDown', { ctrlKey: true })
    key('ArrowDown', { ctrlKey: true })
    expect(sorted()).toEqual([1, 2, 3])
    key(' ', { ctrlKey: true })
    expect(sorted()).toEqual([1, 2, 3, 5])
    key('ArrowDown')
    expect(marked).toEqual([])
    key(' ')
    expect(marked).toEqual([6])
  })
})

describe('a window too narrow for every column', () => {
  it('leaves the name its place and scrolls sideways instead', () => {
    expect(tracks(['40px', 'minmax(0,1fr)', '124px', 'minmax(0,244px)'])).toEqual({ template: '40px minmax(140px,1fr) 124px minmax(0,244px)', least: 414 })
    expect(tracks(['minmax(0,1fr)', 'minmax(0,60px)']).least).toBe(200)
  })
})
