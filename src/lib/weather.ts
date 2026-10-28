import { forceLocal } from './config.ts'
import { supabase } from './supabase.ts'
import { parseWeatherResponse, type WeatherResult } from './weatherParse.ts'

export { parseWeatherResponse }
export type { WeatherAlert, WeatherDay, WeatherResult } from './weatherParse.ts'

const WEATHER_FUNCTION_URL = 'https://hilltophearth.netlify.app/.netlify/functions/weather'

/** Never throws. Null means "show nothing" (offline, not set up, no location, any error). */
export async function fetchWeather(householdId: string): Promise<WeatherResult | null> {
  if (forceLocal || !householdId) return null
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return null
    const res = await fetch(`${WEATHER_FUNCTION_URL}?household_id=${encodeURIComponent(householdId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return null
    return parseWeatherResponse(await res.json())
  } catch {
    return null
  }
}
