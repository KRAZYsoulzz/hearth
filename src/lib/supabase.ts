import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { forceLocal, SUPABASE_ANON_KEY, SUPABASE_URL } from './config.ts'
import type { Change } from './mutate.ts'
import {
  mapChore,
  mapEvent,
  mapGrocery,
  mapInstance,
  mapMeal,
  mapMessage,
  mapNote,
  mapPerson,
  mapReminder,
} from './rows.ts'
import { loadLocal } from './storage.ts'
import type { Data } from '../types.ts'

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
})

type QueryError = { message?: string; code?: string }

export type Boot =
  | { mode: 'local'; notice: string; data: Data }
  | { mode: 'supabase'; needsGate: true }
  | { mode: 'supabase'; needsGate: false; data: Data }

export const NOTICES = {
  local: 'This phone is keeping the week.',
  schema: 'Family sync is not set up yet, so this phone is keeping the week.',
  offline: 'The cottage could not reach Supabase, so this phone is keeping the week.',
  anonymousOff: 'Anonymous sign-in is turned off, so this phone is keeping the week.',
  catchingUp: 'Family sync is catching up, so this phone is keeping the week.',
} as const

export function shouldRetryNotice(notice: string): boolean {
  return notice === NOTICES.schema || notice === NOTICES.offline || notice === NOTICES.anonymousOff || notice === NOTICES.catchingUp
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
  try {
    const probe = await withTimeout(Promise.resolve(supabase.from('households').select('id').limit(1)), 8000)
    if (probe.error) {
      if (isSchemaMissing(probe.error)) {
        return { mode: 'local', notice: NOTICES.schema, data: loadLocal() }
      }
      if (!isPermission(probe.error)) {
        return { mode: 'local', notice: NOTICES.offline, data: loadLocal() }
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
      if (isSchemaMissing(members.error)) {
        return { mode: 'local', notice: NOTICES.schema, data: loadLocal() }
      }
      return { mode: 'local', notice: NOTICES.offline, data: loadLocal() }
    }
    const householdId = members.data?.[0]?.household_id as string | undefined
    if (!householdId) return { mode: 'supabase', needsGate: true }
    const data = await fetchAll(householdId)
    return { mode: 'supabase', needsGate: false, data }
  } catch {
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

export async function fetchAll(householdId: string): Promise<Data> {
  const [household, people, chores, instances, meals, groceries, events, messages, notes, reminders] = await Promise.all([
    supabase.from('households').select('id, name').eq('id', householdId).single(),
    supabase.from('people').select('id, name, color, avatar, sort_order').eq('household_id', householdId).order('sort_order'),
    supabase.from('chores').select('id, name, times_per_week, duration_minutes, sort_order').eq('household_id', householdId).order('sort_order'),
    supabase.from('chore_instances').select('id, chore_id, scheduled_date, assignee_id, status').eq('household_id', householdId),
    supabase.from('meals').select('id, meal_date, title, notes, recipe_url, cook_id').eq('household_id', householdId),
    supabase.from('grocery_items').select('id, name, done, sort_order').eq('household_id', householdId).order('sort_order'),
    supabase.from('events').select('id, title, person_id, start_time, end_time, leave_time, notes, days_of_week, event_date').eq('household_id', householdId),
    supabase.from('messages').select('id, author_kind, person_id, author_label, body, status, created_at').eq('household_id', householdId).order('created_at', { ascending: false }).limit(300),
    supabase.from('assistant_notes').select('id, note_type, title, body, note_date, dismissed, created_at').eq('household_id', householdId).order('created_at', { ascending: false }).limit(100),
    supabase.from('reminders').select('id, body, due_at, person_id, repeat, done, completed_at, created_at').eq('household_id', householdId).order('due_at').limit(300),
  ])
  const error = [household, people, chores, instances, meals, groceries, events, messages, notes, reminders].find((result) => result.error)?.error
  if (error) throw error
  if (!household.data) throw new Error('The household row came back empty.')
  return {
    household: { id: household.data.id as string, name: household.data.name as string },
    people: (people.data ?? []).map((row) => mapPerson(row as never)),
    chores: (chores.data ?? []).map((row) => mapChore(row as never)),
    instances: (instances.data ?? []).map((row) => mapInstance(row as never)),
    meals: (meals.data ?? []).map((row) => mapMeal(row as never)),
    groceries: (groceries.data ?? []).map((row) => mapGrocery(row as never)),
    events: (events.data ?? []).map((row) => mapEvent(row as never)),
    messages: (messages.data ?? []).map((row) => mapMessage(row as never)).reverse(),
    notes: (notes.data ?? []).map((row) => mapNote(row as never)),
    reminders: (reminders.data ?? []).map((row) => mapReminder(row as never)),
  }
}

export async function applyChange(change: Change, householdId: string) {
  if (change.type === 'insert') {
    const { error } = await supabase.from(change.table).insert(change.row)
    if (error) throw error
    return
  }
  if (change.type === 'update') {
    const { error } = await supabase.from(change.table).update(change.patch).eq('id', change.id)
    if (error) throw error
    return
  }
  if (change.type === 'delete') {
    const { error } = await supabase.from(change.table).delete().eq('id', change.id)
    if (error) throw error
    return
  }
  if (change.type === 'rename-household') {
    const { error } = await supabase.from('households').update({ name: change.name }).eq('id', householdId)
    if (error) throw error
    return
  }
  const { error } = await supabase
    .from('messages')
    .update({ status: 'seen' })
    .eq('household_id', householdId)
    .eq('author_kind', 'assistant')
    .eq('status', 'new')
  if (error) throw error
}

const realtimeTables = ['people', 'chores', 'chore_instances', 'meals', 'grocery_items', 'events', 'messages', 'assistant_notes', 'reminders'] as const

export function subscribe(householdId: string, onChange: () => void): () => void {
  let timer = 0
  const schedule = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(onChange, 80)
  }
  const channel = supabase.channel(`hearth-${householdId}`)
  for (const table of realtimeTables) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` }, schedule)
  }
  channel.on('postgres_changes', { event: '*', schema: 'public', table: 'households', filter: `id=eq.${householdId}` }, schedule)
  channel.subscribe()
  return () => {
    window.clearTimeout(timer)
    void supabase.removeChannel(channel)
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

function isPermission(error: QueryError): boolean {
  const code = error.code ?? ''
  const message = (error.message ?? '').toLowerCase()
  return code === '42501' || code === '401' || code === 'PGRST301' || message.includes('permission') || message.includes('jwt')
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
