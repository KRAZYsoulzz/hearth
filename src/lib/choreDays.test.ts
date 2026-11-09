import { describe, expect, it } from 'vitest'
import { choreDays, dayPickerLabel, isEveryDay, toggleDay } from './choreDays.ts'
import { choreToRow, mapChore } from './rows.ts'
import type { Chore } from '../types.ts'

describe('choreDays pure helpers', () => {
  describe('choreDays', () => {
    it('returns picked days if non-empty array', () => {
      expect(choreDays({ daysOfWeek: [1, 3, 5], timesPerWeek: 3 })).toEqual([1, 3, 5])
      expect(choreDays({ daysOfWeek: [0, 6], timesPerWeek: 2 })).toEqual([0, 6])
      expect(choreDays({ daysOfWeek: [5, 2, 1], timesPerWeek: 3 })).toEqual([1, 2, 5])
    })

    it('returns all 7 for legacy chores with timesPerWeek >= 7', () => {
      expect(choreDays({ daysOfWeek: null, timesPerWeek: 7 })).toEqual([0, 1, 2, 3, 4, 5, 6])
      expect(choreDays({ daysOfWeek: null, timesPerWeek: 14 })).toEqual([0, 1, 2, 3, 4, 5, 6])
      expect(choreDays({ daysOfWeek: [], timesPerWeek: 7 })).toEqual([0, 1, 2, 3, 4, 5, 6])
    })

    it('returns null for legacy chores with timesPerWeek < 7 (meaning spread)', () => {
      expect(choreDays({ daysOfWeek: null, timesPerWeek: 1 })).toBeNull()
      expect(choreDays({ daysOfWeek: null, timesPerWeek: 3 })).toBeNull()
      expect(choreDays({ daysOfWeek: [], timesPerWeek: 2 })).toBeNull()
      expect(choreDays(null)).toBeNull()
      expect(choreDays(undefined)).toBeNull()
    })
  })

  describe('toggleDay', () => {
    it('adds day if not currently selected and keeps sorted order', () => {
      expect(toggleDay([1, 5], 3)).toEqual([1, 3, 5])
      expect(toggleDay([], 0)).toEqual([0])
      expect(toggleDay(null, 4)).toEqual([4])
      expect(toggleDay(undefined, 6)).toEqual([6])
    })

    it('removes day if currently selected', () => {
      expect(toggleDay([1, 3, 5], 3)).toEqual([1, 5])
      expect(toggleDay([0], 0)).toEqual([])
      expect(toggleDay([0, 1, 2, 3, 4, 5, 6], 0)).toEqual([1, 2, 3, 4, 5, 6])
    })
  })

  describe('isEveryDay', () => {
    it('returns true when all 7 days (0..6) are present', () => {
      expect(isEveryDay([0, 1, 2, 3, 4, 5, 6])).toBe(true)
      expect(isEveryDay([6, 5, 4, 3, 2, 1, 0])).toBe(true)
      expect(isEveryDay([0, 1, 2, 3, 4, 5, 6, 0])).toBe(true)
    })

    it('returns false when fewer than 7 days are present', () => {
      expect(isEveryDay([1, 2, 3, 4, 5, 6])).toBe(false)
      expect(isEveryDay([0, 1, 2, 3, 4, 5])).toBe(false)
      expect(isEveryDay([])).toBe(false)
      expect(isEveryDay(null)).toBe(false)
      expect(isEveryDay(undefined)).toBe(false)
    })

    it('works when passed a chore object', () => {
      expect(isEveryDay({ daysOfWeek: [0, 1, 2, 3, 4, 5, 6] })).toBe(true)
      expect(isEveryDay({ daysOfWeek: null, timesPerWeek: 7 })).toBe(true)
      expect(isEveryDay({ daysOfWeek: [1, 2, 3], timesPerWeek: 3 })).toBe(false)
    })
  })

  describe('dayPickerLabel', () => {
    it('returns "Every day" for all 7 days', () => {
      expect(dayPickerLabel([0, 1, 2, 3, 4, 5, 6])).toBe('Every day')
      expect(dayPickerLabel({ daysOfWeek: [0, 1, 2, 3, 4, 5, 6] })).toBe('Every day')
      expect(dayPickerLabel({ daysOfWeek: null, timesPerWeek: 7 })).toBe('Every day')
    })

    it('formats weekday abbreviations', () => {
      expect(dayPickerLabel([1, 3, 5])).toBe('Mon, Wed, Fri')
      expect(dayPickerLabel([0, 6])).toBe('Sun, Sat')
      expect(dayPickerLabel([2])).toBe('Tue')
      expect(dayPickerLabel([4, 2])).toBe('Tue, Thu')
    })

    it('returns empty string for null, undefined, or empty', () => {
      expect(dayPickerLabel([])).toBe('')
      expect(dayPickerLabel(null)).toBe('')
      expect(dayPickerLabel(undefined)).toBe('')
      expect(dayPickerLabel({ daysOfWeek: null, timesPerWeek: 3 })).toBe('')
    })
  })

  describe('rows mapping round-trip', () => {
    it('round-trips chore with picked weekdays', () => {
      const chore: Chore = {
        id: 'chore-1',
        name: 'Water plants',
        timesPerWeek: 3,
        durationMinutes: 15,
        sortOrder: 1,
        daysOfWeek: [1, 3, 5],
        assigneeIds: [],
      }
      const row = choreToRow(chore, 'household-1')
      expect(row).toEqual({
        id: 'chore-1',
        household_id: 'household-1',
        name: 'Water plants',
        times_per_week: 3,
        duration_minutes: 15,
        sort_order: 1,
        days_of_week: [1, 3, 5],
        assignee_ids: [],
      })

      const mapped = mapChore(row)
      expect(mapped).toEqual(chore)
    })

    it('round-trips legacy chore without days (days_of_week is null)', () => {
      const chore: Chore = {
        id: 'chore-legacy',
        name: 'Old style chore',
        timesPerWeek: 2,
        durationMinutes: 45,
        sortOrder: 0,
        daysOfWeek: null,
        assigneeIds: [],
      }
      const row = choreToRow(chore, 'household-1')
      expect(row.days_of_week).toBeNull()
      expect(row.times_per_week).toBe(2)

      const mapped = mapChore(row)
      expect(mapped).toEqual(chore)
    })

    it('keeps times_per_week = daysOfWeek.length when days are picked', () => {
      // Even if timesPerWeek on chore was different, choreToRow keeps times_per_week = daysOfWeek.length
      const chore: Chore = {
        id: 'chore-2',
        name: 'Trash',
        timesPerWeek: 1,
        durationMinutes: 10,
        sortOrder: 2,
        daysOfWeek: [0, 2, 4, 6],
      }
      const row = choreToRow(chore, 'household-1')
      expect(row.times_per_week).toBe(4)

      // And mapChore derives timesPerWeek from days_of_week
      const mapped = mapChore({
        id: 'chore-2',
        name: 'Trash',
        times_per_week: 1,
        duration_minutes: 10,
        sort_order: 2,
        days_of_week: [0, 2, 4, 6],
      })
      expect(mapped.timesPerWeek).toBe(4)
      expect(mapped.daysOfWeek).toEqual([0, 2, 4, 6])
    })
  })
})
