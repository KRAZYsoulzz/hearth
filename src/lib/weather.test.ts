import { beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error .mjs lives in netlify/
import { getWeather, clearWeatherCache, describeWeatherCode, parseAlerts, buildSummary } from '../../netlify/lib/weather.mjs'
import { parseWeatherResponse } from './weatherParse.ts'

const NOW = new Date('2026-10-27T15:00:00Z')

const forecast = (over: Record<string, unknown> = {}) => ({
  daily: {
    time: ['2026-10-27', '2026-10-28'],
    temperature_2m_max: [83.4, 80.2],
    temperature_2m_min: [62.0, 60.6],
    precipitation_probability_max: [6, 40],
    weather_code: [2, 61],
    ...over,
  },
})

const alertFeature = (event: string, severity: string, extra: Record<string, unknown> = {}) => ({
  properties: { event, severity, status: 'Actual', headline: `${event} issued`, ends: '2026-10-28T00:00:00Z', ...extra },
})

function fakeFetch({ forecastBody = forecast(), alertsBody = { features: [] as unknown[] }, forecastOk = true, alertsOk = true } = {}) {
  return vi.fn(async (url: string) => {
    const isForecast = String(url).includes('open-meteo.com')
    const ok = isForecast ? forecastOk : alertsOk
    return { ok, status: ok ? 200 : 503, json: async () => (isForecast ? forecastBody : alertsBody) }
  })
}

beforeEach(() => clearWeatherCache())

describe('getWeather', () => {
  it('builds high/low/rain and an alert line', async () => {
    const f = fakeFetch({ alertsBody: { features: [alertFeature('Flood Watch', 'Moderate'), alertFeature('Tornado Warning', 'Extreme')] } })
    const w = await getWeather({ latitude: 32.83, longitude: -97.23, timezone: 'America/Chicago', locationName: 'NRH, TX', fetchImpl: f, now: NOW })
    expect(w).toMatchObject({ available: true, high: 83, low: 62, rainChance: 6, condition: 'Partly cloudy', alertsChecked: true, location: 'NRH, TX', date: '2026-10-27' })
    expect(w.tomorrow).toMatchObject({ high: 80, low: 61, rainChance: 40, condition: 'Rain' })
    expect(w.alerts.map((a: { event: string }) => a.event)).toEqual(['Tornado Warning', 'Flood Watch'])
    expect(w.summary).toBe('⛅ Partly cloudy · High 83°F / Low 62°F · 6% chance of rain · ⚠️ Weather alert: Tornado Warning, Flood Watch')
    expect(f.mock.calls[0][0]).toContain('timezone=America%2FChicago')
  })

  it('does not mention alerts when none are active', async () => {
    const w = await getWeather({ latitude: 32.83, longitude: -97.23, fetchImpl: fakeFetch(), now: NOW })
    expect(w.alertsChecked).toBe(true)
    expect(w.alerts).toEqual([])
    expect(w.summary).not.toMatch(/alert/i)
  })

  it('keeps the forecast when NWS fails and never claims there are no alerts', async () => {
    const w = await getWeather({ latitude: 32.83, longitude: -97.23, fetchImpl: fakeFetch({ alertsOk: false }), now: NOW })
    expect(w.available).toBe(true)
    expect(w.alertsChecked).toBe(false)
    expect(w.alerts).toEqual([])
    expect(w.summary).toContain('High 83°F')
    expect(w.summary).not.toMatch(/no .*alert/i)
  })

  it('is unavailable (and does not throw) when Open-Meteo fails', async () => {
    const w = await getWeather({ latitude: 32.83, longitude: -97.23, fetchImpl: fakeFetch({ forecastOk: false }), now: NOW })
    expect(w).toMatchObject({ available: false, reason: 'forecast_unavailable', summary: '' })
  })

  it('still reports real alerts when only the forecast is down', async () => {
    const f = fakeFetch({ forecastOk: false, alertsBody: { features: [alertFeature('Severe Thunderstorm Warning', 'Severe')] } })
    const w = await getWeather({ latitude: 32.83, longitude: -97.23, fetchImpl: f, now: NOW })
    expect(w.available).toBe(false)
    expect(w.summary).toBe('⚠️ Weather alert: Severe Thunderstorm Warning')
  })

  it('swallows thrown fetch errors and aborts', async () => {
    const boom = vi.fn(async () => {
      throw new DOMException('The operation timed out', 'TimeoutError')
    })
    const w = await getWeather({ latitude: 32.83, longitude: -97.23, fetchImpl: boom, now: NOW })
    expect(w.available).toBe(false)
  })

  it('passes an abort signal to every request', async () => {
    const f = fakeFetch()
    await getWeather({ latitude: 32.83, longitude: -97.23, fetchImpl: f, now: NOW })
    for (const call of f.mock.calls as unknown as [string, { signal?: AbortSignal }][]) expect(call[1].signal).toBeInstanceOf(AbortSignal)
  })

  it('rejects bad coordinates', async () => {
    for (const [latitude, longitude] of [[null, null], [NaN, 1], [91, 0], [0, 181], ['x', 'y']] as const) {
      const f = fakeFetch()
      const w = await getWeather({ latitude, longitude, fetchImpl: f })
      expect(w).toMatchObject({ available: false, reason: 'no_location' })
      expect(f).not.toHaveBeenCalled()
    }
  })

  it('sends a User-Agent to NWS, not to Open-Meteo', async () => {
    const f = fakeFetch()
    await getWeather({ latitude: 32.83, longitude: -97.23, fetchImpl: f, now: NOW })
    const nws = (f.mock.calls as unknown as [string, { headers: Record<string, string> }][]).find((c) => c[0].includes('api.weather.gov'))!
    expect(nws[0]).toContain('point=32.83,-97.23')
    expect(nws[1].headers['User-Agent']).toMatch(/^HearthFamilyApp\/\S+ \(.+\)$/)
    const custom = fakeFetch()
    clearWeatherCache()
    await getWeather({ latitude: 32.83, longitude: -97.23, fetchImpl: custom, userAgent: 'Test/1 (a@b.c)', now: NOW })
    expect((custom.mock.calls as unknown as [string, { headers: Record<string, string> }][])[1][1].headers['User-Agent']).toBe('Test/1 (a@b.c)')
  })

  it('handles a null rain chance', async () => {
    const w = await getWeather({ latitude: 32.83, longitude: -97.23, fetchImpl: fakeFetch({ forecastBody: forecast({ precipitation_probability_max: [null, null] }) }), now: NOW })
    expect(w.rainChance).toBeNull()
    expect(w.summary).not.toContain('chance of rain')
  })

  it('caches a good answer per location for a few minutes', async () => {
    const f = fakeFetch()
    await getWeather({ latitude: 32.83, longitude: -97.23, fetchImpl: f, now: NOW })
    await getWeather({ latitude: 32.834, longitude: -97.231, locationName: 'Other label', fetchImpl: f, now: NOW })
    expect(f).toHaveBeenCalledTimes(2)
  })
})

describe('alerts and codes', () => {
  it('dedupes by event, drops expired and non-actual, sorts by severity', () => {
    const alerts = parseAlerts({
      features: [
        alertFeature('Wind Advisory', 'Minor'),
        alertFeature('Wind Advisory', 'Moderate'),
        alertFeature('Old Warning', 'Severe', { ends: '2026-10-26T00:00:00Z' }),
        alertFeature('Test Message', 'Severe', { status: 'Test' }),
        alertFeature('Tornado Warning', 'Extreme'),
        alertFeature('Mystery', 'Weird'),
      ],
    }, NOW)
    expect(alerts.map((a: { event: string }) => a.event)).toEqual(['Tornado Warning', 'Wind Advisory', 'Mystery'])
    expect(alerts[1].severity).toBe('Moderate')
  })

  it('caps the summary at three alerts', () => {
    const alerts = ['A', 'B', 'C', 'D'].map((event) => ({ event, severity: 'Minor' }))
    const s = buildSummary({ today: null, alerts, alertsChecked: true })
    expect(s).toBe('⚠️ Weather alert: A, B, C')
  })

  it('maps WMO codes', () => {
    expect(describeWeatherCode(0).condition).toBe('Clear')
    expect(describeWeatherCode(3).condition).toBe('Overcast')
    expect(describeWeatherCode(45).condition).toBe('Fog')
    expect(describeWeatherCode(65).condition).toBe('Rain')
    expect(describeWeatherCode(75).condition).toBe('Snow')
    expect(describeWeatherCode(95).condition).toBe('Thunderstorms')
    expect(describeWeatherCode(99).condition).toBe('Thunderstorms with hail')
    expect(describeWeatherCode(12345).condition).toBe('Unsettled')
  })
})

describe('parseWeatherResponse (client)', () => {
  it('returns null for unavailable / error bodies', () => {
    expect(parseWeatherResponse(null)).toBeNull()
    expect(parseWeatherResponse({ ok: false, reason: 'unauthorized' })).toBeNull()
    expect(parseWeatherResponse({ ok: true, available: false, reason: 'no_location' })).toBeNull()
  })
  it('keeps alerts even if the forecast is missing', () => {
    const r = parseWeatherResponse({ ok: true, available: false, alerts: [{ event: 'Flood Watch', severity: 'Moderate' }] })
    expect(r?.available).toBe(false)
    expect(r?.alerts).toHaveLength(1)
  })
  it('parses a full body', () => {
    const r = parseWeatherResponse({ ok: true, available: true, high: 83, low: 62, rainChance: 6, condition: 'Clear', emoji: '☀️', location: 'X', alerts: [], summary: 's' })
    expect(r).toMatchObject({ available: true, high: 83, low: 62, rainChance: 6, location: 'X' })
  })
})
