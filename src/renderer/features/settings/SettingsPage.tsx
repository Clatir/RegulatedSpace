import { PageFrame } from '../../components/ui'
import { AboutSection } from './AboutSection'
import { HelperSection } from './HelperSection'
import { KeepSection } from './KeepSection'
import { RecordingSection } from './RecordingSection'
import { UpdatesSection } from './UpdatesSection'
import { ZoomSection } from './ZoomSection'

export function SettingsPage() {
  return (
    <PageFrame title="Ustawienia">
      <UpdatesSection />
      <HelperSection />
      <ZoomSection />
      <RecordingSection />
      <KeepSection />
      <AboutSection />
    </PageFrame>
  )
}
