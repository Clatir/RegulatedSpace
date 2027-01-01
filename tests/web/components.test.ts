// @vitest-environment jsdom
/** The shared parts of the window with the keyboard: dialog, menu, table, messages, the boundary of a page. */
import { act, createElement as h, useState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from '../../src/renderer/app/ErrorBoundary'
import { ContextMenu, type MenuEntry, type MenuItem } from '../../src/renderer/components/ContextMenu'
import { Dialog } from '../../src/renderer/components/Dialog'
import { Toasts } from '../../src/renderer/components/Toasts'
import { Segmented } from '../../src/renderer/components/ui'
import { VirtualTable, type VirtualTableProps } from '../../src/renderer/components/VirtualTable'
import { installEscape } from '../../src/renderer/lib/escape'
import { toast, toastUndo, undoLatest, useToasts } from '../../src/renderer/store/toasts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let host: HTMLElement
let uninstall: () => void

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  uninstall = installEscape()
})
afterEach(() => {
  act(() => root.unmount())
  uninstall()
  document.body.innerHTML = ''
  useToasts.setState({ toasts: [] })
  vi.useRealTimers()
})

const render = (node: ReactNode) => act(() => root.render(node))
const key = (name: string, init: KeyboardEventInit = {}) =>
  act(() => void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })))
const focused = () => document.activeElement?.textContent
const click = (el: Element | null) => act(() => void (el as HTMLElement).click())

describe('okno dialogowe', () => {
  it('starts on what the window names, never on a field that is off', () => {
    render(h(Dialog, { title: 'Dyski', onClose: () => undefined, children: [h('input', { key: 'a', disabled: true }), h('input', { key: 'b' })], actions: h('button', { 'data-autofocus': '' }, 'Skanuj') }))
    expect(focused()).toBe('Skanuj')
    render(h(Dialog, { key: 'inne', title: 'Dyski', onClose: () => undefined, children: [h('input', { key: 'a', disabled: true }), h('input', { key: 'b', id: 'drugie' })] }))
    expect(document.activeElement?.id).toBe('drugie')
  })

  function Page() {
    const [open, setOpen] = useState(false)
    return h(
      'div',
      null,
      h('button', { id: 'opener', onClick: () => setOpen(true) }, 'Otwórz'),
      open &&
        h(Dialog, {
          title: 'Pytanie',
          onClose: () => setOpen(false),
          actions: h('div', null, h('button', { 'data-autofocus': '' }, 'Anuluj'), h('button', null, 'Dalej')),
          children: h('p', null, 'Treść')
        })
    )
  }

  it('bierze fokus, trzyma Tab w środku, zamyka się Esc i oddaje fokus', () => {
    render(h(Page))
    const opener = document.getElementById('opener')!
    opener.focus()
    click(opener)
    expect(focused()).toBe('Anuluj')
    // From the last button Tab goes round to the first, Shift+Tab back.
    ;(document.querySelectorAll('[role="dialog"] button')[1] as HTMLElement).focus()
    key('Tab')
    expect(focused()).toBe('Anuluj')
    key('Tab', { shiftKey: true })
    expect(focused()).toBe('Dalej')
    key('Escape')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })
})

describe('menu kontekstowe', () => {
  const picks: string[] = []
  const items: MenuEntry[] = [
    { label: 'Pierwsza', onPick: () => picks.push('1') },
    { label: 'Wyłączona', disabled: 'Jeszcze nie teraz.', onPick: () => picks.push('2') },
    { kind: 'separator' },
    { label: 'Trzecia', onPick: () => picks.push('3') }
  ]
  function Page() {
    const [open, setOpen] = useState(false)
    return h(
      'div',
      null,
      h('button', { id: 'opener', onClick: () => setOpen(true) }, 'Menu'),
      open && h(ContextMenu, { label: 'Plik', at: { x: 5, y: 5 }, items, onClose: () => setOpen(false) })
    )
  }
  const open = () => {
    const opener = document.getElementById('opener')!
    opener.focus()
    click(opener)
    return opener
  }

  it('strzałki pomijają wyłączone, Enter wybiera, fokus wraca', () => {
    picks.length = 0
    render(h(Page))
    const opener = open()
    expect(focused()).toContain('Pierwsza')
    key('ArrowDown')
    expect(focused()).toContain('Trzecia')
    key('ArrowDown')
    expect(focused()).toContain('Pierwsza')
    key('End')
    key('Enter')
    expect(picks).toEqual(['3'])
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('the focus stays with what it was on, whatever comes, goes or is switched off while the menu is open', () => {
    picks.length = 0
    const item = (testId: string, o: Partial<MenuItem> = {}): MenuItem => ({ label: testId, testId, onPick: () => picks.push(testId), ...o })
    const show = (...now: MenuItem[]) => render(h(ContextMenu, { label: 'Gra', heading: true, at: { x: 5, y: 5 }, items: now, onClose: () => undefined }))
    show(item('zakoncz'), item('wylacz'), item('odinstaluj'))
    expect(document.querySelector('[data-testid="menu-heading"]')!.textContent).toBe('Gra')
    key('ArrowDown')
    show(item('wylacz'), item('odinstaluj'))
    expect(focused()).toBe('wylacz')
    show(item('odinstaluj'))
    key('Enter')
    expect(picks).toEqual([])
    show(item('zakoncz'), item('odinstaluj'))
    key('Home')
    show(item('zakoncz', { disabled: 'Już nie działa.' }), item('odinstaluj'))
    key('Enter')
    expect(picks).toEqual([])
    key('ArrowDown')
    key('Enter')
    expect(picks).toEqual(['odinstaluj'])
  })

  it('the wheel closes it, a list that moves by itself does not', () => {
    const close = vi.fn()
    render(h(ContextMenu, { label: 'Gra', at: { x: 5, y: 5 }, items: [{ label: 'A', onPick: () => undefined }], onClose: close }))
    act(() => void document.body.dispatchEvent(new Event('scroll')))
    expect(close).not.toHaveBeenCalled()
    act(() => void document.querySelector('[data-testid="context-menu"]')!.dispatchEvent(new Event('wheel', { bubbles: true })))
    expect(close).not.toHaveBeenCalled()
    act(() => void document.body.dispatchEvent(new Event('wheel', { bubbles: true })))
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('mówi, dlaczego pozycja jest wyłączona, i jej nie wybiera; Esc zamyka', () => {
    picks.length = 0
    render(h(Page))
    open()
    const off = document.querySelectorAll('[role="menuitem"]')[1]!
    expect(off.textContent).toContain('Jeszcze nie teraz.')
    click(off)
    expect(picks).toEqual([])
    key('Escape')
    expect(document.querySelector('[role="menu"]')).toBeNull()
  })
})

describe('tabela z wirtualizacją', () => {
  const chosen: number[] = []
  const opened: number[] = []
  const menus: number[] = []
  const ranges: Array<[number, number]> = []
  const onRange = (a: number, b: number) => void ranges.push([a, b])
  function Table({ total }: { total: number }) {
    const [sel, setSel] = useState(-1)
    const props: VirtualTableProps<number> = {
      label: 'Pliki',
      total,
      rowAt: (i) => (i < 1000 ? i : undefined),
      onRange,
      selected: sel,
      onSelect: (i) => {
        chosen.push(i)
        setSel(i)
      },
      onActivate: (i) => void opened.push(i),
      onMenu: (i) => void menus.push(i),
      columns: [{ id: 'n', header: 'Numer', width: '1fr', cell: (row) => `wiersz ${row}` }]
    }
    return h(VirtualTable<number>, props)
  }
  const grid = () => document.querySelector('[role="grid"]') as HTMLElement
  const selected = () => document.querySelector('[aria-selected="true"]')?.textContent

  it('rysuje tylko widoczne wiersze i mówi, których potrzebuje', () => {
    ranges.length = 0
    render(h(Table, { total: 500_000 }))
    expect(document.querySelectorAll('[data-testid="table-row"]').length).toBeLessThan(40)
    expect(ranges[0]![0]).toBe(0)
    expect(grid().getAttribute('aria-rowcount')).toBe('500001')
  })

  it('strzałki, Page Down, End i Home przesuwają wybór; Enter otwiera, Shift+F10 daje menu', () => {
    chosen.length = opened.length = menus.length = 0
    render(h(Table, { total: 500_000 }))
    act(() => grid().focus())
    key('ArrowDown')
    key('ArrowDown')
    expect(selected()).toBe('wiersz 1')
    key('ArrowUp')
    key('ArrowUp')
    expect(selected()).toBe('wiersz 0')
    key('PageDown')
    expect(chosen.at(-1)).toBeGreaterThan(10)
    key('Enter')
    expect(opened).toEqual([chosen.at(-1)])
    key('F10', { shiftKey: true })
    expect(menus).toEqual([chosen.at(-1)])
    key('End')
    expect(chosen.at(-1)).toBe(499_999)
    // A row not here yet is drawn as on its way.
    expect(selected()).toBe('…')
    key('Home')
    expect(selected()).toBe('wiersz 0')
  })

  it('pusta tabela nie wybiera nic', () => {
    chosen.length = 0
    render(h(Table, { total: 0 }))
    act(() => grid().focus())
    key('ArrowDown')
    key('End')
    expect(chosen).toEqual([])
  })
})

describe('wybór z kilku', () => {
  it('strzałki zmieniają wybór i omijają wyłączone', () => {
    function Page() {
      const [v, setV] = useState('a')
      return h(Segmented<string>, { 'aria-label': 'Widok', value: v, onChange: setV, options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B', disabled: true }, { value: 'c', label: 'C' }] })
    }
    render(h(Page))
    act(() => (document.querySelector('[role="radio"]') as HTMLElement).focus())
    key('ArrowRight')
    expect(document.querySelector('[aria-checked="true"]')!.textContent).toBe('C')
    expect(focused()).toBe('C')
    key('ArrowRight')
    expect(focused()).toBe('A')
  })
})

describe('komunikaty z „Cofnij”', () => {
  it('„Cofnij” działa raz i komunikat znika; Ctrl+Z bierze najnowszy', async () => {
    const done: string[] = []
    render(h(Toasts))
    act(() => void toastUndo('Usunięto pierwsze', () => void done.push('1')))
    act(() => void toastUndo('Usunięto drugie', () => void done.push('2')))
    act(() => void toast('Zwykły komunikat'))
    await act(async () => void expect(undoLatest()).toBe(true))
    expect(done).toEqual(['2'])
    await act(async () => click(document.querySelector('[data-testid="toast-action"]')))
    expect(done).toEqual(['2', '1'])
    expect(undoLatest()).toBe(false)
    expect(document.querySelectorAll('[data-testid="toast"]').length).toBe(1)
  })

  it('zwykły komunikat znika sam, błąd czeka na zamknięcie; nieudane „Cofnij” mówi błąd', async () => {
    vi.useFakeTimers()
    render(h(Toasts))
    act(() => void toast('Zapisano'))
    act(() => void toastUndo('Usunięto', () => Promise.reject(new Error('Nie udało się zapisać.'))))
    await act(async () => click(document.querySelector('[data-testid="toast-action"]')))
    act(() => vi.advanceTimersByTime(60_000))
    const left = document.querySelectorAll('[data-testid="toast"]')
    expect(left.length).toBe(1)
    expect(left[0]!.getAttribute('role')).toBe('alert')
    expect(left[0]!.textContent).toContain('Nie udało się zapisać.')
  })
})

describe('granica błędu strony', () => {
  it('pokazuje zdanie zamiast pustego okna i pozwala spróbować ponownie', () => {
    let broken = true
    const Page = () => {
      if (broken) throw new Error('coś się zepsuło')
      return h('p', null, 'Strona działa')
    }
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(h(ErrorBoundary, { children: h(Page) }))
    expect(host.textContent).toContain('Ten widok napotkał błąd')
    expect(host.textContent).toContain('coś się zepsuło')
    broken = false
    click(host.querySelector('button'))
    expect(host.textContent).toBe('Strona działa')
    quiet.mockRestore()
  })
})

describe('fokus po oknie, którego przycisk zniknął', () => {
  let drop: (what: 'button' | 'table') => void
  let ask: () => void
  let answer: () => void
  function Page() {
    const [gone, setGone] = useState<string[]>([])
    const [open, setOpen] = useState(false)
    drop = (what) => setGone((g) => [...g, what])
    ask = () => setOpen(true)
    answer = () => setOpen(false)
    return h(
      'main',
      { tabIndex: -1 },
      !gone.includes('table') && h('div', { role: 'grid', tabIndex: 0 }, 'tabela'),
      !gone.includes('button') && h('button', { id: 'opener' }, 'Usuń…'),
      open && h(Dialog, { title: 'Pytanie', onClose: () => setOpen(false), actions: h('button', { 'data-autofocus': '' }, 'Anuluj'), children: h('p', null, 'Treść') })
    )
  }
  const openFrom = () => {
    render(h(Page))
    act(() => document.getElementById('opener')!.focus())
    act(() => ask())
  }
  const grid = () => document.querySelector('[role="grid"]')

  it('zniknął, zanim okno się zamknęło: fokus idzie na tabelę strony, a bez niej na stronę', () => {
    openFrom()
    act(() => drop('button'))
    act(() => answer())
    expect(document.activeElement).toBe(grid())
    act(() => root.unmount())
    root = createRoot(host)
    openFrom()
    act(() => {
      drop('button')
      drop('table')
    })
    act(() => answer())
    expect(document.activeElement).toBe(document.querySelector('main'))
  })

  it('zniknął dopiero po zamknięciu, gdy lista przyszła na nowo', async () => {
    openFrom()
    act(() => answer())
    expect(focused()).toBe('Usuń…')
    await act(async () => drop('button'))
    expect(document.activeElement).toBe(grid())
  })
})
