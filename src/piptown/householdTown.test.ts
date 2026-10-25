import { describe, it, expect, vi } from 'vitest'

vi.mock('../lib/supabase.ts', () => ({
  supabase: {
    from: vi.fn(),
  },
}))

import {
  mapHouseholdTownBots,
  shouldShowTownTab,
  fetchHouseholdTownBots,
  markHouseholdBotHandled,
  type DbPipCharacter,
  type DbPipStatus,
} from './householdTown.ts'
import { HILLTOP_HEARTH_ID } from './timeAndGate.ts'
import { supabase } from '../lib/supabase.ts'

describe('householdTown pure mapping', () => {
  const sampleCharacters: DbPipCharacter[] = [
    {
      id: 'char-1',
      household_id: 'other-hh-123',
      slug: 'baker_bob',
      name: 'Baker Bob',
      place: 'kitchen',
      look: 'chef',
      sort_order: 2,
    },
    {
      id: 'char-2',
      household_id: 'other-hh-123',
      slug: 'gardener_gary',
      name: 'Gardener Gary',
      place: 'cottage',
      look: 'gardener',
      sort_order: 1,
    },
  ]

  const sampleStatuses: DbPipStatus[] = [
    {
      id: 'stat-1',
      household_id: 'other-hh-123',
      character_id: 'char-1',
      activity: 'baking fresh sourdough',
      status: 'bread in oven',
      needs_gage: false,
      ask: null,
      overnight: true,
      updated_at: '2026-10-25T10:00:00Z',
    },
    {
      id: 'stat-2',
      household_id: 'other-hh-123',
      character_id: 'char-2',
      activity: 'tending tomato plants',
      status: 'watering patch',
      needs_gage: true,
      ask: 'Need more fertilizer',
      overnight: false,
      updated_at: '2026-10-25T10:05:00Z',
    },
  ]

  it('maps Supabase character and status rows to PipBot objects sorted by sort_order', () => {
    const bots = mapHouseholdTownBots(sampleCharacters, sampleStatuses)
    expect(bots).toHaveLength(2)

    // Gardener Gary has sort_order 1, should be first
    expect(bots[0].id).toBe('gardener_gary')
    expect(bots[0].name).toBe('Gardener Gary')
    expect(bots[0].place).toBe('cottage')
    expect(bots[0].activity).toBe('tending tomato plants')
    expect(bots[0].status).toBe('watering patch')
    expect(bots[0].needsGage).toBe(true)
    expect(bots[0].ask).toBe('Need more fertilizer')
    expect(bots[0].overnight).toBe(false)
    expect(bots[0].look).toBe('gardener')

    // Baker Bob has sort_order 2, should be second
    expect(bots[1].id).toBe('baker_bob')
    expect(bots[1].name).toBe('Baker Bob')
    expect(bots[1].place).toBe('kitchen')
    expect(bots[1].activity).toBe('baking fresh sourdough')
    expect(bots[1].status).toBe('bread in oven')
    expect(bots[1].needsGage).toBe(false)
    expect(bots[1].overnight).toBe(true)
  })

  it('supports matching character_id by slug when character_id is slug', () => {
    const slugStatuses: DbPipStatus[] = [
      {
        id: 'stat-slug',
        household_id: 'other-hh-123',
        character_id: 'baker_bob',
        activity: 'kneading dough',
        status: 'working',
        needs_gage: false,
        ask: null,
        overnight: false,
      },
    ]

    const bots = mapHouseholdTownBots(sampleCharacters, slugStatuses)
    expect(bots).toHaveLength(1)
    expect(bots[0].id).toBe('baker_bob')
    expect(bots[0].name).toBe('Baker Bob')
    expect(bots[0].activity).toBe('kneading dough')
  })

  it('returns empty array when status rows are empty', () => {
    const bots = mapHouseholdTownBots(sampleCharacters, [])
    expect(bots).toEqual([])
  })

  it('returns empty array when character rows are empty', () => {
    const bots = mapHouseholdTownBots([], sampleStatuses)
    expect(bots).toEqual([])
  })

  it('returns empty array when inputs are null or undefined', () => {
    expect(mapHouseholdTownBots(null, null)).toEqual([])
    expect(mapHouseholdTownBots(undefined, undefined)).toEqual([])
    expect(mapHouseholdTownBots(sampleCharacters, null)).toEqual([])
    expect(mapHouseholdTownBots(null, sampleStatuses)).toEqual([])
  })

  it('skips statuses that do not match any character', () => {
    const unmatchedStatus: DbPipStatus[] = [
      {
        id: 'stat-unknown',
        household_id: 'other-hh-123',
        character_id: 'non-existent-id',
        activity: 'ghosting',
        status: 'unknown',
      },
    ]
    const bots = mapHouseholdTownBots(sampleCharacters, unmatchedStatus)
    expect(bots).toEqual([])
  })
})

describe('shouldShowTownTab visibility guard', () => {
  it('always shows town tab for Hilltop Hearth household regardless of bots', () => {
    expect(shouldShowTownTab(HILLTOP_HEARTH_ID, [])).toBe(true)
    expect(shouldShowTownTab(HILLTOP_HEARTH_ID, null)).toBe(true)
    expect(shouldShowTownTab(HILLTOP_HEARTH_ID, undefined)).toBe(true)
  })

  it('hides town tab for other household when bot list is empty or null', () => {
    const otherHousehold = 'a1234567-0000-0000-0000-000000000000'
    expect(shouldShowTownTab(otherHousehold, [])).toBe(false)
    expect(shouldShowTownTab(otherHousehold, null)).toBe(false)
    expect(shouldShowTownTab(otherHousehold, undefined)).toBe(false)
  })

  it('shows town tab for other household when valid mapped bots exist', () => {
    const otherHousehold = 'a1234567-0000-0000-0000-000000000000'
    const bots = [
      {
        id: 'bot_1',
        name: 'Bot One',
        place: 'village_path',
        activity: 'walking',
        status: 'active',
        needsGage: false,
        ask: null,
        overnight: false,
      },
    ]
    expect(shouldShowTownTab(otherHousehold, bots)).toBe(true)
  })

  it('hides town tab when householdId is null or undefined', () => {
    expect(shouldShowTownTab(null, [])).toBe(false)
    expect(shouldShowTownTab(undefined, [])).toBe(false)
  })
})

describe('fetchHouseholdTownBots Supabase query error handling', () => {
  it('returns empty array when Supabase query returns an error (missing table / 42P01 / 404)', async () => {
    const fromSpy = vi.spyOn(supabase, 'from').mockReturnValue({
      select: () => ({
        eq: () => ({
          order: () => Promise.resolve({ data: null, error: { message: 'relation "piptown_characters" does not exist', code: '42P01' } }),
          then: (fn: any) => Promise.resolve({ data: null, error: { message: 'relation "piptown_status" does not exist', code: '42P01' } }).then(fn),
        }),
      }),
    } as any)

    const otherHousehold = 'b9999999-1111-2222-3333-444444444444'
    const result = await fetchHouseholdTownBots(otherHousehold)
    expect(result).toEqual([])

    fromSpy.mockRestore()
  })
})

describe('markHouseholdBotHandled', () => {
  it('returns false error if householdId or characterId is missing', async () => {
    const res1 = await markHouseholdBotHandled('', 'char-1')
    expect(res1.ok).toBe(false)

    const res2 = await markHouseholdBotHandled('hh-1', '')
    expect(res2.ok).toBe(false)
  })

  it('updates piptown_status directly when characterSlugOrId is a UUID', async () => {
    const updateSpy = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      }),
    })

    const fromSpy = vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'piptown_status') {
        return { update: updateSpy }
      }
      return {}
    }) as any)

    const uuid = '11111111-2222-3333-4444-555555555555'
    const res = await markHouseholdBotHandled('hh-123', uuid)
    expect(res.ok).toBe(true)
    expect(updateSpy).toHaveBeenCalledWith({ needs_gage: false })

    fromSpy.mockRestore()
  })

  it('resolves slug to character id before updating piptown_status', async () => {
    const updateSpy = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      }),
    })

    const fromSpy = vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'piptown_characters') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () => Promise.resolve({ data: { id: 'resolved-uuid-456' }, error: null }),
              }),
            }),
          }),
        }
      }
      if (table === 'piptown_status') {
        return { update: updateSpy }
      }
      return {}
    }) as any)

    const res = await markHouseholdBotHandled('hh-123', 'chef_pip')
    expect(res.ok).toBe(true)
    expect(updateSpy).toHaveBeenCalledWith({ needs_gage: false })

    fromSpy.mockRestore()
  })

  it('returns ok:false with error message when update returns error', async () => {
    const updateSpy = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: { message: 'Database connection failed' } }),
      }),
    })

    const fromSpy = vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'piptown_status') {
        return { update: updateSpy }
      }
      return {}
    }) as any)

    const uuid = '11111111-2222-3333-4444-555555555555'
    const res = await markHouseholdBotHandled('hh-123', uuid)
    expect(res.ok).toBe(false)
    expect(res.error).toBe('Database connection failed')

    fromSpy.mockRestore()
  })
})
