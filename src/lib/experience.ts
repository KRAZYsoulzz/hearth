export type ExperienceId = 'classic' | 'kitchen' | 'glass' | 'os' | 'storybook'
export type TimeMood = 'morning' | 'day' | 'evening' | 'night'

export interface ExperienceMeta {
  id: ExperienceId
  name: string
  tagline: string
  badge: string
  chapterLabel?: string
}

export const EXPERIENCES: readonly ExperienceMeta[] = [
  {
    id: 'classic',
    name: 'Classic',
    tagline: 'Original warm Hearth layout',
    badge: 'Default',
  },
  {
    id: 'kitchen',
    name: 'Kitchen Table',
    tagline: 'Tactile paper, stamps & quick + dock',
    badge: 'Craft',
  },
  {
    id: 'glass',
    name: 'Glass Hearth',
    tagline: 'Frosted bento, ambient glow & swipe nav',
    badge: 'Spatial',
  },
  {
    id: 'os',
    name: 'Hearth OS',
    tagline: 'Swiss timeline, switches & bar charts',
    badge: 'Studio',
  },
  {
    id: 'storybook',
    name: 'Storybook',
    tagline: 'Arched parchment, quests & hearth fire',
    badge: 'Cozy',
  },
] as const

const EXPERIENCE_KEY = 'hearth.experience'

export function isExperienceId(value: unknown): value is ExperienceId {
  return value === 'classic' || value === 'kitchen' || value === 'glass' || value === 'os' || value === 'storybook'
}

export function getExperiencePref(): ExperienceId {
  try {
    if (typeof localStorage === 'undefined') return 'classic'
    const raw = localStorage.getItem(EXPERIENCE_KEY)
    if (isExperienceId(raw)) return raw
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
