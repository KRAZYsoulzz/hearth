import { createClient as createSupabaseClient } from '@supabase/supabase-js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DEFAULT_INSTACART_BASE = 'https://connect.instacart.com'

function resolveAllowedOrigin(request, env = process.env) {
  const origin = request.headers.get('origin') ?? ''
  if (!origin) return 'https://hilltophearth.netlify.app'
  try {
    const parsed = new URL(origin)
    const host = parsed.hostname.toLowerCase()
    const configuredOrigins = [env.APP_URL, env.URL, env.DEPLOY_PRIME_URL]
      .filter(Boolean)
      .map((u) => {
        try {
          return new URL(String(u)).origin
        } catch {
          return ''
        }
      })
      .filter(Boolean)
    if (
      configuredOrigins.includes(parsed.origin) ||
      host === 'hilltophearth.netlify.app' ||
      host.endsWith('--hilltophearth.netlify.app') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return origin
    }
    const reqUrl = new URL(request.url)
    if (parsed.origin === reqUrl.origin) {
      return origin
    }
  } catch {
    // ignore malformed origin
  }
  return 'https://hilltophearth.netlify.app'
}

function corsHeaders(request, env = process.env) {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': resolveAllowedOrigin(request, env),
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

function json(request, status, body, env = process.env) {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders(request, env),
  })
}

export function normalizeGroceryLineItems(rawItems) {
  if (!Array.isArray(rawItems)) return []
  const cleaned = []
  const seen = new Set()
  for (const raw of rawItems) {
    const name = String(typeof raw === 'string' ? raw : raw?.name ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120)
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    cleaned.push({
      name,
      display_text: name,
    })
    if (cleaned.length >= 100) break
  }
  return cleaned
}

export async function createInstacartShoppingLink({
  apiKey,
  apiBase = DEFAULT_INSTACART_BASE,
  title,
  items,
  linkbackUrl = 'https://hilltophearth.netlify.app/#meals',
  fetchImpl = fetch,
}) {
  const lineItems = normalizeGroceryLineItems(items)
  if (lineItems.length === 0) {
    return { ok: false, status: 400, error: 'Add at least one grocery item first.' }
  }
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      code: 'missing_api_key',
      error: 'Instacart is not configured on the server yet (INSTACART_API_KEY).',
    }
  }

  const base = String(apiBase || DEFAULT_INSTACART_BASE).replace(/\/+$/, '')
  const endpoint = `${base}/idp/v1/products/products_link`
  const payload = {
    title: String(title || 'Hearth Grocery List').trim().slice(0, 100),
    link_type: 'shopping_list',
    expires_in: 7,
    line_items: lineItems,
    landing_page_configuration: {
      partner_linkback_url: linkbackUrl,
    },
  }

  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  })

  const data = await res.json().catch(() => null)
  const url = typeof data?.products_link_url === 'string' ? data.products_link_url : ''
  if (!res.ok || !url) {
    console.error('[hearth-instacart] IDP error status:', res.status)
    return {
      ok: false,
      status: res.status === 429 ? 429 : 502,
      error:
        res.status === 429
          ? 'Instacart is busy right now. Try again in a moment.'
          : 'Could not build your Instacart shopping link right now.',
    }
  }

  return {
    ok: true,
    status: 200,
    url,
    itemCount: lineItems.length,
  }
}

export function createInstacartHandler({
  createClient = createSupabaseClient,
  fetchImpl = fetch,
  env = process.env,
} = {}) {
  return async (request) => {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) })
    }
    if (request.method !== 'POST') {
      return json(request, 405, { ok: false, error: 'Method not allowed.' }, env)
    }

    const apiKey = env.INSTACART_API_KEY
    if (!apiKey) {
      return json(
        request,
        503,
        {
          ok: false,
          code: 'missing_api_key',
          error: 'Instacart is not configured on the server yet (INSTACART_API_KEY).',
        },
        env,
      )
    }

    let payload
    try {
      payload = await request.json()
    } catch {
      return json(request, 400, { ok: false, error: 'Invalid JSON request body.' }, env)
    }

    const authHeader = request.headers.get('authorization') ?? ''
    const token = /^Bearer\s+(.+)$/i.exec(authHeader)?.[1]?.trim() ?? ''
    const allowLocalFallback = env.NETLIFY !== 'true' && env.NODE_ENV !== 'production'
    const isLocalMode = allowLocalFallback && !token && Array.isArray(payload?.items)

    if (!token && !isLocalMode) {
      return json(request, 401, { ok: false, error: 'Sign in to your hearth to build an Instacart cart.' }, env)
    }

    let householdName = String(payload?.householdName ?? 'Hearth').trim() || 'Hearth'
    let items = Array.isArray(payload?.items) ? payload.items : []

    if (token) {
      const householdId = String(payload?.householdId ?? '').trim()
      if (!UUID_RE.test(householdId)) {
        return json(request, 400, { ok: false, error: 'Valid householdId is required.' }, env)
      }
      const url = env.SUPABASE_URL || 'https://esptevwgjgfvwdxwesgs.supabase.co'
      const anon = env.SUPABASE_ANON_KEY || 'sb_publishable_j7d7CLZxW9KOezSpcoIbKg_kczS6szT'
      const db = createClient(url, anon, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      })

      const hhRes = await db
        .from('households')
        .select('id, name')
        .eq('id', householdId)
        .maybeSingle()
      if (hhRes.error || !hhRes.data) {
        return json(request, 403, { ok: false, error: 'You do not have access to this household.' }, env)
      }
      householdName = hhRes.data.name || householdName

      if (items.length === 0) {
        const grocRes = await db
          .from('grocery_items')
          .select('name')
          .eq('household_id', householdId)
          .eq('done', false)
          .order('sort_order')
          .limit(100)
        if (grocRes.error) {
          return json(request, 500, { ok: false, error: 'Could not load household groceries.' }, env)
        }
        items = (grocRes.data ?? []).map((g) => g.name)
      }
    }

    const result = await createInstacartShoppingLink({
      apiKey,
      apiBase: env.INSTACART_API_BASE || DEFAULT_INSTACART_BASE,
      title: `${householdName} Grocery List`,
      items,
      fetchImpl,
    })

    if (!result.ok) {
      return json(
        request,
        result.status || 502,
        { ok: false, code: result.code, error: result.error },
        env,
      )
    }

    return json(
      request,
      200,
      {
        ok: true,
        url: result.url,
        itemCount: result.itemCount,
      },
      env,
    )
  }
}
