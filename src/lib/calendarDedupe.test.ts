import { describe, expect, it } from 'vitest'
import {
  buildDeviceExternalId,
  checkEventDedupe,
  findExistingByExternalId,
  isCrossDeviceDuplicate,
  isEventSyncIgnored,
  isLegacyManualDuplicate,
} from './calendarDedupe.ts'
import { eventsOnDate } from '../schedule.ts'
import { saveEvent } from './mutate.ts'
import { createSeed } from '../seed.ts'
import type { CalendarEvent } from '../types.ts'

describe('calendarDedupe pure helper', () => {
  describe('buildDeviceExternalId', () => {
    it('returns stable event id for one-off / non-recurring events', () => {
      const id = buildDeviceExternalId({
        id: 'flight-aa-1234',
        startDate: 1729864800000,
        isPartOfSeries: false,
      })
      expect(id).toBe('flight-aa-1234')
    })

    it('returns stable event id when isPartOfSeries is undefined or null', () => {
      expect(buildDeviceExternalId({ id: '101' })).toBe('101')
      expect(buildDeviceExternalId({ id: 102, isPartOfSeries: null })).toBe('102')
    })

    it('includes instance start timestamp for recurring instances', () => {
      const id = buildDeviceExternalId({
        id: 'weekly-sync-456',
        startDate: 1729864800000,
        isPartOfSeries: true,
      })
      expect(id).toBe('weekly-sync-456:1729864800000')
    })
  })

  describe('isEventSyncIgnored', () => {
    it('returns true if externalId is directly in syncIgnores', () => {
      expect(isEventSyncIgnored('evt-1', ['evt-1', 'evt-2'])).toBe(true)
    })

    it('returns true if any alternative externalId is in syncIgnores', () => {
      expect(isEventSyncIgnored('evt-1', ['evt-1:1729864800000'], ['evt-1:1729864800000'])).toBe(true)
    })

    it('returns false if not in syncIgnores', () => {
      expect(isEventSyncIgnored('evt-3', ['evt-1', 'evt-2'])).toBe(false)
    })
  })

  describe('isLegacyManualDuplicate', () => {
    const legacyFlightEvent: CalendarEvent = {
      id: 'legacy-flight-1',
      title: 'American Airlines Flight AA 1234',
      personId: null,
      startTime: '08:30',
      endTime: '11:45',
      leaveTime: null,
      notes: 'Terminal 3',
      daysOfWeek: [],
      eventDate: '2026-10-25',
      allDay: false,
      endDate: null,
      exceptionDates: [],
      source: 'manual',
      externalId: null,
      externalCalendarId: null,
    }

    it('detects duplicate for legacy manual row with same title, start, and end', () => {
      const candidate = {
        title: 'american airlines flight aa 1234',
        eventDate: '2026-10-25',
        startTime: '08:30:00',
        endTime: '11:45:00',
        allDay: false,
      }
      expect(isLegacyManualDuplicate(candidate, [legacyFlightEvent])).toBe(true)
    })

    it('does not match if start time differs (e.g. return flight)', () => {
      const returnFlight = {
        title: 'American Airlines Flight AA 1234',
        eventDate: '2026-10-25',
        startTime: '16:00',
        endTime: '19:15',
        allDay: false,
      }
      expect(isLegacyManualDuplicate(returnFlight, [legacyFlightEvent])).toBe(false)
    })

    it('does not match if end time differs', () => {
      const candidate = {
        title: 'American Airlines Flight AA 1234',
        eventDate: '2026-10-25',
        startTime: '08:30',
        endTime: '12:30',
        allDay: false,
      }
      expect(isLegacyManualDuplicate(candidate, [legacyFlightEvent])).toBe(false)
    })

    it('does not match if date differs', () => {
      const candidate = {
        title: 'American Airlines Flight AA 1234',
        eventDate: '2026-10-26',
        startTime: '08:30',
        endTime: '11:45',
        allDay: false,
      }
      expect(isLegacyManualDuplicate(candidate, [legacyFlightEvent])).toBe(false)
    })

    it('handles all-day legacy events correctly', () => {
      const legacyAllDay: CalendarEvent = {
        id: 'legacy-allday',
        title: 'Family Reunion',
        personId: null,
        startTime: null,
        endTime: null,
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-11-01',
        allDay: true,
        endDate: '2026-11-01',
        exceptionDates: [],
        source: 'manual',
        externalId: null,
      }

      expect(isLegacyManualDuplicate({
        title: 'Family Reunion',
        eventDate: '2026-11-01',
        startTime: null,
        endTime: null,
        allDay: true,
        endDate: '2026-11-01',
      }, [legacyAllDay])).toBe(true)

      expect(isLegacyManualDuplicate({
        title: 'Family Reunion',
        eventDate: '2026-11-01',
        startTime: '10:00',
        endTime: '12:00',
        allDay: false,
      }, [legacyAllDay])).toBe(false)
    })
  })

  describe('findExistingByExternalId', () => {
    const existing: CalendarEvent = {
      id: 'evt-1',
      title: 'Doctor',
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
      source: 'device',
      externalId: 'device-doc-123',
    }

    it('finds event by exact externalId', () => {
      expect(findExistingByExternalId('device-doc-123', [existing])).toBe(existing)
    })

    it('finds event by alternative externalId', () => {
      expect(findExistingByExternalId('legacy-doc-id', [existing], ['device-doc-123'])).toBe(existing)
    })

    it('returns undefined if not found', () => {
      expect(findExistingByExternalId('unmatched', [existing])).toBeUndefined()
    })
  })

  describe('checkEventDedupe', () => {
    const existingDeviceEvent: CalendarEvent = {
      id: 'device-row-1',
      title: 'Soccer Match',
      personId: null,
      startTime: '10:00',
      endTime: '11:30',
      leaveTime: null,
      notes: 'Field 4',
      daysOfWeek: [],
      eventDate: '2026-10-25',
      allDay: false,
      endDate: null,
      exceptionDates: [],
      source: 'device',
      externalId: 'dev-soccer-1',
    }

    const legacyManualEvent: CalendarEvent = {
      id: 'manual-row-1',
      title: 'American Airlines Flight AA 1234',
      personId: null,
      startTime: '08:30',
      endTime: '11:45',
      leaveTime: null,
      notes: '',
      daysOfWeek: [],
      eventDate: '2026-10-25',
      allDay: false,
      endDate: null,
      exceptionDates: [],
      source: 'manual',
      externalId: null,
    }

    it('returns skip_ignored when externalId is in syncIgnores', () => {
      const res = checkEventDedupe(
        {
          externalId: 'deleted-device-id',
          title: 'Cancelled Meeting',
          eventDate: '2026-10-25',
          startTime: '09:00',
          endTime: '10:00',
          allDay: false,
          notes: '',
        },
        [existingDeviceEvent],
        ['deleted-device-id'],
      )
      expect(res.action).toBe('skip_ignored')
    })

    it('returns skip_duplicate on unchanged external_id event', () => {
      const res = checkEventDedupe(
        {
          externalId: 'dev-soccer-1',
          title: 'Soccer Match',
          eventDate: '2026-10-25',
          startTime: '10:00',
          endTime: '11:30',
          allDay: false,
          notes: 'Field 4',
        },
        [existingDeviceEvent],
        [],
      )
      expect(res.action).toBe('skip_duplicate')
      if (res.action === 'skip_duplicate') {
        expect(res.reason).toBe('external_id')
      }
    })

    it('returns update when existing external_id event has modified details', () => {
      const res = checkEventDedupe(
        {
          externalId: 'dev-soccer-1',
          title: 'Soccer Match (Rescheduled)',
          eventDate: '2026-10-25',
          startTime: '13:00',
          endTime: '14:30',
          allDay: false,
          notes: 'Field 7',
        },
        [existingDeviceEvent],
        [],
      )
      expect(res.action).toBe('update')
      if (res.action === 'update') {
        expect(res.existing.id).toBe('device-row-1')
      }
    })

    it('returns skip_duplicate with legacy_manual reason for legacy rows saved as manual', () => {
      const res = checkEventDedupe(
        {
          externalId: 'dev-aa-flight-1',
          title: 'American Airlines Flight AA 1234',
          eventDate: '2026-10-25',
          startTime: '08:30',
          endTime: '11:45',
          allDay: false,
          notes: '',
        },
        [legacyManualEvent],
        [],
      )
      expect(res.action).toBe('skip_duplicate')
      if (res.action === 'skip_duplicate') {
        expect(res.reason).toBe('legacy_manual')
      }
    })

    it('returns insert for completely new event', () => {
      const res = checkEventDedupe(
        {
          externalId: 'dev-concert-99',
          title: 'Symphony Concert',
          eventDate: '2026-10-28',
          startTime: '19:00',
          endTime: '21:00',
          allDay: false,
          notes: 'Hall A',
        },
        [existingDeviceEvent, legacyManualEvent],
        [],
      )
      expect(res.action).toBe('insert')
    })

    it('candidate all-day Work 2026-10-26 with manual Work 06:00-20:00 on 2026-10-26 -> skip manual_override', () => {
      const manualEvent: CalendarEvent = {
        id: 'manual-work-26',
        title: 'Work',
        personId: null,
        startTime: '06:00',
        endTime: '20:00',
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-26',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'manual',
        externalId: null,
      }

      const res = checkEventDedupe(
        {
          externalId: 'dev-work-26',
          title: 'Work',
          eventDate: '2026-10-26',
          startTime: null,
          endTime: null,
          allDay: true,
        },
        [manualEvent],
        [],
      )
      expect(res).toEqual({ action: 'skip_duplicate', reason: 'manual_override' })
    })

    it('skips with manual_override even when preventDuplicates is false', () => {
      const manualEvent: CalendarEvent = {
        id: 'manual-work-26',
        title: 'Work',
        personId: null,
        startTime: '06:00',
        endTime: '20:00',
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-26',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'manual',
        externalId: null,
      }

      const res = checkEventDedupe(
        {
          externalId: 'dev-work-26',
          title: 'Work',
          eventDate: '2026-10-26',
          startTime: null,
          endTime: null,
          allDay: true,
        },
        [manualEvent],
        [],
        { preventDuplicates: false },
      )
      expect(res).toEqual({ action: 'skip_duplicate', reason: 'manual_override' })
    })

    it('existing device row externalId 443:1792713600000 at 2026-10-22 updating to 2026-10-23 where manual Work exists on 10/23 -> skip manual_override', () => {
      const existingDeviceRow: CalendarEvent = {
        id: 'device-work-row',
        title: 'Work',
        personId: null,
        startTime: null,
        endTime: null,
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-22',
        allDay: true,
        endDate: null,
        exceptionDates: [],
        source: 'device',
        externalId: '443:1792713600000',
      }

      const manualEventOn23: CalendarEvent = {
        id: 'manual-work-23',
        title: 'Work',
        personId: null,
        startTime: '06:00',
        endTime: '20:00',
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-23',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'manual',
        externalId: null,
      }

      const res = checkEventDedupe(
        {
          externalId: '443:1792713600000',
          title: 'Work',
          eventDate: '2026-10-23',
          startTime: null,
          endTime: null,
          allDay: true,
        },
        [existingDeviceRow, manualEventOn23],
        [],
      )
      expect(res).toEqual({ action: 'skip_duplicate', reason: 'manual_override' })
    })

    it('same device row with no manual on new date -> update', () => {
      const existingDeviceRow: CalendarEvent = {
        id: 'device-work-row',
        title: 'Work',
        personId: null,
        startTime: null,
        endTime: null,
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-22',
        allDay: true,
        endDate: null,
        exceptionDates: [],
        source: 'device',
        externalId: '443:1792713600000',
      }

      const res = checkEventDedupe(
        {
          externalId: '443:1792713600000',
          title: 'Work',
          eventDate: '2026-10-23',
          startTime: null,
          endTime: null,
          allDay: true,
        },
        [existingDeviceRow],
        [],
      )
      expect(res.action).toBe('update')
      if (res.action === 'update') {
        expect(res.existing.id).toBe('device-work-row')
      }
    })

    it('device row with changed endDate -> update (e.g. clearing outdated endDate on single-day event)', () => {
      const existingDeviceRow: CalendarEvent = {
        id: 'device-halloween-row',
        title: 'Halloween',
        personId: null,
        startTime: null,
        endTime: null,
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-31',
        allDay: true,
        endDate: '2026-10-31',
        exceptionDates: [],
        source: 'device',
        externalId: 'ext-halloween',
      }

      const res = checkEventDedupe(
        {
          externalId: 'ext-halloween',
          title: 'Halloween',
          eventDate: '2026-10-31',
          startTime: null,
          endTime: null,
          allDay: true,
          endDate: null,
        },
        [existingDeviceRow],
        [],
      )
      expect(res.action).toBe('update')
      if (res.action === 'update') {
        expect(res.existing.id).toBe('device-halloween-row')
      }
    })

    it('ignored external id -> skip_ignored', () => {
      const manualEvent: CalendarEvent = {
        id: 'manual-work-1',
        title: 'Work',
        personId: null,
        startTime: '06:00',
        endTime: '20:00',
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-26',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'manual',
        externalId: null,
      }

      const res = checkEventDedupe(
        {
          externalId: 'ignored-work-id',
          title: 'Work',
          eventDate: '2026-10-26',
          startTime: null,
          endTime: null,
          allDay: true,
        },
        [manualEvent],
        ['ignored-work-id'],
      )
      expect(res.action).toBe('skip_ignored')
    })
  })

  describe('saveEvent mutate integration', () => {
    it('writes source=device, externalId, and externalCalendarId correctly', () => {
      const data = createSeed()
      const result = saveEvent(data, {
        title: 'Team Sync',
        personId: null,
        startTime: '14:00',
        endTime: '15:00',
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-26',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'device',
        externalId: 'ext-team-sync-1',
        externalCalendarId: 'cal-google-work',
      })

      expect(result.error).toBeUndefined()
      expect(result.changes).toHaveLength(1)
      const change = result.changes[0]
      expect(change.type).toBe('insert')
      if (change.type === 'insert') {
        expect(change.row.source).toBe('device')
        expect(change.row.external_id).toBe('ext-team-sync-1')
        expect(change.row.external_calendar_id).toBe('cal-google-work')
      }
      const saved = result.data.events.find((e) => e.externalId === 'ext-team-sync-1')
      expect(saved).toBeDefined()
      expect(saved?.source).toBe('device')
      expect(saved?.externalId).toBe('ext-team-sync-1')
      expect(saved?.externalCalendarId).toBe('cal-google-work')
    })

    it('dedupes on externalId without re-inserting when id is not provided', () => {
      const data = createSeed()
      const firstSave = saveEvent(data, {
        title: 'Lunch Meeting',
        personId: null,
        startTime: '12:00',
        endTime: '13:00',
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-26',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'device',
        externalId: 'ext-lunch-1',
      })

      expect(firstSave.data.events.filter((e) => e.externalId === 'ext-lunch-1')).toHaveLength(1)

      // Saving same externalId without id should update, not insert duplicate
      const secondSave = saveEvent(firstSave.data, {
        title: 'Lunch Meeting (Cafe)',
        personId: null,
        startTime: '12:30',
        endTime: '13:30',
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-26',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'device',
        externalId: 'ext-lunch-1',
      })

      expect(secondSave.data.events.filter((e) => e.externalId === 'ext-lunch-1')).toHaveLength(1)
      const change = secondSave.changes[0]
      expect(change.type).toBe('update')
      expect(secondSave.data.events.find((e) => e.externalId === 'ext-lunch-1')?.title).toBe('Lunch Meeting (Cafe)')
    })

    it('skips insert if externalId is in syncIgnores', () => {
      const data = createSeed()
      data.syncIgnores = ['ignored-flight-1']

      const result = saveEvent(data, {
        title: 'American Airlines Flight 1',
        personId: null,
        startTime: '08:00',
        endTime: '11:00',
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-25',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'device',
        externalId: 'ignored-flight-1',
      })

      expect(result.changes).toHaveLength(0)
      expect(result.data.events.find((e) => e.externalId === 'ignored-flight-1')).toBeUndefined()
    })

    it('skips device insert if a legacy manual row exists with same title+start+end', () => {
      const data = createSeed()
      data.events.push({
        id: 'legacy-row',
        title: 'American Airlines Flight 999',
        personId: null,
        startTime: '08:00',
        endTime: '11:00',
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-25',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'manual',
        externalId: null,
        externalCalendarId: null,
      })

      const result = saveEvent(data, {
        title: 'American Airlines Flight 999',
        personId: null,
        startTime: '08:00',
        endTime: '11:00',
        leaveTime: null,
        notes: '',
        daysOfWeek: [],
        eventDate: '2026-10-25',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'device',
        externalId: 'dev-flight-999',
      })

      // Must be skipped as duplicate
      expect(result.changes).toHaveLength(0)
      expect(result.data.events.find((e) => e.externalId === 'dev-flight-999')).toBeUndefined()
    })
  })

  describe('cross-phone / multi-calendar & display dedupe', () => {
    it('skips duplicate device event synced from a second phone with a different externalId', () => {
      const phoneAEvent: CalendarEvent = {
        id: 'row-phone-a',
        title: 'Pay Day',
        personId: 'p-1',
        startTime: '23:00',
        endTime: '00:00',
        leaveTime: null,
        notes: '📅 shared@gmail.com',
        daysOfWeek: [],
        eventDate: '2026-12-04',
        allDay: false,
        endDate: null,
        exceptionDates: [],
        source: 'device',
        externalId: '16:1796446800000',
        externalCalendarId: '8',
      }

      expect(
        isCrossDeviceDuplicate(
          {
            title: 'Pay Day',
            eventDate: '2026-12-04',
            startTime: '23:00',
            endTime: '00:00',
            allDay: false,
          },
          [phoneAEvent],
        ),
      ).toBe(true)

      const res = checkEventDedupe(
        {
          externalId: '71:1796446800000',
          title: 'Pay Day',
          eventDate: '2026-12-04',
          startTime: '23:00',
          endTime: '00:00',
          allDay: false,
        },
        [phoneAEvent],
        [],
        { preventDuplicates: true },
      )
      expect(res.action).toBe('skip_duplicate')
    })

    it('skips generic synced "No school" when manual "No School: Thanksgiving Break" exists', () => {
      const manualHoliday: CalendarEvent = {
        id: 'manual-thanksgiving',
        title: 'No School: Thanksgiving Break',
        personId: 'p-kid',
        startTime: null,
        endTime: null,
        leaveTime: null,
        notes: 'District closed',
        daysOfWeek: [],
        eventDate: '2026-11-26',
        allDay: true,
        endDate: null,
        exceptionDates: [],
        source: 'manual',
        externalId: null,
      }

      const res = checkEventDedupe(
        {
          externalId: '412',
          title: 'No school',
          eventDate: '2026-11-26',
          startTime: null,
          endTime: null,
          allDay: true,
        },
        [manualHoliday],
        [],
        { preventDuplicates: true },
      )
      expect(res.action).toBe('skip_duplicate')
    })

    it('eventsOnDate collapses duplicate Pay Day/PayDay, generic No school, and hides repeating School on No School days', () => {
      const events: CalendarEvent[] = [
        {
          id: 'school-rep',
          title: 'School',
          personId: 'p-kid',
          startTime: '08:00',
          endTime: '15:35',
          leaveTime: null,
          notes: '',
          daysOfWeek: [1, 2, 3, 4, 5],
          eventDate: null,
          allDay: false,
          endDate: null,
          exceptionDates: [],
          source: 'manual',
        },
        {
          id: 'no-school-dev',
          title: 'No school',
          personId: 'p-mom',
          startTime: null,
          endTime: null,
          leaveTime: null,
          notes: '',
          daysOfWeek: [],
          eventDate: '2026-12-18',
          allDay: true,
          endDate: '2027-01-05',
          exceptionDates: [],
          source: 'device',
          externalId: '422',
        },
        {
          id: 'no-school-man',
          title: 'No School: Student Holiday',
          personId: 'p-kid',
          startTime: null,
          endTime: null,
          leaveTime: null,
          notes: '',
          daysOfWeek: [],
          eventDate: '2026-12-18',
          allDay: true,
          endDate: null,
          exceptionDates: [],
          source: 'manual',
        },
        {
          id: 'pay-1',
          title: 'Pay Day',
          personId: 'p-dad',
          startTime: '23:00',
          endTime: '00:00',
          leaveTime: null,
          notes: '',
          daysOfWeek: [],
          eventDate: '2026-12-18',
          allDay: false,
          endDate: null,
          exceptionDates: [],
          source: 'device',
          externalId: '16:1797656400000',
        },
        {
          id: 'pay-2',
          title: 'PayDay',
          personId: 'p-mom',
          startTime: '13:30',
          endTime: '14:30',
          leaveTime: null,
          notes: '',
          daysOfWeek: [],
          eventDate: '2026-12-18',
          allDay: false,
          endDate: null,
          exceptionDates: [],
          source: 'device',
          externalId: '79:1797622200000',
        },
      ]

      const dec18 = eventsOnDate(events, '2026-12-18')
      expect(dec18.map((e) => e.title)).toEqual(['No School: Student Holiday', 'PayDay'])
    })
  })
})
