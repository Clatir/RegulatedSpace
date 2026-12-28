// adapted from RD src/renderer/app/ErrorBoundary.tsx @ 36452d6
/**
 * The boundary of a page: a rendering error in one page never blanks the whole window (React 19 unmounts the whole root
 * on an error no boundary takes).
 */
import { Component, type ReactNode } from 'react'

interface Props {
  children?: ReactNode
  /** Back to the start page; none when the failed page is the start page itself. */
  onHome?: () => void
  onLogs?: () => void
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  override state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  override componentDidCatch(error: Error): void {
    console.error('Błąd widoku:', error)
  }

  override render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    const { onHome, onLogs } = this.props
    return (
      <div className="flex h-full items-center justify-center p-6" role="alert" data-testid="error-boundary">
        <div className="max-w-[620px] rounded-lg border border-danger/50 bg-panel p-4">
          <div className="mb-1 font-semibold">Ten widok napotkał błąd</div>
          <div className="selectable mb-3 text-[12px] break-words text-danger">{error.message || error.name}</div>
          <div className="mb-3 text-[12px] text-muted">Błąd wyświetlania nie zmienia niczego na dysku. Gdy wraca po ponownej próbie, jego opis jest w logach.</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => this.setState({ error: null })}>
              Spróbuj ponownie
            </button>
            {onHome && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  this.setState({ error: null })
                  onHome()
                }}
              >
                Wróć do „Do zrobienia”
              </button>
            )}
            {onLogs && (
              <button type="button" className="btn" onClick={onLogs}>
                Otwórz folder z logami
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }
}
