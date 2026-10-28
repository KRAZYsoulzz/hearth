import type { WeatherResult } from '../lib/weatherParse.ts'

export function alertTone(severity: string): { background: string; color: string } {
  return severity === 'Severe' || severity === 'Extreme'
    ? { background: '#fde2df', color: '#9b2c22' }
    : { background: '#fff0c9', color: '#8a5a00' }
}

/** Presentational card. Renders nothing when there is nothing to show. */
export function WeatherView({ weather }: { weather: WeatherResult | null }) {
  if (!weather || (!weather.available && weather.alerts.length === 0)) return null
  return (
    <section aria-label="Today's weather">
      <div className="card stack" style={{ gap: '8px' }}>
        {weather.available && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <span aria-hidden="true" style={{ fontSize: '2rem', lineHeight: 1 }}>{weather.emoji ?? '🌡️'}</span>
            <div style={{ minWidth: 0 }}>
              <strong>{weather.condition}</strong>
              {weather.location && <span className="meta"> · {weather.location}</span>}
              <div className="meta">
                {`High ${weather.high}° / Low ${weather.low}°${weather.rainChance !== null ? ` · Rain ${weather.rainChance}%` : ''}`}
              </div>
            </div>
          </div>
        )}
        {weather.alerts.length > 0 && (
          <ul style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', listStyle: 'none', margin: 0, padding: 0 }}>
            {weather.alerts.map((alert) => (
              <li
                key={alert.event}
                title={alert.headline || alert.event}
                style={{ ...alertTone(alert.severity), borderRadius: '999px', padding: '3px 10px', fontSize: '0.85rem', fontWeight: 700 }}
              >
                ⚠️ {alert.event}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
