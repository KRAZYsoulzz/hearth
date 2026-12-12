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

export interface KrogerLocation {
  locationId: string;
  name: string;
  chain: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  label: string;
}

export async function searchKrogerLocations(
  accessToken: string,
  zipCode: string,
  limit = 10
): Promise<KrogerLocation[]> {
  const cleanZip = zipCode.replace(/\D/g, '').slice(0, 5);
  if (cleanZip.length !== 5) {
    throw new Error('Enter a valid 5-digit ZIP code.');
  }
  const params = new URLSearchParams({
    'filter.zipCode.near': cleanZip,
    'filter.limit': String(Math.min(20, Math.max(1, limit))),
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
      locationId?: string;
      name?: string;
      chain?: string;
      address?: {
        addressLine1?: string;
        city?: string;
        state?: string;
        zipCode?: string;
      };
    }>;
  };
  return (json.data ?? [])
    .filter((loc) => Boolean(loc.locationId))
    .map((loc) => {
      const name = loc.name ?? loc.chain ?? 'Kroger Store';
      const address = loc.address?.addressLine1 ?? '';
      const city = loc.address?.city ?? '';
      const state = loc.address?.state ?? '';
      const zip = loc.address?.zipCode ?? cleanZip;
      const label = [name, address, city].filter(Boolean).join(' — ');
      return {
        locationId: loc.locationId!,
        name,
        chain: loc.chain ?? 'Kroger',
        address,
        city,
        state,
        zipCode: zip,
        label,
      };
    });
}

export async function findRufeSnowLocation(
  accessToken: string,
  zipCode = '76248',
  streetHint = 'rufe snow'
): Promise<{ locationId: string; name: string }> {
  const locations = await searchKrogerLocations(accessToken, zipCode, 10);
  const preferred =
    locations.find((loc) =>
      `${loc.name} ${loc.address}`.toLowerCase().includes(streetHint.toLowerCase())
    ) ?? locations[0];

  if (!preferred?.locationId) {
    throw new Error(`No Kroger location found near ${zipCode}`);
  }
  return { locationId: preferred.locationId, name: preferred.label };
}

export async function searchPickupProducts(
  accessToken: string,
  locationId: string,
  term: string,
  limit = 8
): Promise<KrogerCandidate[]> {
  // Kroger rejects terms with too many words or symbols; clean lightly
  const cleanedTerm = term
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\w\s&'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 6)
    .join(' ');
  if (!cleanedTerm) return [];

  const params = new URLSearchParams({
    'filter.term': cleanedTerm,
    'filter.locationId': locationId,
    'filter.fulfillment': 'csp',
    'filter.limit': String(limit),
  });
  const res = await fetch(`${KROGER_API_BASE}/products?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });
  if (!res.ok) {
    console.warn(`[hearth-kroger] product search failed for "${cleanedTerm}": HTTP ${res.status}`);
    return [];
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

  return (json.data ?? [])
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
