import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  applyExperience,
  getExperiencePref,
  setExperiencePref,
  type ExperienceId,
} from '../lib/experience.ts'

interface ExperienceContextValue {
  experience: ExperienceId
  setExperience: (id: ExperienceId) => void
}

const ExperienceContext = createContext<ExperienceContextValue>({
  experience: 'classic',
  setExperience: () => {},
})

export function ExperienceProvider({ children }: { children: ReactNode }) {
  const [experience, setExperienceState] = useState<ExperienceId>(() => {
    const initial = getExperiencePref()
    applyExperience(initial)
    return initial
  })

  useEffect(() => {
    applyExperience(experience)
    const id = window.setInterval(() => applyExperience(experience), 15 * 60 * 1000)
    return () => window.clearInterval(id)
  }, [experience])

  const setExperience = useCallback((id: ExperienceId) => {
    navigator.vibrate?.(10)
    setExperiencePref(id)
    setExperienceState(id)
  }, [])

  return (
    <ExperienceContext.Provider value={{ experience, setExperience }}>
      {children}
    </ExperienceContext.Provider>
  )
}

export function useExperience(): ExperienceContextValue {
  return useContext(ExperienceContext)
}
