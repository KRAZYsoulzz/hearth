import { describe, expect, it } from 'vitest'
import { extractStepDurations, formatCountdown, formatShortDuration } from './stepTimers.ts'

describe('stepTimers', () => {
  it('extracts minutes, ranges, hours, and seconds from cooking steps', () => {
    expect(extractStepDurations('Simmer uncovered for 12 minutes until thickened.')).toEqual([
      { label: '12m', seconds: 720 },
    ])
    expect(extractStepDurations('Bake 20–25 mins until golden brown.')).toEqual([
      { label: '20m', seconds: 1200 },
    ])
    expect(extractStepDurations('Roast 1 hour 15 minutes, then rest 10 min.')).toEqual([
      { label: '1h 15m', seconds: 4500 },
      { label: '10m', seconds: 600 },
    ])
    expect(extractStepDurations('Microwave 45 sec to melt butter.')).toEqual([
      { label: '45s', seconds: 45 },
    ])
  })

  it('ignores tiny or irrelevant numbers and deduplicates identical durations', () => {
    expect(extractStepDurations('Cook 5 min per side, then wait 5 min.')).toEqual([
      { label: '5m', seconds: 300 },
    ])
    expect(extractStepDurations('Add 2 cups broth and stir well.')).toEqual([])
  })

  it('formats countdowns and short durations cleanly', () => {
    expect(formatCountdown(725)).toBe('12:05')
    expect(formatCountdown(3665)).toBe('1:01:05')
    expect(formatCountdown(0)).toBe('0:00')
    expect(formatShortDuration(3600)).toBe('1h')
    expect(formatShortDuration(5400)).toBe('1h 30m')
  })
})
