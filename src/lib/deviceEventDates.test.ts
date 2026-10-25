import { beforeEach, describe, expect, it } from 'vitest'
import {
  deviceAllDayEndDate,
  deviceEventDate,
  deviceEventDayOfWeek,
} from './deviceEventDates.ts'

describe('deviceEventDates', () => {
  beforeEach(() => {
    process.env.TZ = 'America/Chicago'
  })

  describe('deviceEventDate', () => {
    it('uses UTC date for all-day events', () => {
      // 1792540800000 = 2026-10-21T00:00:00.000Z
      expect(deviceEventDate(1792540800000, true)).toBe('2026-10-21')
      // 1792713600000 = 2026-10-23T00:00:00.000Z
      expect(deviceEventDate(1792713600000, true)).toBe('2026-10-23')
    })

    it('uses local date for timed events', () => {
      // In America/Chicago (CDT, UTC-5), 2026-10-21T00:00:00.000Z is 2026-10-20 19:00:00
      expect(deviceEventDate(1792540800000, false)).toBe('2026-10-20')
      // 2026-10-23T00:00:00.000Z is 2026-10-22 19:00:00 CDT
      expect(deviceEventDate(1792713600000, false)).toBe('2026-10-22')
    })
  })

  describe('deviceEventDayOfWeek', () => {
    it('uses UTC day of week for all-day events', () => {
      // 2026-10-21 is Wednesday (day 3)
      expect(deviceEventDayOfWeek(1792540800000, true)).toBe(3)
    })

    it('uses local day of week for timed events', () => {
      // In America/Chicago, 2026-10-20 is Tuesday (day 2)
      expect(deviceEventDayOfWeek(1792540800000, false)).toBe(2)
    })
  })

  describe('deviceAllDayEndDate', () => {
    it('returns null when end exclusive equals start date (single day)', () => {
      // start: 2026-10-21T00:00:00Z, end exclusive: 2026-10-22T00:00:00Z
      expect(deviceAllDayEndDate(1792540800000, 1792627200000)).toBeNull()
    })

    it('returns inclusive second day for a two-day span', () => {
      // start: 2026-10-21T00:00:00Z, end exclusive: 2026-10-23T00:00:00Z -> inclusive last day is 2026-10-22
      expect(deviceAllDayEndDate(1792540800000, 1792713600000)).toBe('2026-10-22')
    })

    it('returns null if endMs is missing or undefined', () => {
      expect(deviceAllDayEndDate(1792540800000, null)).toBeNull()
      expect(deviceAllDayEndDate(1792540800000, undefined)).toBeNull()
    })
  })
})
