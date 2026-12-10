export type ExperienceId = 'classic' | 'house' | 'fridge' | 'pocket' | 'system'
export type TimeMood = 'morning' | 'day' | 'evening' | 'night'

export interface ExperienceMeta {
  id: ExperienceId
  name: string
  tagline: string
  badge: string
}

export const EXPERIENCES: readonly ExperienceMeta[] = [
  {
    id: 'classic',
    name: 'Classic',
    tagline: 'Liquid Glass dock, frosted cards & luminous aura',
    badge: 'Default',
  },
  {
    id: 'house',
    name: 'Hearth Manor',
    tagline: 'Living cottage, wax seals & custom rooms',
    badge: '★ Flagship',
  },
  {
    id: 'fridge',
    name: 'The Fridge',
    tagline: 'Oak chalkboard, Post-its, Polaroids & receipt',
    badge: '★ Tactile',
  },
  {
    id: 'pocket',
    name: 'Pocket Deck',
    tagline: 'CNC aluminum synth, OLED, dial & LED switches',
    badge: '★ Hardware',
  },
  {
    id: 'system',
    name: 'The System',
    tagline: 'Solo RPG holo HUD, mana-flicker, XP quests & raids',
    badge: '★ RPG HUD',
  },
] as const

const EXPERIENCE_KEY = 'hearth.experience'

export function isExperienceId(value: unknown): value is ExperienceId {
  return value === 'classic' || value === 'house' || value === 'fridge' || value === 'pocket' || value === 'system'
}

export function getExperiencePref(): ExperienceId {
  try {
    if (typeof localStorage === 'undefined') return 'classic'
    const raw = localStorage.getItem(EXPERIENCE_KEY)
    if (isExperienceId(raw)) return raw
    // Gracefully map any legacy v2.0.0 ids
    if (raw === 'storybook') return 'house'
    if (raw === 'kitchen') return 'fridge'
    if (raw === 'os' || raw === 'glass') return 'pocket'
  } catch {
    // ignore storage errors
  }
  return 'classic'
}

export function resolveTimeMood(now: Date = new Date()): TimeMood {
  const hour = now.getHours()
  if (hour >= 5 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 17) return 'day'
  if (hour >= 17 && hour < 21) return 'evening'
  return 'night'
}

export function applyExperience(id: ExperienceId, now: Date = new Date()): ExperienceId {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.experience = id
    document.documentElement.dataset.timeMood = resolveTimeMood(now)
  }
  return id
}

export function setExperiencePref(id: ExperienceId): ExperienceId {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(EXPERIENCE_KEY, id)
    }
  } catch {
    // ignore storage errors
  }
  return applyExperience(id)
}

export function getExperienceMeta(id: ExperienceId): ExperienceMeta {
  return EXPERIENCES.find((e) => e.id === id) ?? EXPERIENCES[0]
}
