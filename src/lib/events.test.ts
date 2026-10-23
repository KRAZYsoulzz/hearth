import { beforeAll, describe, expect, it, vi } from 'vitest'

beforeAll(() => {
  if (typeof globalThis.WebSocket === 'undefined') {
    globalThis.WebSocket = class {} as unknown as typeof WebSocket
  }
})

vi.mock('./supabase.ts', () => ({
  supabase: {},
  fetchOtherHouseholds: vi.fn().mockResolvedValue([]),
}))

import { blank } from '../components/WeekView.tsx'
import { createSeed } from '../seed.ts'
import { saveEvent } from './mutate.ts'

describe('WeekView event creation and upsert', () => {
  it('blank() generates a unique id and sets isNew to true', () => {
    const draft1 = blank('2026-10-23')
    const draft2 = blank('2026-10-23')

    expect(draft1.id).toBeDefined()
    expect(draft1.isNew).toBe(true)
    expect(draft2.id).toBeDefined()
    expect(draft2.isNew).toBe(true)
    expect(draft1.id).not.toBe(draft2.id)
    // UUID v4 format verification
    expect(draft1.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  })

  it('saveEvent inserts an event with pre-generated id if not already present', () => {
    const data = createSeed()
    const id = crypto.randomUUID()
    const result = saveEvent(data, {
      id,
      title: 'Dentist Appointment',
      personId: null,
      startTime: '10:00',
      endTime: '11:00',
      leaveTime: null,
      notes: '',
      daysOfWeek: [],
      eventDate: '2026-10-23',
      allDay: false,
      endDate: null,
      exceptionDates: [],
    })

    expect(result.error).toBeUndefined()
    expect(result.changes).toHaveLength(1)
    expect(result.changes[0].type).toBe('insert')
    if (result.changes[0].type === 'insert') {
      expect(result.changes[0].row.id).toBe(id)
    }
    const inserted = result.data.events.find((e) => e.id === id)
    expect(inserted).toBeDefined()
    expect(inserted?.title).toBe('Dentist Appointment')
  })

  it('saveEvent idempotently updates on identical id (no duplicate inserted on second save)', () => {
    const data = createSeed()
    const id = crypto.randomUUID()
    const input = {
      id,
      title: 'Soccer Practice',
      personId: null,
      startTime: '16:00',
      endTime: '17:00',
      leaveTime: null,
      notes: '',
      daysOfWeek: [],
      eventDate: '2026-10-23',
      allDay: false,
      endDate: null,
      exceptionDates: [],
    }

    // First call (initial save)
    const result1 = saveEvent(data, input)
    expect(result1.error).toBeUndefined()
    expect(result1.changes[0].type).toBe('insert')
    const countAfterFirst = result1.data.events.filter((e) => e.id === id).length
    expect(countAfterFirst).toBe(1)

    // Second call with same id (simulating double-tap / retry against resulting state)
    const result2 = saveEvent(result1.data, {
      ...input,
      title: 'Soccer Practice (Updated)',
    })
    expect(result2.error).toBeUndefined()
    expect(result2.changes[0].type).toBe('update')
    const countAfterSecond = result2.data.events.filter((e) => e.id === id).length
    expect(countAfterSecond).toBe(1)
    expect(result2.data.events.find((e) => e.id === id)?.title).toBe('Soccer Practice (Updated)')
  })

  it('saveEvent produces event_shares insert rows when multi-household sharing is selected', () => {
    const data = createSeed()
    const id = crypto.randomUUID()
    const h1 = crypto.randomUUID()
    const h2 = crypto.randomUUID()

    const result = saveEvent(data, {
      id,
      title: 'Joint Family Picnic',
      personId: null,
      startTime: '12:00',
      endTime: '15:00',
      leaveTime: null,
      notes: 'Bring drinks',
      daysOfWeek: [],
      eventDate: '2026-10-24',
      allDay: false,
      endDate: null,
      exceptionDates: [],
      sharedWithHouseholdIds: [h1, h2],
    })

    expect(result.error).toBeUndefined()
    const savedEvent = result.data.events.find((e) => e.id === id)
    expect(savedEvent).toBeDefined()
    expect(savedEvent?.shareScope).toBe('multi')
    expect(savedEvent?.sharedWithHouseholdId).toBeNull()
    expect(savedEvent?.sharedWithHouseholdIds).toEqual([h1, h2])

    // Should produce 1 insert for events, and 2 inserts for event_shares
    const eventChanges = result.changes.filter((c) => 'table' in c && c.table === 'events')
    expect(eventChanges).toHaveLength(1)
    expect(eventChanges[0].type).toBe('insert')
    if (eventChanges[0].type === 'insert') {
      expect(eventChanges[0].row.share_scope).toBe('multi')
      expect(eventChanges[0].row.shared_with_household_id).toBeNull()
    }

    const shareChanges = result.changes.filter((c) => 'table' in c && c.table === 'event_shares')
    expect(shareChanges).toHaveLength(2)
    expect(shareChanges.every((c) => c.type === 'insert')).toBe(true)
    const insertedHhIds = shareChanges.map((c) => c.type === 'insert' && c.row.household_id)
    expect(insertedHhIds).toContain(h1)
    expect(insertedHhIds).toContain(h2)
  })

  it('saveEvent writes/replaces event_shares rows (insert and delete changes) on update', () => {
    const data = createSeed()
    const id = crypto.randomUUID()
    const h1 = crypto.randomUUID()
    const h2 = crypto.randomUUID()
    const h3 = crypto.randomUUID()

    // Initially shared with h1, h2
    const initial = saveEvent(data, {
      id,
      title: 'Joint Camping',
      personId: null,
      startTime: null,
      endTime: null,
      leaveTime: null,
      notes: '',
      daysOfWeek: [],
      eventDate: '2026-10-25',
      allDay: true,
      endDate: null,
      exceptionDates: [],
      sharedWithHouseholdIds: [h1, h2],
    })

    // Update to share with h2, h3 (h1 removed, h3 added)
    const updated = saveEvent(initial.data, {
      id,
      title: 'Joint Camping (Updated)',
      personId: null,
      startTime: null,
      endTime: null,
      leaveTime: null,
      notes: '',
      daysOfWeek: [],
      eventDate: '2026-10-25',
      allDay: true,
      endDate: null,
      exceptionDates: [],
      sharedWithHouseholdIds: [h2, h3],
    })

    expect(updated.error).toBeUndefined()
    const shareChanges = updated.changes.filter((c) => 'table' in c && c.table === 'event_shares')
    expect(shareChanges).toHaveLength(2)

    const deleteChange = shareChanges.find((c) => c.type === 'delete')
    expect(deleteChange).toBeDefined()
    if (deleteChange && deleteChange.type === 'delete') {
      expect(deleteChange.householdId).toBe(h1)
    }

    const insertChange = shareChanges.find((c) => c.type === 'insert')
    expect(insertChange).toBeDefined()
    if (insertChange && insertChange.type === 'insert') {
      expect(insertChange.row.household_id).toBe(h3)
    }

    const event = updated.data.events.find((e) => e.id === id)
    expect(event?.sharedWithHouseholdIds).toEqual([h2, h3])
  })

  it('never writes global when global shareScope is passed', () => {
    const data = createSeed()
    const id = crypto.randomUUID()
    const h1 = crypto.randomUUID()
    const h2 = crypto.randomUUID()

    const result = saveEvent(data, {
      id,
      title: 'Legacy Global Event',
      personId: null,
      startTime: null,
      endTime: null,
      leaveTime: null,
      notes: '',
      daysOfWeek: [],
      eventDate: '2026-10-25',
      allDay: true,
      endDate: null,
      exceptionDates: [],
      shareScope: 'global',
      sharedWithHouseholdIds: [h1, h2],
    })

    expect(result.error).toBeUndefined()
    const event = result.data.events.find((e) => e.id === id)
    expect(event?.shareScope).toBe('multi')

    const eventChange = result.changes.find((c) => 'table' in c && c.table === 'events')
    if (eventChange && eventChange.type === 'insert') {
      expect(eventChange.row.share_scope).toBe('multi')
    }
  })
})
