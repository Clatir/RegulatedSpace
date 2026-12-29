/** „Kwarantanna”: what waits there, and the journal of everything that was moved, removed or changed. */
import { useEffect } from 'react'
import { PageFrame, Segmented } from '../../components/ui'
import { HelperBanner } from '../scan/HelperBanner'
import { ContentTab } from './ContentTab'
import { JournalTab } from './JournalTab'
import { loadBin, useBin } from './store'

const TABS: { value: 'content' | 'journal'; label: string }[] = [
  { value: 'content', label: 'Zawartość' },
  { value: 'journal', label: 'Dziennik' }
]

export function QuarantinePage() {
  useEffect(loadBin, [])
  const tab = useBin((s) => s.tab)
  return (
    <PageFrame title="Kwarantanna" fill>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <HelperBanner why="Kwarantanną zajmuje się pomocnik: mała usługa Windowsa. Bez niej nie da się odczytać ani przywrócić tego, co pochodzi z dysków tego komputera, ani niczego usunąć trwale. Windows zapyta raz o zgodę na jej instalację." />
        <div className="shrink-0 border-b border-line px-5 py-1.5">
          <Segmented aria-label="Co pokazać" value={tab} options={TABS} onChange={(t: 'content' | 'journal') => useBin.setState({ tab: t })} data-testid="bin-tabs" />
        </div>
        <div className="flex min-h-[260px] flex-1 flex-col" data-testid={`bin-${tab}`}>
          {tab === 'content' ? <ContentTab /> : <JournalTab />}
        </div>
      </div>
    </PageFrame>
  )
}
