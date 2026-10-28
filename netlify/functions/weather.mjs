import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { getWeather as getWeatherDefault } from '../lib/weather.mjs'

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, ...extra } })
}

function looksLikeMissingColumn(error) {
  if (!error) return false
  const code = String(error.code ?? '')
  const message = String(error.message ?? '').toLowerCase()
  return ['42703', '42501', 'PGRST204'].includes(code) || message.includes('column')
}

export function createHandler({ createClient = createSupabaseClient, getWeather = getWeatherDefault, env = process.env } = {}) {
  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })
    if (request.method !== 'GET') return json(405, { ok: false, reason: 'method_not_allowed' })

    const auth = request.headers.get('authorization') ?? ''
    const token = /^Bearer\s+(.+)$/i.exec(auth)?.[1]?.trim()
    if (!token) return json(401, { ok: false, reason: 'unauthorized' })

    const householdId = new URL(request.url).searchParams.get('household_id')?.trim() ?? ''
    if (!UUID_RE.test(householdId)) return json(400, { ok: false, reason: 'bad_household_id' })

    try {
      const url = env.SUPABASE_URL || 'https://esptevwgjgfvwdxwesgs.supabase.co'
      const anon = env.SUPABASE_ANON_KEY || 'sb_publishable_j7d7CLZxW9KOezSpcoIbKg_kczS6szT'
      // User-scoped client: Postgres RLS (is_member) decides whether this caller may read the household.
      const db = createClient(url, anon, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      })
      const { data, error } = await db
        .from('households')
        .select('id, name, location_name, latitude, longitude, timezone')
        .eq('id', householdId)
        .maybeSingle()
      if (error) {
        if (looksLikeMissingColumn(error)) return json(200, { ok: true, available: false, reason: 'not_set_up' })
        return json(200, { ok: true, available: false, reason: 'error' })
      }
      if (!data) return json(404, { ok: false, reason: 'not_found' })
      if (data.latitude == null || data.longitude == null) {
        return json(200, { ok: true, available: false, reason: 'no_location' })
      }
      const weather = await getWeather({
        latitude: Number(data.latitude),
        longitude: Number(data.longitude),
        timezone: data.timezone,
        locationName: data.location_name,
      })
      return json(200, { ok: true, householdId, ...weather }, { 'Cache-Control': 'private, max-age=300' })
    } catch {
      return json(200, { ok: true, available: false, reason: 'error' })
    }
  }
}

export default createHandler()
