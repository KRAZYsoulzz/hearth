import { describe, expect, it } from 'vitest'
import { EXPERIENCES, getExperienceMeta, isExperienceId, resolveTimeMood } from './experience.ts'

describe('experience system', () => {
  it('defines all 5 distinct worlds', () => {
    expect(EXPERIENCES.map((e) => e.id)).toEqual(['classic', 'house', 'fridge', 'pocket', 'system'])
    expect(isExperienceId('house')).toBe(true)
    expect(isExperienceId('fridge')).toBe(true)
    expect(isExperienceId('pocket')).toBe(true)
    expect(isExperienceId('system')).toBe(true)
    expect(isExperienceId('unknown')).toBe(false)
    expect(getExperienceMeta('house').name).toBe('Hearth Manor')
    expect(getExperienceMeta('system').name).toBe('The System')
  })

  it('resolves time-of-day mood accurately', () => {
    expect(resolveTimeMood(new Date('2026-12-07T07:30:00'))).toBe('morning')
    expect(resolveTimeMood(new Date('2026-12-07T13:00:00'))).toBe('day')
    expect(resolveTimeMood(new Date('2026-12-07T18:30:00'))).toBe('evening')
    expect(resolveTimeMood(new Date('2026-12-07T23:00:00'))).toBe('night')
  })
})
