import { PageFrame } from '../../components/ui'
import { AboutSection } from './AboutSection'
import { HelperSection } from './HelperSection'
import { KeepSection } from './KeepSection'
import { RecordingSection } from './RecordingSection'
import { UpdatesSection } from './UpdatesSection'

export function SettingsPage() {
  return (
    <PageFrame title="Ustawienia">
      <UpdatesSection />
      <HelperSection />
      <RecordingSection />
      <KeepSection />
      <AboutSection />
    </PageFrame>
  )
}
