const KROGER_API_BASE = 'https://api.kroger.com/v1';

export interface KrogerTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
}

export interface KrogerCandidate {
  upc: string;
  brand: string;
  description: string;
  size: string;
  regularPrice: number | null;
  promoPrice: number | null;
  stockLevel: string;
  curbside: boolean;
}

function basicAuthHeader(clientId: string, clientSecret: string): string {
  return `Basic ${btoa(`${clientId}:${clientSecret}`)}`;
}

export function buildAuthorizeUrl(clientId: string, redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    scope: 'cart.basic:write product.compact',
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
  });
  return `${KROGER_API_BASE}/connect/oauth2/authorize?${params.toString()}`;
}

export async function exchangeAuthCode(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
  code: string
): Promise<KrogerTokenResponse> {
  const res = await fetch(`${KROGER_API_BASE}/connect/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: basicAuthHeader(clientId, clientSecret),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Kroger token exchange failed (${res.status}): ${err.slice(0, 300)}`);
  }
  return (await res.json()) as KrogerTokenResponse;
}

export async function refreshAccessToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<KrogerTokenResponse> {
  const res = await fetch(`${KROGER_API_BASE}/connect/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: basicAuthHeader(clientId, clientSecret),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Kroger token refresh failed (${res.status}): ${err.slice(0, 300)}`);
  }
  return (await res.json()) as KrogerTokenResponse;
}

export async function getClientCredentialsToken(
  clientId: string,
  clientSecret: string
): Promise<string> {
  const res = await fetch(`${KROGER_API_BASE}/connect/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: basicAuthHeader(clientId, clientSecret),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      scope: 'product.compact',
    }),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Kroger client token failed (${res.status}): ${err.slice(0, 300)}`);
  }
  const data = (await res.json()) as KrogerTokenResponse;
  return data.access_token;
}

export async function findRufeSnowLocation(
  accessToken: string,
  zipCode = '76248',
  streetHint = 'rufe snow'
): Promise<{ locationId: string; name: string }> {
  const params = new URLSearchParams({
    'filter.zipCode.near': zipCode,
    'filter.chain': 'Kroger',
    'filter.limit': '10',
  });
  const res = await fetch(`${KROGER_API_BASE}/locations?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Kroger locations lookup failed (${res.status}): ${err.slice(0, 200)}`);
  }
  const json = (await res.json()) as {
    data?: Array<{
      locationId: string;
      name?: string;
      address?: { addressLine1?: string; city?: string };
    }>;
  };
  const locations = json.data ?? [];
  const preferred =
    locations.find((loc) =>
      `${loc.name ?? ''} ${loc.address?.addressLine1 ?? ''}`.toLowerCase().includes(streetHint.toLowerCase())
    ) ?? locations[0];

  if (!preferred?.locationId) {
    throw new Error(`No Kroger location found near ${zipCode}`);
  }
  const label = [preferred.name, preferred.address?.addressLine1, preferred.address?.city]
    .filter(Boolean)
    .join(' — ');
  return { locationId: preferred.locationId, name: label };
}

function buildSearchTerms(raw: string): string[] {
  const cleaned = raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[—–-]\s*(qty|x|\d).*$/i, ' ')
    .replace(/\b(qty|quantity)\s*\d+\b/gi, ' ')
    .replace(/\bx\s*\d+\b/gi, ' ')
    .replace(/\b\d+(\.\d+)?\s*(%|oz|lb|lbs|pack|packs|bag|bags|box|boxes|package|packages|ct|count|sticks)\b/gi, ' ')
    .replace(/\b(block|mild|classic|fresh|ripe|buy|weight|lean|florets)\b/gi, ' ')
    .replace(/[^\w\s&'+-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleaned.split(' ').filter(Boolean);
  const terms: string[] = [];
  if (words.length > 0) terms.push(words.slice(0, 4).join(' '));
  if (words.length > 2) terms.push(words.slice(-2).join(' '));
  return Array.from(new Set(terms));
}

export async function searchPickupProducts(
  accessToken: string,
  locationId: string,
  term: string,
  limit = 15
): Promise<KrogerCandidate[]> {
  const queries = buildSearchTerms(term);
  if (queries.length === 0) return [];

  for (const q of queries) {
    const params = new URLSearchParams({
      'filter.term': q,
      'filter.locationId': locationId,
      'filter.fulfillment': 'csp',
      'filter.limit': String(limit),
    });
    const res = await fetch(`${KROGER_API_BASE}/products?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
    if (!res.ok) {
      console.warn(`[hearth-kroger] product search failed for "${q}": HTTP ${res.status}`);
      continue;
    }
    const json = (await res.json()) as {
      data?: Array<{
        upc?: string;
        brand?: string;
        description?: string;
        items?: Array<{
          size?: string;
          price?: { regular?: number; promo?: number };
          inventory?: { stockLevel?: string };
          fulfillment?: { curbside?: boolean };
        }>;
      }>;
    };

    const hits = (json.data ?? [])
      .filter((p) => Boolean(p.upc && p.description))
      .map((p) => {
        const item = p.items?.[0];
        return {
          upc: p.upc!,
          brand: p.brand ?? '',
          description: p.description!,
          size: item?.size ?? '',
          regularPrice: item?.price?.regular ?? null,
          promoPrice: item?.price?.promo && item.price.promo > 0 ? item.price.promo : null,
          stockLevel: item?.inventory?.stockLevel ?? 'UNKNOWN',
          curbside: item?.fulfillment?.curbside ?? true,
        };
      });
    if (hits.length > 0) return hits;
  }

  return [];
}

export async function addItemsToKrogerCart(
  customerAccessToken: string,
  items: Array<{ upc: string; quantity: number }>
): Promise<void> {
  if (items.length === 0) return;
  const res = await fetch(`${KROGER_API_BASE}/cart/add`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${customerAccessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      items: items.map((it) => ({
        upc: it.upc,
        quantity: Math.min(99, Math.max(1, Math.round(it.quantity))),
        modality: 'PICKUP',
      })),
    }),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Kroger cart/add failed (${res.status}): ${err.slice(0, 300)}`);
  }
}
