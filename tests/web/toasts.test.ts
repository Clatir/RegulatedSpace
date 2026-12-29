import { beforeEach, describe, expect, it } from 'vitest'
import { pressToast, toast, toastError, toastUndo, useToasts } from '../../src/renderer/store/toasts'

const texts = (): string[] => useToasts.getState().toasts.map((t) => t.text)
beforeEach(() => useToasts.setState({ toasts: [] }))

describe('messages in the corner', () => {
  it('keep every error and every „Cofnij”, whatever comes after them', () => {
    for (const n of [1, 2, 3, 4, 5]) toastError(`błąd ${n}`)
    toastUndo('Wyłączono A', () => undefined)
    for (const n of [1, 2, 3, 4, 5, 6]) toast(`wiadomość ${n}`)
    toastError('błąd 6')
    expect(texts()).toEqual(['błąd 1', 'błąd 2', 'błąd 3', 'błąd 4', 'błąd 5', 'Wyłączono A', 'wiadomość 3', 'wiadomość 4', 'wiadomość 5', 'wiadomość 6', 'błąd 6'])
  })
  it('two things to take back stay two, though they say the same', () => {
    const done: string[] = []
    const a = toastUndo('Przeniesiono: 1 pozycja, 4,0 KB.', () => void done.push('a'))
    const b = toastUndo('Przeniesiono: 1 pozycja, 4,0 KB.', () => void done.push('b'))
    pressToast(b)
    pressToast(a)
    expect(done).toEqual(['b', 'a'])
  })
  it('do not repeat what is already said', () => {
    const first = toastError('Pomocnik nie odpowiada.')
    toast('coś innego')
    expect(toastError('Pomocnik nie odpowiada.')).not.toBe(first)
    expect(texts()).toEqual(['coś innego', 'Pomocnik nie odpowiada.'])
  })
})
