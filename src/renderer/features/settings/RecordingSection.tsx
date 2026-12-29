/** The recording of stutters: the shortcut that keeps its last two minutes, changed by pressing the new keys, and the frames of games. */
import { useState } from 'react'
import type { Settings } from '@shared/api'
import { shortcutOf } from '@shared/shortcut'
import { Field, Section, Toggle } from '../../components/ui'
import { useApp } from '../../store/app'
import { toastError } from '../../store/toasts'
import { shortcutRefusal } from '../slow/words'

const written = (s: string): string => s.replaceAll('+', ' + ')

export function RecordingSection() {
  const shortcut = useApp((s) => s.settings?.recording.shortcut)
  const frames = useApp((s) => s.settings?.frames.enabled)
  const [listening, setListening] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const stop = () => {
    setListening(false)
    setRefused(null)
  }
  const save = (next: Partial<Settings>) =>
    window.rs.settings
      .set(next)
      .then((settings) => useApp.setState({ settings }))
      .catch(toastError)

  return (
    <Section title="Nagrywanie zacięć" data-testid="settings-recording">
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
            void save({ recording: { shortcut: pressed } })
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
      <Field
        label="Klatki gier"
        hint="Nagranie pokaże, ile klatek na sekundę miała gra i kiedy się zacięła. Mierzy je program PresentMon firmy Intel, uruchamiany przez pomocnika tylko na czas nagrywania. Niczego nie dodaje do gry ani nie rysuje na niej, a wyniki zostają na tym komputerze. Zmiana działa od następnego włączenia nagrywania."
      >
        <Toggle label="Klatki gier" checked={frames ?? false} disabled={frames === undefined} onChange={(enabled) => void save({ frames: { enabled } })} data-testid="frames-enabled" />
      </Field>
    </Section>
  )
}
