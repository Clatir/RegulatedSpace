// @vitest-environment jsdom
/** Windows that open by themselves over another one: what has the keys is what is seen. */
import { act, createElement as h, Fragment, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ContextMenu } from '../../src/renderer/components/ContextMenu'
import { Dialog } from '../../src/renderer/components/Dialog'
import { installEscape } from '../../src/renderer/lib/escape'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let off: () => void
/** The windows stand in the tree in one order, whatever order they open in, as beside the pages. */
const show: Record<string, (on: boolean) => void> = {}
function Window({ name }: { name: string }) {
  const [on, set] = useState(false)
  show[name] = set
  return on ? h(Dialog, { title: name, onClose: () => set(false), unasked: true, 'data-testid': name, children: h('button', null, name) }) : null
}
beforeEach(async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  root = createRoot(document.body.appendChild(document.createElement('div')))
  off = installEscape()
  await act(async () => root.render(h(Fragment, null, h(Window, { name: 'pierwsze' }), h(Window, { name: 'drugie' }), h(Window, { name: 'trzecie' }))))
})
afterEach(() => {
  act(() => root.unmount())
  off()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})
const open = (name: string): Promise<void> => act(async () => show[name]!(true))
const escape = (): Promise<void> => act(async () => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
const layer = (e: Element): number => Number((e as HTMLElement).style.zIndex)
/** The window over all the others, as the browser paints them: the higher layer, and of one layer the later in the page. */
const seen = (): string | undefined => {
  const all = [...document.querySelectorAll('[role="dialog"]')]
  return all.reduce<Element | undefined>((top, e) => (!top || layer(e.parentElement!) >= layer(top.parentElement!) ? e : top), undefined)?.getAttribute('data-testid') ?? undefined
}
const focused = (): string | null | undefined => document.activeElement?.closest('[role="dialog"]')?.getAttribute('data-testid')

it('the newest window is on top, has the keys and is the one Esc closes', async () => {
  await open('drugie')
  await open('pierwsze')
  expect(seen()).toBe('pierwsze')
  expect(focused()).toBe('pierwsze')
  // One that opens after another has closed is over those that are still there.
  await open('trzecie')
  await act(async () => show.pierwsze!(false))
  await open('pierwsze')
  expect([seen(), focused()]).toEqual(['pierwsze', 'pierwsze'])
  for (const next of ['trzecie', 'drugie', undefined]) {
    await escape()
    expect(seen()).toBe(next)
  }
})

it('a menu opened from a window lies over it, and the short messages over everything', async () => {
  await open('drugie')
  await open('pierwsze')
  await act(async () => root.render(h(Fragment, null, h(Window, { name: 'pierwsze' }), h(Window, { name: 'drugie' }), h(ContextMenu, { at: { x: 1, y: 1 }, label: 'Menu', items: [{ label: 'Otwórz', onPick: () => undefined }], onClose: () => undefined } as never))))
  const menu = document.querySelector('[data-testid="context-menu"]')!
  const over = Math.max(...[...document.querySelectorAll('[role="dialog"]')].map((e) => layer(e.parentElement!)))
  expect(layer(menu)).toBeGreaterThan(over)
  expect(layer(menu)).toBeLessThan(60)
})
