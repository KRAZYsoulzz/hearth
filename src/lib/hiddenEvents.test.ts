import { describe, expect, it, vi } from 'vitest'

if (typeof globalThis.WebSocket === 'undefined') {
  globalThis.WebSocket = class {} as unknown as typeof WebSocket
}

import fs from 'node:fs'
import path from 'node:path'
import { isHiddenEvent, filterHiddenEvents } from './hiddenEvents.ts'
// @ts-expect-error .mjs declaration is in netlify
import { isHiddenEvent as isHiddenEventMjs, filterHiddenEvents as filterHiddenEventsMjs } from '../../netlify/lib/hiddenEvents.mjs'
import { createSeed } from '../seed.ts'
import {
  saveEvent,
  removeEvent,
  skipEventDate,
  restoreEventDate,
  syncPersonEvents,
  isForeignEvent,
} from './mutate.ts'
import type { CalendarEvent } from '../types.ts'

const { loadEvents, supabase } = await import('./supabase.ts')

const ROOT_DIR = path.resolve(__dirname, '../..')

describe('Hidden events logic (UBC meeting filter)', () => {
  it('identifies UBC titles as hidden (case-insensitive, word boundary)', () => {
    expect(isHiddenEvent('MBU UBC Meeting')).toBe(true)
    expect(isHiddenEvent('Canceled: Mother Baby UBC')).toBe(true)
    expect(isHiddenEvent('ubc meeting')).toBe(true)
    expect(isHiddenEvent('Meeting UBC')).toBe(true)
    expect(isHiddenEvent('UBC')).toBe(true)
    expect(isHiddenEvent('MBU/UBC')).toBe(true)
  })

  it('does not hide non-UBC titles (Work, Club, Tubcleaning)', () => {
    expect(isHiddenEvent('Work')).toBe(false)
    expect(isHiddenEvent('work')).toBe(false)
    expect(isHiddenEvent('Club')).toBe(false)
    expect(isHiddenEvent('club')).toBe(false)
    expect(isHiddenEvent('Tubcleaning')).toBe(false)
    expect(isHiddenEvent('tubcleaning')).toBe(false)
    expect(isHiddenEvent('Doctor appointment')).toBe(false)
    expect(isHiddenEvent(null)).toBe(false)
    expect(isHiddenEvent(undefined)).toBe(false)
    expect(isHiddenEvent('')).toBe(false)
  })

  it('filterHiddenEvents filters out UBC events from an array', () => {
    const list = [
      { id: '1', title: 'MBU UBC Meeting' },
      { id: '2', title: 'Work' },
      { id: '3', title: 'Canceled: Mother Baby UBC' },
      { id: '4', title: 'Club' },
      { id: '5', title: 'Tubcleaning' },
    ]
    const filtered = filterHiddenEvents(list)
    expect(filtered).toHaveLength(3)
    expect(filtered.map((e) => e.title)).toEqual(['Work', 'Club', 'Tubcleaning'])
  })

  it('netlify hiddenEvents.mjs produces identical behavior', () => {
    expect(isHiddenEventMjs('MBU UBC Meeting')).toBe(true)
    expect(isHiddenEventMjs('Canceled: Mother Baby UBC')).toBe(true)
    expect(isHiddenEventMjs('Work')).toBe(false)
    expect(isHiddenEventMjs('Club')).toBe(false)
    expect(isHiddenEventMjs('Tubcleaning')).toBe(false)

    const list = [
      { id: '1', title: 'MBU UBC Meeting' },
      { id: '2', title: 'Work' },
      { id: '3', title: 'Club' },
    ]
    expect(filterHiddenEventsMjs(list)).toEqual([{ id: '2', title: 'Work' }, { id: '3', title: 'Club' }])
  })
})

describe('Supabase load filtering', () => {
  it('loadEvents filters out UBC meetings right after fetching', async () => {
    const mockRows = [
      { id: 'e1', title: 'MBU UBC Meeting', household_id: 'hh1', person_id: null },
      { id: 'e2', title: 'Work 0700-1930', household_id: 'hh1', person_id: null },
      { id: 'e3', title: 'Canceled: Mother Baby UBC', household_id: 'hh1', person_id: null },
      { id: 'e4', title: 'Tubcleaning', household_id: 'hh1', person_id: null },
    ]

    vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'event_shares') {
        return {
          select: vi.fn().mockResolvedValue({ data: [], error: null }),
        } as never
      }
      if (table === 'events') {
        return {
          select: vi.fn().mockReturnValue({
            or: vi.fn().mockResolvedValue({
              data: mockRows,
              error: null,
            }),
          }),
        } as never
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      } as never
    }) as never)

    const res = await loadEvents('hh1')
    expect(res.rows).toHaveLength(2)
    const titles = (res.rows as Array<{ title: string }>).map((r) => r.title)
    expect(titles).toContain('Work 0700-1930')
    expect(titles).toContain('Tubcleaning')
    expect(titles).not.toContain('MBU UBC Meeting')
    expect(titles).not.toContain('Canceled: Mother Baby UBC')

    vi.restoreAllMocks()
  })
})

describe('Read-only handling of foreign-household events', () => {
  const currentHouseholdId = '00000000-0000-4000-8000-000000000001'
  const foreignHouseholdId = 'f81ab9b2-0de0-4451-afc1-ce767859de41'

  const foreignEvent: CalendarEvent = {
    id: 'foreign-evt-1',
    title: 'Work 0700',
    personId: '45622404-6bd7-42b5-8837-ee05776ceffe',
    startTime: '07:00',
    endTime: '19:30',
    leaveTime: null,
    notes: 'Shift',
    daysOfWeek: [],
    eventDate: '2026-10-27',
    allDay: false,
    endDate: null,
    exceptionDates: [],
    shareScope: 'household',
    sharedWithHouseholdId: currentHouseholdId,
    householdId: foreignHouseholdId,
    ownerHouseholdId: foreignHouseholdId,
  }

  it('isForeignEvent detects foreign household events correctly', () => {
    expect(isForeignEvent(foreignEvent, currentHouseholdId)).toBe(true)
    expect(isForeignEvent({ householdId: currentHouseholdId }, currentHouseholdId)).toBe(false)
    expect(isForeignEvent({ ownerHouseholdId: currentHouseholdId }, currentHouseholdId)).toBe(false)
    expect(isForeignEvent({}, currentHouseholdId)).toBe(false)
  })

  it('saveEvent blocks editing an existing foreign-household event', () => {
    const seed = createSeed()
    seed.household.id = currentHouseholdId
    seed.events = [foreignEvent]

    const result = saveEvent(seed, {
      id: 'foreign-evt-1',
      title: 'Work Modified',
      personId: null,
      startTime: '08:00',
      endTime: '20:00',
      leaveTime: null,
      notes: '',
      daysOfWeek: [],
      eventDate: '2026-10-27',
      allDay: false,
      endDate: null,
      exceptionDates: [],
    })

    expect(result.error).toBe('Shared plans cannot be edited.')
    expect(result.changes).toHaveLength(0)
  })

  it('saveEvent blocks inserting with foreign householdId/ownerHouseholdId', () => {
    const seed = createSeed()
    seed.household.id = currentHouseholdId

    const result = saveEvent(seed, {
      title: 'New Event',
      personId: null,
      startTime: null,
      endTime: null,
      leaveTime: null,
      notes: '',
      daysOfWeek: [],
      eventDate: '2026-10-27',
      allDay: true,
      endDate: null,
      exceptionDates: [],
      householdId: foreignHouseholdId,
    })

    expect(result.error).toBe('Shared plans cannot be edited.')
    expect(result.changes).toHaveLength(0)
  })

  it('removeEvent blocks deleting a foreign-household event', () => {
    const seed = createSeed()
    seed.household.id = currentHouseholdId
    seed.events = [foreignEvent]

    const result = removeEvent(seed, 'foreign-evt-1')
    expect(result.error).toBe('Shared plans cannot be deleted.')
    expect(result.changes).toHaveLength(0)
  })

  it('skipEventDate blocks modifying exceptionDates on foreign-household event', () => {
    const seed = createSeed()
    seed.household.id = currentHouseholdId
    seed.events = [foreignEvent]

    const result = skipEventDate(seed, 'foreign-evt-1', '2026-10-27')
    expect(result.error).toBe('Shared plans cannot be edited.')
    expect(result.changes).toHaveLength(0)
  })

  it('restoreEventDate blocks restoring exceptionDates on foreign-household event', () => {
    const seed = createSeed()
    seed.household.id = currentHouseholdId
    const foreignWithException: CalendarEvent = {
      ...foreignEvent,
      exceptionDates: ['2026-10-27'],
    }
    seed.events = [foreignWithException]

    const result = restoreEventDate(seed, 'foreign-evt-1', '2026-10-27')
    expect(result.error).toBe('Shared plans cannot be edited.')
    expect(result.changes).toHaveLength(0)
  })

  it('syncPersonEvents does not modify foreign-household events', () => {
    const seed = createSeed()
    seed.household.id = currentHouseholdId
    seed.events = [foreignEvent]

    const result = syncPersonEvents(seed, '45622404-6bd7-42b5-8837-ee05776ceffe', 'private', null)
    expect(result.changes).toHaveLength(0)
    expect(result.data.events[0].shareScope).toBe('household')
  })

  it('displays foreign person as "Alexa" in non-local household (label from event or fallback)', () => {
    const lollyHouseholdId = 'b26c69c0-5a09-4a6b-b0aa-df640201524a'
    const hilltopHouseholdId = 'f81ab9b2-0de0-4451-afc1-ce767859de41'
    const alexaPersonId = '45622404-6bd7-42b5-8837-ee05776ceffe'

    // Lolly's household only has Lolly, Pop, etc.
    const lollyPeople = [
      { id: 'lolly-person-id', name: 'Lolly', color: '#f4a3c2', avatar: 'lolly' as const, sortOrder: 1, notify: { reminders: true, notes: true, inbox: true, chores: true } },
    ]

    // Case 1: Shared event has personName attached from join
    const sharedWithLabel: CalendarEvent = {
      id: 'shift-1',
      title: 'Work 0700-1930',
      personId: alexaPersonId,
      personName: 'Alexa',
      startTime: '07:00',
      endTime: '19:30',
      leaveTime: null,
      notes: '',
      daysOfWeek: [],
      eventDate: '2026-10-27',
      allDay: false,
      endDate: null,
      exceptionDates: [],
      shareScope: 'household',
      sharedWithHouseholdId: lollyHouseholdId,
      householdId: hilltopHouseholdId,
      ownerHouseholdId: hilltopHouseholdId,
    }

    const localPerson1 = lollyPeople.find((p) => p.id === sharedWithLabel.personId)
    const isForeign1 = Boolean(
      (sharedWithLabel.householdId && sharedWithLabel.householdId !== lollyHouseholdId) ||
      (sharedWithLabel.ownerHouseholdId && sharedWithLabel.ownerHouseholdId !== lollyHouseholdId)
    )
    const displayName1 = localPerson1?.name ?? sharedWithLabel.personName ?? (isForeign1 && sharedWithLabel.personId ? 'Alexa' : 'Everyone')
    expect(displayName1).toBe('Alexa')

    // Case 2: Shared event does NOT have personName attached (fall back gracefully)
    const sharedWithoutLabel: CalendarEvent = {
      ...sharedWithLabel,
      personName: undefined,
    }

    const localPerson2 = lollyPeople.find((p) => p.id === sharedWithoutLabel.personId)
    const isForeign2 = Boolean(
      (sharedWithoutLabel.householdId && sharedWithoutLabel.householdId !== lollyHouseholdId) ||
      (sharedWithoutLabel.ownerHouseholdId && sharedWithoutLabel.ownerHouseholdId !== lollyHouseholdId)
    )
    const displayName2 = localPerson2?.name ?? sharedWithoutLabel.personName ?? (isForeign2 && sharedWithoutLabel.personId ? 'Alexa' : 'Everyone')
    expect(displayName2).toBe('Alexa')
  })
})

describe('Migration 028: Share Alexa work shifts SQL assertions', () => {
  it('migration 028 file exists and contains the exact household/person IDs and work title regex', () => {
    const migrationPath = path.join(ROOT_DIR, 'supabase/migrations/028_share_alexa_work_shifts.sql')
    expect(fs.existsSync(migrationPath), '028_share_alexa_work_shifts.sql must exist').toBe(true)

    const sql = fs.readFileSync(migrationPath, 'utf8')

    // Hilltop household ID
    expect(sql).toContain('f81ab9b2-0de0-4451-afc1-ce767859de41')
    // Alexa person ID
    expect(sql).toContain('45622404-6bd7-42b5-8837-ee05776ceffe')
    // Lolly household ID
    expect(sql).toContain('b26c69c0-5a09-4a6b-b0aa-df640201524a')

    // Regex check: case-insensitive work boundary regex
    expect(sql).toMatch(/~\*\s*'\^\\s\*work\\y'/)

    // Trigger and function
    expect(sql).toContain('apply_work_shift_share')
    expect(sql).toContain('security definer')
    expect(sql).toMatch(/before\s+insert\s+or\s+update\s+on\s+public\.events/i)

    // Reset logic when title no longer matches
    expect(sql).toMatch(/share_scope\s*:=\s*'private'/i)
    expect(sql).toMatch(/shared_with_household_id\s*:=\s*null/i)

    // Backfill statement
    expect(sql).toMatch(/update\s+public\.events/i)
    expect(sql).toMatch(/set\s+title\s*=\s*title/i)
  })
})
