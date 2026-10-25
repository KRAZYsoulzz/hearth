import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/nunito/latin-400.css'
import '@fontsource/nunito/latin-600.css'
import '@fontsource/nunito/latin-700.css'
import '@fontsource/nunito/latin-800.css'
import '@fontsource/fraunces/latin-600.css'
import '@fontsource/fraunces/latin-700.css'
import '@fontsource/fredoka/latin-500.css'
import '@fontsource/fredoka/latin-700.css'
import './index.css'
import App from './App.tsx'
import { DisplayApp } from './display/DisplayApp.tsx'
import { notifyReady } from './lib/updater.ts'
import { startAutoUpdate } from './lib/autoUpdate.ts'

const isDisplay = typeof window !== 'undefined' && window.location.pathname.startsWith('/display')

if (!isDisplay) {
  void notifyReady().finally(() => startAutoUpdate())
}

// Prevent pinch-to-zoom and gesture zooming on mobile devices
if (typeof window !== 'undefined') {
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false })
  document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false })
  document.addEventListener('gestureend', (e) => e.preventDefault(), { passive: false })
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) {
      e.preventDefault()
    }
  }, { passive: false })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isDisplay ? <DisplayApp /> : <App />}
  </StrictMode>,
)
