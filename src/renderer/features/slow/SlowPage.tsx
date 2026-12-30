/** „Co zamula”: what starts with Windows, what runs, how warm it is, what stuttered, and what was changed. */
import { useEffect, useRef, useState } from 'react'
import { PageFrame, Segmented } from '../../components/ui'
import { useApp } from '../../store/app'
import { FinishedDialog, UninstallAsked, Uninstalling } from '../programs/Dialogs'
import { loadPrograms, usePrograms } from '../programs/store'
import { HelperBanner } from '../scan/HelperBanner'
import { AddonsTab } from './AddonsTab'
import { ChangesTab } from './ChangesTab'
import { DiagnosisTab } from './DiagnosisTab'
import { LiveTab } from './LiveTab'
import { useChanging, WarnDialog } from './parts'
import { ForceDialog, StartersDialog } from './ProcessCard'
import { RecordingTab, RemoveDialog } from './RecordingTab'
import { SensorsTab } from './SensorsTab'
import { ServicesTab } from './ServicesTab'
import { StartupTab } from './StartupTab'
import { load, useSlow, type TabId } from './store'
import { TrialDialog } from './SystemSection'
import { TasksTab } from './TasksTab'
import { bootWords, factWords, staleWords } from './words'

const TABS: { value: TabId; label: string }[] = [
  { value: 'startup', label: 'Autostart' },
  { value: 'tasks', label: 'Zadania' },
  { value: 'services', label: 'Usługi' },
  { value: 'addons', label: 'Dodatki' },
  { value: 'live', label: 'Na żywo' },
  { value: 'diagnosis', label: 'Diagnoza' },
  { value: 'sensors', label: 'Dyski i temperatury' },
  { value: 'recording', label: 'Nagrywanie' },
  { value: 'changes', label: 'Zmiany' }
]

const VIEW: Record<TabId, () => React.ReactNode> = {
  startup: () => <StartupTab />,
  tasks: () => <TasksTab />,
  services: () => <ServicesTab />,
  addons: () => <AddonsTab />,
  live: () => <LiveTab />,
  diagnosis: () => <DiagnosisTab />,
  sensors: () => <SensorsTab />,
  recording: () => <RecordingTab />,
  changes: () => <ChangesTab />
}

const NO_BAR: readonly TabId[] = ['diagnosis', 'changes']

function Top() {
  const boots = useSlow((s) => s.read.boots)
  const facts = useSlow((s) => s.read.facts)
  const tab = useSlow((s) => s.tab)
  const changing = useChanging()
  const told = [staleWords(boots), ...(facts.data ? factWords(facts.data) : [facts.error]), staleWords(facts)].filter(Boolean)
  return (
    <div className="shrink-0 px-5 pt-2 pb-1">
      <div className="flex items-baseline gap-4">
        <p className="num font-medium" data-testid="slow-boot">
          {boots.data || boots.error ? bootWords(boots.data, boots.error) : 'Czytam czas ostatniego startu Windowsa…'}
        </p>
        {/* The other tabs say it in the bar with the buttons. Here the line is there already, so nothing on the page moves. */}
        <p className="ml-auto min-w-0 truncate text-[12px] text-muted" role="status" title={changing ?? undefined} data-testid="slow-changing">
          {NO_BAR.includes(tab) && changing}
        </p>
      </div>
      {told.length > 0 && (
        <p className="text-[12px] leading-snug text-muted" data-testid="slow-facts">
          {told.join(' ')}
        </p>
      )}
    </div>
  )
}

const DIALOGS = { warn: WarnDialog, starters: StartersDialog, asking: UninstallAsked, removing: RemoveDialog, forced: ForceDialog, finished: FinishedDialog, trial: TrialDialog }
type DialogId = keyof typeof DIALOGS

/**
 * One window at a time. An answer of a program or of its uninstaller comes when it wants: its question waits until the
 * window on view is closed, instead of opening under it and taking the keyboard.
 */
export function OneDialog() {
  const { warn, starters, removing, forced, trial } = useSlow()
  const { asking, finished, queueResult } = usePrograms()
  const wanted: Record<DialogId, unknown> = { warn, starters, asking, removing, forced, finished: finished ?? queueResult, trial }
  const [shown, setShown] = useState<DialogId | null>(null)
  // A picture on trial does not wait: its time runs.
  const now = trial ? 'trial' : shown && wanted[shown] ? shown : ((Object.keys(DIALOGS) as DialogId[]).find((id) => wanted[id]) ?? null)
  if (now !== shown) setShown(now)
  const Shown = now && DIALOGS[now]
  return Shown && <Shown />
}

export function SlowPage() {
  const tab = useSlow((s) => s.tab)
  const helper = useApp((s) => s.helper?.helper?.state)
  // The helper installed or removed changes what can be read.
  useEffect(() => void load('boots', 'facts'), [helper])
  // Whose each file is, as on „Dysk”: read once, later visits have it from the pages that keep it fresh.
  useEffect(() => {
    if (!usePrograms.getState().data) loadPrograms()
  }, [])
  const uninstalling = usePrograms((s) => s.uninstalling)
  const was = useRef(uninstalling)
  useEffect(() => {
    // An uninstalled program took its entries along.
    if (was.current && !uninstalling) void load('startup', 'tasks', 'services', 'addons')
    was.current = uninstalling
  }, [uninstalling])
  return (
    <PageFrame title="Co zamula" fill>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <Top />
        <HelperBanner why="Do zmian i do pomiaru startu potrzebny jest pomocnik: mała usługa Windowsa. Windows zapyta raz o zgodę na jej instalację." />
        <Uninstalling />
        <div className="shrink-0 border-b border-line px-5 py-1.5">
          <Segmented aria-label="Co pokazać" value={tab} options={TABS} onChange={(tab) => useSlow.setState({ tab })} data-testid="slow-tabs" />
        </div>
        <div className="flex min-h-[260px] flex-1 flex-col" data-testid={`tab-${tab}`} key={`${tab} ${helper ?? ''}`}>
          {VIEW[tab]()}
        </div>
      </div>
      <OneDialog />
    </PageFrame>
  )
}
