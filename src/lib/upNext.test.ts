import { describe, expect, it } from 'vitest'
import type { CalendarEvent, Meal, Recipe } from '../types.ts'
import { computeUpNext, formatMinutesAway } from './upNext.ts'

describe('upNext', () => {
  it('computes a Start cooking cue from dinnerTime minus prep and cook time', () => {
    const recipe = { id: 'r1', title: 'Honey Garlic Chicken', prepMinutes: 15, cookMinutes: 25 } as Recipe
    const meal = { id: 'm1', title: 'Honey Garlic Chicken', dinnerTime: '18:00', recipeId: 'r1' } as Meal
    // 17:00 = 1020 mins; start cooking at 17:20 (20 mins away)
    const cue = computeUpNext({ events: [], meals: [meal], recipes: [recipe], nowMinutes: 17 * 60 })
    expect(cue?.kind).toBe('cook')
    expect(cue?.label).toBe('Start Honey Garlic Chicken in 20m')
    expect(cue?.urgent).toBe(false)

    // 17:25 = time to cook now!
    const urgentCue = computeUpNext({ events: [], meals: [meal], recipes: [recipe], nowMinutes: 17 * 60 + 25 })
    expect(urgentCue?.label).toBe('Time to cook Honey Garlic Chicken')
    expect(urgentCue?.urgent).toBe(true)
  })

  it('picks the earliest upcoming timed event when sooner than dinner', () => {
    const event = { id: 'e1', title: 'Gymnastics', startTime: '17:00' } as CalendarEvent
    const meal = { id: 'm1', title: 'Tacos', dinnerTime: '18:30' } as Meal
    const cue = computeUpNext({ events: [event], meals: [meal], recipes: [], nowMinutes: 16 * 60 + 15 })
    expect(cue?.kind).toBe('event')
    expect(cue?.label).toBe('Gymnastics in 45m')
  })

  it('returns null when nothing timed is coming up', () => {
    expect(computeUpNext({ events: [], meals: [], recipes: [], nowMinutes: 10 * 60 })).toBeNull()
  })

  it('formats minutes away cleanly', () => {
    expect(formatMinutesAway(0)).toBe('now')
    expect(formatMinutesAway(35)).toBe('in 35m')
    expect(formatMinutesAway(60)).toBe('in 1h')
    expect(formatMinutesAway(95)).toBe('in 1h 35m')
  })
})
