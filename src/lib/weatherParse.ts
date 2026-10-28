export type WeatherAlert = { event: string; severity: string; headline?: string; ends?: string | null }
export type WeatherDay = { date: string; high: number; low: number; rainChance: number | null; condition: string; emoji?: string }
export type WeatherResult = {
  available: boolean
  location: string | null
  date: string | null
  high: number | null
  low: number | null
  unit: 'F'
  rainChance: number | null
  condition: string | null
  emoji: string | null
  tomorrow: WeatherDay | null
  alerts: WeatherAlert[]
  alertsChecked: boolean
  summary: string
}

/** Parses the weather function's JSON. Returns null unless there is something worth showing. */
export function parseWeatherResponse(body: unknown): WeatherResult | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Partial<WeatherResult> & { ok?: boolean }
  if (b.ok === false) return null
  const alerts = Array.isArray(b.alerts) ? b.alerts.filter((a) => a && typeof a.event === 'string') : []
  const hasForecast = b.available === true && typeof b.high === 'number' && typeof b.low === 'number'
  if (!hasForecast && alerts.length === 0) return null
  return {
    available: hasForecast,
    location: typeof b.location === 'string' ? b.location : null,
    date: b.date ?? null,
    high: hasForecast ? (b.high as number) : null,
    low: hasForecast ? (b.low as number) : null,
    unit: 'F',
    rainChance: typeof b.rainChance === 'number' ? b.rainChance : null,
    condition: b.condition ?? null,
    emoji: b.emoji ?? null,
    tomorrow: b.tomorrow ?? null,
    alerts,
    alertsChecked: b.alertsChecked === true,
    summary: typeof b.summary === 'string' ? b.summary : '',
  }
}

