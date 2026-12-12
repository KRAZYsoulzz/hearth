import { describe, expect, it } from 'vitest'
import { createSeed } from '../seed.ts'
import {
  dismissAssistantAnnouncement,
  getMissingFoodProfilePeople,
  shouldShowAssistantAnnouncement,
  snoozeAssistantAnnouncement,
} from './assistantAnnouncement.ts'

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
  }
}

describe('Built-in assistant feature announcement eligibility', () => {
  it('shows when at least one person is missing a food profile', () => {
    const seed = createSeed()
    const storage = memoryStorage()
    expect(getMissingFoodProfilePeople(seed.people)).toHaveLength(seed.people.length)
    expect(shouldShowAssistantAnnouncement(seed.household.id, seed.people, '2026-12-11', storage)).toBe(true)
  })

  it('does not show when every family member already has a profile', () => {
    const seed = createSeed()
    const storage = memoryStorage()
    const completePeople = seed.people.map((person) => ({
      ...person,
      foodProfile: { role: 'adult' as const, completedAt: '2026-12-11T12:00:00.000Z' },
    }))
    expect(getMissingFoodProfilePeople(completePeople)).toHaveLength(0)
    expect(shouldShowAssistantAnnouncement(seed.household.id, completePeople, '2026-12-11', storage)).toBe(false)
  })

  it('snoozes until the next day when Remind me tomorrow is chosen', () => {
    const seed = createSeed()
    const storage = memoryStorage()
    const until = snoozeAssistantAnnouncement(seed.household.id, '2026-12-11', storage)
    expect(until).toBe('2026-12-12')
    expect(shouldShowAssistantAnnouncement(seed.household.id, seed.people, '2026-12-11', storage)).toBe(false)
    expect(shouldShowAssistantAnnouncement(seed.household.id, seed.people, '2026-12-12', storage)).toBe(true)
  })

  it('stays hidden permanently for that household when Don’t show again is chosen', () => {
    const seed = createSeed()
    const storage = memoryStorage()
    dismissAssistantAnnouncement(seed.household.id, storage)
    expect(shouldShowAssistantAnnouncement(seed.household.id, seed.people, '2026-12-11', storage)).toBe(false)
    expect(shouldShowAssistantAnnouncement(seed.household.id, seed.people, '2027-01-15', storage)).toBe(false)
    // A different household is unaffected
    expect(shouldShowAssistantAnnouncement('other-household', seed.people, '2026-12-11', storage)).toBe(true)
  })
})
