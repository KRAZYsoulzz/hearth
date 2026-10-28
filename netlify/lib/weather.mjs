// Weather for the daily brief. Keyless sources: Open-Meteo (forecast) and NWS api.weather.gov (alerts).
// getWeather never throws: every failure degrades to { available: false, ... } or alertsChecked: false.

const DEFAULT_UA = 'HearthFamilyApp/1.4 (gage.ewalt@gmail.com)'
const CACHE_TTL_MS = 10 * 60 * 1000
const cache = new Map()

export function clearWeatherCache() {
  cache.clear()
}

const WMO = [
  [[0], 'Clear', '☀️'],
  [[1], 'Mostly clear', '🌤️'],
  [[2], 'Partly cloudy', '⛅'],
  [[3], 'Overcast', '☁️'],
  [[45, 48], 'Fog', '🌫️'],
  [[51, 53, 55], 'Drizzle', '🌦️'],
  [[56, 57], 'Freezing drizzle', '🌧️'],
  [[61, 63, 65], 'Rain', '🌧️'],
  [[66, 67], 'Freezing rain', '🌧️'],
  [[71, 73, 75, 77], 'Snow', '❄️'],
  [[80, 81, 82], 'Rain showers', '🌦️'],
  [[85, 86], 'Snow showers', '🌨️'],
  [[95], 'Thunderstorms', '⛈️'],
  [[96, 99], 'Thunderstorms with hail', '⛈️'],
]

export function describeWeatherCode(code) {
  const n = Number(code)
  for (const [codes, text, emoji] of WMO) if (codes.includes(n)) return { condition: text, emoji }
  return { condition: 'Unsettled', emoji: '🌡️' }
}

const SEVERITY_RANK = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3, Unknown: 4 }

function validCoords(lat, lon) {
  return (
    typeof lat === 'number' && typeof lon === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
  )
}

function round(n) {
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : null
}

function pct(n) {
  const v = round(n)
  return v === null ? null : Math.max(0, Math.min(100, v))
}

async function getJson(fetchImpl, url, headers, timeoutMs) {
  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) })
  if (!res || !res.ok) throw new Error(`HTTP ${res?.status ?? 'error'}`)
  return res.json()
}

function dayFrom(daily, i) {
  if (!daily || !Array.isArray(daily.time) || typeof daily.time[i] !== 'string') return null
  const high = round(daily.temperature_2m_max?.[i])
  const low = round(daily.temperature_2m_min?.[i])
  if (high === null || low === null) return null
  return {
    date: daily.time[i],
    high,
    low,
    rainChance: pct(daily.precipitation_probability_max?.[i]),
    ...describeWeatherCode(daily.weather_code?.[i]),
  }
}

export function parseAlerts(payload, now = new Date()) {
  const features = Array.isArray(payload?.features) ? payload.features : []
  const byEvent = new Map()
  for (const f of features) {
    const p = f?.properties
    if (!p || typeof p.event !== 'string' || !p.event) continue
    if (p.status && p.status !== 'Actual') continue
    const end = p.ends || p.expires
    if (end) {
      const t = Date.parse(end)
      if (Number.isFinite(t) && t <= now.getTime()) continue
    }
    const severity = p.severity in SEVERITY_RANK ? p.severity : 'Unknown'
    const existing = byEvent.get(p.event)
    if (existing && SEVERITY_RANK[existing.severity] <= SEVERITY_RANK[severity]) continue
    byEvent.set(p.event, { event: p.event, severity, headline: p.headline ?? '', ends: end ?? null })
  }
  return [...byEvent.values()].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]).slice(0, 5)
}

export function buildSummary({ today, alerts, alertsChecked }) {
  const parts = []
  if (today) {
    parts.push(`${today.emoji} ${today.condition}`)
    parts.push(`High ${today.high}°F / Low ${today.low}°F`)
    if (today.rainChance !== null) parts.push(`${today.rainChance}% chance of rain`)
  }
  if (alertsChecked && alerts.length) {
    parts.push(`⚠️ Weather alert: ${alerts.slice(0, 3).map((a) => a.event).join(', ')}`)
  }
  return parts.join(' · ')
}

export async function getWeather({
  latitude,
  longitude,
  timezone,
  locationName,
  fetchImpl = globalThis.fetch,
  userAgent = DEFAULT_UA,
  timeoutMs = 6000,
  now = new Date(),
} = {}) {
  const location = typeof locationName === 'string' && locationName.trim() ? locationName.trim() : null
  const empty = (reason, extra = {}) => ({
    available: false, reason, location, date: null, high: null, low: null, unit: 'F', rainChance: null,
    condition: null, emoji: null, tomorrow: null, alerts: [], alertsChecked: false, summary: '', ...extra,
  })
  try {
    const lat = typeof latitude === 'string' ? Number(latitude) : latitude
    const lon = typeof longitude === 'string' ? Number(longitude) : longitude
    if (!validCoords(lat, lon)) return empty('no_location')
    if (typeof fetchImpl !== 'function') return empty('forecast_unavailable')

    const key = `${lat.toFixed(2)},${lon.toFixed(2)},${timezone || 'auto'}`
    const hit = cache.get(key)
    if (hit && now.getTime() - hit.at < CACHE_TTL_MS && hit.fetchImpl === fetchImpl) return { ...hit.value, location }

    const tz = typeof timezone === 'string' && timezone.trim() ? timezone.trim() : 'auto'
    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code' +
      `&temperature_unit=fahrenheit&timezone=${encodeURIComponent(tz)}&forecast_days=2`
    const alertsUrl = `https://api.weather.gov/alerts/active?point=${lat},${lon}`

    const [forecastRes, alertsRes] = await Promise.allSettled([
      getJson(fetchImpl, forecastUrl, { Accept: 'application/json' }, timeoutMs),
      getJson(fetchImpl, alertsUrl, { 'User-Agent': userAgent, Accept: 'application/geo+json' }, timeoutMs),
    ])

    const alertsChecked = alertsRes.status === 'fulfilled'
    const alerts = alertsChecked ? parseAlerts(alertsRes.value, now) : []
    const today = forecastRes.status === 'fulfilled' ? dayFrom(forecastRes.value?.daily, 0) : null
    const tomorrow = forecastRes.status === 'fulfilled' ? dayFrom(forecastRes.value?.daily, 1) : null

    if (!today) {
      // Forecast is down, but real alerts are still worth showing.
      return empty('forecast_unavailable', {
        alerts,
        alertsChecked,
        summary: alerts.length ? buildSummary({ today: null, alerts, alertsChecked }) : '',
      })
    }

    const value = {
      available: true,
      location,
      date: today.date,
      high: today.high,
      low: today.low,
      unit: 'F',
      rainChance: today.rainChance,
      condition: today.condition,
      emoji: today.emoji,
      tomorrow: tomorrow ? { date: tomorrow.date, high: tomorrow.high, low: tomorrow.low, rainChance: tomorrow.rainChance, condition: tomorrow.condition, emoji: tomorrow.emoji } : null,
      alerts,
      alertsChecked,
      summary: buildSummary({ today, alerts, alertsChecked }),
    }
    // Only cache a fully good answer so a flaky alerts call is retried next time.
    if (alertsChecked) cache.set(key, { at: now.getTime(), value, fetchImpl })
    return value
  } catch {
    return empty('error')
  }
}
