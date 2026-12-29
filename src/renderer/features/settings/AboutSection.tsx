import { useState } from 'react'
import presentMon from '@shared/licenses/PresentMon.txt?raw'
import { Field, Section } from '../../components/ui'
import { useApp } from '../../store/app'
import { toastError } from '../../store/toasts'
import { showNews } from '../news/News'

export function AboutSection() {
  const info = useApp((s) => s.info)
  const [licence, setLicence] = useState(false)
  return (
    <Section title="Program" rows data-testid="settings-about">
      <Field label="Wersja" hint={info && !info.installed ? `To uruchomienie bez instalacji (${info.name}). Ma osobne ustawienia i nie aktualizuje się samo.` : undefined}>
        <span className="num selectable" data-testid="app-version">
          {info?.version ?? 'nie wiadomo'}
        </span>
        <button type="button" className="btn" onClick={() => showNews()} data-testid="show-news">
          Co nowego
        </button>
      </Field>
      <Field label="Logi" hint="Zapis błędów programu. Zostaje na tym komputerze, tak samo jak nazwy plików, ścieżki i wyniki skanów.">
        <button type="button" className="btn" onClick={() => void window.rs.app.openLogs().catch(toastError)} data-testid="open-logs">
          Otwórz folder z logami
        </button>
      </Field>
      <div>
        <Field label="PresentMon" hint="Program firmy Intel, który mierzy klatki gier w nagraniu. Rozprowadzany z RegulatedSpace na licencji MIT.">
          <button type="button" className="btn" aria-expanded={licence} onClick={() => setLicence(!licence)} data-testid="show-licence">
            {licence ? 'Ukryj licencję' : 'Pokaż licencję'}
          </button>
        </Field>
        {licence && (
          <pre className="selectable mt-2 text-[12px] leading-snug whitespace-pre-wrap text-muted" lang="en" data-testid="licence">
            {presentMon.trim()}
          </pre>
        )}
      </div>
    </Section>
  )
}
