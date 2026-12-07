import { describe, expect, it } from 'vitest'
import { EXPERIENCES, getExperienceMeta, isExperienceId, resolveTimeMood } from './experience.ts'

describe('experience system', () => {
  it('defines all 5 distinct experiences', () => {
    expect(EXPERIENCES.map((e) => e.id)).toEqual(['classic', 'kitchen', 'glass', 'os', 'storybook'])
    expect(isExperienceId('kitchen')).toBe(true)
    expect(isExperienceId('storybook')).toBe(true)
    expect(isExperienceId('unknown')).toBe(false)
    expect(getExperienceMeta('os').name).toBe('Hearth OS')
  })

  it('resolves time-of-day mood accurately', () => {
    expect(resolveTimeMood(new Date('2026-12-07T07:30:00'))).toBe('morning')
    expect(resolveTimeMood(new Date('2026-12-07T13:00:00'))).toBe('day')
    expect(resolveTimeMood(new Date('2026-12-07T18:30:00'))).toBe('evening')
    expect(resolveTimeMood(new Date('2026-12-07T23:00:00'))).toBe('night')
    expect(resolveTimeMood(new Date('2026-12-07T02:00:00'))).toBe('night')
  })
})
