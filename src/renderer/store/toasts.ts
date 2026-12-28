// adapted from RD src/renderer/store/ui.ts @ 36452d6
/** The messages in the corner. A reversible action is done at once and offers „Cofnij” here. */
import { create } from 'zustand'
import { errorText } from '../lib/errors'

export type ToastKind = 'info' | 'error'

export interface Toast {
  id: number
  kind: ToastKind
  text: string
  action?: { label: string; run: () => void | Promise<unknown> }
}

export const UNDO_LABEL = 'Cofnij'
const MOST = 4

export const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }))
let nextId = 1

export function toast(text: string, options: { kind?: ToastKind; action?: Toast['action'] } = {}): number {
  const id = nextId++
  useToasts.setState((s) => ({ toasts: [...s.toasts, { id, text, kind: options.kind ?? 'info', action: options.action }].slice(-MOST) }))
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
