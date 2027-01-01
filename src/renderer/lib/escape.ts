// adapted from RD src/renderer/lib/escape.ts @ 36452d6
/**
 * One order of Esc: it closes the innermost open thing – a menu, then a dialog. Every layer registers here and one
 * listener of the window calls the newest. Also the stack of open dialogs, so the pages' shortcuts can wait.
 */
import { useEffect, useRef } from 'react'

type Layer = { id: number; close: () => void }
const layers: Layer[] = []
let nextId = 1

export function onEscapeLayer(close: () => void): () => void {
  const layer = { id: nextId++, close }
  layers.push(layer)
  return () => {
    const i = layers.findIndex((l) => l.id === layer.id)
    if (i >= 0) layers.splice(i, 1)
  }
}

/** True = something closed. */
export function handleEscape(): boolean {
  const top = layers.pop()
  if (!top) return false
  top.close()
  return true
}

export function installEscape(): () => void {
  const listener = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return
    if (handleEscape()) e.preventDefault()
  }
  window.addEventListener('keydown', listener)
  return () => window.removeEventListener('keydown', listener)
}

const modals: { id: number; layer: number; box: HTMLElement | null }[] = []
let nextModal = 1
const FIRST_LAYER = 50

/** `layer`: its z-index. The one that opened last has the keys, so it also lies over the others, wherever it stands in the page. The messages (Toasts) lie at 60. */
export function onModal(box: HTMLElement | null = null): { id: number; layer: number; off: () => void } {
  const mine = { id: nextModal++, layer: Math.max(FIRST_LAYER - 1, ...modals.map((m) => m.layer)) + 1, box }
  modals.push(mine)
  return {
    ...mine,
    off: () => {
      const i = modals.indexOf(mine)
      if (i >= 0) modals.splice(i, 1)
    }
  }
}

export const modalOpen = (): boolean => modals.length > 0
export const topModal = (): number | null => modals.at(-1)?.id ?? null
export const topModalBox = (): HTMLElement | null => modals.at(-1)?.box ?? null

/**
 * Tab inside a dialog: from its last element to its first, Shift+Tab from its first (or the box) to its last; null – the
 * browser's own step. `index` −1: the focus is on the box itself or outside.
 */
export function tabTarget(count: number, index: number, shift: boolean): number | null {
  if (count === 0) return -1
  if (shift && index <= 0) return count - 1
  if (!shift && (index === count - 1 || index < 0)) return 0
  return null
}

/** A layer while `open`: Esc closes it. */
export function useEscapeLayer(open: boolean, close: () => void): void {
  const ref = useRef(close)
  ref.current = close
  useEffect(() => {
    if (!open) return
    return onEscapeLayer(() => ref.current())
  }, [open])
}

export const isEditable = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'button'].includes(target.type)))
