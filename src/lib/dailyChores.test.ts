import { describe, expect, it } from 'vitest'
import { addChore, fillDailyChores, planWeek, updateChore } from './mutate.ts'
import { createSeed } from '../seed.ts'
import type { Chore, ChoreInstance, Data } from '../types.ts'

function createEmptyWeekData(): Data {
  const seed = createSeed()
  return {
    ...seed,
    chores: [],
    instances: [],
  }
}

describe('daily chores', () => {
  it('daily chore added mid-week fills remaining days', () => {
    const data = createEmptyWeekData()
    // Week runs 2026-10-18 (Sun) to 2026-10-24 (Sat). Mid-week is 2026-10-21 (Wed).
    const result = addChore(
      data,
      { name: 'Wash dishes', timesPerWeek: 7, durationMinutes: 15 },
      '2026-10-21',
    )

    expect(result.error).toBeUndefined()
    expect(result.data.chores).toHaveLength(1)
    const chore = result.data.chores[0]
    expect(chore.timesPerWeek).toBe(7)

    const instances = result.data.instances.filter((i) => i.choreId === chore.id)
    const dates = instances.map((i) => i.date).sort()
    expect(dates).toEqual(['2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24'])

    // Each instance has 'todo' status and no assignee
    for (const inst of instances) {
      expect(inst.status).toBe('todo')
      expect(inst.assigneeId).toBeNull()
      expect(inst.assigneeIds).toEqual([])
    }

    // Changes include 1 chore insert and 4 instance inserts
    expect(result.changes).toHaveLength(5)
    expect(result.changes[0]).toMatchObject({ type: 'insert', table: 'chores' })
    for (let i = 1; i <= 4; i++) {
      expect(result.changes[i]).toMatchObject({ type: 'insert', table: 'chore_instances' })
    }
  })

  it('existing instance not duplicated', () => {
    const data = createEmptyWeekData()
    const choreId = 'chore-daily-1'
    const dailyChore: Chore = {
      id: choreId,
      name: 'Feed pets',
      timesPerWeek: 7,
      durationMinutes: 10,
      sortOrder: 0,
      daysOfWeek: null,
    }
    // Existing instance on Thursday 2026-10-22
    const existingInstance: ChoreInstance = {
      id: 'existing-inst-1',
      choreId,
      date: '2026-10-22',
      assigneeId: null,
      assigneeIds: [],
      status: 'todo',
    }
    const initialData: Data = {
      ...data,
      chores: [dailyChore],
      instances: [existingInstance],
    }

    // Fill daily chores from Wednesday 2026-10-21
    const result = fillDailyChores(initialData, '2026-10-18', '2026-10-21')
    expect(result.error).toBeUndefined()

    const instances = result.data.instances.filter((i) => i.choreId === choreId)
    const dates = instances.map((i) => i.date).sort()
    // Should have Wednesday, Thursday (original), Friday, Saturday; exactly 1 on Thursday
    expect(dates).toEqual(['2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24'])
    expect(instances.filter((i) => i.date === '2026-10-22')).toHaveLength(1)

    // Only 3 new inserts in changes (Wed, Fri, Sat)
    expect(result.changes).toHaveLength(3)

    // Calling fillDailyChores again when nothing is missing is a no-op
    const noopResult = fillDailyChores(result.data, '2026-10-18', '2026-10-21')
    expect(noopResult.changes).toEqual([])
    expect(noopResult.data).toBe(result.data)
  })

  it('past days not filled', () => {
    const data = createEmptyWeekData()
    // Week runs 2026-10-18 (Sun) to 2026-10-24 (Sat). Today is 2026-10-21 (Wed).
    const result = addChore(
      data,
      { name: 'Water flowers', timesPerWeek: 7, durationMinutes: 5 },
      '2026-10-21',
    )

    const chore = result.data.chores[0]
    const instances = result.data.instances.filter((i) => i.choreId === chore.id)
    const pastDates = instances.filter((i) => i.date < '2026-10-21')
    expect(pastDates).toEqual([])
    expect(instances.some((i) => i.date === '2026-10-18')).toBe(false)
    expect(instances.some((i) => i.date === '2026-10-19')).toBe(false)
    expect(instances.some((i) => i.date === '2026-10-20')).toBe(false)
  })

  it('non-daily chores untouched', () => {
    const data = createEmptyWeekData()
    // Adding chore with timesPerWeek = 3 does not create instances
    const addResult = addChore(
      data,
      { name: 'Vacuum', timesPerWeek: 3, durationMinutes: 30 },
      '2026-10-21',
    )
    expect(addResult.data.instances).toHaveLength(0)
    expect(addResult.changes).toHaveLength(1)
    expect(addResult.changes[0]).toMatchObject({ type: 'insert', table: 'chores' })

    const choreId = addResult.data.chores[0].id

    // Updating chore with timesPerWeek = 5 does not create instances
    const updateResult = updateChore(
      addResult.data,
      choreId,
      { name: 'Vacuum upstairs', timesPerWeek: 5, durationMinutes: 30 },
      '2026-10-21',
    )
    expect(updateResult.data.instances).toHaveLength(0)
    expect(updateResult.changes).toHaveLength(1)
    expect(updateResult.changes[0]).toMatchObject({ type: 'update', table: 'chores' })

    // fillDailyChores also leaves non-daily chores untouched
    const fillResult = fillDailyChores(updateResult.data, '2026-10-18', '2026-10-21')
    expect(fillResult.changes).toHaveLength(0)
    expect(fillResult.data.instances).toHaveLength(0)
  })

  it('planWeek tops up a week that already has chores', () => {
    const data = createEmptyWeekData()
    const weekStart = '2026-10-18'

    const chore1: Chore = { id: 'c1', name: 'Trash', timesPerWeek: 1, durationMinutes: 10, sortOrder: 0, daysOfWeek: null }
    const chore2: Chore = { id: 'c2', name: 'Dust', timesPerWeek: 2, durationMinutes: 20, sortOrder: 1, daysOfWeek: null }
    const chore3: Chore = { id: 'c3', name: 'Dishes', timesPerWeek: 7, durationMinutes: 15, sortOrder: 2, daysOfWeek: null }

    // Existing instance for chore1 on Tuesday 2026-10-20
    const existingInstance: ChoreInstance = {
      id: 'existing-c1',
      choreId: 'c1',
      date: '2026-10-20',
      assigneeId: null,
      assigneeIds: [],
      status: 'todo',
    }

    const initialData: Data = {
      ...data,
      chores: [chore1, chore2, chore3],
      instances: [existingInstance],
    }

    const result = planWeek(initialData, weekStart)
    expect(result.error).toBeUndefined()

    // Chore 1 was already present this week, so it was skipped
    const c1Instances = result.data.instances.filter((i) => i.choreId === 'c1')
    expect(c1Instances).toHaveLength(1)
    expect(c1Instances[0].id).toBe('existing-c1')

    // Chore 2 was missing, so it got planned (2 times)
    const c2Instances = result.data.instances.filter((i) => i.choreId === 'c2')
    expect(c2Instances).toHaveLength(2)

    // Chore 3 is daily, so it got all 7 days
    const c3Instances = result.data.instances.filter((i) => i.choreId === 'c3')
    expect(c3Instances).toHaveLength(7)
    const c3Dates = c3Instances.map((i) => i.date).sort()
    expect(c3Dates).toEqual([
      '2026-10-18',
      '2026-10-19',
      '2026-10-20',
      '2026-10-21',
      '2026-10-22',
      '2026-10-23',
      '2026-10-24',
    ])
  })

  it('updateChore to daily mid-week fills remaining days', () => {
    const data = createEmptyWeekData()
    const choreId = 'c-weekly'
    const chore: Chore = { id: choreId, name: 'Plants', timesPerWeek: 1, durationMinutes: 10, sortOrder: 0, daysOfWeek: null }
    const initialData: Data = { ...data, chores: [chore], instances: [] }

    // Updating to daily (7x/week) on Wednesday 2026-10-21
    const result = updateChore(
      initialData,
      choreId,
      { name: 'Plants', timesPerWeek: 7, durationMinutes: 10 },
      '2026-10-21',
    )

    expect(result.error).toBeUndefined()
    expect(result.data.chores[0].timesPerWeek).toBe(7)
    const instances = result.data.instances.filter((i) => i.choreId === choreId)
    const dates = instances.map((i) => i.date).sort()
    expect(dates).toEqual(['2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24'])
  })

  it('fills only picked days when chore has specific weekdays', () => {
    const data = createEmptyWeekData()
    // Week runs 2026-10-18 (Sun) to 2026-10-24 (Sat). Today is 2026-10-21 (Wed, day 3).
    // Picked days: Mon (1), Wed (3), Fri (5).
    const addResult = addChore(
      data,
      { name: 'Laundry', durationMinutes: 30, daysOfWeek: [1, 3, 5] },
      '2026-10-21',
    )
    expect(addResult.error).toBeUndefined()
    const chore = addResult.data.chores[0]
    expect(chore.timesPerWeek).toBe(3)
    expect(chore.daysOfWeek).toEqual([1, 3, 5])

    // Mid-week Wed (3): Mon (1) is in past, so only Wed (2026-10-21) and Fri (2026-10-23) get filled.
    const instances = addResult.data.instances.filter((i) => i.choreId === chore.id)
    const dates = instances.map((i) => i.date).sort()
    expect(dates).toEqual(['2026-10-21', '2026-10-23'])

    // planWeek on fresh week places instances ONLY on Mon, Wed, Fri
    const planResult = planWeek({ ...data, chores: [chore] }, '2026-10-18')
    const plannedDates = planResult.data.instances.map((i) => i.date).sort()
    expect(plannedDates).toEqual(['2026-10-19', '2026-10-21', '2026-10-23'])
  })

  it('Sweep/Vacuum all 7 fills all remaining days and all 7 on planWeek', () => {
    const data = createEmptyWeekData()
    // Add Sweep/Vacuum with all 7 days on Wednesday 2026-10-21
    const addResult = addChore(
      data,
      { name: 'Sweep/Vacuum', durationMinutes: 20, daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
      '2026-10-21',
    )
    expect(addResult.error).toBeUndefined()
    const chore = addResult.data.chores[0]
    expect(chore.timesPerWeek).toBe(7)
    expect(chore.daysOfWeek).toEqual([0, 1, 2, 3, 4, 5, 6])

    // Should fill Wed, Thu, Fri, Sat (remaining days)
    const midWeekDates = addResult.data.instances.map((i) => i.date).sort()
    expect(midWeekDates).toEqual(['2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24'])

    // When planned on a fresh week, it fills all 7 days
    const planResult = planWeek({ ...data, chores: [chore] }, '2026-10-18')
    const allWeekDates = planResult.data.instances.map((i) => i.date).sort()
    expect(allWeekDates).toEqual([
      '2026-10-18',
      '2026-10-19',
      '2026-10-20',
      '2026-10-21',
      '2026-10-22',
      '2026-10-23',
      '2026-10-24',
    ])
  })

  it('legacy times>=7 still daily fills remaining days and plans all 7', () => {
    const data = createEmptyWeekData()
    // Legacy chore without daysOfWeek column (daysOfWeek: null)
    const legacyChore: Chore = {
      id: 'legacy-daily-1',
      name: 'Daily wipe down',
      timesPerWeek: 7,
      durationMinutes: 15,
      sortOrder: 0,
      daysOfWeek: null,
    }
    const initialData: Data = { ...data, chores: [legacyChore] }

    // fillDailyChores fills remaining days from Wednesday 2026-10-21
    const fillResult = fillDailyChores(initialData, '2026-10-18', '2026-10-21')
    expect(fillResult.error).toBeUndefined()
    const dates = fillResult.data.instances.map((i) => i.date).sort()
    expect(dates).toEqual(['2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24'])

    // planWeek plans all 7 days for legacy times>=7
    const planResult = planWeek(initialData, '2026-10-18')
    expect(planResult.data.instances).toHaveLength(7)
  })

  it('never deletes existing instances when changing days and fills new days', () => {
    const data = createEmptyWeekData()
    // Chore created with Tuesday (2) and Thursday (4)
    const addResult = addChore(
      data,
      { name: 'Water plants', durationMinutes: 10, daysOfWeek: [2, 4] },
      '2026-10-18',
    )
    const choreId = addResult.data.chores[0].id
    expect(addResult.data.instances).toHaveLength(2)
    const tuesdayInstanceId = addResult.data.instances.find((i) => i.date === '2026-10-20')!.id

    // Update chore to Tuesday (2), Thursday (4), and Saturday (6) on Wednesday 2026-10-21
    const updateResult = updateChore(
      addResult.data,
      choreId,
      { name: 'Water plants', durationMinutes: 10, daysOfWeek: [2, 4, 6] },
      '2026-10-21',
    )
    expect(updateResult.error).toBeUndefined()

    // Tuesday instance from before today is NOT deleted
    const tuesdayInstance = updateResult.data.instances.find((i) => i.date === '2026-10-20')
    expect(tuesdayInstance).toBeDefined()
    expect(tuesdayInstance?.id).toBe(tuesdayInstanceId)

    // Saturday is newly added
    const saturdayInstance = updateResult.data.instances.find((i) => i.date === '2026-10-24')
    expect(saturdayInstance).toBeDefined()

    // Thursday was already present, still present
    const thursdayInstance = updateResult.data.instances.find((i) => i.date === '2026-10-22')
    expect(thursdayInstance).toBeDefined()
  })
})
