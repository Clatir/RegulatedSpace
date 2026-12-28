/** „Co nowego”: from the settings, and once after an update. The words come with the program, not from the network. */
import { create } from 'zustand'
import changelog from '../../../../CHANGELOG.md?raw'
import { Dialog } from '../../components/Dialog'
import { useApp } from '../../store/app'
import { toast } from '../../store/toasts'
import { newer, newsOf, newsSince } from './changelog'

const useNews = create<{ open: boolean; since: string | null }>(() => ({ open: false, since: null }))
const PLACE = 'rs.version'

export const showNews = (since: string | null = null): void => useNews.setState({ open: true, since })

/** Once per version: the program was updated since it last ran on this account. */
export function tellAboutUpdate(version: string, usedBefore: boolean): void {
  try {
    // The first release did not write its version down.
    const before = localStorage.getItem(PLACE) ?? (usedBefore ? '0.1.0' : null)
    localStorage.setItem(PLACE, version)
    if (before && newer(version, before)) toast(`Program zaktualizował się do wersji ${version}.`, { action: { label: 'Co nowego', run: () => showNews(before) } })
  } catch {
    // Without the storage only this one message is lost.
  }
}

export function NewsDialog() {
  const { open, since } = useNews()
  const version = useApp((s) => s.info?.version)
  if (!open || !version) return null
  const news = newsSince(newsOf(changelog), version, since)
  const close = () => useNews.setState({ open: false })
  return (
    <Dialog
      title="Co nowego"
      onClose={close}
      data-testid="news"
      actions={
        <button type="button" className="btn" onClick={close} data-autofocus="">
          Zamknij
        </button>
      }
    >
      <div className="selectable flex max-h-[60vh] flex-col gap-4 overflow-y-auto" tabIndex={0}>
        {!news.length && <p>Do wersji {version} nie ma opisu zmian.</p>}
        {news.map((n) => (
          <section key={n.version}>
            <h3 className="num font-medium">Wersja {n.version}</h3>
            {n.intro && <p className="mt-1 leading-snug">{n.intro}</p>}
            <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 leading-snug">
              {n.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  )
}
