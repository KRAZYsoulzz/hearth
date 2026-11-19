import { describe, expect, it } from 'vitest'
import { addIngredientsToGroceries, moveInstanceToDate, updateGrocery } from './mutate.ts'
// @ts-expect-error .mjs lives in netlify/
import { buildIcs } from '../../netlify/functions/ics.mjs'
import { createSeed } from '../seed.ts'

describe('audit improvements', () => {
  it('moveInstanceToDate atomically updates a chore instance date without duplicates', () => {
    const data = createSeed()
    const choreId = data.chores[0].id
    data.instances = [
      { id: 'inst-1', choreId, date: '2026-11-18', assigneeId: data.people[0].id, assigneeIds: [data.people[0].id], status: 'todo' },
    ]
    const moved = moveInstanceToDate(data, 'inst-1', '2026-11-19')
    expect(moved.error).toBeUndefined()
    expect(moved.data.instances).toHaveLength(1)
    expect(moved.data.instances[0].date).toBe('2026-11-19')
    expect(moved.changes).toEqual([
      { type: 'update', table: 'chore_instances', id: 'inst-1', patch: { scheduled_date: '2026-11-19' } },
    ])

    // Rejects moving onto a day that already has the same chore
    const withCollision = {
      ...data,
      instances: [
        ...data.instances,
        { id: 'inst-2', choreId, date: '2026-11-19', assigneeId: null, assigneeIds: [], status: 'todo' as const },
      ],
    }
    const blocked = moveInstanceToDate(withCollision, 'inst-1', '2026-11-19')
    expect(blocked.error).toBeTruthy()
    expect(blocked.changes).toHaveLength(0)
  })

  it('updateGrocery edits an item name cleanly', () => {
    const data = createSeed()
    data.groceries = [{ id: 'g-1', name: 'Milk', done: false, sortOrder: 0 }]
    const res = updateGrocery(data, 'g-1', '2 gallons whole milk')
    expect(res.error).toBeUndefined()
    expect(res.data.groceries[0].name).toBe('2 gallons whole milk')
    expect(res.changes).toEqual([
      { type: 'update', table: 'grocery_items', id: 'g-1', patch: { name: '2 gallons whole milk' } },
    ])
  })

  it('addIngredientsToGroceries honors selectedIndices so pantry staples can be skipped', () => {
    const data = createSeed()
    data.groceries = []
    data.recipes = [{
      id: 'r-1',
      title: 'Test Tacos',
      subtitle: '',
      emoji: '🌮',
      ingredients: ['1 lb ground beef', '1 tsp salt', '8 tortillas'],
      steps: 'Cook beef.',
      prepMinutes: 10,
      cookMinutes: 15,
      servings: 4,
      servingsLabel: '',
      proteinNote: '',
      timingLabel: '',
      footer: '',
      sourceUrl: '',
      photoPath: '',
      kind: 'dinner',
      favorite: false,
      isShared: false,
    }]
    const res = addIngredientsToGroceries(data, 'r-1', 2, [0, 2])
    expect(res.error).toBeUndefined()
    expect(res.data.groceries.map((g) => g.name)).toEqual(['2 lb ground beef', '16 tortillas'])
  })

  it('buildIcs advances DTEND to the next day when a late-night event crosses midnight', () => {
    const ics = buildIcs({
      name: 'Hearth',
      events: [{
        id: 'ev-late',
        title: 'Late flight',
        personName: 'Gage',
        startTime: '23:45',
        endTime: null,
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-11-19',
        allDay: false,
        endDate: null,
        exceptionDates: [],
      }],
      chores: [],
      meals: [],
    })
    expect(ics).toContain('X-WR-TIMEZONE:America/Chicago')
    expect(ics).toContain('DTSTART;TZID=America/Chicago:20261119T234500')
    expect(ics).toContain('DTEND;TZID=America/Chicago:20261120T001500')
  })
})
