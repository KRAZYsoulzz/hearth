import { describe, expect, it, vi } from 'vitest'
import { householdDateISO, resolveTimeZone } from '../dates.ts'
import { formatPlaceLabel, searchLocations } from './geocode.ts'
import { updateHouseholdSettings } from './mutate.ts'
// @ts-expect-error .mjs lives in netlify/
import { buildIcs } from '../../netlify/functions/ics.mjs'
import type { Data } from '../types.ts'

function baseData(): Data {
  return {
    household: {
      id: '11111111-2222-3333-4444-555555555555',
      name: 'Maple House',
      assistantName: 'Barnaby',
      debriefStyle: 'detailed',
      debriefIncludeTomorrow: true,
      honeyDoLabel: 'Honey-Do List',
      showNutrition: true,
      bannerPhotoPath: null,
      locationName: null,
      latitude: null,
      longitude: null,
      timezone: null,
    },
    people: [],
    chores: [],
    instances: [],
    meals: [],
    groceries: [],
    events: [],
    messages: [],
    notes: [],
    reminders: [],
    recipes: [],
    pushDevices: [],
    calendarFeeds: [],
    syncIgnores: [],
    honeyDoItems: [],
    honeyDoDetails: [],
  }
}

describe('geocode & household settings', () => {
  it('formats US states with abbreviations and filters by state qualifier', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          results: [
            { name: 'Austin', admin1: 'Minnesota', country_code: 'US', latitude: 43.6666, longitude: -92.9746, timezone: 'America/Chicago' },
            { name: 'Austin', admin1: 'Texas', country_code: 'US', latitude: 30.26715, longitude: -97.74306, timezone: 'America/Chicago' },
          ],
        }),
        { status: 200 },
      ),
    )

    const places = await searchLocations('Austin, TX', mockFetch as unknown as typeof fetch)
    expect(places).toHaveLength(1)
    expect(places[0]).toEqual({
      label: 'Austin, TX',
      latitude: 30.26715,
      longitude: -97.74306,
      timezone: 'America/Chicago',
    })
    expect(formatPlaceLabel({ name: 'Toronto', admin1: 'Ontario', country_code: 'CA' })).toBe('Toronto, Ontario, CA')
  })

  it('computes householdDateISO in non-Central timezones and falls back on invalid zones', () => {
    // 2026-11-23T04:30:00Z is Nov 22 in Chicago/LA, but already Nov 23 in London
    expect(householdDateISO('2026-11-23T04:30:00Z', 'America/Los_Angeles')).toBe('2026-11-22')
    expect(householdDateISO('2026-11-23T04:30:00Z', 'America/New_York')).toBe('2026-11-22')
    expect(householdDateISO('2026-11-23T05:30:00Z', 'America/New_York')).toBe('2026-11-23')
    expect(householdDateISO('2026-11-23T05:30:00Z', 'America/Chicago')).toBe('2026-11-22')
    expect(resolveTimeZone('Not/A_Zone')).toBe('America/Chicago')
  })

  it('updates honeyDoLabel, location, and timezone in updateHouseholdSettings and validates lat/lon pair', () => {
    const ok = updateHouseholdSettings(baseData(), {
      honeyDoLabel: 'Fix-It List',
      locationName: 'Seattle, WA',
      latitude: 47.6062,
      longitude: -122.3321,
      timezone: 'America/Los_Angeles',
    })
    expect(ok.error).toBeUndefined()
    expect(ok.data.household.honeyDoLabel).toBe('Fix-It List')
    expect(ok.data.household.locationName).toBe('Seattle, WA')
    expect(ok.data.household.timezone).toBe('America/Los_Angeles')

    const bad = updateHouseholdSettings(baseData(), { latitude: 47.6, longitude: null })
    expect(bad.error).toBeTruthy()
  })

  it('uses custom household timezone in buildIcs when provided', () => {
    const ics = buildIcs({
      name: 'Maple House',
      timeZone: 'America/New_York',
      events: [
        {
          id: 'e1',
          title: 'Soccer',
          personName: '',
          startTime: '17:00',
          endTime: '18:00',
          leaveTime: null,
          notes: '',
          daysOfWeek: [],
          eventDate: '2026-11-25',
          allDay: false,
          endDate: null,
          exceptionDates: [],
        },
      ],
      chores: [],
      meals: [],
    })
    expect(ics).toContain('X-WR-TIMEZONE:America/New_York')
    expect(ics).toContain('DTSTART;TZID=America/New_York:20261125T170000')
  })
})
