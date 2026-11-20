import { describe, expect, it } from 'vitest'
import { addChore, addInstance, fillDailyChores, planWeek, removeInstance } from './mutate.ts'
import { dueChoresOn, missingWeekChores } from './dueChores.ts'
import { isSkippedRow, isStatusCheckViolation } from './supabase.ts'
import { createSeed } from '../seed.ts'
import type { Data } from '../types.ts'

// Fri Nov 20 2026; week runs Sun Nov 15 – Sat Nov 21.
const TODAY = '2026-11-20'
const WEEK = '2026-11-15'

function setup() {
  const seed: Data = { ...createSeed(), chores: [], instances: [], skippedInstances: [] }
  const added = addChore(seed, { name: 'Feed Cats', durationMinutes: 5, daysOfWeek: [0, 1, 2, 3, 4, 5, 6] }, TODAY)
  const chore = added.data.chores[0]
  const today = added.data.instances.find((i) => i.choreId === chore.id && i.date === TODAY)!
  return { data: added.data, chore, today }
}

describe('removing a chore from a day keeps it removed', () => {
  it('marks the row skipped instead of deleting it', () => {
    const { data, today } = setup()
    const result = removeInstance(data, today.id)
    expect(result.changes).toEqual([{ type: 'skip-instance', id: today.id }])
    expect(result.data.instances.some((i) => i.id === today.id)).toBe(false)
    expect(result.data.skippedInstances).toEqual([{ id: today.id, choreId: today.choreId, date: TODAY }])
  })

  it('is gone from Today', () => {
    const { data, chore, today } = setup()
    const after = removeInstance(data, today.id).data
    const due = dueChoresOn(after, TODAY)
    expect(due.instances.some((i) => i.choreId === chore.id)).toBe(false)
    expect(due.missing.some((c) => c.id === chore.id)).toBe(false)
  })

  it('the daily filler does not put it back (the bug: it came back on restart)', () => {
    const { data, chore, today } = setup()
    const after = removeInstance(data, today.id).data
    const refill = fillDailyChores(after, WEEK, TODAY, [chore.id])
    expect(refill.changes).toEqual([])
    expect(refill.data.instances.some((i) => i.choreId === chore.id && i.date === TODAY)).toBe(false)
  })

  it('planWeek does not lay a removed week back out', () => {
    const { data, chore } = setup()
    let current = data
    for (const inst of data.instances.filter((i) => i.choreId === chore.id)) current = removeInstance(current, inst.id).data
    expect(missingWeekChores(current, WEEK)).toEqual([])
    expect(planWeek(current, WEEK, TODAY).changes).toEqual([])
  })

  it('without the skipped record the filler would re-create it (old behavior)', () => {
    const { data, chore, today } = setup()
    const deleted = { ...data, instances: data.instances.filter((i) => i.id !== today.id) }
    const refill = fillDailyChores(deleted, WEEK, TODAY, [chore.id])
    expect(refill.data.instances.some((i) => i.choreId === chore.id && i.date === TODAY)).toBe(true)
  })

  it('Undo / adding it back revives the same row instead of a duplicate insert', () => {
    const { data, chore, today } = setup()
    const after = removeInstance(data, today.id).data
    const back = addInstance(after, chore.id, TODAY, [])
    expect(back.error).toBeUndefined()
    expect(back.changes).toEqual([{ type: 'update', table: 'chore_instances', id: today.id, patch: { status: 'todo', assignee_id: null, assignee_ids: [] } }])
    expect(back.data.skippedInstances).toEqual([])
    expect(dueChoresOn(back.data, TODAY).instances.map((i) => i.id)).toEqual([today.id])
  })

  it('recognizes skipped rows and the pre-migration status check error', () => {
    expect(isSkippedRow({ status: 'skipped' })).toBe(true)
    expect(isSkippedRow({ status: 'todo' })).toBe(false)
    expect(isStatusCheckViolation({ code: '23514', message: 'new row violates check constraint "chore_instances_status_check"' })).toBe(true)
    expect(isStatusCheckViolation({ code: '42501', message: 'permission denied' })).toBe(false)
  })
})
