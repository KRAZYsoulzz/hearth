import { describe, expect, it } from 'vitest'
import {
  HILLTOP_HEARTH_ID,
  isPipTownHousehold,
  getChicagoTimeParts,
  getChicagoTimeDetails,
} from './timeAndGate.ts'
import { isTab } from '../types.ts'
import statusData from './status.json'

describe('Pip Town Household Gate', () => {
  it('returns true ONLY for Hilltop Hearth household id', () => {
    expect(isPipTownHousehold(HILLTOP_HEARTH_ID)).toBe(true)
    expect(isPipTownHousehold('f81ab9b2-0de0-4451-afc1-ce767859de41')).toBe(true)
    expect(isPipTownHousehold('F81AB9B2-0DE0-4451-AFC1-CE767859DE41')).toBe(true)
    expect(isPipTownHousehold('  f81ab9b2-0de0-4451-afc1-ce767859de41  ')).toBe(true)
  })

  it('returns false for other household ids', () => {
    // Example from user prompt
    expect(isPipTownHousehold('b26c69c0-5a09-4a6b-b0aa-df640201524a')).toBe(false)
    expect(isPipTownHousehold('some-random-guid')).toBe(false)
  })

  it('returns false for empty, null, or undefined', () => {
    expect(isPipTownHousehold('')).toBe(false)
    expect(isPipTownHousehold('   ')).toBe(false)
    expect(isPipTownHousehold(null)).toBe(false)
    expect(isPipTownHousehold(undefined)).toBe(false)
  })
})

describe('Pip Town America/Chicago Time & Day/Night Helper', () => {
  it('correctly maps UTC dates to Chicago times and periods', () => {
    // In October (CDT, UTC-5):
    // 17:00 UTC = 12:00 PM (Noon) in Chicago -> period should be 'day'
    const noonChicago = new Date('2026-10-25T17:00:00Z')
    const noonParts = getChicagoTimeParts(noonChicago)
    expect(noonParts.hour).toBe(12)
    expect(noonParts.minute).toBe(0)

    const noonDetails = getChicagoTimeDetails(noonChicago)
    expect(noonDetails.period).toBe('day')
    expect(noonDetails.isNight).toBe(false)
    expect(noonDetails.lampPostsOn).toBe(false)
    expect(noonDetails.starsOpacity).toBe(0)

    // 06:00 UTC = 01:00 AM in Chicago -> period should be 'night'
    const nightChicago = new Date('2026-10-25T06:00:00Z')
    const nightParts = getChicagoTimeParts(nightChicago)
    expect(nightParts.hour).toBe(1)

    const nightDetails = getChicagoTimeDetails(nightChicago)
    expect(nightDetails.period).toBe('night')
    expect(nightDetails.isNight).toBe(true)
    expect(nightDetails.lampPostsOn).toBe(true)
    expect(nightDetails.firefliesOn).toBe(true)
    expect(nightDetails.starsOpacity).toBe(1)

    // 11:30 UTC = 06:30 AM in Chicago -> period should be 'dawn'
    const dawnChicago = new Date('2026-10-25T11:30:00Z')
    const dawnDetails = getChicagoTimeDetails(dawnChicago)
    expect(dawnDetails.period).toBe('dawn')
    expect(dawnDetails.isNight).toBe(false)

    // 00:00 UTC (Oct 26) = 19:00 (7:00 PM) in Chicago -> period should be 'dusk'
    const duskChicago = new Date('2026-10-26T00:00:00Z')
    const duskDetails = getChicagoTimeDetails(duskChicago)
    expect(duskDetails.period).toBe('dusk')
    expect(duskDetails.isNight).toBe(false)
    expect(duskDetails.lampPostsOn).toBe(true)
  })
})

describe('Pip Town Types & Bundled Status Data', () => {
  it('recognizes piptown as a valid tab', () => {
    expect(isTab('piptown')).toBe(true)
    expect(isTab('today')).toBe(true)
    expect(isTab('unknown')).toBe(false)
  })

  it('contains valid status.json structure with all required bots', () => {
    expect(statusData).toHaveProperty('updatedAt')
    expect(Array.isArray(statusData.bots)).toBe(true)
    expect(statusData.bots.length).toBe(12)

    const codePip = statusData.bots.find((b) => b.id === 'code_pip')
    expect(codePip).toBeDefined()
    expect(codePip?.overnight).toBe(true)
    expect(codePip?.needsGage).toBe(true)
    expect(codePip?.ask).toContain('OK to delete 7 duplicate AA flight events')

    const clipPip = statusData.bots.find((b) => b.id === 'clip_pip')
    expect(clipPip).toBeDefined()
    expect(clipPip?.needsGage).toBe(true)
    expect(clipPip?.ask).toContain('Doug campaign')

    const publishPip = statusData.bots.find((b) => b.id === 'publish_pip')
    expect(publishPip).toBeDefined()
    expect(publishPip?.overnight).toBe(true)

    const chefPip = statusData.bots.find((b) => b.id === 'chef_pip')
    expect(chefPip).toBeDefined()
    expect(chefPip?.status).toBe('Dinner TBD')
  })
})
