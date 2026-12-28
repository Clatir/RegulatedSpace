/** What could not be read, with a way to ask again. */
import type { ReactNode } from 'react'
import { askAgain } from './store'

export function LoadError({ children, retry = askAgain, more }: { children: ReactNode; retry?: () => void; more?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 px-5 py-3" role="alert" data-testid="load-error">
      <p className="text-danger">{children}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={retry} data-testid="load-again">
          Spróbuj ponownie
        </button>
        {more}
      </div>
    </div>
  )
}
