import { Capacitor } from '@capacitor/core'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.ts'
import { supabase } from './supabase.ts'

const NATIVE_INSTACART_URL = 'https://hilltophearth.netlify.app/.netlify/functions/instacart'

function resolveInstacartUrl(): string {
  if (Capacitor.isNativePlatform()) return NATIVE_INSTACART_URL
  return '/.netlify/functions/instacart'
}

export function resolveKrogerOrigin(): string {
  try {
    return new URL(SUPABASE_URL).origin
  } catch {
    return 'https://esptevwgjgfvwdxwesgs.supabase.co'
  }
}

export type KrogerStatus = {
  ok: boolean
  configured?: boolean
  connected?: boolean
  locationId?: string | null
  locationName?: string | null
  connectedAt?: string | null
  syncedCount?: number
  code?: string
  error?: string
}

export type KrogerStore = {
  locationId: string
  name: string
  chain: string
  address: string
}

export type KrogerLocationsResult = {
  ok: boolean
  locations?: KrogerStore[]
  code?: string
  error?: string
}

export type KrogerConnectUrlResult = {
  ok: boolean
  url?: string
  code?: string
  error?: string
}

export type KrogerSyncResult = {
  ok: boolean
  synced?: number
  skipped?: number
  est_total?: number
  location?: string
  message?: string
  matched?: Array<{ requested_name: string; matched_name: string; quantity: number; unit_price: number | null }>
  unmatched?: Array<{ requested_name: string; reason: string }>
  code?: string
  error?: string
}

export type InstacartLinkResult = {
  ok: boolean
  url?: string
  itemCount?: number
  code?: string
  error?: string
}

async function callKrogerFunction<T extends { ok: boolean; error?: string; code?: string }>(
  payload: Record<string, unknown>,
  timeoutMs = 20000,
): Promise<T> {
  const { data: sessionData } = await supabase.auth.getSession()
  const token = sessionData.session?.access_token ?? ''
  if (!token) {
    return { ok: false, error: 'Sign in to a synced household to use Kroger Pickup.' } as T
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/hearth-kroger`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })

    const parsed = (await res.json().catch(() => null)) as T | null
    if (!res.ok) {
      return {
        ok: false,
        code: parsed?.code,
        error: parsed?.error || `Kroger service returned HTTP ${res.status}.`,
      } as T
    }
    return parsed ?? ({ ok: false, error: 'Empty response from Kroger service.' } as T)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      error: msg.toLowerCase().includes('timeout')
        ? 'Kroger took too long to respond. Try again in a moment.'
        : 'Could not reach Kroger right now.',
    } as T
  }
}

export async function fetchKrogerStatus(householdId: string): Promise<KrogerStatus> {
  return callKrogerFunction<KrogerStatus>({
    action: 'status',
    household_id: householdId,
  })
}

export async function searchKrogerStores(householdId: string, zipCode: string): Promise<KrogerLocationsResult> {
  return callKrogerFunction<KrogerLocationsResult>({
    action: 'locations',
    household_id: householdId,
    zip_code: zipCode.trim(),
  })
}

export async function getKrogerConnectUrl(
  householdId: string,
  locationId: string,
  locationName: string,
): Promise<KrogerConnectUrlResult> {
  return callKrogerFunction<KrogerConnectUrlResult>({
    action: 'connect_url',
    household_id: householdId,
    location_id: locationId,
    location_name: locationName,
  })
}

export async function syncKrogerCart(householdId: string): Promise<KrogerSyncResult> {
  return callKrogerFunction<KrogerSyncResult>(
    {
      action: 'sync',
      household_id: householdId,
      post_summary: true,
    },
    45000,
  )
}

export async function disconnectKroger(householdId: string): Promise<{ ok: boolean; error?: string }> {
  return callKrogerFunction<{ ok: boolean; error?: string }>({
    action: 'disconnect',
    household_id: householdId,
  })
}

export async function createInstacartCartLink(input: {
  mode: 'local' | 'supabase'
  householdId: string
  householdName: string
  items: string[]
}): Promise<InstacartLinkResult> {
  let token = ''
  if (input.mode === 'supabase') {
    const { data: sessionData } = await supabase.auth.getSession()
    token = sessionData.session?.access_token ?? ''
    if (!token) {
      return { ok: false, error: 'Sign in to your hearth before building an Instacart cart.' }
    }
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`

  try {
    const res = await fetch(resolveInstacartUrl(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        householdId: input.householdId,
        householdName: input.householdName,
        items: input.items,
      }),
      signal: AbortSignal.timeout(25000),
    })

    const parsed = (await res.json().catch(() => null)) as InstacartLinkResult | null
    if (!res.ok) {
      return {
        ok: false,
        code: parsed?.code,
        error: parsed?.error || `Could not build Instacart cart (HTTP ${res.status}).`,
      }
    }
    return parsed ?? { ok: false, error: 'Empty response from Instacart.' }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      error: msg.toLowerCase().includes('timeout')
        ? 'Instacart took too long to respond. Try again.'
        : 'Could not reach Instacart right now.',
    }
  }
}

export type OtherStoreId = 'walmart' | 'target' | 'instacart' | 'heb' | 'amazon' | 'costco'

export type OtherStoreOption = {
  id: OtherStoreId
  name: string
  searchUrl: (query: string) => string
}

export const OTHER_STORES: OtherStoreOption[] = [
  {
    id: 'walmart',
    name: 'Walmart',
    searchUrl: (q) => `https://www.walmart.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'target',
    name: 'Target',
    searchUrl: (q) => `https://www.target.com/s?searchTerm=${encodeURIComponent(q)}`,
  },
  {
    id: 'instacart',
    name: 'Instacart',
    searchUrl: (q) => `https://www.instacart.com/store/s?k=${encodeURIComponent(q)}`,
  },
  {
    id: 'heb',
    name: 'H-E-B',
    searchUrl: (q) => `https://www.heb.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'amazon',
    name: 'Amazon Fresh',
    searchUrl: (q) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}&i=amazonfresh`,
  },
  {
    id: 'costco',
    name: 'Costco',
    searchUrl: (q) => `https://www.costco.com/CatalogSearch?keyword=${encodeURIComponent(q)}`,
  },
]

export function buildStoreSearchUrl(storeId: OtherStoreId, itemName: string): string {
  const store = OTHER_STORES.find((s) => s.id === storeId) ?? OTHER_STORES[0]
  return store.searchUrl(itemName.trim())
}

export function formatGroceryListForCopy(items: string[], householdName?: string): string {
  const clean = items.map((s) => s.trim()).filter(Boolean)
  if (clean.length === 0) return ''
  const heading = householdName ? `${householdName} Grocery List` : 'Grocery List'
  return `${heading} (${clean.length}):\n${clean.map((item) => `- ${item}`).join('\n')}`
}

