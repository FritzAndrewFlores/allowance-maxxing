import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { applyThemeToDocument, readSavedTheme } from './utils/themes'

applyThemeToDocument(readSavedTheme(), { transition: false, updateMeta: true })

// Register the PWA Service Worker with `updateViaCache: 'none'` so browsers
// (including Edge and iOS Safari) always check the network for fresh SW scripts,
// paired with NetworkFirst HTML navigation for instant 1-refresh updates.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        const checkForUpdate = () => {
          if (navigator.onLine === false) return
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' })
          }
          void reg.update().catch(() => {
            // Ignore transient offline update check failures
          })
        }
        checkForUpdate()
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkForUpdate()
          }
        })
        window.addEventListener('online', checkForUpdate)
      })
      .catch(() => {
        // Ignore SW registration failures in dev or restricted contexts
      })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary variant="root">
      <App />
    </AppErrorBoundary>
  </StrictMode>,
)
