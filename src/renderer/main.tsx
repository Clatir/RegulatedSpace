// adapted from RD src/renderer/main.tsx @ 36452d6
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-ext-400.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-ext-600.css'
import './styles/index.css'
import { App } from './app/App'
import { ErrorBoundary } from './app/ErrorBoundary'
import { watchZoom } from './features/settings/ZoomSection'
import { watchRecorder } from './features/slow/store'
import { installEscape } from './lib/escape'
import { loadApp } from './store/app'

installEscape()
loadApp()
watchRecorder()
watchZoom()

// The whole window in a boundary: a rendering error no inner one took never leaves a blank window.
createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ErrorBoundary onLogs={() => void window.rs.app.openLogs().catch(() => undefined)}>
      <App />
    </ErrorBoundary>
  </StrictMode>
)
