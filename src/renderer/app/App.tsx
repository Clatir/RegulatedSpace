// adapted from RD src/renderer/app/App.tsx @ 36452d6
/**
 * The window: the side menu and the chosen page. Ctrl+1…9 switch the pages, Ctrl+, opens the settings, Ctrl+Z presses the
 * newest „Cofnij”.
 */
import { useEffect, useLayoutEffect } from 'react'
import { Toasts } from '../components/Toasts'
import { ConfirmDialog, DoneDialog } from '../features/clean/Dialogs'
import { DoublesDialog } from '../features/doubles/DoublesDialog'
import { NewsDialog, tellAboutUpdate } from '../features/news/News'
import { ForeignDialog } from '../features/quarantine/ForeignDialog'
import { PurgeDialog } from '../features/quarantine/PurgeDialog'
import { StayedDialog } from '../features/quarantine/StayedDialog'
import { isEditable, modalOpen } from '../lib/escape'
import { useApp } from '../store/app'
import { go, START_PAGE, useNav } from '../store/nav'
import { undoLatest } from '../store/toasts'
import { ErrorBoundary } from './ErrorBoundary'
import { PAGES, pageOfCode } from './pages'
import { SideMenu } from './SideMenu'

function useHotkeys(): void {
  // Before the menu is on the screen: whoever sees it can already use the keys.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || modalOpen()) return
      if (e.code === 'KeyZ') {
        if (!isEditable(e.target) && undoLatest()) e.preventDefault()
        return
      }
      const page = pageOfCode(e.code)
      if (!page) return
      e.preventDefault()
      go(page)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export function App() {
  useHotkeys()
  const version = useApp((s) => s.info?.version)
  const usedBefore = useApp((s) => s.info?.usedBefore ?? false)
  useEffect(() => void (version && tellAboutUpdate(version, usedBefore)), [version])
  const id = useNav((s) => s.page)
  const page = PAGES.find((p) => p.id === id) ?? PAGES[0]!
  return (
    <div className="flex h-full min-h-0">
      <SideMenu page={page.id} />
      <main tabIndex={-1} className="min-w-0 flex-1 outline-none" data-testid={`page-${page.id}`}>
        <ErrorBoundary
          key={page.id}
          onHome={page.id === START_PAGE ? undefined : () => go(START_PAGE)}
          onLogs={() => void window.rs.app.openLogs().catch(() => undefined)}
        >
          <page.Component />
        </ErrorBoundary>
      </main>
      <NewsDialog />
      <ConfirmDialog />
      <DoneDialog />
      <DoublesDialog />
      <PurgeDialog />
      <ForeignDialog />
      <StayedDialog />
      <Toasts />
    </div>
  )
}
