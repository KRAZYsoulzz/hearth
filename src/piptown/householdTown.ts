import type { PipBot } from './types.ts'
import { isPipTownHousehold } from './timeAndGate.ts'
import { supabase } from '../lib/supabase.ts'

export interface DbPipCharacter {
  id: string
  household_id: string
  slug: string
  name: string
  place: string
  look?: string | null
  sort_order?: number | null
}

export interface DbPipStatus {
  id: string
  household_id: string
  character_id: string
  activity?: string | null
  status?: string | null
  needs_gage?: boolean | null
  ask?: string | null
  overnight?: boolean | null
  updated_at?: string | null
}

/**
 * Pure mapping function converting Supabase characters and status rows into PipBot objects.
 * Returns an empty array if status rows are empty, characters are empty, or no matches found.
 */
export function mapHouseholdTownBots(
  characters: DbPipCharacter[] | null | undefined,
  statuses: DbPipStatus[] | null | undefined
): PipBot[] {
  if (!characters || !statuses || statuses.length === 0 || characters.length === 0) {
    return []
  }

  const charById = new Map<string, DbPipCharacter>()
  const charBySlug = new Map<string, DbPipCharacter>()
  for (const c of characters) {
    if (c.id) charById.set(c.id, c)
    if (c.slug) charBySlug.set(c.slug, c)
  }

  const items: { bot: PipBot; sortOrder: number }[] = []

  for (const s of statuses) {
    const char = charById.get(s.character_id) || charBySlug.get(s.character_id)
    if (!char) continue

    const bot: PipBot = {
      id: char.slug || char.id,
      characterId: char.id,
      name: char.name || 'Villager',
      place: char.place || 'village_path',
      activity: s.activity ?? '',
      status: s.status ?? '',
      needsGage: Boolean(s.needs_gage),
      ask: s.ask ?? null,
      overnight: Boolean(s.overnight),
      look: char.look ?? undefined,
    }

    items.push({
      bot,
      sortOrder: typeof char.sort_order === 'number' ? char.sort_order : 999,
    })
  }

  items.sort((a, b) => a.sortOrder - b.sortOrder)
  return items.map((item) => item.bot)
}

/**
 * Determines whether the Town tab should be visible for a household.
 * - Hilltop Hearth always shows Pip Town (using status.json).
 * - Other households only show Town if valid Supabase bot rows exist.
 */
export function shouldShowTownTab(
  householdId: string | null | undefined,
  householdBots: PipBot[] | null | undefined
): boolean {
  if (isPipTownHousehold(householdId)) {
    return true
  }
  return Boolean(householdBots && householdBots.length > 0)
}

/**
 * Loads custom household town data from Supabase once on load.
 * If query fails, tables do not exist (42P01 / 404), or zero status rows exist,
 * returns an empty array safely without throwing.
 */
export async function fetchHouseholdTownBots(householdId: string): Promise<PipBot[]> {
  if (!householdId || isPipTownHousehold(householdId)) {
    return []
  }

  try {
    const [charRes, statusRes] = await Promise.all([
      supabase
        .from('piptown_characters')
        .select('id, household_id, slug, name, place, look, sort_order')
        .eq('household_id', householdId)
        .order('sort_order', { ascending: true }),
      supabase
        .from('piptown_status')
        .select('id, household_id, character_id, activity, status, needs_gage, ask, overnight, updated_at')
        .eq('household_id', householdId),
    ])

    if (charRes.error || statusRes.error) {
      return []
    }

    const characters = (charRes.data as DbPipCharacter[]) || []
    const statuses = (statusRes.data as DbPipStatus[]) || []

    return mapHouseholdTownBots(characters, statuses)
  } catch {
    return []
  }
}

/**
 * Updates piptown_status setting needs_gage = false for a given household and character.
 * Resolves characterSlugOrId to the character's database ID if a slug was passed.
 */
export async function markHouseholdBotHandled(
  householdId: string,
  characterSlugOrId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!householdId || !characterSlugOrId) {
    return { ok: false, error: 'Missing household or character ID' }
  }

  let characterId = characterSlugOrId

  // If characterSlugOrId is not a UUID, resolve via piptown_characters table
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(characterSlugOrId)
  if (!isUuid) {
    try {
      const { data, error } = await supabase
        .from('piptown_characters')
        .select('id')
        .eq('household_id', householdId)
        .eq('slug', characterSlugOrId)
        .maybeSingle()

      if (!error && data?.id) {
        characterId = data.id
      }
    } catch {
      // Keep characterSlugOrId if lookup fails
    }
  }

  try {
    const { error } = await supabase
      .from('piptown_status')
      .update({ needs_gage: false })
      .eq('household_id', householdId)
      .eq('character_id', characterId)

    if (error) {
      return { ok: false, error: error.message }
    }
    return { ok: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, error: msg }
  }
}
