import { PageFrame } from '../../components/ui'
import { AboutSection } from './AboutSection'
import { HelperSection } from './HelperSection'
import { KeepSection } from './KeepSection'
import { UpdatesSection } from './UpdatesSection'

export function SettingsPage() {
  return (
    <PageFrame title="Ustawienia">
      <UpdatesSection />
      <HelperSection />
      <KeepSection />
      <AboutSection />
    </PageFrame>
  )
}
