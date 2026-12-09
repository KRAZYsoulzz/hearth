import { describe, expect, it } from 'vitest'
import { bannersFor, BANNER_CONFIG, BANNER_MANIFEST, getChicagoDateISO, isBannerEnabled, pickBanner, type BannerEntry } from './banner.ts'

describe('banner household gating', () => {
  it('enables banner only for Hilltop Hearth id', () => {
    expect(isBannerEnabled('f81ab9b2-0de0-4451-afc1-ce767859de41')).toBe(true)
    expect(isBannerEnabled(BANNER_CONFIG.householdId)).toBe(true)
  })

  it('disables banner for Lolly\'s Hearth and other households', () => {
    expect(isBannerEnabled('b26c69c0-5a09-4a6b-b0aa-df640201524a')).toBe(true)
    expect(isBannerEnabled('some-random-id')).toBe(false)
    expect(isBannerEnabled(null)).toBe(false)
    expect(isBannerEnabled(undefined)).toBe(false)
  })
})

describe('getChicagoDateISO', () => {
  it('correctly formats dates in America/Chicago time zone', () => {
    // 2026-11-01T04:30Z is 2026-10-31 23:30 in CDT (UTC-5)
    expect(getChicagoDateISO('2026-11-01T04:30:00Z')).toBe('2026-10-31')

    // 2026-11-01T06:00Z is 2026-11-01 01:00 in CDT (UTC-5)
    expect(getChicagoDateISO('2026-11-01T06:00:00Z')).toBe('2026-11-01')

    // 2027-01-01T05:30Z is 2026-12-31 23:30 in CST (UTC-6)
    expect(getChicagoDateISO('2027-01-01T05:30:00Z')).toBe('2026-12-31')

    // 2027-01-01T06:30Z is 2027-01-01 00:30 in CST (UTC-6)
    expect(getChicagoDateISO('2027-01-01T06:30:00Z')).toBe('2027-01-01')
  })
})

describe('pickBanner selector', () => {
  const sampleManifest: BannerEntry[] = BANNER_MANIFEST

  it('handles Sat->Sun week edges with CT late-night times', () => {
    // 2026-11-01T04:30Z is 2026-10-31 23:30 in CT -> Saturday night Oct 31 -> Week 01
    const lateSatResult = pickBanner(sampleManifest, '2026-11-01T04:30:00Z')
    expect(lateSatResult?.file).toBe('week-01')
    expect(lateSatResult?.title).toBe('Halloween Week Pumpkin Carving')

    // 2026-11-01T06:00Z is 2026-11-01 01:00 in CT -> Sunday morning Nov 1 -> Week 02
    const sundayResult = pickBanner(sampleManifest, '2026-11-01T06:00:00Z')
    expect(sundayResult?.file).toBe('week-02')
    expect(sundayResult?.title).toBe('Autumn Park Disc Golf')
  })

  it('handles the Dec 31 2026 -> Jan 1-2 2027 rollover', () => {
    // Dec 31 2026 late night (still 2026-12-31 in CT)
    const dec31 = pickBanner(sampleManifest, '2026-12-31T20:00:00Z')
    expect(dec31?.file).toBe('week-10')
    expect(dec31?.title).toBe('New Years Eve Celebration')

    // Jan 1 2027
    const jan1 = pickBanner(sampleManifest, '2027-01-01T15:00:00Z')
    expect(jan1?.file).toBe('week-10')
    expect(jan1?.title).toBe('New Years Eve Celebration')

    // Jan 2 2027 (end of Week 10)
    const jan2 = pickBanner(sampleManifest, '2027-01-02T22:00:00Z')
    expect(jan2?.file).toBe('week-10')
    expect(jan2?.title).toBe('New Years Eve Celebration')
  })

  it('rolls smoothly into 2027 weekly banners and returns the latest entry past-the-end', () => {
    // Jan 3 2027 starts Week 11
    const jan3 = pickBanner(sampleManifest, '2027-01-03T12:00:00Z')
    expect(jan3?.file).toBe('week-11')

    // Valentine's Day 2027 -> Week 17
    const valDay = pickBanner(sampleManifest, '2027-02-14T18:00:00Z')
    expect(valDay?.file).toBe('week-17')

    // Spring Break / St. Patrick's Day 2027 -> Week 21
    const stPat = pickBanner(sampleManifest, '2027-03-17T18:00:00Z')
    expect(stPat?.file).toBe('week-21')

    // Past-the-end dates fall back to latest entry (Week 21)
    const pastEnd1 = pickBanner(sampleManifest, '2027-03-21T12:00:00Z')
    expect(pastEnd1?.file).toBe('week-21')

    const pastEnd2 = pickBanner(sampleManifest, '2027-06-15T12:00:00Z')
    expect(pastEnd2?.file).toBe('week-21')
  })

  it('returns the first entry for before-the-first dates', () => {
    // Before Oct 25 2026
    const beforeFirst = pickBanner(sampleManifest, '2026-10-15T12:00:00Z')
    expect(beforeFirst?.file).toBe('week-01')
    expect(beforeFirst?.title).toBe('Halloween Week Pumpkin Carving')
  })

  it('returns null for an empty manifest', () => {
    expect(pickBanner([], '2026-10-25T12:00:00Z')).toBeNull()
  })
})

describe('household-keyed banner sets', () => {
  const NOW = '2026-10-25T12:00:00Z'
  it('Lolly shows her own week-01', () => {
    expect(pickBanner(bannersFor('b26c69c0-5a09-4a6b-b0aa-df640201524a'), NOW)?.file).toBe('lolly-week-01')
  })
  it('Hilltop still shows its own week-01', () => {
    expect(pickBanner(bannersFor('f81ab9b2-0de0-4451-afc1-ce767859de41'), NOW)?.file).toBe('week-01')
  })
  it('a household with no entry shows no banner', () => {
    expect(bannersFor('00000000-0000-0000-0000-000000000000')).toEqual([])
    expect(pickBanner(bannersFor('00000000-0000-0000-0000-000000000000'), NOW)).toBeNull()
    expect(isBannerEnabled('00000000-0000-0000-0000-000000000000')).toBe(false)
  })
})
