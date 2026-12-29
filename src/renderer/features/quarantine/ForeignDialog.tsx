/** Before the return of what this computer has no record of moving: anybody who may write on the share could have chosen where it goes. */
import { useState } from 'react'
import { counted } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { PathList } from '../../components/PathList'
import { restoreForeign, useBin } from './store'

/** Every place has to be on view before the „Przywróć”, so more than this is asked about in parts. */
const SHOWN = 500

export function ForeignDialog() {
  const all = useBin((s) => s.asks)
  const [checking, setChecking] = useState(false)
  if (!all.length) return null
  const items = all.slice(0, SHOWN)
  const one = items.length === 1
  const [other, unknown] = [items.some((i) => i.foreign === 'obca'), items.some((i) => i.foreign === 'nie wiadomo')]
  const close = () => {
    if (!checking) useBin.setState({ asks: [] })
  }
  const go = async () => {
    setChecking(true)
    await restoreForeign(items)
    setChecking(false)
  }
  return (
    <Dialog
      title={one ? 'Przywrócić tę pozycję?' : 'Przywrócić te pozycje?'}
      wide
      onClose={close}
      data-testid="foreign-dialog"
      actions={
        <>
          <button type="button" className="btn" onClick={close} disabled={checking} data-autofocus="">
            Anuluj
          </button>
          <button type="button" className="btn btn-accent" onClick={() => void go()} disabled={checking} data-testid="foreign-confirm">
            {checking ? 'Sprawdzam…' : one ? 'Przywróć' : `Przywróć: ${counted(items.length, 'pozycja', 'pozycje', 'pozycji')}`}
          </button>
        </>
      }
    >
      {other && <p className="leading-snug">Ten komputer nie ma zapisu, że {one ? 'ją tu przeniósł. Przeniesiono ją' : 'je tu przeniósł. Przeniesiono je'} na innym komputerze albo zrobił to ktoś inny, kto może pisać na tym dysku.</p>}
      {unknown && <p className="leading-snug">Nie wiadomo, kto {one ? 'ją' : other ? 'część z nich' : 'je'} tu przeniósł: dziennik tego komputera nic o tym nie mówi, bo jest pusty, nieczytelny albo nie sięga tak daleko wstecz.</p>}
      <p className="leading-snug">Przywróć tylko to, co rozpoznajesz. {one ? 'Trafi' : 'Trafią'} tutaj:</p>
      <PathList label="Dokąd trafi" testId="foreign-paths" shown={SHOWN} rows={items.map((i) => ({ path: i.path }))} />
      {all.length > SHOWN && <p className="leading-snug">O pozostałe ({counted(all.length - SHOWN, 'pozycja', 'pozycje', 'pozycji')}) program zapyta zaraz potem.</p>}
    </Dialog>
  )
}
