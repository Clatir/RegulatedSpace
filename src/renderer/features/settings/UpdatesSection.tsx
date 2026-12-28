import { useState } from 'react'
import { Field, ProgressBar, Section, Toggle } from '../../components/ui'
import { useApp } from '../../store/app'
import { toastError } from '../../store/toasts'
import { StateLine } from './StateLine'
import { updateView } from './texts'

const BUTTON = { download: 'Pobierz', install: 'Zainstaluj', check: 'Sprawdź teraz' } as const

export function UpdatesSection() {
  const settings = useApp((s) => s.settings)
  const status = useApp((s) => s.updates)
  const [busy, setBusy] = useState(false)
  const view = updateView(status)

  const run = async (action: keyof typeof BUTTON) => {
    setBusy(true)
    try {
      if (action === 'install') {
        const done = await window.rs.updates.install()
        if (!done.ok) toastError(done.error)
      } else useApp.setState({ updates: await window.rs.updates[action]() })
    } catch (e) {
      toastError(e)
    } finally {
      setBusy(false)
    }
  }
  const setEnabled = (enabled: boolean) =>
    void window.rs.settings
      .set({ updates: { enabled } })
      .then((next) => useApp.setState({ settings: next }))
      .catch(toastError)

  return (
    <Section title="Aktualizacje" rows data-testid="settings-updates">
      <Field
        label="Aktualizacje przez internet"
        hint="To jedyne połączenie z siecią, z którego korzysta program. Po wyłączeniu niczego nie sprawdza i niczego nie pobiera."
      >
        <span className="text-[12px] text-muted">{settings ? (settings.updates.enabled ? 'włączone' : 'wyłączone') : ''}</span>
        <Toggle label="Aktualizacje przez internet" checked={settings?.updates.enabled ?? false} disabled={!settings} onChange={setEnabled} data-testid="updates-enabled" />
      </Field>
      <div className="flex flex-col gap-2">
        {settings?.problem && !settings.updates.enabled && (
          <p className="text-warn" data-testid="updates-lost">
            Nie udało się odczytać zapisanych ustawień, a w nich tego, czy program może łączyć się z siecią. Dlatego się nie łączy. Włącz aktualizacje, jeśli chcesz je dostawać.
          </p>
        )}
        <StateLine text={view.text} tone={view.tone} data-testid="updates-state" />
        {view.progress !== undefined && <ProgressBar value={view.progress} label="Postęp aktualizacji" data-testid="updates-progress" />}
        {view.notes && (
          <div>
            <div className="mb-1 text-[12px] text-muted">Co się zmienia</div>
            <div className="selectable max-h-[180px] overflow-y-auto rounded-lg border border-line bg-bg px-3 py-2 text-[12.5px] whitespace-pre-wrap" tabIndex={0} data-testid="updates-notes">
              {view.notes}
            </div>
          </div>
        )}
        {view.actions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {view.actions.map((a, i) => (
              <button key={a} type="button" className={i === 0 && a !== 'check' ? 'btn btn-accent' : 'btn'} disabled={busy} onClick={() => void run(a)} data-testid={`updates-${a}`}>
                {BUTTON[a]}
              </button>
            ))}
          </div>
        )}
      </div>
    </Section>
  )
}
