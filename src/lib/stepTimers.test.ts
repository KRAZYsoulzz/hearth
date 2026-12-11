import { describe, expect, it } from 'vitest'
import { extractStepDurations, extractStepTimers, formatCountdown, formatShortDuration } from './stepTimers.ts'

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

  it('derives natural running and done labels for cooking timers', () => {
    expect(extractStepTimers('Cook chicken for 6-8 minutes until golden.')).toEqual([
      { label: '6m', seconds: 360, runningLabel: 'Chicken cooking', doneLabel: 'Check the chicken!' },
    ])
    expect(extractStepTimers('Simmer sauce uncovered for 12 minutes until thickened.')).toEqual([
      { label: '12m', seconds: 720, runningLabel: 'Sauce simmering', doneLabel: 'Check the sauce!' },
    ])
    expect(extractStepTimers('Roast 1 hour 15 minutes, then rest 10 min.')).toEqual([
      { label: '1h 15m', seconds: 4500, runningLabel: 'Roasting', doneLabel: 'Check the oven!' },
      { label: '10m', seconds: 600, runningLabel: 'Resting', doneLabel: 'Done resting!' },
    ])
    expect(extractStepTimers('Microwave 45 sec to melt butter.')).toEqual([
      { label: '45s', seconds: 45, runningLabel: 'Butter melting', doneLabel: 'Check the butter!' },
    ])
    expect(extractStepTimers('Preheat oven for 10 minutes.')).toEqual([
      { label: '10m', seconds: 600, runningLabel: 'Oven preheating', doneLabel: 'Oven should be ready!' },
    ])
  })

  it('does not get tricked by medium heat and pulls subjects from earlier sentences or recipe title', () => {
    const potPieCtx = {
      recipeTitle: 'Chicken Pot Pie Bake',
      ingredients: ['2 cups diced chicken', '2 carrots, diced', '2 stalks celery', '1 yellow onion', '1/3 cup flour', '2 cups chicken broth', '1 cup milk'],
    }
    expect(
      extractStepTimers('Add onion, carrots, and celery. Cook over medium heat for 6-8 minutes until tender.', potPieCtx),
    ).toEqual([
      { label: '6m', seconds: 360, runningLabel: 'Veggies cooking', doneLabel: 'Check the veggies!' },
    ])
    expect(
      extractStepTimers('Sprinkle in flour and cook over medium heat for 1 minute, stirring constantly.', potPieCtx),
    ).toEqual([
      { label: '1m', seconds: 60, runningLabel: 'Flour cooking', doneLabel: 'Check the flour!' },
    ])
    expect(
      extractStepTimers('Pour in broth and milk; simmer 4-5 minutes until thickened.', potPieCtx),
    ).toEqual([
      { label: '4m', seconds: 240, runningLabel: 'Sauce simmering', doneLabel: 'Check the sauce!' },
    ])
    expect(
      extractStepTimers('Bake 25-30 minutes at 375°F until golden and bubbly.', potPieCtx),
    ).toEqual([
      { label: '25m', seconds: 1500, runningLabel: 'Pot pie baking', doneLabel: 'Check the pot pie!' },
    ])
    expect(
      extractStepTimers('Let rest 5 minutes before serving.', potPieCtx),
    ).toEqual([
      { label: '5m', seconds: 300, runningLabel: 'Pot pie resting', doneLabel: 'Pot pie ready!' },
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
