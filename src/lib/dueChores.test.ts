import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  if (typeof globalThis.WebSocket === 'undefined') {
    globalThis.WebSocket = class {} as unknown as typeof WebSocket
  }
})

import { choreSlots, dueChoresOn, missingWeekChores, plannedDates } from './dueChores.ts'
import { addChore, planWeek } from './mutate.ts'
import { choresForDay } from '../components/ChoresView.tsx'
import { choresForToday } from '../components/TodayView.tsx'
import { createSeed } from '../seed.ts'
import type { Chore, ChoreInstance, Data } from '../types.ts'

function createEmptyData(): Data {
  const seed = createSeed()
  return {
    ...seed,
    chores: [],
    instances: [],
  }
}

describe('dueChores shared helpers', () => {
  it('choreSlots returns explicit days, daily [0..6], or spread slots based on index', () => {
    // Explicit days
    expect(choreSlots({ daysOfWeek: [1, 3, 5], timesPerWeek: 3 })).toEqual([1, 3, 5])

    // Legacy daily times >= 7
    expect(choreSlots({ daysOfWeek: null, timesPerWeek: 7 })).toEqual([0, 1, 2, 3, 4, 5, 6])

    // Spread chore (timesPerWeek: 3, offset/index: 1)
    expect(choreSlots({ daysOfWeek: null, timesPerWeek: 3 }, 1)).toEqual([0, 1, 4])
  })

  it('plannedDates returns array for single chore and map for Data', () => {
    const weekStart = '2026-10-25'
    const chore: Chore = {
      id: 'chore-1',
      name: 'Cat Litter',
      timesPerWeek: 3,
      durationMinutes: 10,
      sortOrder: 1,
      daysOfWeek: null,
    }

    const singleDates = plannedDates(chore, weekStart, 1)
    expect(singleDates).toEqual(['2026-10-25', '2026-10-26', '2026-10-29'])

    const data: Data = {
      ...createEmptyData(),
      chores: [chore],
    }
    const map = plannedDates(data, weekStart)
    expect(map.get('chore-1')).toEqual(['2026-10-25', '2026-10-28', '2026-10-31']) // index 0 in chores array
  })

  it('(a) today case: week 2026-10-25, today 2026-10-26 tops up missing non-daily chores and does not duplicate Sweep/Vacuum', () => {
    const weekStart = '2026-10-25'
    const today = '2026-10-26'

    // Indices arranged so Clean Kitchen (tpw 2, idx 1 -> [0, 1]), Cat Litter (tpw 3, idx 2 -> [1, 2, 5]),
    // Sweep/Vacuum (daily, idx 3 -> [0..6]), Laundry (tpw 4, idx 4 -> [1, 3, 4, 6]) all have slot 1 (Monday 2026-10-26).
    const sweepChore: Chore = {
      id: 'c-sweep',
      name: 'Sweep/Vacuum',
      timesPerWeek: 7,
      durationMinutes: 20,
      sortOrder: 3,
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    }
    const kitchenChore: Chore = {
      id: 'c-kitchen',
      name: 'Clean Kitchen & Living Room',
      timesPerWeek: 2,
      durationMinutes: 60,
      sortOrder: 1,
      daysOfWeek: null,
    }
    const litterChore: Chore = {
      id: 'c-litter',
      name: 'Cat Litter',
      timesPerWeek: 3,
      durationMinutes: 10,
      sortOrder: 2,
      daysOfWeek: null,
    }
    const dummyChore: Chore = {
      id: 'c-dummy',
      name: 'Dummy',
      timesPerWeek: 1,
      durationMinutes: 5,
      sortOrder: 0,
      daysOfWeek: [0], // only Sunday
    }
    const laundryChore: Chore = {
      id: 'c-laundry',
      name: 'Laundry',
      timesPerWeek: 4,
      durationMinutes: 30,
      sortOrder: 4,
      daysOfWeek: null,
    }

    // Sweep/Vacuum has instances all week (2026-10-25 through 2026-10-31)
    const sweepInstances: ChoreInstance[] = [
      '2026-10-25',
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
      '2026-10-29',
      '2026-10-30',
      '2026-10-31',
    ].map((date, idx) => ({
      id: `inst-sweep-${idx}`,
      choreId: sweepChore.id,
      date,
      assigneeId: null,
      assigneeIds: [],
      status: 'todo',
    }))

    // Dummy also has an instance so it's not missing
    const dummyInstance: ChoreInstance = {
      id: 'inst-dummy-0',
      choreId: dummyChore.id,
      date: '2026-10-25',
      assigneeId: null,
      assigneeIds: [],
      status: 'todo',
    }

    const data: Data = {
      ...createEmptyData(),
      chores: [dummyChore, kitchenChore, litterChore, sweepChore, laundryChore],
      instances: [...sweepInstances, dummyInstance],
    }

    // 1. missingWeekChores returns the 3 chores with no instance in the week
    const missing = missingWeekChores(data, weekStart)
    expect(missing.map((c) => c.name).sort()).toEqual([
      'Cat Litter',
      'Clean Kitchen & Living Room',
      'Laundry',
    ])

    // Before top-up: dueChoresOn shows Sweep/Vacuum in instances, and the 3 chores in missing
    const dueBefore = dueChoresOn(data, today)
    expect(dueBefore.instances.map((i) => i.choreId)).toEqual([sweepChore.id])
    expect(dueBefore.missing.map((c) => c.name).sort()).toEqual([
      'Cat Litter',
      'Clean Kitchen & Living Room',
      'Laundry',
    ])

    // 2. Auto top-up with planWeek(data, weekStart, today)
    const topUpResult = planWeek(data, weekStart, today)
    expect(topUpResult.error).toBeUndefined()

    // Never duplicates Sweep/Vacuum
    const sweepAfter = topUpResult.data.instances.filter((i) => i.choreId === sweepChore.id)
    expect(sweepAfter).toHaveLength(7)

    // Instances created only on/after today (2026-10-26). Clean Kitchen had slot 0 (Sunday 2026-10-25) and slot 1 (Monday 2026-10-26)
    const kitchenAfter = topUpResult.data.instances.filter((i) => i.choreId === kitchenChore.id)
    expect(kitchenAfter.map((i) => i.date)).toEqual(['2026-10-26'])
    expect(kitchenAfter.some((i) => i.date < today)).toBe(false)

    // All new instances are on or after today
    for (const inst of topUpResult.data.instances) {
      if (inst.choreId !== sweepChore.id && inst.choreId !== dummyChore.id) {
        expect(inst.date >= today).toBe(true)
      }
    }

    // 3. Running twice adds nothing
    const secondResult = planWeek(topUpResult.data, weekStart, today)
    expect(secondResult.changes).toEqual([])
    expect(secondResult.data.instances).toHaveLength(topUpResult.data.instances.length)

    // ADDITIONAL: All three views agree on 2026-10-26
    const helperChores = dueChoresOn(topUpResult.data, today).instances.map((i) => i.choreId).sort()
    const choresViewChores = choresForDay(topUpResult.data, today).map((i) => i.choreId).sort()
    const todayViewChores = choresForToday(topUpResult.data, today).map((i) => i.choreId).sort()

    expect(choresViewChores).toEqual(helperChores)
    expect(todayViewChores).toEqual(helperChores)

    // The chores returned for 2026-10-26 are Cat Litter, Clean Kitchen & Living Room, Laundry, Sweep/Vacuum
    const choreNames = choresViewChores.map((id) => topUpResult.data.chores.find((c) => c.id === id)?.name).sort()
    expect(choreNames).toEqual([
      'Cat Litter',
      'Clean Kitchen & Living Room',
      'Laundry',
      'Sweep/Vacuum',
    ])
  })

  it('(b) earlier added-chore case: addChore daily chore mid-week fills remaining days and appears in views', () => {
    const data = createEmptyData()
    // Week runs 2026-10-18 (Sun) to 2026-10-24 (Sat). Mid-week is 2026-10-21 (Wed).
    const addResult = addChore(
      data,
      { name: 'Sweep/Vacuum', timesPerWeek: 7, durationMinutes: 20, daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
      '2026-10-21',
    )
    expect(addResult.error).toBeUndefined()

    const chore = addResult.data.chores[0]
    expect(chore.name).toBe('Sweep/Vacuum')

    // Fills remaining days (Wed, Thu, Fri, Sat)
    const instances = addResult.data.instances.filter((i) => i.choreId === chore.id)
    const dates = instances.map((i) => i.date).sort()
    expect(dates).toEqual(['2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24'])

    // Still appears on 2026-10-21 in dueChoresOn, ChoresView, and TodayView
    const helperDue = dueChoresOn(addResult.data, '2026-10-21').instances
    const choresViewDue = choresForDay(addResult.data, '2026-10-21')
    const todayViewDue = choresForToday(addResult.data, '2026-10-21')

    expect(helperDue.map((i) => i.choreId)).toEqual([chore.id])
    expect(choresViewDue.map((i) => i.choreId)).toEqual([chore.id])
    expect(todayViewDue.map((i) => i.choreId)).toEqual([chore.id])
  })
})
