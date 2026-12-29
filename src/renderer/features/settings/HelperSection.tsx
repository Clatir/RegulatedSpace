import { useState } from 'react'
import type { BinContent } from '@shared/bin'
import { counted, formatSize, plural } from '@shared/format'
import { onNetwork } from '@shared/net'
import { Dialog } from '../../components/Dialog'
import { ProgressBar, Section } from '../../components/ui'
import { useApp } from '../../store/app'
import { go } from '../../store/nav'
import { toast, toastError } from '../../store/toasts'
import { totalsOf } from '../quarantine/words'
import { useAsked } from '../scan/useAsked'
import { StateLine } from './StateLine'
import { helperView, removedWords, stayWords } from './texts'

const BUTTON = { install: 'Zainstaluj pomocnika', update: 'Zaktualizuj pomocnika', repair: 'Zainstaluj ponownie', remove: 'Usuń pomocnika…' } as const

/** The answers are kept by their subject, and this one has to be new each time. */
let askings = 0

function RemoveDialog({ onClose, onRemove }: { onClose: () => void; onRemove: () => void }) {
  const [asking] = useState(() => ++askings)
  // What lies in the quarantine can be put back or removed only by the helper, so it stays as long as anything does.
  const bin = useAsked(`quarantine before removal ${asking}`, 0, () => window.rs.bin.list())
  const lying = bin.data?.ok ? bin.data.value : null
  const items = lying?.items.filter((i) => !onNetwork(i.id)) ?? []
  // A service that does not answer may be the very reason to remove it, and the installer asks the disks themselves.
  const unread = bin.error ?? (bin.data && !bin.data.ok ? bin.data.error : (lying?.unread ?? null))
  const gaps = unread === null ? (lying?.gaps.filter((g) => !lying.netGaps?.includes(g)) ?? []) : []
  const full = items.length > 0 || gaps.length > 0
  const asked = bin.data !== null || bin.error !== null
  return (
    <Dialog
      title={full ? 'Pomocnik jest jeszcze potrzebny' : 'Usunąć pomocnika?'}
      onClose={onClose}
      data-testid="helper-remove-dialog"
      actions={
        <>
          <button type="button" className="btn" onClick={onClose} data-autofocus="">
            Anuluj
          </button>
          {full ? (
            <button type="button" className="btn btn-accent" onClick={() => go('quarantine')} data-testid="helper-remove-bin">
              Przejdź do Kwarantanny
            </button>
          ) : (
            <button type="button" className="btn btn-accent" disabled={!asked} onClick={onRemove} data-testid="helper-remove-confirm">
              Usuń pomocnika
            </button>
          )}
        </>
      }
    >
      {full ? (
        <p className="leading-snug" data-testid="helper-remove-full">
          {items.length > 0 && `W kwarantannie ${plural(items.length, 'leży', 'leżą', 'leży')} ${counted(items.length, 'pozycja', 'pozycje', 'pozycji')}, ${formatSize(totalsOf(items).bytes)}. `}
          {gaps.length > 0 && 'Części kwarantanny nie da się teraz odczytać. '}
          Tylko pomocnik umie to przywrócić na stare miejsce, więc najpierw opróżnij kwarantannę: przywróć to, czego potrzebujesz, a resztę usuń trwale.
        </p>
      ) : (
        <RemoveWords asking={asking} />
      )}
      {unread !== null && (
        <p className="leading-snug text-warn" data-testid="helper-remove-unread">
          Nie udało się sprawdzić, czy coś leży w kwarantannie na dyskach tego komputera. {unread} Instalator sprawdzi to jeszcze raz i zostawi pomocnika, jeśli coś tam leży.
        </p>
      )}
      {lying && <OnNetwork bin={lying} />}
    </Dialog>
  )
}

/** What lies on network disks does not need the helper to come back, only to be removed for good, so it does not stand in the way. */
function OnNetwork({ bin }: { bin: BinContent }) {
  const items = bin.items.filter((i) => onNetwork(i.id))
  const letters = [...new Set(items.map((i) => i.path.slice(0, 2)))].sort()
  if (!items.length && !bin.netGaps?.length) return null
  return (
    <div className="leading-snug text-warn" data-testid="helper-remove-network">
      {items.length > 0 && (
        <p>
          W kwarantannie {letters.length > 1 ? 'na dyskach sieciowych' : 'na dysku sieciowym'} {letters.join(', ')} {plural(items.length, 'leży', 'leżą', 'leży')} {counted(items.length, 'pozycja', 'pozycje', 'pozycji')}, {formatSize(totalsOf(items).bytes)}. Bez pomocnika dalej da się to przywrócić, ale trwale usuniesz to dopiero po ponownej instalacji
          pomocnika.
        </p>
      )}
      {bin.netGaps?.map((g) => <p key={g}>{g}</p>)}
    </div>
  )
}

function RemoveWords({ asking }: { asking: number }) {
  // The question also makes the service notice what somebody else has changed since.
  const asked = useAsked(`changes before removal ${asking}`, 0, () => window.rs.slow.changes())
  const r = asked.data
  // A service that was only stopped starts again by itself.
  const active = r?.ok ? r.value.entries.filter((c) => c.state === 'active' && c.what !== 'stop' && c.what !== 'display').length : 0
  const unknown = asked.error !== null || (r !== null && (!r.ok || r.value.gaps.some((g) => !r.value.displayGaps?.includes(g))))
  return (
    <>
      <p className="leading-snug">Bez pomocnika skan nie przeczyta spisu plików i nie zobaczy wszystkiego. Windows zapyta o zgodę na usunięcie. Pomocnika można potem zainstalować ponownie.</p>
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
      else if (done.value) toast(removedWords(done.value))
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
        Pomocnik to mała usługa Windowsa o nazwie RegulatedSpaceHelper, która ma uprawnienia potrzebne do przeczytania spisu plików dysku, do kwarantanny i do zmian w „Co zamula”.
        Bez niego skan nie zobaczy wszystkiego, a usuwać ani zmieniać się nie da. Windows zapyta o zgodę przy instalacji, a potem przy usunięciu pomocnika, gdy nowa wersja programu zmieni jego samego, przy trwałym usuwaniu plików i przy zmianie usługi Windowsa albo chronionego programu. Uruchamia się,
        gdy program go potrzebuje, i kończy się minutę po jego zamknięciu.
      </p>
      <p className="leading-snug text-muted">Skan pokazuje nazwy i rozmiary plików wszystkich kont tego komputera. Ich treści w wyniku nie ma.</p>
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
        <RemoveDialog
          onClose={() => setAsking(false)}
          onRemove={() => {
            setAsking(false)
            void run('remove')
          }}
        />
      )}
    </Section>
  )
}
