/** The size of the interface (D52): the same steps as the keys, which the main process takes (src/main/windows/zoom.ts). */
import { useRef } from 'react'
import { zoomStep, zoomWords, type UnsavedZoom } from '@shared/zoom'
import { Field, Section } from '../../components/ui'
import { useApp } from '../../store/app'
import { useNav } from '../../store/nav'
import { closeToast, toast, toastError } from '../../store/toasts'

/** After a change by the keys: a short word on any page but the one that shows the number itself, and everywhere when it is not kept. */
export function watchZoom(): void {
  let said = 0
  useApp.subscribe((now, was) => {
    if (!now.settings || !was.settings || now.settings.zoom === was.settings.zoom) return
    const unsaved = (now.settings as UnsavedZoom).zoomUnsaved
    if (!unsaved && useNav.getState().page === 'settings') return
    // A few presses in a row leave one message, the last.
    closeToast(said)
    said = toast(`Wielkość interfejsu: ${zoomWords(now.settings.zoom)}.${unsaved ? ' Nie udało się jej zapisać, więc po ponownym otwarciu programu może wrócić poprzednia.' : ''}`)
  })
}

export function ZoomSection() {
  const zoom = useApp((s) => s.settings?.zoom)
  /** Asked for and not written yet: on a busy disk the number on the page is late, and the next press counts from this one, as with the keys. */
  const asked = useRef<{ zoom: number } | null>(null)
  const set = (next: number) => {
    const mine = { zoom: next }
    asked.current = mine
    void window.rs.settings
      .set(mine)
      .then((settings) => useApp.setState({ settings }))
      .catch(toastError)
      .finally(() => {
        if (asked.current === mine) asked.current = null
      })
  }
  const press = (by: 1 | -1 | 0) => {
    const from = asked.current?.zoom ?? zoom
    if (from !== undefined && zoomStep(from, by) !== from) set(zoomStep(from, by))
  }
  const button = (by: 1 | -1, sign: string, name: string) => {
    const end = zoom === undefined || zoomStep(zoom, by) === zoom
    return (
      // Not `disabled`: at the last step the focus would fall off the button.
      <button type="button" className="btn w-[34px]" aria-label={name} title={name} aria-disabled={end || undefined} onClick={() => press(by)} data-testid={by > 0 ? 'zoom-in' : 'zoom-out'}>
        {sign}
      </button>
    )
  }
  return (
    <Section title="Wygląd" rows data-testid="settings-zoom">
      <Field label="Wielkość interfejsu" hint="Zmienia wszystko naraz: tekst, przyciski i listy. Z klawiatury działa na każdym ekranie: Ctrl i plus powiększa, Ctrl i minus zmniejsza, a Ctrl i 0 przywraca 100%.">
        {button(-1, '−', 'Zmniejsz')}
        <span className="num w-[44px] text-center" aria-live="polite" data-testid="zoom-value">
          {zoom === undefined ? '…' : zoomWords(zoom)}
        </span>
        {button(1, '+', 'Powiększ')}
        <button type="button" className="btn" aria-disabled={zoom === undefined || zoom === 1 || undefined} onClick={() => press(0)} data-testid="zoom-reset">
          Przywróć
        </button>
      </Field>
    </Section>
  )
}
