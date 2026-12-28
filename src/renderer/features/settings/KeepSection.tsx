import { Section } from '../../components/ui'
import { useApp } from '../../store/app'
import { toastError, toastUndo } from '../../store/toasts'

const save = (keep: string[]) => window.rs.settings.set({ keep }).then((next) => useApp.setState({ settings: next }))

function remove(path: string): void {
  const before = useApp.getState().settings?.keep ?? []
  const at = before.indexOf(path)
  if (at < 0) return
  void save(before.filter((p) => p !== path))
    .then(() =>
      toastUndo(`Usunięto z listy „nie ruszać”: ${path}`, () => {
        const now = useApp.getState().settings?.keep ?? []
        return now.includes(path) ? undefined : save([...now.slice(0, at), path, ...now.slice(at)])
      })
    )
    .catch(toastError)
}

export function KeepSection() {
  const keep = useApp((s) => s.settings?.keep)
  return (
    <Section title="Nie ruszać" data-testid="settings-keep">
      <p className="leading-snug text-muted">
        Tych miejsc program nigdy nie zaproponuje do usunięcia ani przeniesienia, razem ze wszystkim, co w nich leży. Dodaje się je z wyników skanu.
      </p>
      {keep === undefined ? (
        <p className="text-muted">Wczytuję listę…</p>
      ) : keep.length === 0 ? (
        <p className="text-muted" data-testid="keep-empty">
          Lista jest pusta.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-lg border border-line">
          {keep.map((path, i) => (
            <li key={path} className={i ? 'flex items-center gap-3 border-t border-line px-3 py-1.5' : 'flex items-center gap-3 px-3 py-1.5'} data-testid="keep-row">
              <span className="selectable min-w-0 flex-1 [overflow-wrap:anywhere]">{path}</span>
              <button type="button" className="btn shrink-0" onClick={() => remove(path)} aria-label={`Usuń z listy: ${path}`}>
                Usuń z listy
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
