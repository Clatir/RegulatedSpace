import { useEffect } from 'react'
import { Section } from '../../components/ui'
import { useApp } from '../../store/app'
import { toastError, toastUndo } from '../../store/toasts'
import { loadDisk, useDisk } from '../scan/store'

const change = (path: string, on: boolean, at: number | null) => window.rs.settings.keep(path, on, at).then((next) => useApp.setState({ settings: next }))

function remove(path: string, at: number): void {
  void change(path, false, null)
    .then(() => toastUndo(`Usunięto z listy „nie ruszać”: ${path}`, () => change(path, true, at)))
    .catch(toastError)
}

/** Letters that show, or may show, a folder of this computer, when nobody knows which: a mark under one path is then compared with the other by the names alone. */
function useUnknownFolders(): string[] {
  useEffect(loadDisk, [])
  const volumes = useDisk((s) => s.volumes)
  return (volumes ?? []).flatMap((v) => (v.kind === 'network' && v.letter && v.own !== false && !v.ownFolder ? [`${v.letter}:`] : []))
}

export function KeepSection() {
  const unknown = useUnknownFolders()
  const keep = useApp((s) => s.settings?.keep)
  const problem = useApp((s) => s.settings?.problem)
  return (
    <Section title="Nie ruszać" data-testid="settings-keep">
      <p className="leading-snug text-muted">
        Tych miejsc program nigdy nie zaproponuje do usunięcia ani przeniesienia, razem ze wszystkim, co w nich leży. Dodaje się je z wyników skanu.
      </p>
      {unknown.length > 0 && (
        <p className="leading-snug text-warn" data-testid="keep-shares">
          {unknown.length === 1 ? `Dysk sieciowy ${unknown[0]} może pokazywać folder tego komputera` : `Dyski sieciowe ${unknown.join(', ')} mogą pokazywać foldery tego komputera`}, ale Windows nie podaje który. Ten sam folder na zwykłym dysku oznacz osobno.
        </p>
      )}
      {problem === 'damaged' && (
        <p className="text-warn" data-testid="keep-damaged">
          Plik ustawień był uszkodzony, więc lista może być niepełna. Poprzedni plik został obok jako settings.uszkodzone.json.
        </p>
      )}
      {keep === undefined ? (
        <p className="text-muted">Wczytuję listę…</p>
      ) : problem === 'unreadable' ? (
        <p className="text-danger" data-testid="keep-unknown">
          Nie udało się odczytać pliku ustawień, więc nie wiadomo, co jest na liście. Uruchom program ponownie.
        </p>
      ) : keep.length === 0 ? (
        <p className="text-muted" data-testid="keep-empty">
          Lista jest pusta.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-lg border border-line">
          {keep.map((path, i) => (
            <li key={path} className={i ? 'flex items-center gap-3 border-t border-line px-3 py-1.5' : 'flex items-center gap-3 px-3 py-1.5'} data-testid="keep-row">
              <span className="selectable min-w-0 flex-1 [overflow-wrap:anywhere]">{path}</span>
              <button type="button" className="btn shrink-0" onClick={() => remove(path, i)} aria-label={`Usuń z listy: ${path}`}>
                Usuń z listy
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
