export type GeoPlace = {
  label: string
  latitude: number
  longitude: number
  timezone: string
}

type OpenMeteoGeoResult = {
  name?: string
  admin1?: string
  country_code?: string
  country?: string
  latitude?: number
  longitude?: number
  timezone?: string
}

const US_STATES: Record<string, string> = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA',
  Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE', Florida: 'FL', Georgia: 'GA',
  Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA',
  Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD',
  Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO',
  Montana: 'MT', Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ',
  'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH',
  Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC',
  'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT', Vermont: 'VT',
  Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY',
  'District of Columbia': 'DC',
}

export function formatPlaceLabel(item: OpenMeteoGeoResult): string {
  const city = (item.name ?? '').trim()
  const region = (item.admin1 ?? '').trim()
  const cc = (item.country_code ?? '').trim().toUpperCase()
  if (cc === 'US') {
    const abbr = US_STATES[region] || region
    return abbr ? `${city}, ${abbr}` : city
  }
  const parts = [city, region && region !== city ? region : '', cc || (item.country ?? '').trim()].filter(Boolean)
  return parts.join(', ')
}

function matchesQualifier(item: OpenMeteoGeoResult, qualifier: string): boolean {
  const q = qualifier.trim().toLowerCase()
  if (!q) return true
  const region = (item.admin1 ?? '').trim()
  const abbr = US_STATES[region]?.toLowerCase() ?? ''
  const cc = (item.country_code ?? '').trim().toLowerCase()
  const country = (item.country ?? '').trim().toLowerCase()
  return region.toLowerCase().startsWith(q) || abbr === q || cc === q || country.startsWith(q)
}

export async function searchLocations(
  rawQuery: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GeoPlace[]> {
  const trimmed = rawQuery.trim()
  if (trimmed.length < 2) return []

  const commaIdx = trimmed.indexOf(',')
  const cityPart = commaIdx >= 0 ? trimmed.slice(0, commaIdx).trim() : trimmed
  const qualifier = commaIdx >= 0 ? trimmed.slice(commaIdx + 1).trim() : ''
  const searchName = cityPart || trimmed

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(searchName)}&count=10&language=en&format=json`
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error('Could not look up that location right now.')
  const json = (await res.json()) as { results?: OpenMeteoGeoResult[] }
  const rows = Array.isArray(json.results) ? json.results : []

  const filtered = qualifier ? rows.filter((item) => matchesQualifier(item, qualifier)) : rows
  const source = filtered.length > 0 ? filtered : rows

  const seen = new Set<string>()
  const out: GeoPlace[] = []
  for (const item of source) {
    if (typeof item.latitude !== 'number' || typeof item.longitude !== 'number' || !item.name) continue
    const label = formatPlaceLabel(item)
    const key = `${label}|${item.latitude.toFixed(2)}|${item.longitude.toFixed(2)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      label,
      latitude: Number(item.latitude.toFixed(5)),
      longitude: Number(item.longitude.toFixed(5)),
      timezone: (item.timezone || 'America/Chicago').trim(),
    })
    if (out.length >= 6) break
  }
  return out
}
