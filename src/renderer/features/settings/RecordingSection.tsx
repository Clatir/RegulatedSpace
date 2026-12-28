/** The shortcut that keeps the last two minutes of a recording, changed by pressing the new keys. */
import { useState } from 'react'
import { shortcutOf } from '@shared/shortcut'
import { Section } from '../../components/ui'
import { useApp } from '../../store/app'
import { toastError } from '../../store/toasts'
import { shortcutRefusal } from '../slow/words'

const written = (s: string): string => s.replaceAll('+', ' + ')

export function RecordingSection() {
  const shortcut = useApp((s) => s.settings?.recording.shortcut)
  const [listening, setListening] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const stop = () => {
    setListening(false)
    setRefused(null)
  }
  const save = (next: string) =>
    window.rs.settings
      .set({ recording: { shortcut: next } })
      .then((settings) => useApp.setState({ settings }))
      .catch(toastError)

  return (
    <Section title="Skrót nagrywania" data-testid="settings-recording">
      <p className="leading-snug text-muted">
        Zachowuje ostatnie 2 minuty nagrania z „Co zamula”, także w trakcie gry. Potrzebne są dwa z klawiszy Ctrl, Alt, Shift i trzeci klawisz, albo Ctrl lub Alt z klawiszem F.
        Ctrl z Altem i literą piszą polskie znaki, pojedynczy modyfikator z literą zabierają gry, a Alt+F4 zamyka program.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium" data-testid="shortcut-now">
          {shortcut ? written(shortcut) : 'Wczytuję…'}
        </span>
        <button
          type="button"
          className={listening ? 'btn btn-accent' : 'btn'}
          onClick={() => (listening ? stop() : setListening(true))}
          onBlur={stop}
          onKeyDown={(e) => {
            if (!listening || e.key === 'Tab') return
            // The pages' own shortcuts wait while a new one is being pressed.
            e.preventDefault()
            e.stopPropagation()
            if (e.key === 'Escape') return stop()
            const pressed = shortcutOf(e.nativeEvent)
            if (!pressed) return
            const why = shortcutRefusal(pressed)
            if (why) return setRefused(`${written(pressed)}: ${why}`)
            stop()
            void save(pressed)
          }}
          data-testid="shortcut-change"
        >
          {listening ? 'Naciśnij nowy skrót (Esc rezygnuje)' : 'Zmień skrót'}
        </button>
      </div>
      {refused && (
        <p className="leading-snug text-warn" role="alert" data-testid="shortcut-refused">
          {refused}
        </p>
      )}
    </Section>
  )
}
