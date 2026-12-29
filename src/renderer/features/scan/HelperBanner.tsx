/** What stands in the way of a full scan: the helper is missing, old or broken, or the small program beside the window. */
import { useState } from 'react'
import { ProgressBar } from '../../components/ui'
import { useApp } from '../../store/app'
import { toast, toastError } from '../../store/toasts'
import { helperView } from '../settings/texts'
import { useDisk } from './store'

const BUTTON = { install: 'Zainstaluj pomocnika', update: 'Zaktualizuj pomocnika', repair: 'Zainstaluj ponownie' } as const

const FOR_SCAN =
  'Do pełnego skanu potrzebny jest pomocnik: mała usługa Windowsa, która może przeczytać spis plików całego dysku. Bez niej skan nie zobaczyłby wszystkiego. Windows zapyta raz o zgodę na jej instalację.'

/** The banner says that the helper stands in the way, so a page need not show the same as a failed read of its own. */
export function useHelperInTheWay(): boolean {
  const s = useApp((x) => x.helper)
  return !!s && s.agent !== 'starting' && (s.agent !== 'running' || (!!s.helper && s.helper.state !== 'ready'))
}

/** `why`: what a page other than the disk needs the helper for; then the banner shows whatever disks there are. */
export function HelperBanner({ why }: { why?: string }) {
  const status = useApp((s) => s.helper)
  const scanNeeds = useDisk((s) => s.volumes?.some((v) => v.method === 'mft') ?? false)
  const needed = why !== undefined || scanNeeds
  const [busy, setBusy] = useState(false)
  if (!status || status.agent === 'starting') return null
  const agentDown = status.agent !== 'running'
  if (!agentDown && (!needed || !status.helper || status.helper.state === 'ready')) return null
  const view = helperView(status)
  const action = view.actions.find((a): a is keyof typeof BUTTON => a !== 'remove')

  const install = async () => {
    setBusy(true)
    try {
      const done = await window.rs.helper.install()
      // A refused consent window is the user's choice, not a failure.
      if (!done.ok) (done.code === 'zgoda' ? toast : toastError)(done.error)
      else toast('Pomocnik został zainstalowany.')
      useApp.setState({ helper: await window.rs.helper.status() })
    } catch (e) {
      toastError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-5 mt-2 flex shrink-0 flex-col gap-2 rounded-lg border border-warn/60 bg-panel px-4 py-3" aria-label="Pomocnik" data-testid="helper-banner">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-[300px] flex-1">
          <p className="font-medium text-warn" role="status" data-testid="helper-banner-state">
            {view.text}
          </p>
          {!agentDown && <p className="leading-snug text-muted">{why ?? FOR_SCAN}</p>}
        </div>
        {action && (
          <button type="button" className="btn btn-accent" disabled={busy} onClick={() => void install()} data-testid="disk-helper-install">
            {BUTTON[action]}
          </button>
        )}
      </div>
      {busy && (
        <>
          <ProgressBar value={null} label="Instalacja pomocnika" />
          <p className="text-[12px] text-muted">Czekam, aż Windows skończy. Jeśli widzisz okno zgody, wybierz w nim odpowiedź.</p>
        </>
      )}
    </section>
  )
}
