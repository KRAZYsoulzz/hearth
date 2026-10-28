import { useEffect, useState } from 'react'
import { fetchWeather } from '../lib/weather.ts'
import type { WeatherResult } from '../lib/weatherParse.ts'
import { WeatherView } from './WeatherView.tsx'

export function WeatherCard({ householdId }: { householdId: string }) {
  const [weather, setWeather] = useState<WeatherResult | null>(null)
  useEffect(() => {
    let alive = true
    setWeather(null)
    void fetchWeather(householdId).then((result) => {
      if (alive) setWeather(result)
    })
    return () => {
      alive = false
    }
  }, [householdId])
  return <WeatherView weather={weather} />
}
