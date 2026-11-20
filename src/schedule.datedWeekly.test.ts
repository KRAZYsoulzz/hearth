import { describe, expect, it } from 'vitest'
import { describeDays, eventsOnDate, isRepeating, occursOn } from './schedule.ts'
import { fromEvent } from './components/WeekView.tsx'
// @ts-expect-error .mjs lives in netlify/
import { buildIcs } from '../netlify/functions/ics.mjs'
import type { CalendarEvent } from './types.ts'

// Shapes copied from Lolly's Hearth after Ember's Nov 16 cleanup: a start date AND weekdays AND an end date.
function ev(title: string, eventDate: string | null, daysOfWeek: number[], endDate: string | null, extra: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: title.toLowerCase().replace(/\W+/g, '-'),
    title,
    personId: null,
    startTime: extra.allDay ? null : '09:00',
    endTime: null,
    leaveTime: null,
    notes: '',
    daysOfWeek,
    eventDate,
    allDay: false,
    endDate,
    exceptionDates: [],
    ...extra,
  }
}

const coffee = ev('Coffee Date', '2026-10-30', [5], '2028-12-31', { startTime: '05:30' })
const gymnastics = ev('Gymnastics', '2026-10-29', [4], '2027-12-31', { startTime: '18:00' })
const ketamine = ev('Ketamine', '2026-10-27', [2], '2026-12-29', { startTime: '08:00' })
const mealPlanning = ev('Meal Planning (Tea Time)', '2026-10-29', [4], '2028-12-31', { startTime: '20:30' })
const teaTime = ev('Tea Time & Journaling', '2026-10-23', [1, 2, 3, 5], '2028-12-31', { startTime: '20:30' })
const thanksgiving = ev('Thanksgiving Break', '2026-11-21', [0, 1, 2, 3, 4, 5, 6], '2026-11-29', { allDay: true })
const oneOff = ev('Dentist', '2026-11-18', [], null)
const plainWeekly = ev('Church', null, [0], null)

// Week of Sun Nov 15 – Sat Nov 21, 2026
const WEEK = ['2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21']
const ALL = [coffee, gymnastics, ketamine, mealPlanning, teaTime, thanksgiving, oneOff, plainWeekly]

function titlesOn(iso: string) {
  return eventsOnDate(ALL, iso).map((e) => e.title).sort()
}

describe('dated weekly plans (start date + weekdays) only show on their weekdays', () => {
  it('each weekday of the week gets only what belongs to it', () => {
    expect(titlesOn(WEEK[0])).toEqual(['Church'])
    expect(titlesOn(WEEK[1])).toEqual(['Tea Time & Journaling'])
    expect(titlesOn(WEEK[2])).toEqual(['Ketamine', 'Tea Time & Journaling'])
    expect(titlesOn(WEEK[3])).toEqual(['Dentist', 'Tea Time & Journaling'])
    expect(titlesOn(WEEK[4])).toEqual(['Gymnastics', 'Meal Planning (Tea Time)'])
    expect(titlesOn(WEEK[5])).toEqual(['Coffee Date', 'Tea Time & Journaling'])
    expect(titlesOn(WEEK[6])).toEqual(['Thanksgiving Break'])
  })

  it('Coffee Date is Fridays only, never before its start or after its end', () => {
    for (const iso of WEEK) expect(occursOn(coffee, iso)).toBe(iso === '2026-11-20')
    expect(occursOn(coffee, '2026-10-23')).toBe(false) // a Friday before the start date
    expect(occursOn(coffee, '2026-10-30')).toBe(true)
    expect(occursOn(coffee, '2029-01-05')).toBe(false) // a Friday after the end date
  })

  it('Ketamine stops after its end date', () => {
    expect(occursOn(ketamine, '2026-12-29')).toBe(true)
    expect(occursOn(ketamine, '2027-01-05')).toBe(false)
  })

  it('skipped dates still hide a dated weekly plan', () => {
    expect(occursOn({ ...gymnastics, exceptionDates: ['2026-11-19'] }, '2026-11-19')).toBe(false)
  })

  it('multi-day breaks with all seven days stay a plain range', () => {
    for (let d = 21; d <= 29; d += 1) expect(occursOn(thanksgiving, `2026-11-${d}`)).toBe(true)
    expect(occursOn(thanksgiving, '2026-11-30')).toBe(false)
    expect(isRepeating(thanksgiving)).toBe(false)
    expect(describeDays(thanksgiving)).toContain('–')
  })

  it('reads as a repeating plan, and the editor keeps it weekly when re-saved', () => {
    expect(isRepeating(coffee)).toBe(true)
    expect(describeDays(coffee)).toMatch(/^Fri/)
    const draft = fromEvent(coffee, '2026-11-20')
    expect(draft.justThisDate).toBe(false)
    expect(draft.days).toEqual([5])
    expect(fromEvent(thanksgiving, '2026-11-21').justThisDate).toBe(true)
    expect(fromEvent(oneOff, '2026-11-18').justThisDate).toBe(true)
  })

  it('calendar feed exports a weekly rule, not one entry per day', () => {
    const ics = buildIcs({
      name: 'Test',
      events: [{ ...coffee, personName: '' }],
      chores: [],
      meals: [],
    })
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=FR;UNTIL=20281231T235959')
    expect(ics).toContain('DTSTART;TZID=America/Chicago:20261030T053000')
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(1)
  })
})
