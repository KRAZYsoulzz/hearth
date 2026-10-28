import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { WeatherView } from './WeatherView.tsx'
import type { WeatherResult } from '../lib/weatherParse.ts'

const base: WeatherResult = {
  available: true, location: 'Town, TX', date: '2026-10-27', high: 83, low: 62, unit: 'F', rainChance: 6,
  condition: 'Partly cloudy', emoji: '⛅', tomorrow: null, alerts: [], alertsChecked: true, summary: '',
}

describe('WeatherView', () => {
  it('renders nothing for null or unavailable', () => {
    expect(renderToString(<WeatherView weather={null} />)).toBe('')
    expect(renderToString(<WeatherView weather={{ ...base, available: false }} />)).toBe('')
  })
  it('shows high, low, rain and alert pills', () => {
    const html = renderToString(
      <WeatherView weather={{ ...base, alerts: [{ event: 'Tornado Warning', severity: 'Extreme' }, { event: 'Wind Advisory', severity: 'Minor' }] }} />,
    )
    expect(html).toContain('High 83')
    expect(html).toContain('Low 62')
    expect(html).toContain('Rain')
    expect(html).toContain('Tornado Warning')
    expect(html).toContain('Wind Advisory')
    expect(html).toContain('Town, TX')
  })
  it('still shows alerts when the forecast is unavailable', () => {
    const html = renderToString(<WeatherView weather={{ ...base, available: false, high: null, low: null, alerts: [{ event: 'Flood Watch', severity: 'Moderate' }] }} />)
    expect(html).toContain('Flood Watch')
    expect(html).not.toContain('High ')
  })
})
