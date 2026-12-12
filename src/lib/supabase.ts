import { resolveSharedPeople, type SharedPerson } from './sharedPeople.ts'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { forceLocal, SUPABASE_ANON_KEY, SUPABASE_URL } from './config.ts'
import type { Change } from './mutate.ts'
import {
  mapChore,
  mapEvent,
  mapGrocery,
  mapHoneyDoDetail,
  mapHoneyDoItem,
  mapInstance,
  mapMeal,
  mapMessage,
  mapNote,
  mapCalendarFeed,
  mapPerson,
  mapPushDevice,
  mapRecipe,
  mapReminder,
  type TableName,
} from './rows.ts'
import { clearStoredHousehold, loadLocal } from './storage.ts'
import type { Data, Household, Recipe } from '../types.ts'
import { sanitizeSharedRecipe } from '../recipeStyle.ts'
import { filterHiddenEvents } from './hiddenEvents.ts'

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
})

type QueryError = { message?: string; code?: string }

export type Boot =
  | { mode: 'local'; notice: string; data: Data }
  | { mode: 'supabase'; needsGate: true }
  | { mode: 'supabase'; needsGate: false; data: Data }
  | { mode: 'supabase'; needsGate: false; data: null; notice: string }

export const NOTICES = {
  local: 'This phone is keeping the week.',
  schema: 'Family sync is not set up yet, so this phone is keeping the week.',
  offline: 'The cottage could not reach Supabase, so this phone is keeping the week.',
  anonymousOff: 'Anonymous sign-in is turned off, so this phone is keeping the week.',
  catchingUp: 'Family sync is catching up, so this phone is keeping the week.',
  signedOutage: 'The cottage could not reach Supabase. This phone is signed in, so it is waiting instead of showing a sample week.',
  syncFailed: 'The family week did not load. This phone will not show a sample week in its place.',
} as const

export function shouldRetryNotice(notice: string): boolean {
  return notice === NOTICES.schema || notice === NOTICES.offline || notice === NOTICES.anonymousOff || notice === NOTICES.catchingUp || notice === NOTICES.signedOutage || notice === NOTICES.syncFailed
}

function waitingForHousehold(notice: string): Boot {
  return { mode: 'supabase', needsGate: false, data: null, notice }
}

let ticket = 0
let inflight: { ticket: number; promise: Promise<Boot> } | null = null

export function beginBoot(force = false): { ticket: number; promise: Promise<Boot> } {
  if (inflight && !force) return inflight
  const current = ++ticket
  const promise = runBoot()
  const run = { ticket: current, promise }
  inflight = run
  void promise.finally(() => {
    if (inflight?.ticket === current) inflight = null
  })
  return run
}

export function isCurrentBoot(id: number): boolean {
  return id === ticket
}

async function runBoot(): Promise<Boot> {
  if (forceLocal) {
    return { mode: 'local', notice: NOTICES.local, data: loadLocal() }
  }
  let hadSession = false
  try {
    const existing = await supabase.auth.getSession()
    hadSession = Boolean(existing.data.session)
  } catch {
    hadSession = false
  }
  try {
    const probe = await withTimeout(Promise.resolve(supabase.from('households').select('id').limit(1)), 8000)
    if (probe.error) {
      if (isSchemaMissing(probe.error)) {
        return hadSession ? waitingForHousehold(NOTICES.signedOutage) : { mode: 'local', notice: NOTICES.schema, data: loadLocal() }
      }
      if (!isPermission(probe.error)) {
        return hadSession ? waitingForHousehold(NOTICES.signedOutage) : { mode: 'local', notice: NOTICES.offline, data: loadLocal() }
      }
    }
    const signedIn = await ensureSession()
    if (signedIn !== 'ok') {
      const notice = signedIn === 'anonymous-off' ? NOTICES.anonymousOff : signedIn === 'catching-up' ? NOTICES.catchingUp : NOTICES.offline
      return { mode: 'local', notice, data: loadLocal() }
    }
    const members = await supabase
      .from('household_members')
      .select('household_id, created_at')
      .order('created_at', { ascending: true })
      .limit(1)
    if (members.error) {
      return waitingForHousehold(NOTICES.signedOutage)
    }
    const householdId = members.data?.[0]?.household_id as string | undefined
    if (!householdId) return { mode: 'supabase', needsGate: true }
    try {
      const data = await fetchAll(householdId)
      clearStoredHousehold()
      return { mode: 'supabase', needsGate: false, data }
    } catch {
      clearStoredHousehold()
      return waitingForHousehold(NOTICES.syncFailed)
    }
  } catch {
    if (hadSession) return waitingForHousehold(NOTICES.signedOutage)
    return { mode: 'local', notice: NOTICES.offline, data: loadLocal() }
  }
}

type AuthFailure = { message?: string; code?: string }

async function ensureSession(): Promise<'ok' | 'anonymous-off' | 'catching-up' | 'unreachable'> {
  const session = await supabase.auth.getSession()
  if (session.data.session) return 'ok'
  const enabled = await readAnonymousEnabled()
  if (enabled === false) return 'anonymous-off'
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const auth = await withTimeout(supabase.auth.signInAnonymously(), 8000)
    if (!auth.error) return 'ok'
    if (!isAnonymousProviderDisabled(auth.error)) return 'unreachable'
    const again = await readAnonymousEnabled()
    if (again === true) {
      if (attempt === 0) continue
      return 'catching-up'
    }
    if (again === false) return 'anonymous-off'
    return 'anonymous-off'
  }
  return 'unreachable'
}

function isAnonymousProviderDisabled(error: AuthFailure): boolean {
  if (error.code === 'anonymous_provider_disabled') return true
  const message = (error.message ?? '').toLowerCase()
  return message.includes('anonymous sign-ins are disabled') || message.includes('anonymous_provider_disabled')
}

async function readAnonymousEnabled(): Promise<boolean | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!response.ok) return null
    const body = await response.json() as { external?: { anonymous_users?: boolean } }
    return typeof body.external?.anonymous_users === 'boolean' ? body.external.anonymous_users : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

const MIGRATION = 'Apply supabase/migrations/002_events_meals_recipes.sql in the SQL editor, then use Check again.'
const MIGRATION_SIGNALS = 'Apply supabase/migrations/003_push_and_calendar.sql in the SQL editor, then use Check again.'
const MIGRATION_CARD = 'Apply supabase/migrations/004_recipe_card_style.sql in the SQL editor, then use Check again.'
const MIGRATION_BOOK = 'Apply supabase/migrations/005_recipe_book.sql in the SQL editor, then use Check again.'
const PERSON_BASE = 'id, name, color, avatar, sort_order'
const PERSON_EXTRA = `${PERSON_BASE}, notify_reminders, notify_notes, notify_inbox, notify_chores`
const PERSON_MEDIA = `${PERSON_EXTRA}, avatar_photo_path`
const PERSON_FULL = `${PERSON_MEDIA}, food_profile`
const INSTANCE_BASE = 'id, chore_id, scheduled_date, assignee_id, status'
const INSTANCE_MULTI = `${INSTANCE_BASE}, assignee_ids`
const EVENT_BASE = 'id, title, person_id, start_time, end_time, leave_time, notes, days_of_week, event_date'
const EVENT_EXTRA = `${EVENT_BASE}, all_day, end_date, exception_dates`
const EVENT_SHARED = `${EVENT_EXTRA}, share_scope, shared_with_household_id, household_id`
const EVENT_SYNC = `${EVENT_SHARED}, source, external_id, external_calendar_id`
const MEAL_BASE = 'id, meal_date, title, notes, recipe_url, cook_id'
const MEAL_EXTRA = `${MEAL_BASE}, dinner_time, recipe_id`
const MEAL_MULTI = `${MEAL_EXTRA}, cook_ids`
const RECIPE_BASE = 'id, title, ingredients, steps, prep_minutes, cook_minutes, servings, source_url, photo_path'
const RECIPE_EXTRA = `${RECIPE_BASE}, emoji, subtitle, servings_label, protein_note, timing_label, footer`
const RECIPE_BOOK = `${RECIPE_EXTRA}, kind, favorite`
const RECIPE_SHARED = `${RECIPE_BOOK}, is_shared`
const RECIPE_NUTRITION = `${RECIPE_SHARED}, calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg`

type Caps = { eventExtras: boolean; mealExtras: boolean; recipes: boolean; signals: boolean }
let caps: Caps = { eventExtras: true, mealExtras: true, recipes: true, signals: false }
let generation = 0
const schemaListeners = new Set<() => void>()

function noteCaps(next: Caps) {
  if (next.eventExtras === caps.eventExtras && next.mealExtras === caps.mealExtras && next.recipes === caps.recipes && next.signals === caps.signals) return
  caps = next
  generation += 1
  for (const listener of schemaListeners) listener()
}

export function schemaGeneration(): number {
  return generation
}

export function onSchemaChange(listener: () => void): () => void {
  schemaListeners.add(listener)
  return () => schemaListeners.delete(listener)
}

async function loadHousehold(householdId: string): Promise<Household> {
  const withAssistant = await supabase
    .from('households')
    .select('id, name, assistant_name, built_in_assistant, assistant_memory, debrief_style, debrief_include_tomorrow, honey_do_label, show_nutrition, banner_photo_path, location_name, latitude, longitude, timezone')
    .eq('id', householdId)
    .single()
  if (!withAssistant.error && withAssistant.data) {
    return {
      id: withAssistant.data.id as string,
      name: withAssistant.data.name as string,
      assistantName: (withAssistant.data.assistant_name as string) || 'House Pip',
      builtInAssistant: withAssistant.data.built_in_assistant !== false,
      assistantMemory: typeof withAssistant.data.assistant_memory === 'string' ? withAssistant.data.assistant_memory : '',
      debriefStyle: (withAssistant.data.debrief_style as 'detailed' | 'brief') || 'detailed',
      debriefIncludeTomorrow: withAssistant.data.debrief_include_tomorrow !== false,
      honeyDoLabel: (withAssistant.data.honey_do_label as string) || 'Honey-Do List',
      showNutrition: withAssistant.data.show_nutrition !== false,
      bannerPhotoPath: (withAssistant.data.banner_photo_path as string | null) ?? null,
      locationName: (withAssistant.data.location_name as string | null) ?? null,
      latitude: typeof withAssistant.data.latitude === 'number' ? withAssistant.data.latitude : null,
      longitude: typeof withAssistant.data.longitude === 'number' ? withAssistant.data.longitude : null,
      timezone: (withAssistant.data.timezone as string | null) ?? null,
    }
  }
  if (!isMissingColumn(withAssistant.error)) throw withAssistant.error
  const withLocation = await supabase
    .from('households')
    .select('id, name, assistant_name, debrief_style, debrief_include_tomorrow, honey_do_label, show_nutrition, banner_photo_path, location_name, latitude, longitude, timezone')
    .eq('id', householdId)
    .single()
  if (!withLocation.error && withLocation.data) {
    return {
      id: withLocation.data.id as string,
      name: withLocation.data.name as string,
      assistantName: (withLocation.data.assistant_name as string) || 'House Pip',
      builtInAssistant: true,
      assistantMemory: '',
      debriefStyle: (withLocation.data.debrief_style as 'detailed' | 'brief') || 'detailed',
      debriefIncludeTomorrow: withLocation.data.debrief_include_tomorrow !== false,
      honeyDoLabel: (withLocation.data.honey_do_label as string) || 'Honey-Do List',
      showNutrition: withLocation.data.show_nutrition !== false,
      bannerPhotoPath: (withLocation.data.banner_photo_path as string | null) ?? null,
      locationName: (withLocation.data.location_name as string | null) ?? null,
      latitude: typeof withLocation.data.latitude === 'number' ? withLocation.data.latitude : null,
      longitude: typeof withLocation.data.longitude === 'number' ? withLocation.data.longitude : null,
      timezone: (withLocation.data.timezone as string | null) ?? null,
    }
  }
  if (!isMissingColumn(withLocation.error)) throw withLocation.error
  const withMedia = await supabase
    .from('households')
    .select('id, name, assistant_name, debrief_style, debrief_include_tomorrow, honey_do_label, show_nutrition, banner_photo_path')
    .eq('id', householdId)
    .single()
  if (!withMedia.error && withMedia.data) {
    return {
      id: withMedia.data.id as string,
      name: withMedia.data.name as string,
      assistantName: (withMedia.data.assistant_name as string) || 'House Pip',
      debriefStyle: (withMedia.data.debrief_style as 'detailed' | 'brief') || 'detailed',
      debriefIncludeTomorrow: withMedia.data.debrief_include_tomorrow !== false,
      honeyDoLabel: (withMedia.data.honey_do_label as string) || 'Honey-Do List',
      showNutrition: withMedia.data.show_nutrition !== false,
      bannerPhotoPath: (withMedia.data.banner_photo_path as string | null) ?? null,
    }
  }
  if (!isMissingColumn(withMedia.error)) throw withMedia.error
  const full = await supabase
    .from('households')
    .select('id, name, assistant_name, debrief_style, debrief_include_tomorrow, honey_do_label, show_nutrition')
    .eq('id', householdId)
    .single()
  if (!full.error && full.data) {
    return {
      id: full.data.id as string,
      name: full.data.name as string,
      assistantName: (full.data.assistant_name as string) || 'House Pip',
      debriefStyle: (full.data.debrief_style as 'detailed' | 'brief') || 'detailed',
      debriefIncludeTomorrow: full.data.debrief_include_tomorrow !== false,
      honeyDoLabel: (full.data.honey_do_label as string) || 'Honey-Do List',
      showNutrition: full.data.show_nutrition !== false,
    }
  }
  if (!isMissingColumn(full.error)) throw full.error
  // Migration 031 (show_nutrition) not applied yet: keep the honey-do label.
  const withLabel = await supabase
    .from('households')
    .select('id, name, assistant_name, debrief_style, debrief_include_tomorrow, honey_do_label')
    .eq('id', householdId)
    .single()
  if (!withLabel.error && withLabel.data) {
    return {
      id: withLabel.data.id as string,
      name: withLabel.data.name as string,
      assistantName: (withLabel.data.assistant_name as string) || 'House Pip',
      debriefStyle: (withLabel.data.debrief_style as 'detailed' | 'brief') || 'detailed',
      debriefIncludeTomorrow: withLabel.data.debrief_include_tomorrow !== false,
      honeyDoLabel: (withLabel.data.honey_do_label as string) || 'Honey-Do List',
      showNutrition: true,
    }
  }
  if (!isMissingColumn(withLabel.error)) throw withLabel.error
  const withoutLabel = await supabase
    .from('households')
    .select('id, name, assistant_name, debrief_style, debrief_include_tomorrow')
    .eq('id', householdId)
    .single()
  if (!withoutLabel.error && withoutLabel.data) {
    return {
      id: withoutLabel.data.id as string,
      name: withoutLabel.data.name as string,
      assistantName: (withoutLabel.data.assistant_name as string) || 'House Pip',
      debriefStyle: (withoutLabel.data.debrief_style as 'detailed' | 'brief') || 'detailed',
      debriefIncludeTomorrow: withoutLabel.data.debrief_include_tomorrow !== false,
      honeyDoLabel: 'Honey-Do List',
      showNutrition: true,
    }
  }
  if (!isMissingColumn(withoutLabel.error)) throw withoutLabel.error
  const base = await supabase.from('households').select('id, name').eq('id', householdId).single()
  if (base.error) throw base.error
  if (!base.data) throw new Error('The household row came back empty.')
  return {
    id: base.data.id as string,
    name: base.data.name as string,
    assistantName: 'House Pip',
    debriefStyle: 'detailed',
    debriefIncludeTomorrow: true,
    honeyDoLabel: 'Honey-Do List',
    showNutrition: true,
  }
}

export async function fetchAll(householdId: string): Promise<Data> {
  const [household, people, chores, instances, groceries, messages, notes, reminders, meals, events, recipes, signals, syncIgnores, honeyDo, sharedPeople] = await Promise.all([
    loadHousehold(householdId),
    loadPeople(householdId),
    loadChoreRows(householdId, async (columns, id) => {
      const result = await supabase.from('chores').select(columns).eq('household_id', id).order('sort_order')
      return { data: result.data, error: result.error }
    }),
    loadInstances(householdId),
    supabase.from('grocery_items').select('id, name, done, sort_order').eq('household_id', householdId).order('sort_order'),
    loadMessages(householdId),
    supabase.from('assistant_notes').select('id, note_type, title, body, note_date, dismissed, created_at').eq('household_id', householdId).order('created_at', { ascending: false }).limit(100),
    supabase.from('reminders').select('id, body, due_at, person_id, repeat, done, completed_at, created_at').eq('household_id', householdId).order('due_at').limit(300),
    loadMeals(householdId),
    loadEvents(householdId),
    loadRecipes(householdId),
    loadSignals(householdId),
    loadSyncIgnores(householdId),
    loadHoneyDo(householdId),
    loadSharedEventPeople(householdId),
  ])
  const error = [chores, groceries, notes, reminders].find((result) => result.error)?.error
  if (error) throw error
  noteCaps({ eventExtras: events.extras, mealExtras: meals.extras, recipes: recipes.ok, signals: signals.ok })
  const mappedPeople = people.rows.map((row) => mapPerson(row as never))
  return {
    household,
    people: mappedPeople,
    chores: (chores.data ?? []).map((row) => mapChore(row as never)),
    instances: instances.rows.filter((row) => !isSkippedRow(row)).map((row) => mapInstance(row as never)),
    skippedInstances: instances.rows.filter(isSkippedRow).map((row) => {
      const item = row as { id: string; chore_id: string; scheduled_date: string }
      return { id: item.id, choreId: item.chore_id, date: item.scheduled_date }
    }),
    meals: meals.rows.map((row) => mapMeal(row as never)),
    groceries: (groceries.data ?? []).map((row) => mapGrocery(row as never)),
    events: resolveSharedPeople(filterHiddenEvents(events.rows.map((row) => mapEvent(row as never))), mappedPeople, sharedPeople, householdId),
    messages: messages.rows.map((row) => mapMessage(row as never)).reverse(),
    notes: (notes.data ?? []).map((row) => mapNote(row as never)),
    reminders: (reminders.data ?? []).map((row) => mapReminder(row as never)),
    recipes: recipes.rows.map((row) => mapRecipe(row as never)),
    pushDevices: signals.devices.map((row) => mapPushDevice(row as never)),
    calendarFeeds: signals.feeds.map((row) => mapCalendarFeed(row as never)),
    syncIgnores,
    honeyDoItems: honeyDo.items.map((row) => mapHoneyDoItem(row as never)),
    honeyDoDetails: honeyDo.details.map((row) => mapHoneyDoDetail(row as never)),
  }
}

export async function loadSharedEventPeople(householdId: string): Promise<SharedPerson[]> {
  try {
    const result = await supabase.rpc('shared_event_people', { hh: householdId })
    if (result.error || !Array.isArray(result.data)) return []
    return (result.data as Array<{ person_id?: unknown; name?: unknown }>)
      .filter((r) => typeof r.person_id === 'string' && typeof r.name === 'string')
      .map((r) => ({ id: r.person_id as string, name: r.name as string }))
  } catch {
    return []
  }
}

async function loadHoneyDo(householdId: string): Promise<{ items: unknown[]; details: unknown[]; ok: boolean }> {
  try {
    const itemsRes = await supabase
      .from('honey_do_items')
      .select('id, household_id, title, done, done_at, created_by, created_at, notes')
      .eq('household_id', householdId)
      .order('created_at', { ascending: false })
    if (itemsRes.error) {
      if (isMissingTable(itemsRes.error) || isMissingRelation(itemsRes.error) || isMissingColumn(itemsRes.error)) {
        return { items: [], details: [], ok: false }
      }
      throw itemsRes.error
    }
    const detailsRes = await supabase
      .from('honey_do_details')
      .select('id, household_id, item_id, kind, body, part_name, part_number, where_to_buy, link_title, url, added_by_type, added_by_name, person_id, created_at')
      .eq('household_id', householdId)
      .order('created_at', { ascending: true })
    if (detailsRes.error) {
      if (isMissingTable(detailsRes.error) || isMissingRelation(detailsRes.error) || isMissingColumn(detailsRes.error)) {
        return { items: itemsRes.data ?? [], details: [], ok: false }
      }
      throw detailsRes.error
    }
    return { items: itemsRes.data ?? [], details: detailsRes.data ?? [], ok: true }
  } catch {
    return { items: [], details: [], ok: false }
  }
}

async function loadMessages(householdId: string): Promise<{ rows: unknown[] }> {
  const full = await supabase
    .from('messages')
    .select('id, author_kind, person_id, author_label, body, photo_path, status, addressee, created_at')
    .eq('household_id', householdId)
    .order('created_at', { ascending: false })
    .limit(300)
  if (!full.error) return { rows: full.data ?? [] }
  if (!isMissingColumn(full.error)) throw full.error
  const base = await supabase
    .from('messages')
    .select('id, author_kind, person_id, author_label, body, status, created_at')
    .eq('household_id', householdId)
    .order('created_at', { ascending: false })
    .limit(300)
  if (base.error) throw base.error
  return { rows: base.data ?? [] }
}

async function loadPeople(householdId: string): Promise<{ rows: unknown[] }> {
  const full = await supabase.from('people').select(PERSON_FULL).eq('household_id', householdId).order('sort_order')
  if (!full.error) return { rows: full.data ?? [] }
  if (!isMissingColumn(full.error)) throw full.error
  const media = await supabase.from('people').select(PERSON_MEDIA).eq('household_id', householdId).order('sort_order')
  if (!media.error) return { rows: media.data ?? [] }
  if (!isMissingColumn(media.error)) throw media.error
  const extra = await supabase.from('people').select(PERSON_EXTRA).eq('household_id', householdId).order('sort_order')
  if (!extra.error) return { rows: extra.data ?? [] }
  if (!isMissingColumn(extra.error)) throw extra.error
  const base = await supabase.from('people').select(PERSON_BASE).eq('household_id', householdId).order('sort_order')
  if (base.error) throw base.error
  return { rows: base.data ?? [] }
}

async function loadInstances(householdId: string): Promise<{ rows: unknown[] }> {
  const multi = await supabase.from('chore_instances').select(INSTANCE_MULTI).eq('household_id', householdId)
  if (!multi.error) return { rows: multi.data ?? [] }
  if (!isMissingColumn(multi.error)) throw multi.error
  const base = await supabase.from('chore_instances').select(INSTANCE_BASE).eq('household_id', householdId)
  if (base.error) throw base.error
  return { rows: base.data ?? [] }
}

async function loadSignals(householdId: string): Promise<{ devices: unknown[]; feeds: unknown[]; ok: boolean }> {
  const [devices, feeds] = await Promise.all([
    loadOptional('push_subscriptions', 'id, person_id, endpoint', householdId),
    loadOptional('calendar_feeds', 'id, person_id, token, include_events, include_chores, include_meals, revoked_at', householdId),
  ])
  return { devices: devices.rows, feeds: feeds.rows, ok: devices.ok && feeds.ok }
}

async function loadOptional(
  table: 'push_subscriptions' | 'calendar_feeds' | 'event_sync_ignores',
  columns: string,
  householdId: string,
): Promise<{ rows: unknown[]; ok: boolean }> {
  const result = await supabase.from(table).select(columns).eq('household_id', householdId)
  if (!result.error) return { rows: result.data ?? [], ok: true }
  if (isMissingTable(result.error) || isMissingColumn(result.error)) return { rows: [], ok: false }
  throw result.error
}

async function loadSyncIgnores(householdId: string): Promise<string[]> {
  const result = await loadOptional('event_sync_ignores', 'external_id', householdId)
  return result.rows
    .map((r) => (r as { external_id?: unknown }).external_id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0)
}

async function loadEventShares(): Promise<{ event_id: string; household_id: string }[]> {
  try {
    const result = await supabase.from('event_shares').select('event_id, household_id')
    if (result.error || !Array.isArray(result.data)) return []
    return result.data as { event_id: string; household_id: string }[]
  } catch {
    return []
  }
}

export async function loadEvents(householdId: string): Promise<{ rows: unknown[]; extras: boolean }> {
  const shares = await loadEventShares()
  const sharedWithMeEventIds = shares
    .filter((s) => s.household_id === householdId)
    .map((s) => s.event_id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0)

  const filter = sharedWithMeEventIds.length > 0
    ? `household_id.eq.${householdId},and(share_scope.eq.household,shared_with_household_id.eq.${householdId}),id.in.(${sharedWithMeEventIds.join(',')})`
    : `household_id.eq.${householdId},and(share_scope.eq.household,shared_with_household_id.eq.${householdId})`

  const sharesByEvent = new Map<string, string[]>()
  for (const s of shares) {
    if (!s.event_id || !s.household_id) continue
    const list = sharesByEvent.get(s.event_id)
    if (list) {
      list.push(s.household_id)
    } else {
      sharesByEvent.set(s.event_id, [s.household_id])
    }
  }

  const attachShares = (row: Record<string, unknown>) => ({
    ...row,
    shared_with_household_ids: sharesByEvent.get(row.id as string) ?? [],
  })

  const withJoinSync = await supabase
    .from('events')
    .select(`${EVENT_SYNC}, households!events_household_id_fkey(name), people(name)`)
    .or(filter)
  if (!withJoinSync.error) {
    const rows = (withJoinSync.data as unknown as Record<string, unknown>[]) ?? []
    const hhNames = rows.some((row) => !((row.households as { name?: string } | undefined)?.name) && row.household_id)
      ? await loadFamilyHouseholdMap()
      : null
    const formatted = rows.map((row: Record<string, unknown>) => {
      const hh = row.households as { name?: string } | undefined
      const p = row.people as { name?: string } | undefined
      const hhId = String(row.household_id ?? '')
      return attachShares({
        ...row,
        household_name: hh?.name || hhNames?.get(hhId),
        person_name: p?.name,
      })
    })
    return { rows: filterHiddenEvents(formatted), extras: true }
  }

  if (!isMissingColumn(withJoinSync.error)) {
    const withoutJoinSync = await supabase
      .from('events')
      .select(EVENT_SYNC)
      .or(filter)
    if (!withoutJoinSync.error) {
      const hhNames = await loadFamilyHouseholdMap()
      const formatted = ((withoutJoinSync.data as unknown as Record<string, unknown>[]) ?? []).map((row: Record<string, unknown>) => {
        const hhId = String(row.household_id ?? '')
        return attachShares({
          ...row,
          household_name: hhNames.get(hhId),
        })
      })
      return { rows: filterHiddenEvents(formatted), extras: true }
    }
  }

  const withJoin = await supabase
    .from('events')
    .select(`${EVENT_SHARED}, households!events_household_id_fkey(name)`)
    .or(filter)
  if (!withJoin.error) {
    const rows = (withJoin.data as unknown as Record<string, unknown>[]) ?? []
    const hhNames = rows.some((row) => !((row.households as { name?: string } | undefined)?.name) && row.household_id)
      ? await loadFamilyHouseholdMap()
      : null
    const formatted = rows.map((row: Record<string, unknown>) => {
      const hh = row.households as { name?: string } | undefined
      const hhId = String(row.household_id ?? '')
      return attachShares({
        ...row,
        household_name: hh?.name || hhNames?.get(hhId),
      })
    })
    return { rows: filterHiddenEvents(formatted), extras: true }
  }

  if (!isMissingColumn(withJoin.error)) {
    const withoutJoin = await supabase
      .from('events')
      .select(EVENT_SHARED)
      .or(filter)
    if (!withoutJoin.error) {
      const hhNames = await loadFamilyHouseholdMap()
      const formatted = ((withoutJoin.data as unknown as Record<string, unknown>[]) ?? []).map((row: Record<string, unknown>) => {
        const hhId = String(row.household_id ?? '')
        return attachShares({
          ...row,
          household_name: hhNames.get(hhId),
        })
      })
      return { rows: filterHiddenEvents(formatted), extras: true }
    }
  }

  const extra = await supabase.from('events').select(EVENT_EXTRA).eq('household_id', householdId)
  if (!extra.error) {
    const formatted = ((extra.data as unknown as Record<string, unknown>[]) ?? []).map(attachShares)
    return { rows: filterHiddenEvents(formatted), extras: true }
  }
  if (!isMissingColumn(extra.error)) throw extra.error
  const base = await supabase.from('events').select(EVENT_BASE).eq('household_id', householdId)
  if (base.error) throw base.error
  const formatted = ((base.data as unknown as Record<string, unknown>[]) ?? []).map(attachShares)
  return { rows: filterHiddenEvents(formatted), extras: false }
}

async function loadFamilyHouseholdMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  try {
    const rpc = await supabase.rpc('list_family_households')
    if (!rpc.error && Array.isArray(rpc.data)) {
      for (const h of rpc.data as { id?: string; name?: string }[]) {
        if (h && typeof h.id === 'string' && typeof h.name === 'string') {
          map.set(h.id, h.name)
        }
      }
    }
  } catch {
    // ignore
  }
  return map
}

export async function fetchOtherHouseholds(currentHouseholdId: string): Promise<{ id: string; name: string }[]> {
  try {
    const rpc = await supabase.rpc('list_family_households')
    if (!rpc.error && Array.isArray(rpc.data)) {
      return rpc.data.filter((h: { id: string }) => h.id !== currentHouseholdId)
    }
    return []
  } catch {
    return []
  }
}

async function loadMeals(householdId: string): Promise<{ rows: unknown[]; extras: boolean }> {
  const multi = await supabase.from('meals').select(MEAL_MULTI).eq('household_id', householdId)
  if (!multi.error) return { rows: multi.data ?? [], extras: true }
  if (!isMissingColumn(multi.error)) throw multi.error
  const extra = await supabase.from('meals').select(MEAL_EXTRA).eq('household_id', householdId)
  if (!extra.error) return { rows: extra.data ?? [], extras: true }
  if (!isMissingColumn(extra.error)) throw extra.error
  const base = await supabase.from('meals').select(MEAL_BASE).eq('household_id', householdId)
  if (base.error) throw base.error
  return { rows: base.data ?? [], extras: false }
}

async function loadRecipes(householdId: string): Promise<{ rows: unknown[]; ok: boolean }> {
  for (const columns of [RECIPE_NUTRITION, RECIPE_SHARED, RECIPE_BOOK, RECIPE_EXTRA, RECIPE_BASE]) {
    const result = await supabase.from('recipes').select(columns).eq('household_id', householdId)
    if (!result.error) return { rows: result.data ?? [], ok: true }
    if (isMissingRelation(result.error)) return { rows: [], ok: false }
    if (!isMissingColumn(result.error)) throw result.error
  }
  return { rows: [], ok: false }
}

export async function fetchSharedRecipes(_currentHouseholdId?: string): Promise<Recipe[]> {
  try {
    const hhNames = await loadFamilyHouseholdMap()

    const result = await supabase
      .from('recipes')
      .select(`${RECIPE_NUTRITION}, household_id, households(name)`)
      .eq('is_shared', true)
      .order('title')
    if (result.error) {
      const fallback = await supabase
        .from('recipes')
        .select(`${RECIPE_SHARED}, household_id`)
        .eq('is_shared', true)
        .order('title')
      if (fallback.error) return []
      return (fallback.data ?? []).map((row: Record<string, unknown>) =>
        sanitizeSharedRecipe(
          mapRecipe({
            ...row,
            household_name: hhNames.get(String(row.household_id ?? '')),
          } as never)
        )
      )
    }
    return (result.data ?? []).map((row: Record<string, unknown>) => {
      const hh = row.households as { name?: string } | undefined
      const hhId = String(row.household_id ?? '')
      return sanitizeSharedRecipe(
        mapRecipe({
          ...row,
          household_name: hh?.name || hhNames.get(hhId),
        } as never)
      )
    })
  } catch {
    return []
  }
}

/** A chore day someone removed (migration 032). Kept as a row so it isn't re-created. */
export function isSkippedRow(row: unknown): boolean {
  return Boolean(row && typeof row === 'object' && (row as { status?: unknown }).status === 'skipped')
}

/** True when the database still has the pre-032 status check (no 'skipped' yet). */
export function isStatusCheckViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { code?: string; message?: string }
  return err.code === '23514' || (err.message ?? '').includes('chore_instances_status_check')
}

export async function applyChange(change: Change, householdId: string) {
  if (change.type === 'skip-instance') {
    const { error } = await supabase.from('chore_instances').update({ status: 'skipped' }).eq('id', change.id)
    if (!error) return
    if (!isStatusCheckViolation(error)) throw error
    // Migration 032 not applied yet: old behavior (the sweep may put it back).
    const fallback = await supabase.from('chore_instances').delete().eq('id', change.id)
    if (fallback.error) throw fallback.error
    return
  }
  if (change.type === 'rpc') {
    const args = { ...change.args }
    if (args.p_household === undefined) {
      args.p_household = householdId
    }
    const { error } = await supabase.rpc(change.fn, args)
    if (error) throw error
    return
  }
  if (change.type === 'insert') {
    await insertRow(change.table, change.row)
    return
  }
  if (change.type === 'update') {
    await updateRow(change.table, change.id, change.patch)
    return
  }
  if (change.type === 'delete') {
    if (change.table === 'event_shares') {
      let query = supabase.from('event_shares').delete()
      if (change.match) {
        query = query.match(change.match)
      } else if (change.eventId && change.householdId) {
        query = query.eq('event_id', change.eventId).eq('household_id', change.householdId)
      } else if (change.eventId) {
        query = query.eq('event_id', change.eventId)
      } else if (change.id && change.id.includes(':')) {
        const [eid, hid] = change.id.split(':')
        query = query.eq('event_id', eid).eq('household_id', hid)
      } else if (change.id) {
        query = query.eq('event_id', change.id)
      }
      const { error } = await query
      if (error && !isMissingTable(error) && !isMissingRelation(error)) throw error
      return
    }
    const { error } = await supabase.from(change.table).delete().eq('id', change.id)
    if (error) {
      if ((change.table === 'recipes' || change.table === 'push_subscriptions' || change.table === 'calendar_feeds' || change.table === 'honey_do_items' || change.table === 'honey_do_details') && (isMissingTable(error) || isMissingColumn(error))) {
        throw new Error(change.table === 'recipes' && isMissingRelation(error) ? MIGRATION : migrationMessage(change.table))
      }
      throw error
    }
    return
  }
  if (change.type === 'rename-household') {
    const { error } = await supabase.from('households').update({ name: change.name }).eq('id', householdId)
    if (error) throw error
    return
  }
  if (change.type === 'update-household') {
    const patch: Record<string, unknown> = {}
    if (change.patch.name !== undefined) patch.name = change.patch.name
    if (change.patch.assistantName !== undefined) patch.assistant_name = change.patch.assistantName
    if (change.patch.builtInAssistant !== undefined) patch.built_in_assistant = change.patch.builtInAssistant
    if (change.patch.assistantMemory !== undefined) patch.assistant_memory = change.patch.assistantMemory
    if (change.patch.debriefStyle !== undefined) patch.debrief_style = change.patch.debriefStyle
    if (change.patch.debriefIncludeTomorrow !== undefined) patch.debrief_include_tomorrow = change.patch.debriefIncludeTomorrow
    if (change.patch.honeyDoLabel !== undefined) patch.honey_do_label = change.patch.honeyDoLabel
    if (change.patch.showNutrition !== undefined) patch.show_nutrition = change.patch.showNutrition
    if (change.patch.bannerPhotoPath !== undefined) patch.banner_photo_path = change.patch.bannerPhotoPath
    if (change.patch.locationName !== undefined) patch.location_name = change.patch.locationName
    if (change.patch.latitude !== undefined) patch.latitude = change.patch.latitude
    if (change.patch.longitude !== undefined) patch.longitude = change.patch.longitude
    if (change.patch.timezone !== undefined) patch.timezone = change.patch.timezone
    const { error } = await supabase.from('households').update(patch).eq('id', householdId)
    if (error) {
      if (isMissingColumn(error)) {
        const fallback: Record<string, unknown> = {}
        if (patch.name !== undefined) fallback.name = patch.name
        if (patch.assistant_name !== undefined) fallback.assistant_name = patch.assistant_name
        if (patch.debrief_style !== undefined) fallback.debrief_style = patch.debrief_style
        if (patch.debrief_include_tomorrow !== undefined) fallback.debrief_include_tomorrow = patch.debrief_include_tomorrow
        if (Object.keys(fallback).length > 0) {
          await supabase.from('households').update(fallback).eq('id', householdId)
        }
        return
      }
      throw error
    }
    return
  }
  if (change.type === 'see-assistant') {
    const { error } = await supabase
      .from('messages')
      .update({ status: 'seen' })
      .eq('household_id', householdId)
      .eq('author_kind', 'assistant')
      .eq('status', 'new')
    if (error) throw error
    return
  }
}

const EXTRA_KEYS: Record<string, string[]> = {
  events: ['all_day', 'end_date', 'exception_dates', 'share_scope', 'shared_with_household_id', 'source', 'external_id', 'external_calendar_id'],
  meals: ['dinner_time', 'recipe_id'],
  people: ['notify_reminders', 'notify_notes', 'notify_inbox', 'notify_chores', 'avatar_photo_path', 'food_profile'],
  chores: ['assignee_ids'],
  recipes: ['emoji', 'subtitle', 'servings_label', 'protein_note', 'timing_label', 'footer', 'kind', 'favorite', 'is_shared', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sugar_g', 'sodium_mg'],
  messages: ['addressee', 'photo_path'],
}

function migrationMessage(table: string): string {
  if (table === 'people' || table === 'push_subscriptions' || table === 'calendar_feeds') return MIGRATION_SIGNALS
  if (table === 'recipes') return MIGRATION_CARD
  if (table === 'honey_do_items' || table === 'honey_do_details') return 'The Honey-Do migration (023_honey_do.sql) has not been applied to Supabase yet.'
  return MIGRATION
}

function extrasMatter(table: string, row: Record<string, unknown>): boolean {
  if (table === 'recipes') return (EXTRA_KEYS.recipes ?? []).some((key) => typeof row[key] === 'string' && row[key].length > 0)
  if (table === 'push_subscriptions' || table === 'calendar_feeds') return true
  if (table === 'people') return EXTRA_KEYS.people.some((key) => key in row)
  if (table === 'events') {
    if (row.all_day === true) return true
    if (typeof row.end_date === 'string' && row.end_date) return true
    if (Array.isArray(row.exception_dates) && row.exception_dates.length > 0) return true
    return false
  }
  if (table === 'meals') {
    if (typeof row.dinner_time === 'string' && row.dinner_time) return true
    if (typeof row.recipe_id === 'string' && row.recipe_id) return true
    return false
  }
  return false
}

function withoutExtras(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const next = { ...row }
  for (const key of EXTRA_KEYS[table] ?? []) delete next[key]
  return next
}

function needsMigration(error: QueryError, table: string): boolean {
  if (table === 'recipes' || table === 'push_subscriptions' || table === 'calendar_feeds' || table === 'people' || table === 'honey_do_items' || table === 'honey_do_details') {
    return isMissingTable(error) || isMissingColumn(error)
  }
  return isMissingColumn(error)
}

const BOOK_KEYS = ['kind', 'favorite']

function bookMatters(row: Record<string, unknown>): boolean {
  return row.kind === 'treat' || row.favorite === true
}

function withoutBook(row: Record<string, unknown>): Record<string, unknown> {
  const next = { ...row }
  for (const key of BOOK_KEYS) delete next[key]
  return next
}

function missingColumn(error: QueryError): string | null {
  const message = error.message ?? ''
  const postgrest = message.match(/'([a-z0-9_]+)' column/i)
  if (postgrest?.[1]) return postgrest[1].toLowerCase()
  const quoted = message.match(/column\s+(?:"[a-z0-9_]+"\s*\.\s*)?"([a-z0-9_]+)"/i)
  if (quoted?.[1]) return quoted[1].toLowerCase()
  const bare = message.match(/column\s+(?:[a-z0-9_]+\.)?([a-z0-9_]+)/i)
  if (bare?.[1] && bare[1].toLowerCase() !== 'does') return bare[1].toLowerCase()
  return null
}

const MULTI_KEYS: Record<string, string> = {
  chore_instances: 'assignee_ids',
  meals: 'cook_ids',
}

const SYNC_KEYS = ['source', 'external_id', 'external_calendar_id']

function relaxRow(table: string, row: Record<string, unknown>, error: QueryError): Record<string, unknown> {
  const multiKey = MULTI_KEYS[table]
  if (multiKey && multiKey in row) {
    const column = missingColumn(error)
    if (column === multiKey || column == null) {
      const next = { ...row }
      delete next[multiKey]
      return next
    }
  }
  if (table === 'events' && SYNC_KEYS.some((key) => key in row)) {
    const column = missingColumn(error)
    if (column && SYNC_KEYS.includes(column)) {
      const next = { ...row }
      for (const k of SYNC_KEYS) delete next[k]
      return next
    }
  }
  if (table === 'recipes' && BOOK_KEYS.some((key) => key in row)) {
    const column = missingColumn(error)
    const bookColumn = column === 'kind' || column === 'favorite'
    if (bookColumn || (column == null && !extrasMatter(table, row))) return withoutBook(row)
  }
  if (table === 'messages' && ('addressee' in row || 'photo_path' in row)) {
    const column = missingColumn(error)
    if (column === 'photo_path' && 'photo_path' in row) {
      const next = { ...row }
      delete next.photo_path
      return next
    }
    if (column === 'addressee' || column == null) {
      const next = { ...row }
      delete next.addressee
      if (column == null) delete next.photo_path
      return next
    }
  }
  if (table === 'people' && 'food_profile' in row) {
    const column = missingColumn(error)
    if (column === 'food_profile') {
      const next = { ...row }
      delete next.food_profile
      return next
    }
  }
  if (extrasMatter(table, row)) throw new Error(migrationMessage(table))
  return table === 'recipes' ? withoutBook(withoutExtras(table, row)) : withoutExtras(table, row)
}

export function isUniqueConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { code?: string; message?: string }
  const code = err.code ?? ''
  if (code === '23505') return true
  const message = (err.message ?? '').toLowerCase()
  return (
    message.includes('unique') ||
    message.includes('duplicate key') ||
    message.includes('already exists') ||
    message.includes('23505')
  )
}

async function writeRow(table: TableName, row: Record<string, unknown>, id?: string) {
  let payload = row
  let droppedBook = false
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const result = id
      ? await supabase.from(table).update(payload).eq('id', id)
      : await supabase.from(table).insert(payload)
    if (!result.error) {
      if (droppedBook && bookMatters(row)) throw new Error(MIGRATION_BOOK)
      return
    }
    if (!id && table === 'events' && isUniqueConflict(result.error)) {
      return
    }
    if (!needsMigration(result.error, table)) throw result.error
    if (isMissingRelation(result.error)) throw new Error(table === 'recipes' ? MIGRATION : migrationMessage(table))
    const next = relaxRow(table, payload, result.error)
    if (BOOK_KEYS.some((key) => key in payload && !(key in next))) droppedBook = true
    if (Object.keys(next).length === Object.keys(payload).length) throw result.error
    payload = next
  }
  throw new Error(migrationMessage(table))
}

async function insertRow(table: TableName, row: Record<string, unknown>) {
  await writeRow(table, row)
}

async function updateRow(table: TableName, id: string, patch: Record<string, unknown>) {
  await writeRow(table, patch, id)
}

export async function uploadRecipePhoto(householdId: string, recipeId: string, file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Photos need to be 5 MB or smaller.')
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  if (file.type && !allowed.includes(file.type)) throw new Error('Use a JPEG, PNG, WEBP, or GIF photo.')
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : file.type === 'image/gif' ? 'gif' : 'jpg'
  const path = `${householdId}/${recipeId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('recipe-photos').upload(path, file, {
    contentType: file.type || 'image/jpeg',
    upsert: false,
  })
  if (error) {
    const message = error.message.toLowerCase()
    if (message.includes('bucket') || message.includes('not found')) throw new Error(MIGRATION)
    throw error
  }
  return path
}

export async function recipePhotoUrl(path: string): Promise<string | null> {
  if (!path) return null
  if (path.startsWith('data:') || path.startsWith('http://') || path.startsWith('https://')) return path
  const signed = await supabase.storage.from('recipe-photos').createSignedUrl(path, 3600)
  if (signed.error || !signed.data?.signedUrl) return null
  return signed.data.signedUrl
}

const mediaUrlCache = new Map<string, { url: string; expiresAt: number }>()

function validateImageFile(file: File): string {
  if (file.size > 5 * 1024 * 1024) throw new Error('Images need to be 5 MB or smaller.')
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  if (file.type && !allowed.includes(file.type)) throw new Error('Use a JPEG, PNG, WEBP, or GIF image.')
  return file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : file.type === 'image/gif' ? 'gif' : 'jpg'
}

export async function uploadHouseholdAvatar(householdId: string, personId: string, file: File): Promise<string> {
  const ext = validateImageFile(file)
  const path = `${householdId}/avatars/${personId}-${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('household-media').upload(path, file, {
    contentType: file.type || 'image/jpeg',
    upsert: true,
  })
  if (error) throw error
  return path
}

export async function uploadHouseholdBanner(householdId: string, file: File): Promise<string> {
  const ext = validateImageFile(file)
  const path = `${householdId}/banners/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('household-media').upload(path, file, {
    contentType: file.type || 'image/jpeg',
    upsert: true,
  })
  if (error) throw error
  return path
}

export async function uploadChatPhoto(householdId: string, file: File): Promise<string> {
  const ext = validateImageFile(file)
  const path = `${householdId}/chat/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('household-media').upload(path, file, {
    contentType: file.type || 'image/jpeg',
    upsert: false,
  })
  if (error) throw error
  return path
}

export function cachedHouseholdMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null
  if (path.startsWith('data:') || path.startsWith('http://') || path.startsWith('https://')) return path
  const hit = mediaUrlCache.get(path)
  if (hit && hit.expiresAt > Date.now()) return hit.url
  return null
}

export async function householdMediaUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null
  const hit = cachedHouseholdMediaUrl(path)
  if (hit) return hit
  const signed = await supabase.storage.from('household-media').createSignedUrl(path, 3600)
  if (signed.error || !signed.data?.signedUrl) return null
  mediaUrlCache.set(path, { url: signed.data.signedUrl, expiresAt: Date.now() + 50 * 60 * 1000 })
  return signed.data.signedUrl
}

const realtimeTables = ['people', 'chores', 'chore_instances', 'meals', 'grocery_items', 'events', 'messages', 'assistant_notes', 'reminders', 'event_shares', 'honey_do_items', 'honey_do_details'] as const

export function subscribe(householdId: string, onChange: () => void): () => void {
  let timer = 0
  const schedule = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(onChange, 400)
  }
  const channel = supabase.channel(`hearth-${householdId}`)
  for (const table of realtimeTables) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` }, schedule)
  }
  channel.on('postgres_changes', { event: '*', schema: 'public', table: 'households', filter: `id=eq.${householdId}` }, schedule)
  channel.subscribe()
  const recipes = caps.recipes
    ? supabase.channel(`hearth-recipes-${householdId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'recipes', filter: `household_id=eq.${householdId}` }, schedule).subscribe()
    : null
  const signals = caps.signals
    ? supabase.channel(`hearth-signals-${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'push_subscriptions', filter: `household_id=eq.${householdId}` }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calendar_feeds', filter: `household_id=eq.${householdId}` }, schedule)
      .subscribe()
    : null
  return () => {
    window.clearTimeout(timer)
    void supabase.removeChannel(channel)
    if (recipes) void supabase.removeChannel(recipes)
    if (signals) void supabase.removeChannel(signals)
  }
}

export function friendly(error: unknown): string {
  const message = error instanceof Error
    ? error.message
    : typeof error === 'object' && error && 'message' in error
      ? String((error as { message: unknown }).message)
      : 'Something went sideways.'
  if (message.includes('23505') || /duplicate/i.test(message)) return 'That is already on this day.'
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : ''
  if (code === 'anonymous_provider_disabled' || /anonymous sign-ins are disabled/i.test(message)) {
    return 'Turn on anonymous sign-in in Supabase, then try again.'
  }
  return message
}

function isSchemaMissing(error: QueryError): boolean {
  const code = error.code ?? ''
  const message = (error.message ?? '').toLowerCase()
  return code === 'PGRST205' || code === '42P01' || code === 'PGRST204' || message.includes('schema cache') || message.includes('does not exist')
}

function isMissingColumn(error: QueryError): boolean {
  const code = error.code ?? ''
  if (code === 'PGRST204' || code === '42703') return true
  const message = (error.message ?? '').toLowerCase()
  if (message.includes('schema cache') && message.includes('column')) return true
  return message.includes('column') && message.includes('does not exist')
}

function isMissingRelation(error: QueryError): boolean {
  const code = error.code ?? ''
  return code === 'PGRST205' || code === '42P01'
}

function isMissingTable(error: QueryError): boolean {
  const code = error.code ?? ''
  if (code === 'PGRST205' || code === '42P01') return true
  const message = (error.message ?? '').toLowerCase()
  return message.includes('does not exist') || (message.includes('schema cache') && message.includes('table'))
}

function isPermission(error: QueryError): boolean {
  const code = error.code ?? ''
  const message = (error.message ?? '').toLowerCase()
  return code === '42501' || code === '401' || code === 'PGRST301' || message.includes('permission') || message.includes('jwt')
}

export const CHORE_COLUMNS_WITH_ASSIGNEES = 'id, name, times_per_week, duration_minutes, sort_order, days_of_week, assignee_ids'
export const CHORE_COLUMNS_WITH_DAYS = 'id, name, times_per_week, duration_minutes, sort_order, days_of_week'
export const CHORE_COLUMNS_BASE = 'id, name, times_per_week, duration_minutes, sort_order'

export type ChoreQueryResult = { data: unknown[] | null; error: QueryError | null }
export type ChoreQuery = (columns: string, householdId: string) => Promise<ChoreQueryResult>

export async function loadChoreRows(householdId: string, query: ChoreQuery): Promise<ChoreQueryResult> {
  // assignee_ids arrives with migration 031. Until it is applied, fall back to the days_of_week query.
  const withAssignees = await query(CHORE_COLUMNS_WITH_ASSIGNEES, householdId)
  if (!withAssignees.error) return withAssignees
  if (!isMissingColumn(withAssignees.error)) return withAssignees
  const missing = missingColumn(withAssignees.error)
  if (missing === 'days_of_week') return query(CHORE_COLUMNS_BASE, householdId)
  if (missing !== 'assignee_ids') return withAssignees
  const full = await query(CHORE_COLUMNS_WITH_DAYS, householdId)
  if (!full.error) return full
  if (!isMissingColumn(full.error) || missingColumn(full.error) !== 'days_of_week') return full
  return query(CHORE_COLUMNS_BASE, householdId)
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error('Request failed'))
      },
    )
  })
}
