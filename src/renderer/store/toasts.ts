// adapted from RD src/renderer/store/ui.ts @ 36452d6
/**
 * The messages in the corner. A reversible action is done at once and offers „Cofnij” here. Neither an error nor a
 * „Cofnij” is ever pushed out by another message.
 */
import { create } from 'zustand'
import { errorText } from '../lib/errors'

export type ToastKind = 'info' | 'error'

export interface Toast {
  id: number
  kind: ToastKind
  text: string
  action?: { label: string; run: () => void | Promise<unknown> }
  /** Until it is closed: the end of something that took so long that nobody may be looking. */
  stays?: boolean
}

export const UNDO_LABEL = 'Cofnij'
/** Of the messages that only inform. */
const MOST = 4

export const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }))
let nextId = 1

export function toast(text: string, options: { kind?: ToastKind; action?: Toast['action']; stays?: boolean } = {}): number {
  const id = nextId++
  const next: Toast = { id, text, kind: options.kind ?? 'info', action: options.action, ...(options.stays && { stays: true }) }
  useToasts.setState((s) => {
    // The same thing said again takes the place of the first; its time starts anew. Two „Cofnij” are two things to take back.
    const others = s.toasts.filter((t) => t.kind !== next.kind || t.text !== text || t.action || next.action)
    const plain = [...others, next].filter((t) => t.kind === 'info' && !t.action)
    const crowded = new Set(plain.slice(0, -MOST))
    return { toasts: [...others.filter((t) => !crowded.has(t)), next] }
  })
  return id
}

export const toastError = (error: unknown): number => toast(errorText(error), { kind: 'error' })

export const toastUndo = (text: string, undo: () => void | Promise<unknown>): number => toast(text, { action: { label: UNDO_LABEL, run: undo } })

export function closeToast(id: number): void {
  useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
}

/** The message goes and its action runs; a failure is said. */
export function pressToast(id: number): void {
  const t = useToasts.getState().toasts.find((x) => x.id === id)
  if (!t?.action) return
  closeToast(id)
  const run = t.action.run
  void (async () => run())().catch(toastError)
}

/** Ctrl+Z: the newest „Cofnij” still shown. False = there is none. */
export function undoLatest(): boolean {
  const t = useToasts.getState().toasts.findLast((x) => x.action?.label === UNDO_LABEL)
  if (!t) return false
  pressToast(t.id)
  return true
}
