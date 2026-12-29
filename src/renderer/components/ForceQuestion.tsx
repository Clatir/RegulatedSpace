/** The question before a program is ended by force, the same wherever it is asked (D35). */
import type { ReactNode } from 'react'
import { Dialog } from './Dialog'

export function ForceQuestion({ name, why, more, off = false, onForce, onClose, testId, goTestId }: {
  name: string
  /** Why asking it to close was not enough. */
  why: string
  more?: ReactNode
  off?: boolean
  onForce: () => void
  onClose: () => void
  testId: string
  goTestId: string
}) {
  return (
    <Dialog
      title={`Zakończyć siłą „${name}”?`}
      onClose={onClose}
      data-testid={testId}
      actions={
        <>
          <button type="button" className="btn" onClick={onClose} data-autofocus="">
            Zostaw go
          </button>
          <button type="button" className="btn btn-accent" disabled={off} onClick={onForce} data-testid={goTestId}>
            Zakończ siłą
          </button>
        </>
      }
    >
      <p className="leading-snug">{why}</p>
      <p className="leading-snug font-medium text-warn">Zakończenie siłą niczego nie zapisuje. To, czego program nie zapisał, przepadnie.</p>
      {more}
    </Dialog>
  )
}
