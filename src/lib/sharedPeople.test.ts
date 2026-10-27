import { describe, expect, it } from 'vitest'
import { resolveSharedPeople } from './sharedPeople.ts'
import { filterHiddenEvents } from './hiddenEvents.ts'
import { eventsOnDate } from '../schedule.ts'
import type { CalendarEvent, Person } from '../types.ts'

const LOLLY = 'hh-lolly'
const HILLTOP = 'hh-hilltop'
const HILLTOP_ALEXA = 'p-hilltop-alexa'
const person = (id: string, name: string): Person => ({ id, name, color: '#123456', avatar: 'alexa', sortOrder: 0, notify: { reminders: false, notes: false, inbox: false, chores: false } } as unknown as Person)
const people = [person('p-lolly', 'Lolly'), person('p-alexa-local', 'Alexa'), person('p-granny', 'Granny')]

function ev(id: string, over: Partial<CalendarEvent>): CalendarEvent {
  return {
    id, title: 'Work', personId: HILLTOP_ALEXA, startTime: null, endTime: null, leaveTime: null, notes: '',
    daysOfWeek: [], eventDate: '2026-11-02', allDay: true, endDate: null, exceptionDates: [],
    shareScope: 'household', sharedWithHouseholdId: LOLLY, sharedWithHouseholdIds: [],
    householdId: HILLTOP, ownerHouseholdId: HILLTOP, source: 'device', ...over,
  } as unknown as CalendarEvent
}

const shifts = Array.from({ length: 17 }, (_, i) => ev(`w${i}`, { eventDate: `2026-11-${String(i + 1).padStart(2, '0')}` }))
const local = [ev('g1', { title: 'Doctor', personId: 'p-granny', householdId: LOLLY, ownerHouseholdId: LOLLY, shareScope: 'private' })]

describe('resolveSharedPeople', () => {
  it('maps a shared event person to the local person with the same name', () => {
    const [out] = resolveSharedPeople([shifts[0]], people, [{ id: HILLTOP_ALEXA, name: 'alexa ' }], LOLLY)
    expect(out.personId).toBe('p-alexa-local')
    expect(out.sourcePersonId).toBe(HILLTOP_ALEXA)
    expect(out.personName).toBe('Alexa')
  })

  it("keeps all 17 Work shifts under local Alexa's chip filter and drops others", () => {
    const out = resolveSharedPeople([...shifts, ...local], people, [{ id: HILLTOP_ALEXA, name: 'Alexa' }], LOLLY)
    const filtered = out.filter((e) => !e.personId || e.personId === 'p-alexa-local')
    expect(filtered).toHaveLength(17)
    expect(filtered.every((e) => e.title === 'Work')).toBe(true)
    expect(eventsOnDate(filtered, '2026-11-02')).toHaveLength(1)
  })

  it('leaves events unmapped when no local name matches', () => {
    const [out] = resolveSharedPeople([shifts[0]], people, [{ id: HILLTOP_ALEXA, name: 'Zed' }], LOLLY)
    expect(out.personId).toBe(HILLTOP_ALEXA)
    expect(out.personName).toBe('Zed')
  })

  it('never remaps events owned by the viewer household', () => {
    const own = ev('o1', { householdId: LOLLY, ownerHouseholdId: LOLLY })
    const [out] = resolveSharedPeople([own], people, [{ id: HILLTOP_ALEXA, name: 'Alexa' }], LOLLY)
    expect(out.personId).toBe(HILLTOP_ALEXA)
  })

  it('still hides UBC titles', () => {
    const out = resolveSharedPeople(filterHiddenEvents([ev('u1', { title: 'MBU UBC Meeting' }), shifts[0]]), people, [{ id: HILLTOP_ALEXA, name: 'Alexa' }], LOLLY)
    expect(out.map((e) => e.id)).toEqual(['w0'])
  })
})

describe('migration 029', () => {
  it('is security definer with fixed search_path, member-gated, authenticated only', async () => {
    const fs = await import('node:fs')
    const sql = fs.readFileSync('supabase/migrations/029_shared_event_people.sql', 'utf8')
    expect(sql).toMatch(/security definer/i)
    expect(sql).toMatch(/set search_path = ''/i)
    expect(sql).toMatch(/private\.is_member\(hh\)/)
    expect(sql).toMatch(/returns table \(person_id uuid, name text\)/i)
    expect(sql).toMatch(/revoke all on function public\.shared_event_people\(uuid\) from public, anon/i)
    expect(sql).toMatch(/grant execute on function public\.shared_event_people\(uuid\) to authenticated/i)
  })
})
