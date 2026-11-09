import { describe, expect, it } from 'vitest'
import { fillDailyChores } from './mutate.ts'
import { mapChore } from './rows.ts'
import { loadChoreRows, type ChoreQuery } from './supabase.ts'
import { createSeed } from '../seed.ts'
import type { ChoreInstance, Data } from '../types.ts'

const HOUSE = 'b26c69c0-5a09-4a6b-b0aa-df640201524a'

function emptyData(): Data {
  const seed = createSeed()
  return {
    ...seed,
    household: { ...seed.household, id: HOUSE },
    chores: [],
    instances: [],
  }
}

function queryRecording(impl: ChoreQuery): { query: ChoreQuery; calls: Array<{ columns: string; householdId: string }> } {
  const calls: Array<{ columns: string; householdId: string }> = []
  return {
    calls,
    query: async (columns, householdId) => {
      calls.push({ columns, householdId })
      return impl(columns, householdId)
    },
  }
}

describe('chore row fetch and map', () => {
  it('reads days_of_week through the fetch path and keeps explicit weekdays', async () => {
    const row = {
      id: 'chore-laundry',
      name: 'Laundry',
      times_per_week: 3,
      duration_minutes: 30,
      sort_order: 0,
      days_of_week: [5, 1, 3],
      household_id: HOUSE,
    }
    const recorded = queryRecording(async () => ({ data: [row], error: null }))
    const loaded = await loadChoreRows(HOUSE, recorded.query)

    expect(recorded.calls).toEqual([
      { columns: 'id, name, times_per_week, duration_minutes, sort_order, days_of_week, assignee_ids', householdId: HOUSE },
    ])
    const chore = mapChore(loaded.data?.[0] as never)
    expect([...(chore.daysOfWeek ?? [])].sort((a, b) => a - b)).toEqual([1, 3, 5])
    expect(chore.timesPerWeek).toBe(3)

    const existing: ChoreInstance = {
      id: 'already-saturday',
      choreId: chore.id,
      date: '2026-11-07',
      assigneeId: null,
      assigneeIds: [],
      status: 'done',
    }
    const filled = fillDailyChores(
      { ...emptyData(), chores: [chore], instances: [existing] },
      '2026-11-01',
      '2026-11-02',
    )
    const saturday = filled.data.instances.find((item) => item.id === 'already-saturday')
    expect(saturday).toEqual(existing)
    expect(filled.data.instances.filter((item) => item.choreId === chore.id).map((item) => item.date).sort()).toEqual([
      '2026-11-02',
      '2026-11-04',
      '2026-11-06',
      '2026-11-07',
    ])
    expect(filled.changes.every((change) => change.type === 'insert')).toBe(true)
    expect(filled.changes.some((change) => change.type === 'insert' && change.row.scheduled_date === '2026-11-07')).toBe(false)
  })

  it('falls back only when the missing column is days_of_week', async () => {
    const recorded = queryRecording(async (columns) => {
      if (columns.includes('days_of_week')) {
        return {
          data: null,
          error: { code: 'PGRST204', message: "Could not find the 'days_of_week' column of 'chores' in the schema cache" },
        }
      }
      return {
        data: [{ id: 'c-legacy', name: 'Dust', times_per_week: 2, duration_minutes: 10, sort_order: 0, household_id: HOUSE }],
        error: null,
      }
    })
    const loaded = await loadChoreRows(HOUSE, recorded.query)
    expect(recorded.calls.map((call) => call.columns)).toEqual([
      'id, name, times_per_week, duration_minutes, sort_order, days_of_week, assignee_ids',
      'id, name, times_per_week, duration_minutes, sort_order',
    ])
    expect(recorded.calls.every((call) => call.householdId === HOUSE)).toBe(true)
    expect(mapChore(loaded.data?.[0] as never).daysOfWeek).toBeNull()
  })

  it('falls back to the days_of_week query when only assignee_ids is missing (migration 031 not applied)', async () => {
    const recorded = queryRecording(async (columns) => {
      if (columns.includes('assignee_ids')) {
        return { data: null, error: { code: '42703', message: 'column chores.assignee_ids does not exist' } }
      }
      return {
        data: [{ id: 'c-bed', name: 'Make Bed', times_per_week: 7, duration_minutes: 10, sort_order: 0, days_of_week: [0, 1, 2, 3, 4, 5, 6], household_id: HOUSE }],
        error: null,
      }
    })
    const loaded = await loadChoreRows(HOUSE, recorded.query)
    expect(recorded.calls.map((call) => call.columns)).toEqual([
      'id, name, times_per_week, duration_minutes, sort_order, days_of_week, assignee_ids',
      'id, name, times_per_week, duration_minutes, sort_order, days_of_week',
    ])
    const chore = mapChore(loaded.data?.[0] as never)
    expect(chore.daysOfWeek).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(chore.assigneeIds).toEqual([])
  })

  it('accepts quoted Postgres missing-column errors only for days_of_week', async () => {
    const quoted = [
      'column "days_of_week" does not exist',
      'column "chores"."days_of_week" does not exist',
    ]
    for (const message of quoted) {
      const recorded = queryRecording(async (columns) => {
        if (columns.includes('days_of_week')) return { data: null, error: { code: '42703', message } }
        return {
          data: [{ id: 'c-legacy', name: 'Dust', times_per_week: 2, duration_minutes: 10, sort_order: 0, household_id: HOUSE }],
          error: null,
        }
      })
      const loaded = await loadChoreRows(HOUSE, recorded.query)
      expect(recorded.calls).toHaveLength(2)
      expect(loaded.error).toBeNull()
      expect(mapChore(loaded.data?.[0] as never).daysOfWeek).toBeNull()
    }
  })

  it('does not retry a different missing column, a permission error, or an unnamed column error', async () => {
    const cases = [
      { code: 'PGRST204', message: "Could not find the 'sort_order' column of 'chores' in the schema cache" },
      { code: '42501', message: 'permission denied for table chores' },
      { code: '42703', message: 'column does not exist' },
      { code: '42703', message: 'column "sort_order" does not exist' },
      { code: '42703', message: 'column "chores"."sort_order" does not exist' },
      { code: '42501', message: 'permission denied for column "days_of_week"' },
    ]
    for (const error of cases) {
      const recorded = queryRecording(async () => ({ data: null, error }))
      const loaded = await loadChoreRows(HOUSE, recorded.query)
      expect(recorded.calls).toHaveLength(1)
      expect(loaded.error).toEqual(error)
      expect(loaded.data).toBeNull()
    }
  })
})
