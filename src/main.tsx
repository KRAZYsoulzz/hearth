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
import './styles/liquid-glass.css'
import './styles/desktop.css'
import './styles/recipes-studio.css'
import './styles/experiences.css'
import './styles/manor.css'
import './styles/fridge-pocket.css'
import './styles/system.css'
import App from './App.tsx'
import { ExperienceProvider } from './state/ExperienceContext.tsx'
import { notifyReady } from './lib/updater.ts'
import { startAutoUpdate } from './lib/autoUpdate.ts'
import { initTheme } from './lib/theme.ts'
import { applyExperience, getExperiencePref } from './lib/experience.ts'

initTheme()
applyExperience(getExperiencePref())
void notifyReady().finally(() => startAutoUpdate())

// Eager-preload key avatar sprites so tab switches never flash or shift layout
if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
  const sprites = [
    '/avatars/man.webp',
    '/avatars/woman.webp',
    '/avatars/girl.webp',
    '/avatars/boy.webp',
    '/avatars/pop.webp',
    '/avatars/lolly.webp',
    '/avatars/granny.webp',
    '/avatars/katie.webp',
    '/avatars/elby.webp',
    '/avatars/bart.webp',
    '/avatars/sassy.webp',
  ]
  for (const src of sprites) {
    const img = new Image()
    img.decoding = 'async'
    img.src = src
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ExperienceProvider>
      <App />
    </ExperienceProvider>
  </StrictMode>,
)
