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
})
