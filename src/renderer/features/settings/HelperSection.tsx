import { useState } from 'react'
import { counted, plural } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { ProgressBar, Section } from '../../components/ui'
import { useApp } from '../../store/app'
import { toast, toastError } from '../../store/toasts'
import { useAsked } from '../scan/useAsked'
import { StateLine } from './StateLine'
import { helperView } from './texts'

const BUTTON = { install: 'Zainstaluj pomocnika', update: 'Zaktualizuj pomocnika', repair: 'Zainstaluj ponownie', remove: 'Usuń pomocnika' } as const

/** The changes themselves are Windows' settings: they stay without the helper, only the way back waits for it. */
const stayWords = (n: number): string => `${plural(n, 'Zostaje', 'Zostają', 'Zostaje')} w mocy ${counted(n, 'zmiana', 'zmiany', 'zmian')} z „Co zamula”.`

/** The answers are kept by their subject, and this one has to be new each time. */
let askings = 0

function RemoveWords() {
  const [asking] = useState(() => ++askings)
  // The question also makes the service notice what somebody else has changed since.
  const asked = useAsked(`changes before removal ${asking}`, 0, () => window.rs.slow.changes())
  const r = asked.data
  const active = r?.ok ? r.value.entries.filter((c) => c.state === 'active').length : 0
  const unknown = asked.error !== null || (r !== null && (!r.ok || r.value.gaps.length > 0))
  return (
    <>
      <p className="leading-snug">Bez pomocnika skan nie przeczyta tablicy plików i nie zobaczy wszystkiego. Windows zapyta o zgodę na usunięcie. Pomocnika można potem zainstalować ponownie.</p>
      {(active > 0 || unknown) && (
        <p className="leading-snug text-warn" data-testid="helper-remove-changes">
          {active > 0 && `${stayWords(active)} `}
          {unknown && 'Nie wiadomo, czy wszystkie zmiany z „Co zamula” udało się policzyć. '}
          Żeby wróciły do poprzedniego stanu, cofnij je przed usunięciem w „Co zamula”, w zakładce „Zmiany”. Po ponownej instalacji pomocnika też będzie można je cofnąć.
        </p>
      )}
    </>
  )
}

export function HelperSection() {
  const status = useApp((s) => s.helper)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const view = helperView(status)

  const run = async (what: 'install' | 'remove') => {
    setBusy(true)
    try {
      const done = await window.rs.helper[what]()
      // A refused consent window is your choice, not a failure.
      if (!done.ok) (done.code === 'zgoda' ? toast : toastError)(done.error)
      else if (what === 'install') toast('Pomocnik został zainstalowany.')
      else {
        const left = done.value?.activeChanges ?? 0
        toast(`Pomocnik został usunięty.${left ? ` ${stayWords(left)}` : ''}`)
      }
      useApp.setState({ helper: await window.rs.helper.status() })
    } catch (e) {
      toastError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Pomocnik" data-testid="settings-helper">
      <p className="leading-snug text-muted">
        Pomocnik to mała usługa Windowsa o nazwie RegulatedSpaceHelper, która ma uprawnienia potrzebne do przeczytania tablicy plików dysku i do zmian w „Co zamula”. Bez niego skan nie
        zobaczy wszystkiego, a zmieniać się nie da. Windows zapyta o zgodę przy instalacji, a potem przy usunięciu pomocnika, gdy nowa wersja programu zmieni jego samego, i przy zmianie usługi Windowsa albo chronionego programu. Uruchamia się,
        gdy program go potrzebuje, i kończy się minutę po jego zamknięciu.
      </p>
      <StateLine text={view.text} tone={view.tone} data-testid="helper-state" />
      {busy && (
        <>
          <ProgressBar value={null} label="Pomocnik" />
          <p className="text-[12px] text-muted">Czekam, aż Windows skończy. Jeśli widzisz okno zgody, wybierz w nim odpowiedź.</p>
        </>
      )}
      {view.actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {view.actions.map((a) => (
            <button
              key={a}
              type="button"
              className={a === 'remove' ? 'btn' : 'btn btn-accent'}
              disabled={busy}
              onClick={() => (a === 'remove' ? setAsking(true) : void run('install'))}
              data-testid={`helper-${a}`}
            >
              {BUTTON[a]}
            </button>
          ))}
        </div>
      )}
      {asking && (
        <Dialog
          title="Usunąć pomocnika?"
          onClose={() => setAsking(false)}
          data-testid="helper-remove-dialog"
          actions={
            <>
              <button type="button" className="btn" onClick={() => setAsking(false)} data-autofocus="">
                Anuluj
              </button>
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => {
                  setAsking(false)
                  void run('remove')
                }}
                data-testid="helper-remove-confirm"
              >
                Usuń pomocnika
              </button>
            </>
          }
        >
          <RemoveWords />
        </Dialog>
      )}
    </Section>
  )
}
